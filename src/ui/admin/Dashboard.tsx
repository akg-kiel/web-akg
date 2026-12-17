import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import type { Section, Selection } from '../../lib/featured';
import { PoolEditor, type PoolItem } from './PoolEditor';
import { Button } from './shadcn/controls';

type Props = {
  section: Section;
  items: PoolItem[];
  initial: Selection;
  version: number;
  week: number;
};

function sameSelection(a: Selection, b: Selection) {
  return (
    a.pinnedIds.length === b.pinnedIds.length &&
    a.pinnedIds.every((id) => b.pinnedIds.includes(id)) &&
    a.ids.length === b.ids.length &&
    a.ids.every((id, i) => id === b.ids[i])
  );
}

export default function Dashboard({ section, items, initial, version, week }: Props) {
  const news = section === 'news';
  const [published, setPublished] = useState({ selection: initial, version, week });
  const [selection, setSelection] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const dirty = !sameSelection(selection, published.selection);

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

  function discard() {
    edit(published.selection);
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
        body: JSON.stringify({ section, selection, version: published.version }),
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
          'Die Auswahl oder die verfügbaren Inhalte haben sich geändert. Notiere deine Änderungen und lade die Seite neu.'
        );
        return;
      }
      if (response.status !== 200) throw new Error();
      const result = (await response.json()) as { version: number; week: number };
      if (!Number.isSafeInteger(result.version) || !Number.isSafeInteger(result.week))
        throw new Error();
      setPublished({ selection, version: result.version, week: result.week });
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
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
        {news ? 'Beiträge' : 'Gruppen'} auf der Startseite
      </h1>
      <p className="mt-2 text-[#50616c]">
        Hefte bis zu drei {news ? 'Beiträge' : 'Gruppen'} an. Sie stehen in der Reihenfolge des
        Pools vorn. Ab vier Einträgen wechseln die übrigen Plätze jeden Montag.
      </p>
      {news && (
        <p className="mt-1 text-sm text-[#50616c]">
          {published.version === 0
            ? 'Aktuell erscheinen die drei neuesten Beiträge. Nach der ersten Veröffentlichung zählt nur noch dein Beitragspool.'
            : 'Neue Beiträge erscheinen unter „Aktuelles“. Für die Startseite nimm sie in den Pool auf.'}
        </p>
      )}
      <fieldset disabled={busy} className="mt-5 min-w-0">
        <legend className="sr-only">Anzeige auf der Startseite</legend>
        <PoolEditor
          section={section}
          items={items}
          selection={selection}
          week={published.week}
          onChange={edit}
        />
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
