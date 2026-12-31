import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { getGroups, getHomeContent, getServices, getNews } from '../src/lib/server/churchtools.ts';
import {
  getPeopleCheck,
  getEditorPortraits,
  getPreviewPortraits,
  getPublicPortraits,
  portraitKey
} from '../src/lib/server/people.ts';
import { thumbnail } from '../src/lib/server/portraits.ts';

// Entirely synthetic; never recorded API responses or production identifiers.
const NOW = Date.parse('2026-10-26T10:00:00Z');
const TOKEN = 'synthetic-test-only';
const allowlist = [
  { domainType: 'calendar', domainId: 2 },
  { domainType: 'posts-in-group', domainId: 101 }
];
const post = (extra = {}) => ({
  guid: 'synthetic-post-1',
  title: 'Synthetic notice',
  content: 'Plain text',
  group: { domainIdentifier: '101', domainType: 'group' },
  groupVisibility: 'public',
  visibility: 'group_visible',
  isBanned: false,
  publishedDate: '2026-10-25T10:00:00Z',
  expirationDate: null,
  publicationDate: null,
  lastEditedDate: null,
  ...extra
});
const appointment = (base = {}, calculated = {}) => ({
  appointment: {
    base: {
      id: 901,
      title: 'Synthetic service',
      allDay: false,
      isInternal: false,
      calendar: { id: 2, isPublic: true },
      startDate: '2001-01-01T10:00:00Z',
      description: 'NOT_PUBLIC',
      address: { street: 'NOT_PUBLIC' },
      meta: { createdPerson: { id: 'NOT_PUBLIC' } },
      ...base
    },
    calculated: {
      startDate: '2026-10-27T10:00:00Z',
      endDate: '2026-10-27T11:00:00Z',
      ...calculated
    }
  }
});
const json = (value) =>
  new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } });
const rows = (data) => json({ data, meta: { count: data.length } });
function source({ grants = allowlist, posts = [], appointments = [] } = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    const parsed = new URL(url);
    assert.equal(parsed.origin, 'https://akg-kiel.church.tools');
    assert.equal(init.redirect, 'manual');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.cache, 'no-store');
    assert.ok(init.signal instanceof AbortSignal);
    assert.equal(init.signal.aborted, false);
    calls.push({ url: parsed, init });
    if (parsed.pathname === '/api/website/data') {
      assert.equal(init.headers.Authorization, `Login ${TOKEN}`);
      assert.equal(parsed.search, '');
      return rows(grants);
    }
    if (parsed.pathname === '/api/posts') {
      assert.equal(init.headers.Authorization, undefined);
      return rows(posts);
    }
    if (parsed.pathname === '/api/calendars/2/appointments') {
      assert.equal(init.headers.Authorization, undefined); // Public-access proof, not token permissions.
      return rows(appointments);
    }
    assert.fail(`Unexpected endpoint: ${parsed.pathname}`);
  };
  return { fetch, calls };
}
function memoryCache() {
  const entries = new Map();
  return {
    entries,
    async match(request) {
      return entries.get(request.url)?.clone();
    },
    async put(request, response) {
      entries.set(request.url, response.clone());
    },
    async delete(request) {
      return entries.delete(request.url);
    }
  };
}
const options = (extra) => ({ token: TOKEN, now: () => NOW, ...extra });

test('private dev server never falls back to a general ChurchTools credential', () => {
  const { status, stderr, stdout } = spawnSync(process.execPath, ['scripts/dev-churchtools.mjs'], {
    env: {
      ...process.env,
      WEB_AKG_CT_API_TOKEN: '',
      CT_API_TOKEN: TOKEN,
      CHURCHTOOLS_TOKEN: TOKEN
    },
    encoding: 'utf8',
    timeout: 10_000
  });
  assert.equal(status, 1);
  assert.match(stderr, /WEB_AKG_CT_API_TOKEN fehlt/);
  assert.ok(!(stdout + stderr).includes(TOKEN));
});

test('missing token and explicit approval gate do not touch fetch or cache', async () => {
  const fail = () => assert.fail('No I/O permitted');
  const deps = { fetch: fail, cache: { match: fail, put: fail } };
  assert.deepEqual(await getNews(deps), { status: 'unavailable', items: [] });
  assert.deepEqual(await getServices({ ...deps, servicesApproved: true }), {
    status: 'unavailable',
    items: []
  });
  assert.equal((await getGroups({ ...deps, groupsApproved: true })).status, 'unavailable');
  for (const groupsApproved of [undefined, false, 'true']) {
    assert.deepEqual(await getGroups(options({ ...deps, groupsApproved })), {
      status: 'disabled',
      items: []
    });
  }
  for (const servicesApproved of [undefined, false, 'true']) {
    assert.deepEqual(await getServices(options({ ...deps, servicesApproved })), {
      status: 'disabled',
      items: []
    });
  }
});

test('homepage shares grants only within a render and keeps the feeds independent', async () => {
  const grants = [...allowlist];
  const mock = source({ grants, posts: [post()], appointments: [appointment()] });
  const deps = options({ ...mock, servicesApproved: true });
  const first = await getHomeContent(deps);
  assert.equal(first.services.status, 'ready');
  assert.equal(first.news.status, 'ready');
  assert.equal(first.groups.status, 'disabled');
  assert.equal(mock.calls.length, 3, 'One grant request, one public read per feed');

  grants.length = 0;
  const revoked = await getHomeContent(deps);
  assert.equal(revoked.services.status, 'empty');
  assert.equal(revoked.news.status, 'empty');
  assert.equal(mock.calls.length, 4, 'Recheck permissions before any new feed requests');

  grants.push(...allowlist);
  const partial = await getHomeContent({
    ...deps,
    fetch: (url, init) =>
      new URL(url).pathname === '/api/posts'
        ? new Response(null, { status: 503 })
        : mock.fetch(url, init)
  });
  assert.equal(partial.services.status, 'ready');
  assert.equal(partial.news.status, 'unavailable');

  const newsOnly = await getHomeContent(options(mock));
  assert.equal(newsOnly.services.status, 'disabled');
  assert.equal(newsOnly.groups.status, 'disabled');
  assert.equal(newsOnly.news.status, 'ready');
});

