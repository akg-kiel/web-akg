import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { createHash, randomBytes } from 'node:crypto';
import { checkAdmin } from './check-admin.mjs';

// Private, disposable copy: no fixture route, secret or approval override enters the real app.
const root = process.cwd();
const fixture = await mkdtemp(join(tmpdir(), 'web-akg-offer-test-'));
const origin = 'http://127.0.0.1:8788';
let server;
const password = randomBytes(24).toString('base64url');
const run = async (args, cwd = fixture, env = process.env) => {
  const child = spawn(process.execPath, args, { cwd, env, stdio: 'inherit' });
  const [code] = await once(child, 'exit');
  assert.equal(code, 0, `Fixture command failed: ${args.join(' ')}`);
};
try {
  const port = net.createServer();
  port.listen(8788, '127.0.0.1');
  await once(port, 'listening');
  await new Promise((resolve, reject) =>
    port.close((error) => (error ? reject(error) : resolve()))
  );
  for (const path of [
    'src',
    'public',
    'astro.config.mjs',
    'postcss.config.mjs',
    'wrangler.jsonc',
    'package.json',
    'tsconfig.json'
  ])
    await cp(join(root, path), join(fixture, path), { recursive: true });
  await symlink(join(root, 'node_modules'), join(fixture, 'node_modules'), 'dir');
  const configPath = join(fixture, 'wrangler.jsonc');
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  config.name = 'web-akg-local-fixtures';
  config.preview_urls = false;
  config.d1_databases = [
    { binding: 'EDITORIAL', database_name: 'admin-fixture', database_id: crypto.randomUUID() }
  ];
  Object.assign(config.vars, {
    PREVIEW_ADMIN_ORIGIN: origin,
    PREVIEW_PORTRAITS: 'true',
    PREVIEW_ADMIN_SHA256: createHash('sha256').update(password).digest('hex')
  });
  await writeFile(configPath, JSON.stringify(config));
  for (const migration of [
    '0001_editorial.sql',
    '0002_homepage_news.sql',
    '0003_portrait_layout.sql'
  ]) {
    await run([
      'node_modules/wrangler/bin/wrangler.js',
      'd1',
      'execute',
      'EDITORIAL',
      '--local',
      '--file',
      join(root, 'migrations', migration)
    ]);
  }
  await writeFile(
    join(fixture, 'src/lib/content.ts'),
    `
    // Exercise multiple categories, calendar months and the archive beyond the homepage limits.
    const items = [
      { id: 'synthetic-alpha', name: 'Synthetic Alpha\\nChor', type: 'Synthetic category', weekday: 3, meetingTime: '15:30', description: 'quasaronly description search' },
      { id: 'synthetic-beta', name: 'Synthetic Beta', type: 'Synthetic category', description: 'nebulaonly description search' },
      { id: 'synthetic-gamma', name: 'Synthetic Gamma', type: 'Hauskreis/Kleingruppe' },
      { id: 'synthetic-delta', name: 'Synthetic Delta', type: 'Synthetic category' }
    ];
    export async function loadHomeContent() {
      return { services: await loadServices(), news: await loadNews(), groups: await loadGroups() };
    }
    export async function loadGroups() { return { status: 'ready' as const, items }; }
    export async function loadPublicPortraits() {
      const photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWMQK88BAAGgAPoRQ8HiAAAAAElFTkSuQmCC';
      return {
        council: [{key:'a'.repeat(64), name: 'Synthetic Alpha', photo, task:'Vorsitz'}],
        employees: [{key:'c'.repeat(64), name: 'Synthetic Gamma', photo, task:''}]
      };
    }
    export async function loadPreviewPortraits() {
      const portrait = (key, name, task='') => ({ key:key.repeat(64), name: 'Synthetic ' + name, photo: null, task });
      return {
        council: [portrait('a','Alpha','Vorsitz'), portrait('b','Beta')],
        employees: [portrait('c','Gamma'), portrait('d','Verylonghyphenatedname-X')],
        withheld: {employees:new Set(['e'.repeat(64)]), council:new Set(['f'.repeat(64)])}
      };
    }
    export async function loadEditorPortraits() {
      return {
        ...await loadPreviewPortraits(),
        unlisted: {employees:{missingConsent:['Synthetic Pending'], incomplete:0}, council:{missingConsent:[], incomplete:1}}
      };
    }
    export async function loadPeopleCheck() {
      return {
        council: { total: 3, individual: 0, marked: 2, both: 0, roles: [{ name: 'Teammitglied', count: 3 }] },
        employees: { total: 2, individual: 0, marked: 1, both: 0, roles: [{ name: 'Leitungsmitglied', count: 2 }] },
        offers: items.map(({ name }, i) => ({ name, roles: i ? ['Leitungsmitglied'] : [] }))
      };
    }
    export async function loadServices() { return { status: 'ready' as const, items: [
      { id: 'synthetic-service', title: 'Synthetic service with a long title for responsive layout testing', start: '2099-01-25T09:00:00Z', end: '2099-01-25T10:00:00Z', allDay: false },
      { id: 'synthetic-second-service', title: 'Synthetic second service', start: '2099-02-01T09:00:00Z', end: '2099-02-01T10:00:00Z', allDay: false },
      { id: 'synthetic-third-service', title: 'Testgottesdienst am Strand', start: '2099-02-28T23:30:00Z', end: '2099-03-01T00:30:00Z', allDay: false }
    ] }; }
    export async function loadNews() { return { status: 'ready' as const, items: [
      { id: 'synthetic-news-a', title: 'Synthetic news with a long heading for the homepage', body: 'Synthetic text for layout testing only. '.repeat(12), publishedAt: '2026-01-04T10:00:00Z' },
      { id: 'synthetic-news-b', title: 'Synthetic second news item', body: '<script>not executable</script>', publishedAt: '2026-01-03T10:00:00Z' },
      { id: 'synthetic-news-c', title: 'Synthetic third news item', body: '', publishedAt: '2026-01-02T10:00:00Z' },
      { id: 'synthetic-news-d', title: 'Synthetic fourth news item', body: '', publishedAt: '2026-01-01T10:00:00Z' },
      { id: 'synthetic-news-e', title: 'Synthetic fifth news item', body: '', publishedAt: '2025-12-28T10:00:00Z' },
      { id: 'synthetic-news-f', title: 'Synthetic archived item', body: '', publishedAt: '2025-12-27T10:00:00Z' }
    ] }; }
  `
  );
  // Inject failures only in the disposable pages, before they group or split the feed.
  for (const [file, sourceRead, feeds] of [
    [
      'index.astro',
      'const { services, news, groups } = await loadHomeContent();',
      'services, news, groups'
    ],
    ['angebote.astro', 'const groups = await loadGroups();', 'groups'],
    ['angebote/kinder-jugend.astro', 'const groups = await loadGroups();', 'groups'],
    ['gottesdienste/index.astro', 'const services = await loadServices();', 'services'],
    ['aktuelles/index.astro', 'const news = await loadNews();', 'news']
  ]) {
    const path = join(fixture, 'src/pages', file);
    let page = await readFile(path, 'utf8');
    // Match one editorial pick to a fixture group; all other IDs must disappear.
    if (file === 'angebote/kinder-jugend.astro') {
      page = page.replace(/offers: \[\s*'[^']+'/, "offers: ['synthetic-alpha'");
    }
    assert.ok(page.includes(sourceRead), `Missing source result in ${file}`);
    const override = `
      const fixtureState = Astro.url.searchParams.get('__sourceState');
      if (fixtureState && ['empty', 'unavailable', 'disabled', 'stale'].includes(fixtureState)) {
        for (const result of [${feeds}]) Object.assign(result, {
          status: fixtureState,
          items: fixtureState === 'stale' ? result.items : [],
          updatedAt: '2026-01-04T10:00:00Z'
        });
      }
    `;
    await writeFile(path, page.replace(sourceRead, sourceRead + override));
  }
  await run(['node_modules/astro/bin/astro.mjs', 'build']);
  server = spawn(
    process.execPath,
    ['node_modules/astro/bin/astro.mjs', 'preview', '--host', '127.0.0.1', '--port', '8788'],
    { cwd: fixture, stdio: 'inherit' }
  );
  let ready = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    assert.equal(server.exitCode, null, 'Private fixture server exited');
    try {
      const response = await fetch(origin, { signal: AbortSignal.timeout(3000) });
      ready = response.ok;
      await response.body?.cancel();
    } catch {
      /* Wait for the owned loopback server. */
    }
    if (ready) break;
    await setTimeout(1000);
  }
  assert(ready, 'Private fixture preview did not become ready');
  // Unlike a preview with closed data gates, the ready fixture can confirm a missing detail (404).
  await run(['scripts/smoke.mjs', origin], root);
  await run(['scripts/browser-check.mjs', origin], root, {
    ...process.env,
    EXPECT_OFFER_FIXTURES: '1',
    EXPECT_LIVE_CHURCHTOOLS: '0'
  });
  await checkAdmin(origin, password);
} finally {
  if (server && server.exitCode === null) {
    const exited = once(server, 'exit');
    server.kill('SIGTERM');
    await exited;
  }
  await rm(fixture, { recursive: true, force: true });
}
