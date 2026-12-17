import { useRef, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, Check, Pin, Plus, Search, X } from 'lucide-react';
import { featuredIds, homepageSlots, poolLimit, type Selection } from '../../lib/featured';
import { Button, Input, NativeSelect } from './shadcn/controls';

export type Group = { id: string; name: string; type: string };

type EditorProps = {
  groups: Group[];
  selection: Selection;
  week: number;
  onChange: (selection: Selection) => void;
};

function GroupLabel({ group }: { group: Group }) {
  return (
    <div className="min-w-0 flex-1 leading-snug">
      <p className="font-semibold">{group.name}</p>
      <p className="text-sm text-[#50616c]">{group.type}</p>
    </div>
  );
}

function Preview({
  groups,
  selection,
  week
}: {
  groups: Map<string, Group>;
  selection: Selection;
  week: number;
}) {
  const [nextWeek, setNextWeek] = useState(false);
  const rotates =
    selection.ids.length > homepageSlots && selection.pinnedIds.length < homepageSlots;
  const ids = featuredIds(selection, week + (nextWeek ? 1 : 0));
  return (
    <section
      aria-labelledby="preview"
      className="mx-4 my-5 rounded-lg bg-[#e8f1ef] px-4 py-3 sm:mx-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="preview" tabIndex={-1} className="font-bold">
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
              href={`/angebote?angebot=${encodeURIComponent(id)}#angebot-${id}`}
              target="_blank"
              rel="noreferrer"
            >
              {groups.get(id)?.name}
              <span className="sr-only"> (neuer Tab)</span>
              <ArrowRight className="size-5 shrink-0" aria-hidden="true" />
            </a>
          </li>
        ))}
        <li>
          <a
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline underline-offset-4 hover:decoration-2"
            href="/angebote"
            target="_blank"
            rel="noreferrer"
          >
            {groups.size > 3 ? `Alle ${groups.size} Angebote und Gruppen` : 'Angebote und Gruppen'}
            <span className="sr-only"> (neuer Tab)</span>
            <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
          </a>
        </li>
      </ul>
    </section>
  );
}

export function GroupEditor({ groups, selection, week, onChange }: EditorProps) {
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const types = [...new Set(groups.map((group) => group.type))];
  const term = query.trim().toLowerCase();
  const results = groups.filter(
    (group) =>
      (!type || type === group.type) && `${group.name} ${group.type}`.toLowerCase().includes(term)
  );
  const { ids, pinnedIds } = selection;
  const allPinned = pinnedIds.length === homepageSlots;
  const byId = new Map(groups.map((group) => [group.id, group]));
  const selected = ids.map((id) => byId.get(id)!);

  function add(group: Group) {
    onChange({ ...selection, ids: [...ids, group.id] });
    setAnnouncement(`${group.name} zum Gruppenpool hinzugefügt.`);
  }

  function remove(group: Group, button: HTMLButtonElement) {
    const row = button.closest('li');
    const neighbor = row?.nextElementSibling ?? row?.previousElementSibling;
    (neighbor?.querySelector<HTMLButtonElement>('[data-remove]') ?? search.current)?.focus();
    onChange({
      ids: ids.filter((id) => id !== group.id),
      pinnedIds: pinnedIds.filter((id) => id !== group.id)
    });
    setAnnouncement(`${group.name} entfernt.`);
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
        aria-labelledby="available"
        className="min-w-0 border-b border-[#cedde4] px-4 py-5 sm:px-6 lg:border-r lg:border-b-0"
      >
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="available" className="text-lg font-bold">
            Verfügbare Gruppen
          </h2>
          <span role="status" className="text-sm whitespace-nowrap text-[#50616c] tabular-nums">
            {results.length} <span className="sr-only">Treffer</span>
          </span>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="relative min-w-0">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#50616c]"
            />
            <Input
              ref={search}
              type="search"
              className="pl-9"
              aria-label="Gruppen suchen"
              placeholder="Name oder Gruppentyp"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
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
        </div>
        <a
          className="sr-only focus:not-sr-only focus:inline-block focus:underline"
          href="#selection"
        >
          Zum Gruppenpool springen
        </a>
        {ids.length >= poolLimit && (
          <p className="mt-3 text-sm text-[#50616c]">
            Der Gruppenpool ist voll. Entferne zuerst eine Gruppe.
          </p>
        )}
        {results.length === 0 ? (
          <p className="py-6 text-sm text-[#50616c]">
            {groups.length
              ? 'Keine Treffer. Ändere den Suchbegriff oder den Gruppentyp.'
              : 'Zurzeit sind keine Gruppen verfügbar.'}
          </p>
        ) : (
          <ul
            role="list"
            aria-labelledby="available"
            tabIndex={0}
            className="mt-3 max-h-64 divide-y divide-[#deeaef] overflow-y-auto pe-1.5 lg:max-h-[27rem]"
          >
            {results.map((group) => {
              const chosen = ids.includes(group.id);
              const unavailable = chosen || ids.length >= poolLimit;
              const action = chosen ? `${group.name} ausgewählt` : `${group.name} hinzufügen`;
              return (
                <li key={group.id} className="flex items-center gap-3 py-3">
                  <GroupLabel group={group} />
                  <Button
                    variant={chosen ? 'ghost' : 'outline'}
                    size="icon"
                    aria-disabled={unavailable}
                    tabIndex={unavailable ? -1 : 0}
                    title={action}
                    aria-label={action}
                    onClick={() => !unavailable && add(group)}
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
      <section aria-labelledby="selection" className="min-w-0 py-5">
        <div className="px-4 sm:px-6">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
            <h2 id="selection" tabIndex={-1} className="text-lg font-bold">
              Gruppenpool ({ids.length})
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
              href="#preview"
            >
              Zur Vorschau springen
            </a>
          )}
          {selected.length === 0 ? (
            <p className="mt-3 text-sm text-[#50616c]">
              Ohne Auswahl erscheint nur der Link zur Übersicht. Füge eine Gruppe mit dem Plus
              hinzu.
            </p>
          ) : (
            <ol
              role="list"
              className="mt-2 max-h-72 divide-y divide-[#deeaef] overflow-y-auto pe-1.5"
            >
              {selected.map((group, index) => {
                const pinned = pinnedIds.includes(group.id);
                return (
                  <li key={group.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                    <span className="text-sm font-semibold text-[#50616c] tabular-nums">
                      {index + 1}.
                    </span>
                    <div className="min-w-0 flex-1 basis-36">
                      <GroupLabel group={group} />
                      {pinned && <p className="text-sm font-semibold text-[#006c9e]">Angeheftet</p>}
                    </div>
                    <div className="ml-auto flex items-center">
                      <Button
                        variant="ghost"
                        size="icon"
                        title={pinned ? 'Anheftung lösen' : 'Jede Woche anzeigen'}
                        aria-label={`${group.name} anheften`}
                        aria-pressed={pinned}
                        disabled={!pinned && allPinned}
                        onClick={() => togglePin(group.id)}
                      >
                        <Pin aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Nach oben"
                        aria-label={`${group.name} nach oben`}
                        aria-disabled={index === 0}
                        onClick={(event) => move(index, -1, event.currentTarget)}
                      >
                        <ArrowUp aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Nach unten"
                        aria-label={`${group.name} nach unten`}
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
                        aria-label={`${group.name} entfernen`}
                        onClick={(event) => remove(group, event.currentTarget)}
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
        <Preview groups={byId} selection={selection} week={week} />
      </section>
    </div>
  );
}