test('homepage fails closed without grants but does not block public groups', async () => {
  const groups = groupSource([group()]);
  const deps = options({
    servicesApproved: true,
    groupsApproved: true,
    fetch: (url, init) =>
      new URL(url).pathname === '/api/website/data'
        ? new Response(null, { status: 403 })
        : groups.fetch(url, init)
  });
  const home = await getHomeContent(deps);
  assert.equal(home.services.status, 'unavailable');
  assert.equal(home.news.status, 'unavailable');
  assert.equal(home.groups.status, 'ready');
  const offline = await getHomeContent({ ...deps, token: '' });
  assert.equal(offline.news.status, 'unavailable');
  assert.equal(offline.services.status, 'unavailable');
  assert.equal(offline.groups.status, 'unavailable');
  assert.equal(groups.calls.length, 2);
});

test('successful empty, missing whitelist, transport errors and malformed envelopes differ', async () => {
  assert.equal((await getNews(options(source()))).status, 'empty');
  const noGrants = source({ grants: [] });
  assert.equal((await getNews(options(noGrants))).status, 'empty');
  assert.equal(noGrants.calls.length, 1);
  const noServices = source({ grants: [{ domainType: 'calendar', domainId: 1 }] });
  assert.equal(
    (await getServices(options({ ...noServices, servicesApproved: true }))).status,
    'empty'
  );
  assert.equal(noServices.calls.length, 1);
  for (const fetch of [
    async () => {
      throw new Error('RAW_ERROR_MUST_NOT_ESCAPE');
    },
    async () => new Response('RAW_ERROR_MUST_NOT_ESCAPE', { status: 503 }),
    async () => json({ data: [] }),
    async () => json({ data: [], meta: { count: 1 } }),
    async () => json({ data: {}, meta: { count: 0 } }),
    async () => new Response('{', { headers: { 'Content-Type': 'application/json' } }),
    async () => rows([{ domainType: 'posts-in-group', domainId: '../persons' }])
  ])
    assert.deepEqual(await getNews(options({ fetch })), { status: 'unavailable', items: [] });
});

test('only calendar 2 public calculated occurrences and six fields are mapped', async () => {
  const mock = source({
    appointments: [
      appointment(),
      appointment({}, { startDate: '2026-11-03T10:00:00Z', endDate: '2026-11-03T11:00:00Z' }),
      appointment({ isInternal: true }),
      appointment({ isInternal: undefined }),
      ...[1, 3, 4].map((id) => appointment({ calendar: { id, isPublic: true } })),
      appointment({ calendar: { id: 2, isPublic: false } }),
      appointment({ calendar: { id: 2 } }),
      appointment({ id: '../private' }),
      appointment({ title: '' }),
      appointment({ allDay: 'false' }),
      appointment({}, { endDate: '2026-10-25T10:00:00Z' }),
      appointment({}, { startDate: '2027-10-26T10:00:00Z', endDate: '2027-10-26T11:00:00Z' }),
      appointment({}, { startDate: '2027-02-30T10:00:00Z' }),
      appointment({}, { startDate: '2026-10-27T10:00:00' })
    ]
  });
  const result = await getServices(options({ ...mock, servicesApproved: true }));
  assert.equal(result.status, 'ready');
  assert.equal(result.items.length, 2);
  assert.notEqual(result.items[0].id, result.items[1].id);
  assert.deepEqual(Object.keys(result.items[0]).sort(), [
    'allDay',
    'end',
    'id',
    'kind',
    'start',
    'title'
  ]);
  assert.equal(result.items[0].start, '2026-10-27T10:00:00.000Z');
  assert.equal(JSON.stringify(result).includes('NOT_PUBLIC'), false);
  assert.equal(mock.calls[1].url.searchParams.get('from'), '2026-10-26');
  assert.equal(mock.calls[1].url.searchParams.get('to'), '2027-10-26');
});

test('news use dynamic group grants and exact publication markers, never private metadata', async () => {
  const mock = source({
    posts: [
      post({
        content: '<b>Literal text, never HTML</b>',
        actor: 'NOT_PUBLIC',
        images: ['NOT_PUBLIC']
      }),
      post({ guid: 'synthetic-empty-text', content: null }),
      ...[
        { guid: '../escape' },
        { guid: 'percent%2Fescape' },
        { guid: 'with/slash' },
        { groupVisibility: 'intern' },
        { groupVisibility: undefined },
        { visibility: 'group_intern' },
        { visibility: undefined },
        { isBanned: true },
        { isBanned: undefined },
        { group: { domainIdentifier: '999', domainType: 'group' } },
        { group: { domainIdentifier: '101', domainType: 'person' } },
        { publishedDate: '2026-10-27T10:00:00Z' },
        { publishedDate: null },
        { publicationDate: '2026-10-27T10:00:00Z' },
        { expirationDate: 'invalid' },
        { expirationDate: undefined },
        { expirationDate: '2026-10-26T10:00:00Z' },
        { publishedDate: '2026-02-30T10:00:00Z' },
        { content: {} }
      ].map((extra) => post(extra))
    ]
  });
  const result = await getNews(options(mock));
  assert.equal(result.items.length, 2);
  assert.equal(result.items[0].body, '<b>Literal text, never HTML</b>');
  assert.equal(result.items[1].body, undefined);
  assert.deepEqual(Object.keys(result.items[0]).sort(), ['body', 'id', 'publishedAt', 'title']);
  assert.equal(JSON.stringify(result).includes('NOT_PUBLIC'), false);
  assert.deepEqual(mock.calls[1].url.searchParams.getAll('group_ids[]'), ['101']);
  assert.equal(mock.calls[1].url.searchParams.get('group_visibility'), 'public');
  assert.equal(mock.calls[1].url.searchParams.get('post_visibility'), 'group_visible');
});

test('all content kinds bypass legacy cached publication snapshots', async () => {
  const fail = () => assert.fail('Mutable publication data must bypass Cache API');
  const cache = { match: fail, put: fail, delete: fail };
  assert.equal(
    (
      await getServices(
        options({ ...source({ appointments: [appointment()] }), cache, servicesApproved: true })
      )
    ).status,
    'ready'
  );
  assert.equal(
    (await getServices(options({ ...source(), cache, servicesApproved: true }))).status,
    'empty'
  );
  assert.equal((await getNews(options({ ...source({ posts: [post()] }), cache }))).status, 'ready');
  assert.equal(
    (await getGroups(options({ ...groupSource([group()]), cache, groupsApproved: true }))).status,
    'ready'
  );
  assert.equal((await getNews(options({ ...source({ grants: [] }), cache }))).status, 'empty');
  assert.equal(
    (await getGroups(options({ ...groupSource(), cache, groupsApproved: true }))).status,
    'empty'
  );
});

