import { ArrowDownUp, Check, LockKeyhole, Pencil } from 'lucide-react';
import { type Ref, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { taskLimit, validTask, type Roster, type RosterEntry } from '../../lib/portrait';
import PortraitOrder from './PortraitOrder';
import { Button } from './shadcn/controls';

export const teams = ['council', 'employees'] as const;
export const teamLabels = { employees: 'Hauptamtliche', council: 'Kirchengemeinderat' };
export type Team = keyof typeof teamLabels;

function Portrait({ name, photo }: Pick<RosterEntry, 'name' | 'photo'>) {
  const [failed, setFailed] = useState(false);
  return photo && !failed ? (
    <img
      className="size-11 shrink-0 rounded-tr-[35%] object-cover @max-[16rem]:size-7"
      src={photo}
      alt=""
      onError={() => setFailed(true)}
    />
  ) : (
    <span className="grid size-11 shrink-0 place-items-center rounded-tr-[35%] bg-[#eaf3f7] text-xl font-bold @max-[16rem]:size-7">
      <span aria-hidden="true">{name.slice(0, 1)}</span>
      <span className="sr-only">Kein Foto</span>
    </span>
  );
}

function Task({ person, onChange }: { person: RosterEntry; onChange: (value: string) => void }) {
  const { name, task } = person;
  const hintId = useId();
  const [editing, setEditing] = useState(!validTask(task));
  const trigger = useRef<HTMLButtonElement>(null);
  const invalid = !validTask(task);

  function finish() {
    setEditing(false);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        hidden={editing}
        aria-label={`Aufgabe für ${name} bearbeiten: ${task || 'Aufgabe ergänzen'}`}
        className="min-h-11 w-full cursor-pointer text-left text-sm text-[#006c9e] hover:underline"
        onClick={() => setEditing(true)}
      >
        {task || 'Aufgabe ergänzen'} <Pencil aria-hidden="true" className="ml-1 inline size-3.5" />
      </button>
      {editing && (
        <div className="mt-1">
          <div className="flex items-start gap-1">
            <textarea
              autoFocus
              aria-label={`Aufgabenbereich für ${name}`}
              aria-invalid={invalid}
              aria-describedby={hintId}
              rows={2}
              maxLength={taskLimit}
              value={task}
              className="min-w-0 flex-1 rounded-md border border-[#788e9a] bg-white p-2 text-base"
              onChange={(event) => onChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  if (!invalid) finish();
                }
              }}
            />
            <Button
              variant="outline"
              size="icon"
              aria-label={`Aufgabe für ${name} übernehmen`}
              disabled={invalid}
              onClick={finish}
            >
              <Check aria-hidden="true" />
            </Button>
          </div>
          <p
            id={hintId}
            className={`mt-1 text-sm ${invalid ? 'text-[#962b22]' : 'text-[#50616c]'}`}
          >
            {invalid
              ? 'Nur eine Zeile ohne Links, Kontaktdaten, <, > oder @.'
              : `${task.length} von ${taskLimit} Zeichen`}
          </p>
        </div>
      )}
    </>
  );
}

function SwitchTrack({ checked }: { checked: boolean }) {
  return (
    <span
      className={`flex h-6 w-10 items-center rounded-full border p-0.5 ${checked ? 'justify-end border-[#006c9e] bg-[#006c9e]' : 'border-[#788e9a] bg-white'}`}
    >
      <span
        className={`size-4 rounded-full border ${checked ? 'border-white bg-white' : 'border-[#50616c] bg-[#50616c]'}`}
      />
    </span>
  );
}

