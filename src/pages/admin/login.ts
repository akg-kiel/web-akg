import type { APIRoute } from 'astro';
import { adminConfig } from '../../lib/server/admin-config';
import { isSameOrigin, login } from '../../lib/server/admin-auth';

export const prerender = false;
export const POST: APIRoute = async ({ request, url, cookies, redirect }) => {
  const config = adminConfig(url);
  if (!config || !isSameOrigin(request, config)) return new Response(null, { status: 403 });
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/x-www-form-urlencoded')
    return new Response(null, { status: 415 });
  if (!request.headers.has('Content-Length')) return new Response(null, { status: 411 });
  if (Number(request.headers.get('Content-Length')) > 256)
    return new Response(null, { status: 413 });

  const news = url.searchParams.get('bereich') === 'beitraege';
  const destination = news ? '/admin?bereich=beitraege' : '/admin';
  const failure = destination + (news ? '&' : '?') + 'login=';
  try {
    const password = (await request.formData()).get('password');
    if (typeof password === 'string' && (await login(config, cookies, password)))
      return redirect(destination, 303);
    return redirect(failure + 'invalid', 303);
  } catch {
    return redirect(failure + 'unavailable', 303);
  }
};
