import assert from 'node:assert/strict';
import test from 'node:test';
import { featuredIds, groupWeek } from '../src/lib/featured.ts';
import { homepageGroups, parseSelection } from '../src/lib/server/editorial.ts';

const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
const weekly = { mode: 'weekly', ids, pinnedId: null };
const manual = { mode: 'manual', ids: ['c', 'a', 'b'], pinnedId: null };

test('only ordered IDs, mode and an optional pin inside the weekly pool may be saved', () => {
  for (const valid of [manual, weekly, { ...manual, ids: [] }, { ...weekly, pinnedId: 'b' }]) {
    assert.deepEqual(parseSelection({ ...valid, description: 'discard' }), valid);
  }
  for (const bad of [
    null,
    {},
    { ...manual, ids },
    { ...manual, pinnedId: 'a' },
    { ...weekly, mode: 'other' },
    { ...weekly, pinnedId: 'unknown' },
    ...[['a', 'a'], [1], [''], ['../x'], Array.from({ length: 101 }, (_, i) => String(i))].map(
      (ids) => ({ ...weekly, ids })
    )
  ]) {
    assert.equal(parseSelection(bad), null);
  }
});

test('Berlin Mondays start a new rotation even across the DST boundary', () => {
  for (const [before, after] of [
    ['2026-03-29T21:59:59Z', '2026-03-29T22:00:00Z'],
    ['2026-10-25T22:59:59Z', '2026-10-25T23:00:00Z']
  ])
    assert.equal(groupWeek(new Date(after)), groupWeek(new Date(before)) + 1);
  assert.deepEqual(featuredIds(weekly, ids, 0), ['a', 'b', 'c']);
  assert.deepEqual(featuredIds(weekly, ids, 1), ['d', 'e', 'f']);
  const pinned = { ...weekly, pinnedId: 'f' };
  assert.deepEqual(featuredIds(pinned, ids, 2), ['f', 'e', 'a']);
  assert.deepEqual(featuredIds(pinned, ['b', 'c'], 2), ['b', 'c']);
  assert.deepEqual(featuredIds(pinned, ['f'], 2), ['f']);
  assert.deepEqual(featuredIds(pinned, [], 2), []);
});

test('curation can only narrow the latest public feed; intentional empty selection is not the default', async (t) => {
  const groups = ids.map((id) => ({ id, name: 'current ' + id, type: 'fixture' }));
  const db = (version, selection) => ({
    prepare: () => ({ first: async () => ({ version, selection: JSON.stringify(selection) }) })
  });
  assert.deepEqual(await homepageGroups(undefined, groups), groups.slice(0, 3));
  assert.deepEqual(await homepageGroups(db(0, null), groups), groups.slice(0, 3));
  assert.deepEqual(await homepageGroups(db(1, manual), groups.slice(1)), [groups[2], groups[1]]);
  assert.deepEqual(await homepageGroups(db(2, { ...manual, ids: [] }), groups), []);
  const log = t.mock.method(console, 'error', () => {});
  assert.deepEqual(await homepageGroups(db(3, {}), groups), []);
  assert.equal(log.mock.callCount(), 1);
});
