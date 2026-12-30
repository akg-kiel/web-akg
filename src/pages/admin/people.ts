import type { APIRoute } from 'astro';
import { loadPeopleCheck } from '../../lib/content';
import { isEditor } from '../../lib/server/admin-auth';
import { adminConfig } from '../../lib/server/admin-config';

export const prerender = false;
export const GET: APIRoute = async ({ url, cookies }) => {
  const config = adminConfig(url);
  if (!config) return new Response(null, { status: 403 });
  try {
    if (!(await isEditor(config, cookies))) return new Response(null, { status: 401 });
    return Response.json({
      ...(await loadPeopleCheck()),
      portraitsEnabled: config.portraitsEnabled
    });
  } catch {
    return new Response(null, { status: 503 });
  }
};
