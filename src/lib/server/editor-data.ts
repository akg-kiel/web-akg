import { loadGroups, loadNews } from '../content';
import { rotationWeek, type Section } from '../featured';
import { formatDate } from '../site';
import { readSelection } from './editorial';

// SSR and background loading share the same projection. Call only after session verification.
export async function loadEditorData(db: D1Database, section: Section) {
  const source = section === 'news' ? await loadNews() : await loadGroups();
  if (source.status !== 'ready' && source.status !== 'empty') {
    throw new Error('Editor source unavailable');
  }

  const items = source.items.map((item) =>
    'publishedAt' in item
      ? { id: item.id, name: item.title, detail: formatDate(item.publishedAt, 'long') }
      : { id: item.id, name: item.name, detail: item.type }
  );
  const saved = await readSelection(
    db,
    section,
    items.map((item) => item.id)
  );
  return { items, ...saved, week: rotationWeek() };
}

export type EditorData = Awaited<ReturnType<typeof loadEditorData>>;
