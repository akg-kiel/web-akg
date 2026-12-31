import type { APIRoute } from 'astro';
import { loadPreviewPortraits } from '../../lib/content';
import { isEditor, isSameOrigin } from '../../lib/server/admin-auth';
import { adminConfig } from '../../lib/server/admin-config';
import { parseLayout, readRoster, saveRoster } from '../../lib/server/roster';

export const prerender = false;

const fail = (status: number) => new Response(null, { status });

// Only deliberate same-origin actions in this preview may read or change the roster.
const handle: APIRoute = async ({ request, url, cookies }) => {
  const config = adminConfig(url);
  if (!config?.portraitsEnabled || !isSameOrigin(request, config)) return fail(403);
  try {
    if (!(await isEditor(config, cookies))) return fail(401);
    if (request.method === 'PUT') {
      if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json')
        return fail(415);
      if (!request.headers.has('Content-Length')) return fail(411);
      if (Number(request.headers.get('Content-Length')) > 24576) return fail(413);
      const input = await request.json<{ version?: number }>().catch(() => null);
      const version = input?.version;
      const layout = parseLayout(input);
      if (!layout || typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0)
        return fail(400);

      const current = await loadPreviewPortraits(url);
      if (!current) return fail(503);
      if (!(await isEditor(config, cookies))) return fail(401);
      if (!(await saveRoster(config.db, version, layout, current))) return fail(409);
      return Response.json({ version: version + 1 });
    }

    const current = await loadPreviewPortraits(url);
    if (!current) return fail(503);
    const roster = await readRoster(config.db, current);
    if (!(await isEditor(config, cookies))) return fail(401);
    const { withheld } = current;
    const unlisted = withheld && {
      employees: withheld.employees.size,
      council: withheld.council.size
    };
    return Response.json({ ...roster, unlisted });
  } catch {
    return fail(503);
  }
};

export const POST = handle;
export const PUT = handle;