function LockedPerson({ name, ref }: { name: string; ref?: Ref<HTMLButtonElement> }) {
  const hint = useId();
  const reason = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    reason.current?.scrollIntoView({ block: 'nearest' });
    // Escape dismisses even a hover-only tooltip before it reaches the dialog.
    function dismiss(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
    document.addEventListener('keydown', dismiss, true);
    return () => document.removeEventListener('keydown', dismiss, true);
  }, [open]);

  return (
    <li
      className="relative py-3"
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') setOpen(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse' && !event.currentTarget.matches(':focus-within'))
          setOpen(false);
      }}
    >
      {/* Keep the disabled switch focusable so touch and keyboard users get the same reason. */}
      <button
        ref={ref}
        type="button"
        role="switch"
        aria-checked={false}
        aria-disabled="true"
        aria-describedby={hint}
        className="flex min-h-11 w-full cursor-help items-center gap-3 rounded-md text-left @max-[16rem]:flex-wrap"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(event) => {
          event.currentTarget.focus();
          setOpen(true);
        }}
      >
        <span className="grid size-11 shrink-0 place-items-center rounded-tr-[35%] bg-[#edf3f6] text-[#50616c] @max-[16rem]:size-7">
          <LockKeyhole aria-hidden="true" className="size-5" />
        </span>
        <span className="min-w-0 flex-1 basis-24">
          <span className="block font-semibold leading-snug">{name}</span>
          <span className="block text-sm text-[#50616c]">Ohne Freigabe</span>
        </span>
        <span className="grid size-11 shrink-0 place-items-center opacity-60">
          <SwitchTrack checked={false} />
        </span>
      </button>
      <p
        id={hint}
        ref={reason}
        role="tooltip"
        hidden={!open}
        className="rounded-md bg-[#173b50] px-3 py-2 text-sm text-white @min-[40rem]:absolute @min-[40rem]:top-1/2 @min-[40rem]:right-14 @min-[40rem]:max-w-80 @min-[40rem]:-translate-y-1/2"
      >
        Die Freigabe fehlt: keine aktive Mitgliedschaft in der ChurchTools-Gruppe 564.
      </p>
    </li>
  );
}

function OfficePicker({
  people,
  onSelect
}: {
  people: RosterEntry[];
  onSelect: (index: number, selected: boolean) => void;
}) {
  return (
    <div className="@min-[18rem]:min-h-36 @min-[18rem]:overflow-y-auto">
      <h3 className="font-bold">Büroteam auf der Kontaktseite</h3>
      <p className="mt-1 mb-3 text-sm text-[#50616c]">
        Wähle aus, wer auch unter „Kontakt“ erscheint. Reihenfolge und Aufgaben entsprechen der
        Teamseite.
      </p>
      <ol
        role="list"
        aria-label="Büroteam"
        className="mx-1 divide-y divide-[#deeaef] border-t border-[#deeaef]"
      >
        {people.map(({ key, name, photo, task, hidden, office }, index) => (
          <li key={key}>
            <label className="flex cursor-pointer items-center gap-3 rounded-md py-3 pr-2 has-checked:bg-[#edf6fa] has-disabled:cursor-default @max-[16rem]:flex-wrap">
              <Portrait name={name} photo={photo} />
              <span className="min-w-0 flex-1 basis-24">
                <span className="block font-semibold leading-snug">{name}</span>
                {task && <span className="mt-1 block text-sm text-[#50616c]">{task}</span>}
                {hidden && (
                  <span className="block text-sm text-[#99410f]">Auf der Website ausgeblendet</span>
                )}
              </span>
              <input
                type="checkbox"
                checked={!!office && !hidden}
                disabled={hidden}
                aria-label={name + ' im Büroteam'}
                className="size-5 shrink-0 cursor-pointer accent-[#006c9e] disabled:cursor-default"
                onChange={(event) => onSelect(index, event.target.checked)}
              />
            </label>
          </li>
        ))}
      </ol>
    </div>
  );
}