test('overlapping news refreshes cannot persist or revive a withdrawn approval', async () => {
  const cache = memoryCache();
  const reached = Promise.withResolvers();
  const release = Promise.withResolvers();
  const old = source({ posts: [post()] });
  const fetch = async (url, init) => {
    if (new URL(url).pathname === '/api/posts') {
      reached.resolve();
      await release.promise;
    }
    return old.fetch(url, init);
  };
  const pending = getNews(options({ cache, fetch }));
  await reached.promise;
  const current = options({ ...source({ grants: [] }), cache, now: () => NOW + 1 });
  assert.equal((await getNews(current)).status, 'empty');
  release.resolve();
  await pending;
  assert.deepEqual((await getNews(current)).items, []);
  assert.equal(cache.entries.size, 0, 'Mutable publication snapshots must not be persisted');
});

test('ongoing services survive Berlin midnight and disappear only after ending', async () => {
  const cache = memoryCache();
  const before = Date.parse('2026-10-26T22:55:00Z');
  const after = Date.parse('2026-10-26T23:05:00Z');
  const mock = source({
    appointments: [
      appointment(
        {},
        {
          startDate: '2026-10-26T22:00:00Z',
          endDate: '2026-10-27T01:00:00Z'
        }
      )
    ]
  });
  const deps = options({ ...mock, cache, servicesApproved: true, now: () => before });
  assert.equal((await getServices(deps)).items.length, 1);
  assert.equal((await getServices({ ...deps, now: () => after })).items.length, 1);
  assert.equal(mock.calls.length, 4, 'Both reads must recheck the source');
  assert.equal(
    (await getServices({ ...deps, cache: undefined, now: () => after })).items.length,
    1
  );
  assert.equal(
    (await getServices({ ...deps, now: () => Date.parse('2026-10-27T01:01:00Z') })).status,
    'empty'
  );
});

test('services recheck end times and fail closed on outages without retaining old grants', async () => {
  const cache = memoryCache();
  let now = NOW;
  const mock = source({
    appointments: [
      appointment(),
      appointment(
        { id: 902 },
        {
          startDate: '2026-10-26T09:00:00Z',
          endDate: '2026-10-26T10:10:00Z'
        }
      )
    ]
  });
  const deps = options({ ...mock, cache, servicesApproved: true, now: () => now });
  const initial = await getServices(deps);
  assert.equal(initial.items.length, 2);
  assert.equal(
    JSON.stringify(initial).includes(TOKEN) || JSON.stringify(initial).includes('NOT_PUBLIC'),
    false
  );
  assert.equal(cache.entries.size, 0);
  now += 11 * 60_000;
  assert.equal((await getServices(deps)).items.length, 1);
  assert.equal(mock.calls.length, 4);
  now = NOW + 30 * 60_000;
  const outage = {
    ...deps,
    fetch: async () => {
      throw new Error('Synthetic outage');
    }
  };
  assert.deepEqual(await getServices(outage), { status: 'unavailable', items: [] });
  now = NOW + 6 * 60 * 60_000;
  assert.deepEqual(await getServices(outage), { status: 'unavailable', items: [] });
  now++;
  assert.deepEqual(await getServices(outage), { status: 'unavailable', items: [] });
});

test('news recheck grants on every read and malformed or unauthorized sources fail closed', async () => {
  const cache = memoryCache();
  await getNews(options({ ...source({ posts: [post()] }), cache }));
  const later = () => NOW + 30 * 60_000;
  for (const fetch of [
    async () => json({ unexpected: [] }),
    async () => new Response(null, { status: 403 })
  ]) {
    assert.equal((await getNews(options({ cache, now: later, fetch }))).status, 'unavailable');
    assert.equal(cache.entries.size, 0);
  }
  await getNews(options({ ...source({ posts: [post()] }), cache }));
  assert.equal(
    (await getNews(options({ ...source({ grants: [] }), cache, now: later }))).status,
    'empty'
  );
  const result = await getNews(
    options({ ...source({ grants: [] }), cache, now: () => NOW + 31 * 60_000 })
  );
  assert.equal(result.status, 'empty');
});

test('refreshed grants cannot revive revoked posts when the subsequent feed request fails', async () => {
  const cache = memoryCache();
  const initial = source({
    grants: [
      { domainType: 'posts-in-group', domainId: 101 },
      { domainType: 'posts-in-group', domainId: 102 }
    ],
    posts: [
      post(),
      post({ guid: 'other-group', group: { domainIdentifier: '102', domainType: 'group' } })
    ]
  });
  assert.equal((await getNews(options({ ...initial, cache }))).items.length, 2);
  const reduced = source({ grants: [{ domainType: 'posts-in-group', domainId: 102 }] });
  const fetch = async (url, init) =>
    new URL(url).pathname === '/api/posts'
      ? new Response(null, { status: 503 })
      : reduced.fetch(url, init);
  const later = () => NOW + 30 * 60_000;
  assert.deepEqual(await getNews(options({ fetch, cache, now: later })), {
    status: 'unavailable',
    items: []
  });
  assert.equal(cache.entries.size, 0);
  assert.equal(
    (
      await getNews(
        options({
          cache,
          now: later,
          fetch: async () => {
            throw new Error();
          }
        })
      )
    ).status,
    'unavailable'
  );
});

