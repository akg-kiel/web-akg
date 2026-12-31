import type { APIRoute } from 'astro';
import { loadPreviewPortraits } from '../../lib/content';
import { isEditor, isSameOrigin } from '../../lib/server/admin-auth';
import { adminConfig } from '../../lib/server/admin-config';

export const prerender = false;

// Only a deliberate action in this preview may load portraits, never a link or prefetch.
export const POST: APIRoute = async ({ request, url, cookies }) => {
  const config = adminConfig(url);
  if (!config?.portraitsEnabled || !isSameOrigin(request, config)) {
    return new Response(null, { status: 403 });
  }
  try {
    if (!(await isEditor(config, cookies))) return new Response(null, { status: 401 });
    const portraits = await loadPreviewPortraits();
    // The session could have expired or been revoked during the image requests.
    if (!(await isEditor(config, cookies))) return new Response(null, { status: 401 });
    return Response.json(portraits, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return new Response(null, { status: 503 });
  }
};