function TeamList({
  team,
  people,
  missingConsent,
  incomplete,
  onChange
}: {
  team: Team;
  people: RosterEntry[];
  missingConsent: string[];
  incomplete: number;
  onChange: (people: RosterEntry[]) => void;
}) {
  const [mode, setMode] = useState<'list' | 'sort' | 'office'>('list');
  const firstLocked = useRef<HTMLButtonElement>(null);
  const total = people.length + missingConsent.length + incomplete;
  const employees = team === 'employees';

  const officeCount = people.filter((person) => person.office && !person.hidden).length;

  function update(
    index: number,
    change: { task: string } | { hidden: boolean } | { office: boolean }
  ) {
    const next = [...people];
    next[index] = { ...people[index], ...change };
    onChange(next);
  }

  if (!total) return <p className="py-6">In diesem Bereich gibt es noch keine Einträge.</p>;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 py-3">
        <div
          className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-4 text-sm tabular-nums ${mode === 'list' && employees ? 'basis-full @min-[33rem]:basis-32' : 'basis-32'}`}
        >
          <p className="text-[#50616c]">
            {mode === 'office'
              ? `${officeCount} auf der Kontaktseite`
              : `${people.filter((person) => !person.hidden).length} von ${total} sichtbar`}
          </p>
          {mode === 'list' && missingConsent.length > 0 && (
            <button
              type="button"
              className="min-h-11 cursor-pointer rounded-md text-left font-semibold text-[#006c9e] hover:underline"
              onClick={() => firstLocked.current?.focus()}
            >
              {missingConsent.length} ohne Freigabe
              <span className="sr-only"> – zur ersten Person springen</span>
            </button>
          )}
        </div>
        {mode !== 'sort' && employees && (
          <Button
            variant="outline"
            className="max-w-full"
            disabled={!people.length}
            onClick={() => setMode(mode === 'office' ? 'list' : 'office')}
          >
            {mode === 'office' ? (
              <>
                <Check aria-hidden="true" /> Fertig
              </>
            ) : (
              `Büroteam (${officeCount})`
            )}
          </Button>
        )}
        {mode !== 'office' && (
          <Button
            variant="outline"
            className="max-w-full"
            disabled={people.length < 2}
            onClick={() => setMode(mode === 'list' ? 'sort' : 'list')}
          >
            {mode === 'list' ? <ArrowDownUp aria-hidden="true" /> : <Check aria-hidden="true" />}
            {mode === 'list' ? 'Sortieren' : 'Fertig'}
          </Button>
        )}
      </div>
      {mode === 'sort' ? (
        <PortraitOrder label={teamLabels[team]} people={people} onChange={onChange} />
      ) : mode === 'office' ? (
        <OfficePicker people={people} onSelect={(index, office) => update(index, { office })} />
      ) : (
        <ol
          role="list"
          aria-label={teamLabels[team]}
          className="relative -mx-2 divide-y divide-[#deeaef] border-t border-[#deeaef] px-2 @min-[18rem]:min-h-36 @min-[18rem]:overflow-y-auto"
        >
          {people.map((person, index) => {
            const { name, key, task, hidden } = person;
            return (
              <li key={key} className="flex items-center gap-3 py-3 @max-[16rem]:flex-wrap">
                <Portrait name={name} photo={person.photo} />
                <div className="min-w-0 flex-1 basis-24">
                  <p className="font-semibold leading-snug">{name}</p>
                  {hidden && <p className="text-sm font-medium text-[#99410f]">Ausgeblendet</p>}
                  {employees ? (
                    <Task person={person} onChange={(value) => update(index, { task: value })} />
                  ) : (
                    task && <p className="mt-1 text-sm text-[#50616c]">{task}</p>
                  )}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-label={`${name} auf der Website sichtbar`}
                  aria-checked={!hidden}
                  title={hidden ? 'Einblenden' : 'Ausblenden'}
                  className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-md"
                  onClick={() => update(index, { hidden: !hidden })}
                >
                  <SwitchTrack checked={!hidden} />
                </button>
              </li>
            );
          })}
          {missingConsent.map((name, index) => (
            <LockedPerson key={index} name={name} ref={index === 0 ? firstLocked : undefined} />
          ))}
        </ol>
      )}
    </>
  );
}

// Only the ordered editorial settings belong in the request, never names, photos or KGR roles.
function settings({ version, employees, council }: Roster) {
  return {
    version,
    employees: employees.map(({ key, hidden, task, office }) => ({
      key,
      hidden,
      task,
      office: !!office
    })),
    council: council.map(({ key, hidden }) => ({ key, hidden }))
  };
}

export default function PortraitEditor({
  roster,
  signal,
  initialTeam,
  onDirty
}: {
  roster: Roster;
  signal: AbortSignal;
  initialTeam: Team;
  onDirty: (dirty: boolean) => void;
}) {
  const [team, setTeam] = useState(initialTeam);
  const [published, setPublished] = useState(roster);
  const [draft, setDraft] = useState(roster);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const next = settings(draft);
  const previous = settings(published);
  const changed = teams.filter(
    (key) => JSON.stringify(next[key]) !== JSON.stringify(previous[key])
  );
  const { missingConsent = [], incomplete = 0 } = roster.unlisted?.[team] ?? {};
  const dirty = changed.length > 0;
  const invalid = draft.employees.some(({ task }) => !validTask(task));

  // Escape must see unsaved changes as soon as the switch shows its new state.
  useLayoutEffect(() => onDirty(dirty), [dirty, onDirty]);

  const status = invalid
    ? 'Bitte prüfe die Aufgaben unter „Hauptamtliche“.'
    : dirty
      ? 'Geändert: ' + (changed.length > 1 ? 'beide Bereiche' : teamLabels[changed[0]])
      : message || 'Keine Änderungen';

  function edit(next: Roster, status = '') {
    setDraft(next);
    setMessage(status);
    setError('');
  }

  async function publish() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/admin/portraits', {
        method: 'PUT',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
        signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)])
      });
      if (response.status === 401 || response.status === 403) {
        setError(
          'Deine Sitzung ist abgelaufen oder dir fehlt die Berechtigung. Melde dich erneut an.'
        );
        return;
      }
      if (response.status === 409) {
        setError(
          'Die Liste hat sich geändert. Öffne die Porträts erneut und nimm deine Änderungen noch einmal vor.'
        );
        return;
      }
      if (response.status === 400) {
        setError('Prüfe die Aufgabenbereiche auf ungültige Zeichen, Links oder Kontaktdaten.');
        return;
      }
      if (response.status !== 200) throw new Error();
      const { version } = (await response.json()) as { version: number };
      if (!Number.isSafeInteger(version)) throw new Error();
      const saved = {
        ...draft,
        version,
        employees: draft.employees.map((person) => ({ ...person, task: person.task.trim() }))
      };
      setPublished(saved);
      edit(saved, 'Änderungen veröffentlicht.');
    } catch {
      if (!signal.aborted)
        setError(
          'Veröffentlichung nicht bestätigt. Dein Entwurf bleibt hier erhalten. Versuche es erneut.'
        );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {/* A fieldset's anonymous inner box lets long lists overflow into the save bar. */}
      <div
        role="group"
        aria-label="Porträts bearbeiten"
        inert={busy}
        className="flex min-w-0 flex-col px-4 sm:px-6 @min-[18rem]:overflow-y-auto @max-[18rem]:shrink-0 @max-[16rem]:px-2"
      >
        <div
          className="mt-2 flex flex-wrap gap-1 rounded-lg bg-[#edf3f6] p-1"
          role="group"
          aria-label="Bereich"
        >
          {teams.map((key) => (
            <Button
              key={key}
              variant="ghost"
              aria-pressed={key === team}
              className="max-w-full flex-auto px-2"
              onClick={() => setTeam(key)}
            >
              {key === 'employees' ? (
                teamLabels[key]
              ) : (
                <>
                  <span className="@max-[27rem]:hidden">{teamLabels[key]}</span>
                  <abbr title={teamLabels[key]} className="@min-[27rem]:hidden no-underline">
                    KGR
                  </abbr>
                </>
              )}
            </Button>
          ))}
        </div>
        {incomplete > 0 && (
          <p className="mt-2 text-sm text-[#99410f]">
            {incomplete === 1
              ? '1 Profil ist unvollständig'
              : `${incomplete} Profile sind unvollständig`}
            . Prüfe die Profildaten in ChurchTools, insbesondere Vor- und Nachnamen.
          </p>
        )}
        <TeamList
          key={team}
          team={team}
          people={draft[team]}
          missingConsent={missingConsent}
          incomplete={incomplete}
          onChange={(people) => edit({ ...draft, [team]: people })}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#cedde4] bg-[#f4f7f8] px-4 py-3 sm:px-6 @max-[16rem]:px-2">
        <div className="min-w-0 flex-1 basis-52 text-sm font-medium">
          <p role="status">{busy ? 'Wird veröffentlicht …' : status}</p>
          {error && (
            <p role="alert" className="mt-1 text-[#962b22]">
              {error}
            </p>
          )}
        </div>
        <div className="flex min-w-0 flex-wrap gap-2">
          <Button
            className="max-w-full"
            variant="outline"
            disabled={!dirty || busy}
            onClick={() => edit(published, 'Änderungen verworfen.')}
          >
            Verwerfen
          </Button>
          <Button
            className="max-w-full"
            disabled={!dirty || busy || invalid}
            onClick={publish}
            aria-busy={busy}
          >
            Veröffentlichen
          </Button>
        </div>
      </div>
    </>
  );
}