test('a bounded multi-page news feed is usable without persisting mutable publication snapshots', async () => {
  const cache = memoryCache();
  const mock = source();
  let pages = 0;
  const fetch = async (url, init) => {
    if (new URL(url).pathname !== '/api/posts') return mock.fetch(url, init);
    const offset = pages++ * 100;
    return rows(
      Array.from({ length: offset ? 50 : 100 }, (_, i) =>
        post({
          guid: `post-${9999 - offset - i}`,
          content: 'x'.repeat(8000)
        })
      )
    );
  };
  assert.equal((await getNews(options({ fetch, cache }))).items.length, 150);
  assert.equal(cache.entries.size, 0);
  const outage = async () => {
    throw new Error('Synthetic outage');
  };
  const fresh = await getNews(options({ cache, fetch: outage, now: () => NOW + 60_000 }));
  assert.equal(fresh.status, 'unavailable');
  assert.deepEqual(fresh.items, []);
  assert.equal(
    (await getNews(options({ cache, fetch: outage, now: () => NOW + 31 * 60_000 }))).status,
    'unavailable'
  );
});

test('service end times are rechecked; disabled approval never uses a previous response', async () => {
  const cache = memoryCache();
  const mock = source({
    appointments: [
      appointment({}, { startDate: '2026-10-26T09:00:00Z', endDate: '2026-10-26T10:05:00Z' })
    ]
  });
  const deps = options({ ...mock, cache, servicesApproved: true });
  assert.equal((await getServices(deps)).items.length, 1);
  assert.equal((await getServices({ ...deps, now: () => NOW + 6 * 60_000 })).status, 'empty');
  assert.equal(mock.calls.length, 4);
  assert.equal((await getServices({ ...deps, servicesApproved: false })).status, 'disabled');
});

test('a broken or malformed legacy cache cannot affect live service results', async () => {
  const broken = {
    match: async () => {
      throw new Error();
    },
    put: async () => {
      throw new Error();
    }
  };
  assert.equal(
    (
      await getServices(
        options({
          ...source({ appointments: [appointment()] }),
          cache: broken,
          servicesApproved: true
        })
      )
    ).status,
    'ready'
  );
  const cache = memoryCache();
  await getServices(
    options({ ...source({ appointments: [appointment()] }), cache, servicesApproved: true })
  );
  cache.entries.set(
    'https://akg-kiel.church.tools/__web-akg-cache/v1/services',
    json({ updatedAt: '2099-01-01T00:00:00Z', items: [{ id: '../escape' }] })
  );
  assert.equal(
    (await getServices(options({ ...source(), cache, servicesApproved: true }))).status,
    'empty'
  );
});

test('cursor pagination is bounded and uses only fixed-origin endpoints, never supplied URLs', async () => {
  const mock = source();
  let pages = 0;
  const fetch = async (url, init) => {
    if (new URL(url).pathname !== '/api/posts') return mock.fetch(url, init);
    pages++;
    assert.equal(init.headers.Authorization, undefined);
    const query = new URL(url).searchParams;
    assert.equal(query.get('page'), null);
    if (pages === 1)
      return rows(Array.from({ length: 100 }, (_, i) => post({ guid: `post-${String(999 - i)}` })));
    assert.equal(query.get('before'), '2026-10-25T10:00:00.000Z');
    assert.equal(query.get('last_post_identifier'), 'post-900');
    return rows([post({ guid: 'post-899' })]);
  };
  assert.equal((await getNews(options({ fetch }))).items.length, 101);
  assert.equal(pages, 2);
  const repeated = source({
    posts: Array.from({ length: 100 }, (_, i) => post({ guid: `post-${999 - i}` }))
  });
  assert.equal((await getNews(options(repeated))).status, 'unavailable');
  assert.equal(repeated.calls.length, 3);
  pages = 0;
  const endless = async (url, init) => {
    if (new URL(url).pathname !== '/api/posts') return mock.fetch(url, init);
    const offset = pages++ * 100;
    return rows(
      Array.from({ length: 100 }, (_, i) => post({ guid: `post-${String(9999 - offset - i)}` }))
    );
  };
  assert.equal((await getNews(options({ fetch: endless }))).status, 'unavailable');
  assert.equal(pages, 10);
});

test('3xx cross-origin and HTTPS downgrade destinations are never followed', async () => {
  for (const location of ['https://other.invalid/api', 'http://akg-kiel.church.tools/api']) {
    for (const status of [301, 302, 303, 307, 308]) {
      let calls = 0;
      const fetch = async (url, init) => {
        calls++;
        assert.equal(url, 'https://akg-kiel.church.tools/api/website/data');
        assert.equal(init.redirect, 'manual');
        assert.equal(init.headers.Authorization, `Login ${TOKEN}`);
        return new Response(null, { status, headers: { Location: location } });
      };
      assert.deepEqual(await getNews(options({ fetch })), { status: 'unavailable', items: [] });
      assert.equal(calls, 1);
    }
  }
});

const group = (id = 1, info = {}, settings = {}) => ({
  id,
  guid: `synthetic-group-${id}`,
  name: `Synthetic group ${id}`,
  information: { groupTypeId: 5, groupStatusId: 1, note: 'A public description', ...info },
  settings: { visibility: 'public', isHidden: false, ...settings },
  roles: ['NOT_PUBLIC'],
  modifiedPerson: { id: 'NOT_PUBLIC' }
});

function groupSource(groups = [], alter = (value) => value) {
  const calls = [];
  return {
    calls,
    fetch: async (url, init) => {
      const parsed = new URL(url);
      calls.push(parsed);
      assert.equal(parsed.origin, 'https://akg-kiel.church.tools');
      assert.equal(init.redirect, 'manual');
      assert.equal(init.credentials, 'omit');
      assert.equal(init.cache, 'no-store');
      if (parsed.pathname === '/api/group/grouptypes') {
        assert.equal(init.headers.Authorization, `Login ${TOKEN}`);
        return rows([1, 2, 3, 5].map((id) => ({ id, name: `Type ${id}` })));
      }
      assert.equal(parsed.pathname, '/api/groups');
      assert.equal(init.headers.Authorization, undefined);
      assert.equal(parsed.searchParams.get('visibility'), 'public');
      assert.equal(parsed.searchParams.get('limit'), '100');
      const page = Number(parsed.searchParams.get('page'));
      const data = groups.slice((page - 1) * 100, page * 100);
      return json(
        alter(
          {
            data,
            meta: {
              count: data.length,
              pagination: {
                current: page,
                limit: 100,
                total: groups.length,
                lastPage: Math.max(1, Math.ceil(groups.length / 100))
              }
            }
          },
          page
        )
      );
    }
  };
}

