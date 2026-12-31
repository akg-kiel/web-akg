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

async function storedLayout(db: D1Database) {
  const row = await db
    .prepare('SELECT version, layout FROM portrait_layout WHERE id = 1')
    .first<{ version: number; layout: string | null }>();
  if (!row) throw new Error('Missing portrait configuration');
  const { version } = row;
  if (version === 0) return { version, layout: { employees: [], council: [] } };
  const saved = JSON.parse(row.layout ?? 'null');
  // Never treat a legacy name/role key as a new, visible assignment.
  const layout = saved?.keyVersion === 2 && parseLayout(saved);
  if (!layout) throw new Error('Invalid portrait configuration');
  return { version, layout };
}

export async function readRoster(db: D1Database, current: Portraits): Promise<Roster> {
  const { version, layout } = await storedLayout(db);

  function arrange(people: Portraits['employees'], saved: Setting[]) {
    const remaining = new Map(people.map((person) => [person.key, person]));
    const entries: RosterEntry[] = [];
    for (const { key, task, hidden } of saved) {
      const person = remaining.get(key);
      if (!person) continue;
      entries.push({ ...person, task: task ?? person.task, hidden });
      remaining.delete(key);
    }
    // Only the consent-based branch automatically adds newly eligible people.
    for (const person of remaining.values())
      entries.push({ ...person, hidden: !current.withheld && version !== 0 });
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
  const next = { keyVersion: 2, employees: [...layout.employees], council: [...layout.council] };
  const { withheld } = current;
  if (withheld) {
    const saved = await storedLayout(db);
    if (saved.version !== version) return false;
    for (const section of ['employees', 'council'] as const) {
      // Only carry forward existing settings for still-active assignments.
      // The client cannot change these or bring back a withdrawn portrait.
      saved.layout[section].forEach((entry, index) => {
        if (withheld[section].has(entry.key)) next[section].splice(index, 0, entry);
      });
      if (next[section].length > 30) return false;
    }
  }
  const result = await db
    .prepare(
      'UPDATE portrait_layout SET layout = ?, version = version + 1 WHERE id = 1 AND version = ?'
    )
    .bind(JSON.stringify(next), version)
    .run();
  return result.meta.changes === 1;
}
