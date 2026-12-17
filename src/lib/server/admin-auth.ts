import { timingSafeEqual } from 'node:crypto';
import type { AstroCookies } from 'astro';
import type { AdminConfig } from './admin-config';

const sessionCookie = '__Host-akg-editor';
const cookie = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' } as const;
const sessionSeconds = 60 * 60;
const encoder = new TextEncoder();

async function digest(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function isSameOrigin(request: Request, config: AdminConfig) {
  return request.headers.get('Origin') === config.origin;
}

// Rotating the preview credential also invalidates existing sessions.
function sessionDigest(config: AdminConfig, key: string) {
  return digest(JSON.stringify([config.origin, config.hash, key]));
}

export async function isEditor(config: AdminConfig, cookies: AstroCookies) {
  const key = cookies.get(sessionCookie)?.value;
  if (!key) return false;
  const row = await config.db
    .prepare('SELECT 1 FROM editorial_sessions WHERE digest = ? AND expires > ?')
    .bind(await sessionDigest(config, key), Date.now())
    .first();
  return row !== null;
}

export async function logout(config: AdminConfig, cookies: AstroCookies) {
  const key = cookies.get(sessionCookie)?.value;
  cookies.delete(sessionCookie, cookie);
  if (key)
    await config.db
      .prepare('DELETE FROM editorial_sessions WHERE digest = ?')
      .bind(await sessionDigest(config, key))
      .run();
}

export async function login(config: AdminConfig, cookies: AstroCookies, password: string) {
  // 24 random bytes, base64url. This is a machine-generated key, not a user-chosen password.
  if (!/^[A-Za-z0-9_-]{32}$/.test(password)) return false;
  const candidate = await digest(password);
  if (!timingSafeEqual(encoder.encode(candidate), encoder.encode(config.hash))) return false;

  const key = crypto.randomUUID();
  const now = Date.now();
  await config.db.batch([
    config.db.prepare('DELETE FROM editorial_sessions WHERE expires <= ?').bind(now),
    config.db
      .prepare('INSERT INTO editorial_sessions (digest, expires) VALUES (?, ?)')
      .bind(await sessionDigest(config, key), now + sessionSeconds * 1000)
  ]);
  cookies.set(sessionCookie, key, { ...cookie, maxAge: sessionSeconds });
  return true;
}