// Only the three fixed CT group references are real. No member data is recorded.
function peopleSource({
  revoked = false,
  staff = [7001, 7002],
  change = () => {},
  councilRoles = [991, 991, 991],
  marked = [7001, 7003]
} = {}) {
  const allowed = [...new Set(councilRoles)].filter((role) => role !== 17);
  const directory = groupSource([group(901), group(902), group(903, {}, { isHidden: true })]);
  const grants = [
    ...staff.map((domainId) => ({ domainType: 'staff', domainId })),
    ...allowed.map((additionalId) => ({ domainId: 23, domainType: 'person', additionalId })),
    ...[115, 901, 903].map((domainId) => ({
      domainType: 'person',
      domainId,
      additionalId: 991
    }))
  ];
  const membershipCalls = [];
  const fetch = async (input, init) => {
    const { pathname, searchParams, search } = new URL(input);
    if (pathname === '/api/groups' || pathname === '/api/group/grouptypes')
      return directory.fetch(input, init);
    assert.equal(init.headers.Authorization, 'Login ' + TOKEN);
    assert.equal(init.redirect, 'manual');
    assert.equal(init.cache, 'no-store');
    if (pathname === '/api/website/data') {
      assert.equal(search, '');
      return rows(revoked ? [] : grants);
    }
    if (pathname === '/api/group/roles')
      return rows(
        [...new Set([991, ...councilRoles])].map((id) => ({
          id,
          name: id === 17 ? 'Co-Leitungsmitglied' : 'Synthetic role'
        }))
      );
    const id = pathname.match(/^\/api\/groups\/(23|115|564)\/members$/)?.[1];
    assert.ok(id);
    membershipCalls.push(id);
    assert.deepEqual(searchParams.getAll('group_member_statuses[]'), ['active']);
    const requested = searchParams.getAll('role_ids[]');
    if (id === '23')
      assert.deepEqual(
        requested.filter((role) => role !== '17'),
        allowed.map(String)
      );
    else assert.deepEqual(requested, id === '564' ? [] : ['991']);
    const ids =
      id === '23'
        ? councilRoles.flatMap((role, i) => (requested.includes(String(role)) ? [7001 + i] : []))
        : id === '115'
          ? [7002]
          : marked;
    const data = ids.map((personId) => ({
      personId,
      group: { domainType: 'group', domainIdentifier: id },
      groupTypeRoleId: id === '23' ? councilRoles[personId - 7001] : 991,
      groupMemberStatus: 'active',
      person: {
        title: 'NOT_PUBLIC',
        domainType: 'person',
        domainIdentifier: String(personId),
        domainAttributes: {
          firstName: 'Synthetic',
          lastName: 'Example',
          isArchived: false,
          dateOfDeath: null
        }
      }
    }));
    const pagination = { current: 1, total: data.length, lastPage: 1, limit: 100 };
    if (id === '23') change(data[0], pagination);
    return json({ data, meta: { count: data.length, pagination } });
  };
  return { fetch, membershipCalls };
}

test('people check returns only aggregate intersections and the roles of visible offers', async () => {
  const source = peopleSource();
  const result = await getPeopleCheck(options({ ...source, groupsApproved: true }));
  assert.deepEqual(result, {
    council: {
      total: 3,
      individual: 2,
      marked: 2,
      both: 1,
      roles: [{ name: 'Synthetic role', count: 3 }]
    },
    employees: {
      total: 1,
      individual: 1,
      marked: 0,
      both: 0,
      roles: [{ name: 'Synthetic role', count: 1 }]
    },
    offers: [
      { name: 'Synthetic group 901', roles: ['Synthetic role'] },
      { name: 'Synthetic group 902', roles: [] }
    ]
  });
  assert.deepEqual(source.membershipCalls.sort(), ['115', '23', '564']);
  const revoked = peopleSource({ revoked: true });
  const next = await getPeopleCheck(options({ ...revoked, groupsApproved: true }));
  assert.equal(next.council.total, 0);
  assert.deepEqual(next.offers[0].roles, []);
  assert.deepEqual(revoked.membershipCalls, []);
});

const photoUrl = 'https://akg-kiel.church.tools/images/901/' + 'a'.repeat(64);

test('public portraits never read ChurchTools on an unapproved origin, even with preview parameters', async () => {
  const page = new URL('https://preview.example/gemeinde/menschen?ziel=menschen&preview=true');
  const source = options({ groupsApproved: true, fetch: () => assert.fail('Unexpected request') });
  assert.equal(await getPublicPortraits(page, source), null);
  assert.equal(
    await getPublicPortraits(page, { ...source, approvedPortraitsOrigin: 'https://other.example' }),
    null
  );
  const insecure = new URL('http://preview.example/gemeinde/menschen');
  assert.equal(
    await getPublicPortraits(insecure, { ...source, approvedPortraitsOrigin: insecure.origin }),
    null
  );
});

test('contact checks office membership and consent without loading the council or unrelated pictures', async () => {
  const page = new URL('https://approved.workers.dev/kontakt');
  const key = portraitKey('115', '7002');
  const read = async (marked, selected) => {
    const source = peopleSource({ marked });
    const data = await getPublicPortraits(
      page,
      options({
        ...source,
        approvedPortraitsOrigin: page.origin,
        groupsApproved: true,
        previewPortraitGroup: '564',
        officeKeys: new Set(selected)
      })
    );
    assert.deepEqual(source.membershipCalls.sort(), ['115', '564']);
    assert.deepEqual(data.council, []);
    return data.employees.map((person) => person.key);
  };
  assert.deepEqual(await read([7002], [key]), [key]);
  assert.deepEqual(await read([7002], [portraitKey('23', '7002')]), []);
  assert.deepEqual(await read([7003], [key]), []);
});

