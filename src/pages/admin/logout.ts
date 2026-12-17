import type { APIRoute } from 'astro';
import { adminConfig } from '../../lib/server/admin-config';
import { isSameOrigin, logout } from '../../lib/server/admin-auth';

export const prerender = false;
export const POST: APIRoute = async ({ request, url, cookies, redirect }) => {
  const config = adminConfig(url);
  if (!config || !isSameOrigin(request, config)) return new Response(null, { status: 403 });
  await logout(config, cookies);
  return redirect('/admin', 303);
};
