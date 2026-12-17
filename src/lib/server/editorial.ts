import { featuredIds, groupWeek, homepageSlots, poolLimit, type Selection } from '../featured.ts';
import type { GroupOffer } from './churchtools.ts';

export function parseSelection(value: unknown): Selection | null {
  if (!value || typeof value !== 'object') return null;
  const { ids, pinnedIds } = value as Partial<Selection>;
  if (
    !Array.isArray(ids) ||
    ids.length > poolLimit ||
    ids.some((id) => typeof id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(id)) ||
    new Set(ids).size !== ids.length ||
    !Array.isArray(pinnedIds) ||
    pinnedIds.length > homepageSlots ||
    pinnedIds.some((id) => !ids.includes(id)) ||
    new Set(pinnedIds).size !== pinnedIds.length
  )
    return null;
  return { ids, pinnedIds };
}

// Only migrate existing D1 rows on read. New submissions must use the pool format.
function storedSelection(json: string | null) {
  const value = JSON.parse(json ?? 'null');
  if (value?.mode === 'weekly' || value?.mode === 'manual') {
    return parseSelection({
      ids: value.ids,
      pinnedIds: value.pinnedId === null ? [] : [value.pinnedId]
    });
  }
  return parseSelection(value);
}

export async function readSelection(db: D1Database, availableIds: string[]) {
  const row = await db
    .prepare('SELECT version, selection FROM homepage WHERE id = 1')
    .first<{ version: number; selection: string | null }>();
  if (!row) throw new Error('Missing homepage configuration');
  const saved =
    row.version === 0
      ? { ids: availableIds.slice(0, homepageSlots), pinnedIds: [] }
      : storedSelection(row.selection);
  if (!saved) throw new Error('Invalid homepage configuration');
  const available = new Set(availableIds);
  const initial = {
    ids: saved.ids.filter((id) => available.has(id)),
    pinnedIds: saved.pinnedIds.filter((id) => available.has(id))
  };
  return { initial, version: row.version };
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
  if (!db || groups.length === 0) return groups.slice(0, homepageSlots);
  try {
    const byId = new Map(groups.map((group) => [group.id, group]));
    const ids = [...byId.keys()];
    const { initial } = await readSelection(db, ids);
    return featuredIds(initial, groupWeek()).map((id) => byId.get(id)!);
  } catch {
    // Don't silently replace a curated selection with arbitrary groups during an outage.
    console.error('homepage_selection_unavailable');
    return [];
  }
}
