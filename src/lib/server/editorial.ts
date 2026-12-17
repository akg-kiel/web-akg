import { availableSelection, featuredIds, groupWeek, type Selection } from '../featured.ts';
import type { GroupOffer } from './churchtools.ts';

export function parseSelection(value: unknown): Selection | null {
  if (!value || typeof value !== 'object') return null;
  const { mode, ids, pinnedId } = value as Partial<Selection>;
  if (mode !== 'manual' && mode !== 'weekly') return null;
  if (
    !Array.isArray(ids) ||
    ids.length > (mode === 'manual' ? 3 : 100) ||
    ids.some((id) => typeof id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(id)) ||
    new Set(ids).size !== ids.length
  )
    return null;
  if (
    pinnedId !== null &&
    (mode !== 'weekly' || typeof pinnedId !== 'string' || !ids.includes(pinnedId))
  )
    return null;
  return { mode, ids, pinnedId };
}

export async function readSelection(db: D1Database, availableIds: string[]) {
  const row = await db
    .prepare('SELECT version, selection FROM homepage WHERE id = 1')
    .first<{ version: number; selection: string | null }>();
  if (!row) throw new Error('Missing homepage configuration');
  const initial: Selection | null =
    row.version === 0
      ? { mode: 'manual', ids: availableIds.slice(0, 3), pinnedId: null }
      : parseSelection(JSON.parse(row.selection ?? 'null'));
  if (!initial) throw new Error('Invalid homepage configuration');
  return { initial: availableSelection(initial, availableIds), version: row.version };
}

export async function saveSelection(db: D1Database, version: number, selection: Selection) {
  // Compare and update atomically so a second open editor cannot overwrite newer work.
  const result = await db
    .prepare(
      'UPDATE homepage SET selection = ?, version = version + 1 WHERE id = 1 AND version = ?'
    )
    .bind(JSON.stringify(selection), version)
    .run();
  return result.meta.changes === 1;
}

export async function homepageGroups(db: D1Database | undefined, groups: GroupOffer[]) {
  if (!db || groups.length === 0) return groups.slice(0, 3);
  try {
    const byId = new Map(groups.map((group) => [group.id, group]));
    const ids = [...byId.keys()];
    const { initial } = await readSelection(db, ids);
    return featuredIds(initial, ids, groupWeek()).map((id) => byId.get(id)!);
  } catch {
    // Don't silently replace a curated selection with arbitrary groups during an outage.
    console.error('homepage_selection_unavailable');
    return [];
  }
}
