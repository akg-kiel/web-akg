export type Selection = {
  mode: 'manual' | 'weekly';
  ids: string[];
  pinnedId: string | null;
};

const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });

// Count calendar weeks from a Monday, not elapsed hours across local DST changes.
export function groupWeek(now = new Date()) {
  const day = Date.parse(localDay.format(now));
  return Math.floor((day - Date.UTC(1970, 0, 5)) / 604_800_000);
}

export function availableSelection(selection: Selection, availableIds: string[]): Selection {
  const available = new Set(availableIds);
  return {
    mode: selection.mode,
    ids: selection.ids.filter((id) => available.has(id)),
    pinnedId: selection.pinnedId && available.has(selection.pinnedId) ? selection.pinnedId : null
  };
}

export function featuredIds(selection: Selection, availableIds: string[], week: number): string[] {
  const { mode, ids, pinnedId } = availableSelection(selection, availableIds);
  if (mode === 'manual') return ids.slice(0, 3);

  const pool = ids.filter((id) => id !== pinnedId);
  const pinned = pinnedId ? [pinnedId] : [];
  const slots = 3 - pinned.length;
  if (pool.length <= slots) return [...pinned, ...pool];
  const start = (week * slots) % pool.length;
  return [...pinned, ...pool.slice(start), ...pool.slice(0, start)].slice(0, 3);
}
