export const homepageSlots = 3;
export const poolLimit = 100;

export type Section = 'groups' | 'news';

export type Selection = {
  ids: string[];
  pinnedIds: string[];
};

const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });

// Count calendar weeks from a Monday, not elapsed hours across local DST changes.
export function rotationWeek(now = new Date()) {
  const day = Date.parse(localDay.format(now));
  return Math.floor((day - Date.UTC(1970, 0, 5)) / 604_800_000);
}

// Pins follow the order of the pool, not the order of clicks in the editor.
export function featuredIds({ ids, pinnedIds }: Selection, week: number): string[] {
  const pinned = ids.filter((id) => pinnedIds.includes(id));
  const slots = homepageSlots - pinned.length;
  if (slots === 0) return pinned;

  const pool = ids.filter((id) => !pinnedIds.includes(id));
  if (pool.length <= slots) return [...pinned, ...pool];
  const start = (week * slots) % pool.length;
  return [...pinned, ...pool.slice(start), ...pool.slice(0, start)].slice(0, homepageSlots);
}