test('public portraits require current staff, role and consent together, even after a successful read', async () => {
  const page = new URL('https://preview.example/gemeinde/menschen');
  const read = (source) =>
    getPublicPortraits(
      page,
      options({
        ...source,
        groupsApproved: true,
        approvedPortraitsOrigin: page.origin
      })
    );
  // 7001 has all grants. Neither 7002 (staff only) nor 7003 (consent only) can appear.
  let downloads = 0;
  const source = (staff) => {
    const data = peopleSource({
      staff,
      change: (m) => {
        m.person.domainAttributes.lastName = 'Granted';
        m.person.imageUrl = photoUrl;
      }
    });
    return {
      fetch(input, init) {
        if (input !== photoUrl) return data.fetch(input, init);
        downloads++;
        return new Response(Uint8Array.of(255, 216, 255, 224), {
          headers: { 'Content-Type': 'image/jpeg' }
        });
      }
    };
  };
  assert.deepEqual(await read(source([7001, 7002])), {
    council: [
      {
        key: portraitKey('23', '7001'),
        name: 'Synthetic Granted',
        task: '',
        photo: 'data:image/jpeg;base64,/9j/4A=='
      }
    ],
    employees: []
  });
  const empty = { council: [], employees: [] };
  assert.deepEqual(await read(source([7002])), empty);
  assert.equal(downloads, 1, 'No image request after staff revocation');
  assert.deepEqual(await read(peopleSource({ revoked: true })), empty);
  await assert.rejects(read({ fetch: async () => new Response(null, { status: 503 }) }));
});

const branch = new URL('https://review.example.workers.dev/gemeinde/menschen');
const branchOptions = {
  groupsApproved: true,
  approvedPortraitsOrigin: branch.origin,
  previewPortraitGroup: '564'
};

test('the public branch uses current membership in 564, never a frozen name, image or exception', async () => {
  let downloads = 0;
  async function read({
    lastByte = 224,
    lastName = 'Example',
    marked = [7001],
    revoked = false
  } = {}) {
    const source = peopleSource({
      staff: [7002],
      marked,
      revoked,
      change: (m) => {
        m.person.imageUrl = photoUrl;
        m.person.domainAttributes.lastName = lastName;
      }
    });
    return getPublicPortraits(
      branch,
      options({
        ...branchOptions,
        fetch: (input, init) => {
          if (input !== photoUrl) return source.fetch(input, init);
          downloads++;
          return new Response(Uint8Array.of(255, 216, 255, lastByte), {
            headers: { 'Content-Type': 'image/jpeg' }
          });
        }
      })
    );
  }
  const first = await read();
  assert.equal(first.council.length, 1);
  assert.equal(first.council[0].photo, 'data:image/jpeg;base64,/9j/4A==');
  assert.equal(first.employees.length, 0);
  assert.equal(first.withheld.council.size, 2);
  assert.equal(first.withheld.employees.size, 1);
  assert.equal(first.unlisted, undefined);
  const incomplete = await read({ lastName: ' ' });
  assert.equal(incomplete.withheld.council.size, 3);
  assert.equal(incomplete.council.length, 0);
  const updated = await read({ lastByte: 219, lastName: 'Changed' });
  assert.equal(updated.council[0].name, 'Synthetic Changed');
  assert.equal(updated.council[0].key, first.council[0].key);
  assert.notEqual(updated.council[0].photo, first.council[0].photo);
  assert.ok(updated.council[0].photo);
  assert.equal((await read({ lastByte: 225 })).council[0].photo, null, 'Reject unsafe JPEG APP1');
  const removed = await read({ marked: [] });
  assert.equal(removed.council.length, 0);
  assert.equal(removed.employees.length, 0);
  assert.equal(downloads, 3, 'No image request after withdrawal');
  const joined = await read({ marked: [7002] });
  assert.equal(joined.council.length, 1);
  assert.equal(joined.employees.length, 1);
  assert.notEqual(joined.council[0].key, joined.employees[0].key);
  assert.equal((await read({ revoked: true })).council.length, 0);
  assert.equal(downloads, 3);
});

test('only the configured editor can identify unmarked assignments, without photos or identifiers', async () => {
  const editor = new URL('/admin/portraits', branch);
  const source = peopleSource({
    marked: [7002, 7003],
    change: (m) => {
      m.person.domainAttributes.lastName = 'Pending';
      m.person.imageUrl = 'https://akg-kiel.church.tools/private.jpg';
    }
  });
  const config = options({ ...source, ...branchOptions });
  assert.equal(await getEditorPortraits(editor, { ...config, previewPortraitGroup: '344' }), null);
  assert.equal(await getEditorPortraits(new URL('https://other.workers.dev'), config), null);
  assert.equal(source.membershipCalls.length, 0);
  const current = await getEditorPortraits(editor, config);
  assert.deepEqual(current.unlisted, {
    employees: { missingConsent: [], incomplete: 0 },
    council: { missingConsent: ['Synthetic Pending'], incomplete: 0 }
  });
  const published = await getPublicPortraits(branch, config);
  assert.doesNotMatch(JSON.stringify(published), /Pending/);
  assert.deepEqual(current.council, published.council);
  assert.ok(current.withheld.council.has(portraitKey('23', '7001')));
  for (const change of [
    (m) => {
      m.person.domainAttributes.lastName = ' ';
    },
    (m) => {
      m.person.domainAttributes.isArchived = true;
    },
    (m) => {
      m.person.domainAttributes.dateOfDeath = '2020-03-01';
    },
    (m) => {
      m.person.domainIdentifier = '999';
    }
  ]) {
    const invalid = await getEditorPortraits(
      editor,
      options({
        ...peopleSource({ marked: [7002, 7003], change }),
        ...branchOptions
      })
    );
    assert.deepEqual(invalid.unlisted.council, { missingConsent: [], incomplete: 1 });
  }
});

test('preview group approval is explicit and cannot remove the parish staff requirement', async () => {
  for (const previewPortraitGroup of [undefined, '344', 'true']) {
    assert.equal(
      await getPublicPortraits(
        branch,
        options({
          ...branchOptions,
          previewPortraitGroup,
          previewPortraitGrants: '{"withoutMarker":[]}',
          fetch: () => assert.fail('Unexpected request')
        })
      ),
      null
    );
  }
  const parish = new URL('https://parish.example/gemeinde/menschen');
  assert.deepEqual(
    await getPublicPortraits(
      parish,
      options({
        ...branchOptions,
        approvedPortraitsOrigin: parish.origin,
        ...peopleSource({ staff: [] })
      })
    ),
    { council: [], employees: [] }
  );
});

