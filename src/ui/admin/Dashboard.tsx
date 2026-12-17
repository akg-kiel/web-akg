import { useEffect, useState } from 'react';
import { CalendarSync, Check, ListOrdered } from 'lucide-react';
import { featuredIds, type Selection } from '../../lib/featured';
import { GroupEditor, type Group } from './GroupEditor';
import { Button } from './shadcn/controls';

type Props = {
  groups: Group[];
  initial: Selection;
  version: number;
  week: number;
};

const modes = [
  { value: 'manual', label: 'Feste Auswahl', Icon: ListOrdered },
  { value: 'weekly', label: 'Wöchentlicher Wechsel', Icon: CalendarSync }
] as const;

function sameSelection(a: Selection, b: Selection) {
  return (
    a.mode === b.mode &&
    a.pinnedId === b.pinnedId &&
    a.ids.length === b.ids.length &&
    a.ids.every((id, i) => id === b.ids[i])
  );
}

export default function Dashboard({ groups, initial, version, week }: Props) {
  const [published, setPublished] = useState({ selection: initial, version, week });
  const [selection, setSelection] = useState(initial);
  const [otherMode, setOtherMode] = useState<Selection | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const dirty = !sameSelection(selection, published.selection);
  const weekly = selection.mode === 'weekly';

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function edit(next: Selection) {
    setSelection(next);
    setMessage('');
    setError('');
  }

  function switchMode(mode: Selection['mode']) {
    // Keep both drafts while comparing modes, including the complete weekly pool.
    setOtherMode(selection);
    if (otherMode) {
      edit(otherMode);
      return;
    }
    const ids = featuredIds(
      selection,
      groups.map((group) => group.id),
      published.week
    );
    edit({ mode, ids, pinnedId: null });
  }

  function discard() {
    edit(published.selection);
    setOtherMode(null);
    setMessage('Änderungen verworfen.');
  }

  async function publish() {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const response = await fetch('/admin/selection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selection, version: published.version }),
        signal: AbortSignal.timeout(20000)
      });
      if (response.status === 401 || response.status === 403) {
        setError(
          'Deine Sitzung ist abgelaufen oder dir fehlt die Berechtigung. Melde dich erneut an.'
        );
        return;
      }
      if (response.status === 409) {
        setError(
          'Die Auswahl oder das Gruppenangebot hat sich geändert. Notiere deine Änderungen und lade die Seite neu.'
        );
        return;
      }
      if (response.status !== 200) throw new Error();
      const result = (await response.json()) as { version: number; week: number };
      if (!Number.isSafeInteger(result.version) || !Number.isSafeInteger(result.week))
        throw new Error();
      setPublished({ selection, version: result.version, week: result.week });
      setOtherMode(null);
      setMessage('Änderungen veröffentlicht.');
    } catch {
      setError(
        'Veröffentlichung nicht bestätigt. Deine Auswahl bleibt hier erhalten. Versuche es erneut.'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="text-[#173b50] [overflow-wrap:anywhere] [&_:focus-visible]:outline-3 [&_:focus-visible]:outline-offset-2 [&_:focus-visible]:outline-[#aa420d] [&_:focus]:scroll-mb-24">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Gruppen auf der Startseite</h1>
      <fieldset disabled={busy} className="mt-5 min-w-0">
        <legend className="sr-only">Anzeige auf der Startseite</legend>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pb-5">
          <div className="inline-flex rounded-lg bg-[#dfeaf0] p-1">
            {modes.map(({ value, label, Icon }) => (
              <label
                key={value}
                className="flex cursor-pointer items-center justify-center gap-2 rounded-md px-2 py-2.5 text-center text-sm leading-tight font-semibold transition-colors hover:bg-white/50 has-checked:bg-white has-checked:text-[#006c9e] has-checked:shadow-sm has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-[#aa420d] sm:px-4"
              >
                <input
                  type="radio"
                  name="mode"
                  value={value}
                  checked={selection.mode === value}
                  onChange={() => switchMode(value)}
                  className="sr-only forced-colors:not-sr-only"
                />
                <Icon className="hidden size-4 sm:block" aria-hidden="true" />
                {label}
              </label>
            ))}
          </div>
          <p className="max-w-prose flex-1 basis-80 text-sm text-[#50616c]">
            {weekly
              ? 'Bis zu drei Gruppen erscheinen pro Woche. Ab vier Gruppen wechseln sie sich ab. Eine kannst du anheften.'
              : 'Wähle bis zu drei Gruppen. Sie erscheinen in dieser Reihenfolge, bis du die Auswahl änderst.'}
            {!weekly && published.selection.mode === 'weekly' && (
              <strong>
                {' '}
                Beim Veröffentlichen ersetzt diese Auswahl den bisherigen Gruppenpool.
              </strong>
            )}
          </p>
        </div>
        <GroupEditor groups={groups} selection={selection} week={published.week} onChange={edit} />
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#f4f7f8] py-4 sm:sticky sm:bottom-0">
        <div className="min-w-0 flex-1 basis-52 text-sm font-medium">
          <p role="status" className="flex items-center gap-2">
            {busy ? (
              'Wird veröffentlicht …'
            ) : dirty ? (
              <>
                <span className="size-2 rounded-full bg-[#aa420d]" />
                Unveröffentlichte Änderungen
              </>
            ) : (
              <>
                <Check className="size-4 text-[#1a7663]" aria-hidden="true" />
                {message || 'Keine Änderungen'}
              </>
            )}
          </p>
          {error && (
            <p role="alert" className="mt-1 text-[#962b22]">
              {error}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!dirty || busy} onClick={discard}>
            Verwerfen
          </Button>
          <Button disabled={!dirty || busy} onClick={publish} aria-busy={busy}>
            Veröffentlichen
          </Button>
        </div>
      </div>
    </div>
  );
}
