import type { APIRoute } from 'astro';
import { loadGroups } from '../../lib/content';
import { groupWeek } from '../../lib/featured';
import { adminConfig } from '../../lib/server/admin-config';
import { isEditor, isSameOrigin } from '../../lib/server/admin-auth';
import { parseSelection, saveSelection } from '../../lib/server/editorial';

export const prerender = false;
const fail = (status: number) => new Response(null, { status });

export const POST: APIRoute = async ({ request, url, cookies }) => {
  const config = adminConfig(url);
  if (!config || !isSameOrigin(request, config)) return fail(403);
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json')
    return fail(415);

  try {
    if (!(await isEditor(config, cookies))) return fail(401);
    if (!request.headers.has('Content-Length')) return fail(411);
    if (Number(request.headers.get('Content-Length')) > 16384) return fail(413);
    const input = await request.json<{ version?: number; selection?: unknown }>().catch(() => null);
    const version = input?.version;
    const selection = parseSelection(input?.selection);
    if (!selection || typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0)
      return fail(400);

    const groups = await loadGroups();
    if (groups.status !== 'ready' && groups.status !== 'empty') return fail(503);
    const ids = new Set(groups.items.map((group) => group.id));
    if (selection.ids.some((id) => !ids.has(id))) return fail(409);
    if (!(await saveSelection(config.db, version, selection))) return fail(409);
    return Response.json({ version: version + 1, week: groupWeek() });
  } catch {
    return fail(503);
  }
};
