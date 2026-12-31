import { ArrowDown, ArrowUp, Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { taskLimit, validTask, type Roster, type RosterEntry } from '../../lib/portrait';
import { Button, Input } from './shadcn/controls';

const teams = ['employees', 'council'] as const;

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

function Team({
  team,
  people,
  onChange
}: {
  team: (typeof teams)[number];
  people: RosterEntry[];
  onChange: (people: RosterEntry[]) => void;
}) {
  const [announcement, setAnnouncement] = useState('');
  const employees = team === 'employees';
  const title = employees ? 'Hauptamtliches Team' : 'Kirchengemeinderat';

  function update(index: number, change: { task: string } | { hidden: boolean }) {
    const next = [...people];
    next[index] = { ...people[index], ...change };
    onChange(next);
  }

  function move(index: number, offset: -1 | 1, button: HTMLButtonElement) {
    const target = index + offset;
    if (target < 0 || target >= people.length) return;
    const next = [...people];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
    setAnnouncement(`${people[index].name} auf Platz ${target + 1} von ${people.length}.`);
    requestAnimationFrame(() => {
      button.focus();
      button.scrollIntoView({ block: 'nearest' });
    });
  }

  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 id={team} className="text-lg font-bold">
          {title}
        </h3>
        <span className="text-sm text-[#50616c] tabular-nums">
          {people.filter((person) => !person.hidden).length} von {people.length} sichtbar
        </span>
      </div>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {!people.length ? (
        <p className="mt-1 text-sm">Für dieses Team liegen keine bestätigten Porträts vor.</p>
      ) : (
        <>
          <p id={`${team}-hint`} className="mt-1 text-sm text-[#50616c]">
            {employees
              ? `Aufgabenbereich (optional): bis zu ${taskLimit} Zeichen, ohne Links oder Kontaktdaten.`
              : 'Die Aufgaben ergeben sich aus den Rollen in ChurchTools.'}
          </p>
          <ol
            role="list"
            aria-labelledby={team}
            className="mt-3 divide-y divide-[#deeaef] border-y border-[#deeaef]"
          >
            {people.map((person, index) => {
              const { key, name, task, hidden } = person;
              const invalid = employees && !validTask(task);
              return (
                <li
                  key={key}
                  className="grid grid-cols-1 items-center gap-x-4 gap-y-2 py-3 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
                >
                  <div className="flex items-center gap-3">
                    <Portrait name={name} photo={person.photo} />
                    <div className="min-w-0 leading-snug">
                      <p className="font-semibold">{name}</p>
                      {hidden && <p className="text-sm font-medium text-[#99410f]">Ausgeblendet</p>}
                    </div>
                  </div>
                  {employees ? (
                    <div className="min-w-0">
                      <Input
                        aria-label={`Aufgabenbereich für ${name}`}
                        aria-invalid={invalid}
                        aria-describedby={invalid ? `task-error-${index}` : 'employees-hint'}
                        placeholder="Aufgabenbereich"
                        autoComplete="off"
                        maxLength={taskLimit}
                        value={task}
                        onChange={(event) => update(index, { task: event.target.value })}
                      />
                      {invalid && (
                        <p id={`task-error-${index}`} className="mt-1 text-sm text-[#962b22]">
                          Bitte nur Text ohne Links, Kontaktdaten, &lt;, &gt; oder @ eingeben.
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm text-[#50616c]">{task || 'Keine Aufgabe hinterlegt'}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-y-1">
                    <Button
                      variant="ghost"
                      className="mr-auto max-w-full text-[#006c9e]"
                      aria-label={`${name} ${hidden ? 'einblenden' : 'ausblenden'}`}
                      onClick={() => {
                        update(index, { hidden: !hidden });
                        setAnnouncement(`${name} ${hidden ? 'eingeblendet' : 'ausgeblendet'}.`);
                      }}
                    >
                      {hidden ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
                      {hidden ? 'Einblenden' : 'Ausblenden'}
                    </Button>
                    <div className="flex">
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Nach oben"
                        aria-label={`${name} nach oben`}
                        aria-disabled={index === 0}
                        onClick={(event) => move(index, -1, event.currentTarget)}
                      >
                        <ArrowUp aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Nach unten"
                        aria-label={`${name} nach unten`}
                        aria-disabled={index === people.length - 1}
                        onClick={(event) => move(index, 1, event.currentTarget)}
                      >
                        <ArrowDown aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}

// Only the ordered editorial settings belong in the request, never names, photos or KGR roles.
function settings({ version, employees, council }: Roster) {
  return JSON.stringify({
    version,
    employees: employees.map(({ key, hidden, task }) => ({ key, hidden, task })),
    council: council.map(({ key, hidden }) => ({ key, hidden }))
  });
}

export default function PortraitEditor({
  roster,
  signal
}: {
  roster: Roster;
  signal: AbortSignal;
}) {
  const [published, setPublished] = useState(roster);
  const [draft, setDraft] = useState(roster);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const body = settings(draft);
  const dirty = body !== settings(published);
  const invalid = draft.employees.some(({ task }) => !validTask(task));

  const status = invalid
    ? 'Bitte prüfe die Aufgabenbereiche.'
    : dirty
      ? 'Unveröffentlichte Änderungen'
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
        body,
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
      <fieldset disabled={busy} className="min-w-0 space-y-6 px-4 pb-5 sm:px-8 @max-[16rem]:px-2">
        <legend className="sr-only">Porträts bearbeiten</legend>
        {teams.map((team) => (
          <Team
            key={team}
            team={team}
            people={draft[team]}
            onChange={(people) => edit({ ...draft, [team]: people })}
          />
        ))}
      </fieldset>
      <div className="bottom-0 flex flex-wrap items-center justify-between gap-2 border-t border-[#cedde4] bg-[#f4f7f8] px-4 py-3 sm:px-8 @min-[18rem]:sticky @max-[16rem]:px-2">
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