test('the preview deputy role is specific to the KGR and never bypasses group 564', async () => {
  const councilRoles = [25, 21, 17, 13, 21];
  const marked = [7001, 7002, 7003, 7004, 7005];
  const source = options({
    ...branchOptions,
    ...peopleSource({ councilRoles, marked, staff: [] })
  });
  const all = await getPublicPortraits(branch, source);
  assert.deepEqual(
    all.council.map((p) => p.task),
    ['Vorsitz', 'Stellvertretender Vorsitz', '', 'Ständiger Beisitz', 'Ständiger Beisitz']
  );
  assert.equal((await getPeopleCheck(source)).council.marked, 5);
  const removed = await getPublicPortraits(
    branch,
    options({
      ...branchOptions,
      ...peopleSource({ councilRoles, marked: [7001, 7004] })
    })
  );
  assert.deepEqual(
    removed.council.map((p) => p.task),
    ['Vorsitz', '']
  );
  assert.equal(
    (
      await getPublicPortraits(
        branch,
        options({
          ...branchOptions,
          ...peopleSource({ councilRoles, marked, revoked: true })
        })
      )
    ).council.length,
    0
  );
});

test('internal portraits require a fresh allowed role, active marker and matching name, not staff', async () => {
  const selected = (id) => ({
    key: portraitKey('23', id),
    name: 'Synthetic Example',
    photo: null,
    task: ''
  });
  const get = (source) => getPreviewPortraits(options({ ...source, groupsApproved: true }));
  // 7001 and 7003 have a marker, but only 7001 also has staff. 7002 has only staff.
  assert.deepEqual(await get(peopleSource()), {
    council: [selected('7001'), selected('7003')],
    employees: []
  });
  assert.deepEqual(await get(peopleSource({ revoked: true })), { council: [], employees: [] });
  await assert.rejects(getPreviewPortraits(options(peopleSource())));
  await assert.rejects(
    get(
      peopleSource({
        change: (m) => {
          m.groupTypeRoleId = 987;
        }
      })
    )
  );
  for (const change of [
    (m) => {
      m.person.domainIdentifier = '7002';
    },
    (m) => {
      m.person.domainType = 'group';
    },
    (m) => {
      m.person.domainAttributes.isArchived = true;
    },
    (m) => {
      m.person.domainAttributes.dateOfDeath = '2020-01-01';
    },
    (m) => {
      m.person.domainAttributes.lastName = ' ';
    },
    (m) => {
      m.person.domainAttributes.firstName = 'private@example.invalid';
    },
    (m) => {
      m.person = null;
    }
  ]) {
    assert.deepEqual(await get(peopleSource({ change })), {
      council: [selected('7003')],
      employees: []
    });
  }
});

test('preview downloads only ChurchTools thumbnails, without credentials or redirects', async () => {
  const signal = AbortSignal.timeout(2000);
  let calls = 0;
  let response;
  const source = {
    fetch(input, init) {
      calls++;
      assert.equal(input, photoUrl);
      assert.equal(init.redirect, 'manual');
      assert.equal(init.cache, 'no-store');
      assert.equal(init.credentials, 'omit');
      assert.equal(init.headers, undefined);
      return response;
    }
  };
  for (const url of [
    photoUrl + '?private',
    photoUrl.replace('https:', 'http:'),
    photoUrl.replace('akg-kiel.', 'other.'),
    photoUrl.replace('/images/', '/api/'),
    null
  ]) {
    assert.equal(await thumbnail(url, source, signal), null);
  }
  assert.equal(calls, 0);
  const headers = { 'Content-Type': 'image/jpeg' };
  const bytes = Uint8Array.of(255, 216, 255, 224);
  response = new Response(bytes, { headers });
  assert.equal(await thumbnail(photoUrl, source, signal), 'data:image/jpeg;base64,/9j/4A==');
  for (const invalid of [
    Response.redirect('https://other.invalid'),
    new Response('<svg/>', { headers }),
    new Response(bytes, { headers: { 'Content-Type': 'text/html' } }),
    new Response(Uint8Array.of(255, 216, 255, 225), { headers }),
    new Response(new Uint8Array(100_000), { headers })
  ]) {
    response = invalid;
    assert.equal(await thumbnail(photoUrl, source, signal), null);
  }
  assert.equal(calls, 6);
});

test('people check never counts unverified, incomplete or out-of-scope memberships', async () => {
  let calls = 0;
  for (const flags of [{ groupsApproved: false }, { token: '', groupsApproved: true }]) {
    await assert.rejects(
      getPeopleCheck(
        options({
          ...flags,
          fetch: () => {
            calls++;
          }
        })
      )
    );
  }
  assert.equal(calls, 0);
  for (const change of [
    (m) => {
      m.groupMemberStatus = 'requested';
    },
    (m) => {
      m.group.domainIdentifier = '115';
    },
    (m) => {
      m.groupTypeRoleId = 990;
    },
    (m) => {
      m.personId = null;
    },
    (_, page) => {
      page.total++;
    }
  ]) {
    await assert.rejects(
      getPeopleCheck(options({ ...peopleSource({ change }), groupsApproved: true }))
    );
  }
});

test('group pagination, public visibility, active status, types and field allowlist', async () => {
  const mock = groupSource([
    ...Array.from({ length: 101 }, (_, i) => group(i + 1)),
    group(102, { groupTypeId: 4 }),
    group(103, { groupTypeId: 9 }),
    group(104, { groupStatusId: 2 }),
    group(105, {}, { visibility: 'intern' }),
    group(106, {}, { isHidden: true }),
    group(107, {}, { isHidden: undefined }),
    group(108, { endDate: '2026-10-25' }),
    group(109, { endDate: '2026-02-30' }),
    group(110, { groupStatusId: undefined }),
    ...[1, 2, 3].map((groupTypeId) => group(111 + groupTypeId, { groupTypeId })),
    group(111, {
      meetingTime: '10 Uhr',
      weekday: 0,
      groupHomepageUrl: 'https://example.org/offer',
      endDate: '2026-10-27',
      note: '<script>literal, never HTML</script>'
    })
  ]);
  const result = await getGroups(options({ ...mock, groupsApproved: true }));
  assert.equal(result.status, 'ready');
  assert.equal(result.items.length, 105);
  assert.deepEqual([...new Set(result.items.map((item) => item.type))].sort(), [
    'Type 1',
    'Type 2',
    'Type 3',
    'Type 5'
  ]);
  assert.equal(mock.calls.length, 3);
  assert.equal(JSON.stringify(result).includes('NOT_PUBLIC'), false);
  const item = result.items.find((item) => item.id === 'synthetic-group-111');
  assert.deepEqual(Object.keys(item).sort(), [
    'contactUrl',
    'description',
    'endDate',
    'id',
    'meetingTime',
    'name',
    'type',
    'weekday'
  ]);
  assert.equal(item.weekday, 0);
  assert.equal(item.description, '<script>literal, never HTML</script>');
  for (const url of [
    'javascript:alert(1)',
    'http://example.org',
    'https://user:secret@example.org'
  ]) {
    const invalid = await getGroups(
      options({
        ...groupSource([group(1, { groupHomepageUrl: url, weekday: 7 })]),
        groupsApproved: true
      })
    );
    assert.equal(invalid.items[0].contactUrl, undefined);
    assert.equal(invalid.items[0].weekday, undefined);
  }
});

