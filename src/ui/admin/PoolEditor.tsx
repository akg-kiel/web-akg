import { useRef, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, Check, Pin, Plus, Search, X } from 'lucide-react';
import {
  featuredIds,
  homepageSlots,
  poolLimit,
  type Selection,
  type Section
} from '../../lib/featured';
import { detailPath } from '../../lib/site';
import { Button, Input, NativeSelect } from './shadcn/controls';

type PoolItem = { id: string; name: string; detail: string };

type EditorProps = {
  section: Section;
  items: PoolItem[];
  selection: Selection;
  week: number;
  onChange: (selection: Selection) => void;
};

function ItemLabel({ item }: { item: PoolItem }) {
  return (
    <div className="min-w-0 flex-1 leading-snug">
      <p className="font-semibold">{item.name}</p>
      <p className="text-sm text-[#50616c]">{item.detail}</p>
    </div>
  );
}

function Preview({
  section,
  items,
  selection,
  week
}: {
  section: Section;
  items: Map<string, PoolItem>;
  selection: Selection;
  week: number;
}) {
  const news = section === 'news';
  const [nextWeek, setNextWeek] = useState(false);
  const rotates =
    selection.ids.length > homepageSlots && selection.pinnedIds.length < homepageSlots;
  const ids = featuredIds(selection, week + (nextWeek ? 1 : 0));
  return (
    <section
      aria-labelledby={`${section}-preview`}
      className="mx-4 my-5 rounded-lg bg-[#e8f1ef] px-4 py-3 sm:mx-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`${section}-preview`} tabIndex={-1} className="font-bold">
          Vorschau
        </h3>
        {rotates && (
          <NativeSelect
            aria-label="Woche der Vorschau"
            value={nextWeek ? 'next' : 'current'}
            onChange={(event) => setNextWeek(event.target.value === 'next')}
          >
            <option value="current">Diese Woche</option>
            <option value="next">Nächste Woche</option>
          </NativeSelect>
        )}
      </div>
      <ul role="list" className="mt-1 text-[#155f51]">
        {ids.map((id) => (
          <li key={id} className="border-b border-[#1a7663]/25">
            <a
              className="flex min-h-11 items-center justify-between gap-3 py-2 font-semibold underline-offset-4 hover:underline"
              href={
                news
                  ? detailPath('aktuelles', id)
                  : `/angebote?angebot=${encodeURIComponent(id)}#angebot-${id}`
              }
              target="_blank"
              rel="noreferrer"
            >
              <span>
                {news && <span className="block text-sm font-normal">{items.get(id)?.detail}</span>}
                {items.get(id)?.name}
              </span>
              <span className="sr-only"> (neuer Tab)</span>
              <ArrowRight className="size-5 shrink-0" aria-hidden="true" />
            </a>
          </li>
        ))}
        <li>
          <a
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline underline-offset-4 hover:decoration-2"
            href={news ? '/aktuelles' : '/angebote'}
            target="_blank"
            rel="noreferrer"
          >
            {news
              ? 'Alle Beiträge'
              : items.size > 3
                ? `Alle ${items.size} Angebote und Gruppen`
                : 'Angebote und Gruppen'}
            <span className="sr-only"> (neuer Tab)</span>
            <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
          </a>
        </li>
      </ul>
    </section>
  );
}

