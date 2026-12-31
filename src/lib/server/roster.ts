import { validTask, type Roster, type RosterEntry } from '../portrait.ts';
import type { Portraits } from './people.ts';

type Setting = { key: string; hidden: boolean; task?: string };
type Layout = { employees: Setting[]; council: Setting[] };

function settings(rows: unknown, employees: boolean) {
  if (!Array.isArray(rows) || rows.length > 30) return null;
  const keys = new Set<string>();
  const entries: Setting[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') return null;
    const { key, hidden, task } = row;
    if (
      typeof key !== 'string' ||
      !/^[a-f0-9]{64}$/.test(key) ||
      keys.has(key) ||
      typeof hidden !== 'boolean'
    )
      return null;
    keys.add(key);
    if (employees) {
      if (!validTask(task)) return null;
      entries.push({ key, hidden, task: task.trim() });
    } else {
      if (task !== undefined) return null;
      entries.push({ key, hidden });
    }
  }
  return entries;
}

export function parseLayout(input: unknown): Layout | null {
  if (!input || typeof input !== 'object') return null;
  const value = input as Partial<Layout>;
  const employees = settings(value.employees, true);
  const council = settings(value.council, false);
  return employees && council ? { employees, council } : null;
}

export async function readRoster(db: D1Database, current: Portraits): Promise<Roster> {
  const row = await db
    .prepare('SELECT version, layout FROM portrait_layout WHERE id = 1')
    .first<{ version: number; layout: string | null }>();
  if (!row) throw new Error('Missing portrait configuration');
  const { version } = row;
  const layout =
    version === 0 ? { employees: [], council: [] } : parseLayout(JSON.parse(row.layout ?? 'null'));
  if (!layout) throw new Error('Invalid portrait configuration');

  function arrange(people: Portraits['employees'], saved: Setting[]) {
    const remaining = new Map(people.map((person) => [person.key, person]));
    const entries: RosterEntry[] = [];
    for (const { key, task, hidden } of saved) {
      const person = remaining.get(key);
      if (!person) continue;
      entries.push({ ...person, task: task ?? person.task, hidden });
      remaining.delete(key);
    }
    // Before the first edit use the confirmed roster. Never silently re-publish
    // someone absent from a later editorial selection.
    for (const person of remaining.values()) entries.push({ ...person, hidden: version !== 0 });
    return entries;
  }
  return {
    version,
    employees: arrange(current.employees, layout.employees),
    council: arrange(current.council, layout.council)
  };
}

export async function saveRoster(
  db: D1Database,
  version: number,
  layout: Layout,
  current: Portraits
) {
  for (const section of ['employees', 'council'] as const) {
    const keys = new Set(current[section].map((person) => person.key));
    if (
      layout[section].length !== keys.size ||
      layout[section].some((entry) => !keys.has(entry.key))
    )
      return false;
  }
  const result = await db
    .prepare(
      'UPDATE portrait_layout SET layout = ?, version = version + 1 WHERE id = 1 AND version = ?'
    )
    .bind(JSON.stringify(layout), version)
    .run();
  return result.meta.changes === 1;
}