test('group pagination rejects partial, duplicate, changed and oversized sources; empty is explicit', async () => {
  assert.equal(
    (await getGroups(options({ ...groupSource(), groupsApproved: true }))).status,
    'empty'
  );
  const groups = Array.from({ length: 101 }, (_, i) => group(i + 1));
  for (const alter of [
    (value) => {
      delete value.meta.pagination;
      return value;
    },
    (value) => {
      value.meta.pagination.total = 1001;
      return value;
    },
    (value) => {
      value.meta.pagination.current = 9;
      return value;
    },
    (value) => {
      value.data.pop();
      value.meta.count--;
      return value;
    },
    (value, page) => {
      if (page === 2) value.data[0] = group(1);
      return value;
    },
    (value, page) => {
      if (page === 2) value.meta.pagination.total++;
      return value;
    },
    (value) => {
      value.data[0].guid = value.data[1]?.guid;
      return value;
    }
  ]) {
    const result = await getGroups(
      options({
        ...groupSource(
          groups.map((item) => structuredClone(item)),
          alter
        ),
        groupsApproved: true
      })
    );
    assert.deepEqual(result, { status: 'unavailable', items: [] });
  }
});

test('overlapping group refreshes cannot cache a withdrawn group', async () => {
  const cache = memoryCache();
  const reached = Promise.withResolvers();
  const release = Promise.withResolvers();
  const old = groupSource([group()]);
  const fetch = async (url, init) => {
    if (new URL(url).pathname === '/api/groups') {
      reached.resolve();
      await release.promise;
    }
    return old.fetch(url, init);
  };
  const pending = getGroups(options({ fetch, cache, groupsApproved: true }));
  await reached.promise;
  const current = options({ ...groupSource(), cache, groupsApproved: true, now: () => NOW + 1 });
  assert.equal((await getGroups(current)).status, 'empty');
  release.resolve();
  await pending;
  assert.deepEqual((await getGroups(current)).items, []);
  assert.equal(cache.entries.size, 0);
});

test('groups recheck live visibility and end dates, respect approval revocation and fail closed', async () => {
  const cache = memoryCache();
  const now = Date.parse('2026-10-26T22:55:00Z');
  const deps = options({
    ...groupSource([group(1, { endDate: '2026-10-26' })]),
    cache,
    groupsApproved: true,
    now: () => now
  });
  assert.equal((await getGroups(deps)).status, 'ready');
  assert.equal(cache.entries.size, 0);
  assert.equal((await getGroups({ ...deps, groupsApproved: false })).status, 'disabled');
  assert.equal((await getGroups({ ...deps, now: () => now + 10 * 60_000 })).status, 'empty');
  const bad = groupSource([], (value) => {
    delete value.meta.pagination;
    return value;
  });
  assert.equal(
    (await getGroups({ ...deps, fetch: bad.fetch, now: () => now + 31 * 60_000 })).status,
    'unavailable'
  );
  assert.equal(cache.entries.size, 0);
});

test('a failed later group page cannot restore previously public groups from cache', async () => {
  const cache = memoryCache();
  const deps = options({ ...groupSource([group()]), groupsApproved: true, cache });
  assert.equal((await getGroups(deps)).status, 'ready');
  const mock = groupSource(Array.from({ length: 101 }, (_, i) => group(i + 2)));
  const fetch = (url, init) =>
    new URL(url).searchParams.get('page') === '2'
      ? Promise.resolve(new Response(null, { status: 503 }))
      : mock.fetch(url, init);
  assert.equal(
    (await getGroups({ ...deps, fetch, now: () => NOW + 31 * 60_000 })).status,
    'unavailable'
  );
  assert.equal(cache.entries.size, 0);
});

test('a failed group-type refresh also purges stale groups', async () => {
  const cache = memoryCache();
  const deps = options({ ...groupSource([group()]), groupsApproved: true, cache });
  assert.equal((await getGroups(deps)).status, 'ready');
  assert.equal(
    (
      await getGroups({
        ...deps,
        now: () => NOW + 31 * 60_000,
        fetch: async () => new Response(null, { status: 503 })
      })
    ).status,
    'unavailable'
  );
  assert.equal(cache.entries.size, 0);
});

test('the native abort signal bounds a hanging source request', { timeout: 12_000 }, async () => {
  const keepAlive = setTimeout(() => {}, 11_000);
  try {
    const fetch = async (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    assert.deepEqual(await getNews(options({ fetch })), { status: 'unavailable', items: [] });
  } finally {
    clearTimeout(keepAlive);
  }
});

test('response size, count and media type are bounded before any publication', async () => {
  for (const fetch of [
    async () =>
      new Response('x', {
        headers: { 'Content-Type': 'application/json', 'Content-Length': String(1024 * 1024 + 1) }
      }),
    async () =>
      new Response('x'.repeat(1024 * 1024 + 1), {
        headers: { 'Content-Type': 'application/json' }
      }),
    async () =>
      new Response('<html>not a feed</html>', { headers: { 'Content-Type': 'text/html' } }),
    async () =>
      new Response(new Uint8Array([0xff]), { headers: { 'Content-Type': 'application/json' } }),
    async () => rows(Array.from({ length: 1001 }, () => allowlist[0]))
  ])
    assert.equal((await getNews(options({ fetch }))).status, 'unavailable');
});
