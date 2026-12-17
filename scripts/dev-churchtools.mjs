import cloudflare from '@astrojs/cloudflare';
import { dev } from 'astro';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';

// Do not source the file: it may also contain credentials for other accounts.
const file = process.argv[2];
const { WEB_AKG_CT_API_TOKEN: token } = file ? parseEnv(readFileSync(file, 'utf8')) : process.env;
if (!token?.trim()) throw new Error('WEB_AKG_CT_API_TOKEN fehlt. Siehe docs/churchtools.md.');

// Wrangler reads only the named secret from this process. No .dev.vars in the
// worktree: a later Astro build would otherwise copy it to dist/server.
const dir = mkdtempSync(join(tmpdir(), 'web-akg-churchtools-'));
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const configPath = join(dir, 'wrangler.json');
const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'));
config.name = 'web-akg-local-churchtools';
config.preview_urls = false;
config.main = resolve(config.main);
config.assets.directory = resolve(config.assets.directory);
// Keep the Worker's media allowlist, but let Vite serve its own CSS, scripts and HMR client.
config.assets.run_worker_first = ['/images/*', '/fonts/*'];
config.vars = { SERVICES_APPROVED: 'true', GROUPS_APPROVED: 'true' };
config.secrets = { required: ['CHURCHTOOLS_TOKEN'] };
writeFileSync(configPath, JSON.stringify(config));

process.env.CHURCHTOOLS_TOKEN = token.trim();
console.log('Private ChurchTools-Vorschau. Nicht veröffentlichen oder weiterleiten.');
await dev({
  adapter: cloudflare({ configPath, inspectorPort: false, remoteBindings: false }),
  server: { host: '127.0.0.1' },
  devToolbar: { enabled: false }
});