export function PoolEditor({ section, items, selection, week, onChange }: EditorProps) {
  const news = section === 'news';
  const poolName = news ? 'Beitragspool' : 'Gruppenpool';
  const noItems = news
    ? 'Zurzeit sind keine Beiträge verfügbar.'
    : 'Zurzeit sind keine Gruppen verfügbar.';
  const noResults = news
    ? 'Keine Treffer. Suche nach einem anderen Titel oder Datum.'
    : 'Keine Treffer. Ändere den Suchbegriff oder den Gruppentyp.';
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const types = news ? [] : [...new Set(items.map((item) => item.detail))];
  const term = query.trim().toLowerCase();
  const results = items.filter(
    (item) =>
      (!type || type === item.detail) && `${item.name} ${item.detail}`.toLowerCase().includes(term)
  );
  const { ids, pinnedIds } = selection;
  const allPinned = pinnedIds.length === homepageSlots;
  const byId = new Map(items.map((item) => [item.id, item]));
  const selected = ids.map((id) => byId.get(id)!);

  function add(item: PoolItem) {
    onChange({ ...selection, ids: [...ids, item.id] });
    setAnnouncement(`${item.name} zum ${poolName} hinzugefügt.`);
  }

  function remove(item: PoolItem, button: HTMLButtonElement) {
    const row = button.closest('li');
    const neighbor = row?.nextElementSibling ?? row?.previousElementSibling;
    (neighbor?.querySelector<HTMLButtonElement>('[data-remove]') ?? search.current)?.focus();
    onChange({
      ids: ids.filter((id) => id !== item.id),
      pinnedIds: pinnedIds.filter((id) => id !== item.id)
    });
    setAnnouncement(`${item.name} entfernt.`);
  }

  function togglePin(id: string) {
    const next = pinnedIds.includes(id)
      ? pinnedIds.filter((pin) => pin !== id)
      : [...pinnedIds, id];
    onChange({ ids, pinnedIds: next });
  }

  function move(index: number, offset: -1 | 1, button: HTMLButtonElement) {
    const target = index + offset;
    if (target < 0 || target >= ids.length) return;
    const order = [...ids];
    [order[index], order[target]] = [order[target], order[index]];
    onChange({ ...selection, ids: order });
    setAnnouncement(`${selected[index].name} auf Platz ${target + 1} von ${ids.length}.`);
    requestAnimationFrame(() => button.focus());
  }

  return (
    <div className="grid min-w-0 rounded-xl border border-[#cedde4] bg-white shadow-xs lg:grid-cols-2">
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <section
        aria-labelledby={`${section}-available`}
        className="min-w-0 border-b border-[#cedde4] px-4 py-5 sm:px-6 lg:border-r lg:border-b-0"
      >
        <div className="flex items-baseline justify-between gap-2">
          <h2 id={`${section}-available`} className="text-lg font-bold">
            {news ? 'Verfügbare Beiträge' : 'Verfügbare Gruppen'}
          </h2>
          <span role="status" className="text-sm whitespace-nowrap text-[#50616c] tabular-nums">
            {results.length} <span className="sr-only">Treffer</span>
          </span>
        </div>
        <div
          className={news ? 'mt-3' : 'mt-3 grid gap-2 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'}
        >
          <div className="relative min-w-0">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#50616c]"
            />
            <Input
              ref={search}
              type="search"
              className="pl-9"
              aria-label={news ? 'Beiträge suchen' : 'Gruppen suchen'}
              placeholder={news ? 'Titel oder Datum' : 'Name oder Gruppentyp'}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          {!news && (
            <NativeSelect
              aria-label="Gruppentyp"
              value={type}
              onChange={(event) => setType(event.target.value)}
            >
              <option value="">Alle Typen</option>
              {types.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </NativeSelect>
          )}
        </div>
        <a
          className="sr-only focus:not-sr-only focus:inline-block focus:underline"
          href={`#${section}-selection`}
        >
          Zum {poolName} springen
        </a>
        {ids.length >= poolLimit && (
          <p className="mt-3 text-sm text-[#50616c]">
            Der {poolName} ist voll. Entferne zuerst einen Eintrag.
          </p>
        )}
        {results.length === 0 ? (
          <p className="py-6 text-sm text-[#50616c]">{items.length ? noResults : noItems}</p>
        ) : (
          <ul
            role="list"
            aria-labelledby={`${section}-available`}
            tabIndex={0}
            className="mt-3 max-h-64 divide-y divide-[#deeaef] overflow-y-auto pe-1.5 lg:max-h-[27rem]"
          >
            {results.map((item) => {
              const chosen = ids.includes(item.id);
              const unavailable = chosen || ids.length >= poolLimit;
              const action = chosen ? `${item.name} ausgewählt` : `${item.name} hinzufügen`;
              return (
                <li key={item.id} className="flex items-center gap-3 py-3">
                  <ItemLabel item={item} />
                  <Button
                    variant={chosen ? 'ghost' : 'outline'}
                    size="icon"
                    aria-disabled={unavailable}
                    tabIndex={unavailable ? -1 : 0}
                    title={action}
                    aria-label={action}
                    onClick={() => !unavailable && add(item)}
                    className={
                      chosen ? 'text-[#1a7663] aria-disabled:opacity-100!' : 'text-[#006c9e]'
                    }
                  >
                    {chosen ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section aria-labelledby={`${section}-selection`} className="min-w-0 py-5">
        <div className="px-4 sm:px-6">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
            <h2 id={`${section}-selection`} tabIndex={-1} className="text-lg font-bold">
              {poolName} ({ids.length})
            </h2>
            <span role="status" className="text-sm text-[#50616c] tabular-nums">
              {pinnedIds.length} von {homepageSlots} angeheftet
            </span>
          </div>
          {allPinned && (
            <p role="status" className="mt-2 text-sm text-[#50616c]">
              Alle drei Plätze sind belegt. Der wöchentliche Wechsel pausiert.
            </p>
          )}
          {selected.length > homepageSlots && (
            <a
              className="sr-only focus:not-sr-only focus:inline-block focus:underline"
              href={`#${section}-preview`}
            >
              Zur Vorschau springen
            </a>
          )}
          {selected.length === 0 ? (
            <p className="mt-3 text-sm text-[#50616c]">
              Ohne Auswahl erscheint nur der Link zur Übersicht. Füge mit dem Plus{' '}
              {news ? 'einen Beitrag' : 'eine Gruppe'}
              hinzu.
            </p>
          ) : (
            <ol
              role="list"
              className="mt-2 max-h-72 divide-y divide-[#deeaef] overflow-y-auto pe-1.5"
            >
              {selected.map((item, index) => {
                const pinned = pinnedIds.includes(item.id);
                return (
                  <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                    <span className="text-sm font-semibold text-[#50616c] tabular-nums">
                      {index + 1}.
                    </span>
                    <div className="min-w-0 flex-1 basis-36">
                      <ItemLabel item={item} />
                      {pinned && <p className="text-sm font-semibold text-[#006c9e]">Angeheftet</p>}
                    </div>
                    <div className="ml-auto flex items-center">
                      <Button
                        variant="ghost"
                        size="icon"
                        title={pinned ? 'Anheftung lösen' : 'Jede Woche anzeigen'}
                        aria-label={`${item.name} anheften`}
                        aria-pressed={pinned}
                        disabled={!pinned && allPinned}
                        onClick={() => togglePin(item.id)}
                      >
                        <Pin aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Nach oben"
                        aria-label={`${item.name} nach oben`}
                        aria-disabled={index === 0}
                        onClick={(event) => move(index, -1, event.currentTarget)}
                      >
                        <ArrowUp aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Nach unten"
                        aria-label={`${item.name} nach unten`}
                        aria-disabled={index === selected.length - 1}
                        onClick={(event) => move(index, 1, event.currentTarget)}
                      >
                        <ArrowDown aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        data-remove
                        title="Entfernen"
                        aria-label={`${item.name} entfernen`}
                        onClick={(event) => remove(item, event.currentTarget)}
                      >
                        <X aria-hidden="true" />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
        <Preview section={section} items={byId} selection={selection} week={week} />
      </section>
    </div>
  );
}
