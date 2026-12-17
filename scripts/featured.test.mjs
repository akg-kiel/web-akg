import assert from 'node:assert/strict';
import test from 'node:test';
import { featuredIds, rotationWeek } from '../src/lib/featured.ts';
import { homepageItems, parseSelection, readSelection } from '../src/lib/server/editorial.ts';

const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
const pool = { ids, pinnedIds: [] };
const small = { ids: ['c', 'a', 'b'], pinnedIds: [] };
const db = (version, selection) => ({
  prepare: () => ({ first: async () => ({ version, selection: JSON.stringify(selection) }) })
});

test('accepts a single ordered pool with up to three distinct pins from that pool', () => {
  for (const pinnedIds of [[], ['b'], ['a', 'b'], ['f', 'd', 'c']]) {
    const selection = { ids, pinnedIds };
    assert.deepEqual(parseSelection({ ...selection, description: 'discard' }), selection);
  }
  for (const bad of [
    null,
    {},
    { mode: 'manual', ids: ['a'], pinnedId: null },
    ...[null, 'a', ['z'], ['a', 'a'], ['a', 'b', 'c', 'd']].map((pinnedIds) => ({
      ids,
      pinnedIds
    })),
    ...[['a', 'a'], [1], [''], ['../x'], Array.from({ length: 101 }, (_, i) => String(i))].map(
      (ids) => ({ ids, pinnedIds: [] })
    )
  ])
    assert.equal(parseSelection(bad), null);
});

test('existing D1 selections keep the order and previous pin without a new publication', async () => {
  const prior = { mode: 'weekly', ids, pinnedId: 'f' };
  assert.deepEqual(await readSelection(db(2, prior), 'groups', ids), {
    version: 2,
    initial: { ids, pinnedIds: ['f'] }
  });
  const fixed = { mode: 'manual', ids: small.ids, pinnedId: null };
  assert.deepEqual(await readSelection(db(1, fixed), 'groups', ids), {
    version: 1,
    initial: small
  });
});

test('Berlin Mondays start a new rotation even across the DST boundary', () => {
  for (const [before, after] of [
    ['2026-03-29T21:59:59Z', '2026-03-29T22:00:00Z'],
    ['2026-10-25T22:59:59Z', '2026-10-25T23:00:00Z']
  ])
    assert.equal(rotationWeek(new Date(after)), rotationWeek(new Date(before)) + 1);
});

test('pins use pool order and only the remaining places rotate', () => {
  assert.deepEqual(featuredIds(pool, 0), ['a', 'b', 'c']);
  assert.deepEqual(featuredIds(pool, 1), ['d', 'e', 'f']);
  assert.deepEqual(featuredIds({ ids, pinnedIds: ['f'] }, 2), ['f', 'e', 'a']);
  const two = { ids, pinnedIds: ['f', 'b'] };
  assert.deepEqual(featuredIds(two, 0), ['b', 'f', 'a']);
  assert.deepEqual(featuredIds(two, 1), ['b', 'f', 'c']);
  assert.deepEqual(featuredIds(two, 4), ['b', 'f', 'a']);
  const three = { ids, pinnedIds: ['e', 'd', 'c'] };
  for (const week of [0, 1, 2]) assert.deepEqual(featuredIds(three, week), ['c', 'd', 'e']);
});

test('withdrawn pins free their slots and never appear on the homepage', async () => {
  const { initial } = await readSelection(
    db(3, { ids, pinnedIds: ['a', 'c', 'f'] }),
    'groups',
    ids.slice(1)
  );
  assert.deepEqual(initial.pinnedIds, ['c', 'f']);
  assert.deepEqual(featuredIds(initial, 0), ['c', 'f', 'b']);
  assert.deepEqual(featuredIds(initial, 1), ['c', 'f', 'd']);
});

test('news follows the newest public posts until publication and never revives a withdrawn post', async () => {
  const posts = ids.map((id) => ({ id, title: 'Post ' + id }));
  const saved = { ids: ['f', 'd', 'c', 'a'], pinnedIds: ['d', 'c'] };
  assert.deepEqual(await homepageItems(db(0, null), 'news', posts), posts.slice(0, 3));
  assert.deepEqual(await homepageItems(db(0, null), 'news', posts.slice(1)), posts.slice(1, 4));
  const visible = posts.filter((post) => post.id !== 'c');
  assert.deepEqual(await homepageItems(db(1, saved), 'news', visible), [
    posts[3],
    posts[5],
    posts[0]
  ]);
  assert.deepEqual(await homepageItems(db(2, { ids: [], pinnedIds: [] }), 'news', posts), []);
});

test('curation can only narrow the latest public feed; intentional empty selection is not the default', async (t) => {
  const groups = ids.map((id) => ({ id, name: 'current ' + id, type: 'fixture' }));
  assert.deepEqual(await homepageItems(undefined, 'groups', groups), groups.slice(0, 3));
  assert.deepEqual(await homepageItems(db(0, null), 'groups', groups), groups.slice(0, 3));
  assert.deepEqual(await homepageItems(db(1, small), 'groups', groups.slice(1)), [
    groups[2],
    groups[1]
  ]);
  assert.deepEqual(await homepageItems(db(2, { ids: [], pinnedIds: [] }), 'groups', groups), []);
  const log = t.mock.method(console, 'error', () => {});
  assert.deepEqual(await homepageItems(db(3, {}), 'groups', groups), []);
  assert.equal(log.mock.callCount(), 1);
});
