import { env } from 'cloudflare:workers';

// Optional, preview-only bindings. Never use the ChurchTools read token for authentication.
const bindings = env as Env & {
  EDITORIAL?: D1Database;
  PREVIEW_ADMIN_ORIGIN?: string;
  PREVIEW_ADMIN_SHA256?: string;
  PREVIEW_PORTRAITS?: string;
};

export function editorialDb(url: URL) {
  // Neither preview selections nor the temporary sign-in belong on the parish domain.
  if (bindings.PREVIEW_ADMIN_ORIGIN !== url.origin) return;
  const preview = url.protocol === 'https:' && url.hostname.endsWith('.workers.dev');
  if (preview || url.hostname === '127.0.0.1') return bindings.EDITORIAL;
}

export function adminConfig(url: URL) {
  const db = editorialDb(url);
  const hash = bindings.PREVIEW_ADMIN_SHA256;
  if (!db || !hash || !/^[0-9a-f]{64}$/.test(hash)) return null;
  return { db, hash, origin: url.origin, portraitsEnabled: bindings.PREVIEW_PORTRAITS === 'true' };
}

export type AdminConfig = NonNullable<ReturnType<typeof adminConfig>>;
