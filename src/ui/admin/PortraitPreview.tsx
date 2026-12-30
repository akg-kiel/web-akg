import { LockKeyhole, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Portraits } from '../../lib/server/people';
import { Button } from './shadcn/controls';

function Portrait({ name, photo, compact }: Portraits['employees'][number] & { compact: boolean }) {
  const [failed, setFailed] = useState(false);
  const size = compact ? 'size-16' : 'size-24 sm:size-28';
  return (
    <li
      className={
        compact ? 'flex items-center gap-4' : 'flex flex-col items-center gap-3 text-center'
      }
    >
      {photo && !failed ? (
        <img
          className={`${size} shrink-0 rounded-tr-[35%] object-cover`}
          src={photo}
          alt=""
          onError={() => setFailed(true)}
        />
      ) : (
        <span
          aria-hidden="true"
          className={`${size} grid shrink-0 place-items-center rounded-tr-[35%] bg-[#eaf3f7] text-2xl font-bold`}
        >
          {name.slice(0, 1)}
        </span>
      )}
      <span className="min-w-0 text-balance font-semibold leading-snug">{name}</span>
    </li>
  );
}

function Team({
  title,
  people,
  compact = false
}: {
  title: string;
  people: Portraits['employees'];
  compact?: boolean;
}) {
  return (
    <section>
      <h3 className="mb-5 text-xl font-bold tracking-tight sm:text-2xl">{title}</h3>
      {people.length ? (
        <ul
          className={
            compact
              ? 'grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3'
              : 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))] gap-x-4 gap-y-7'
          }
        >
          {people.map((person, index) => (
            <Portrait key={index} {...person} compact={compact} />
          ))}
        </ul>
      ) : (
        <p>Für diesen Bereich liegen keine vollständigen Profile zur internen Ansicht vor.</p>
      )}
    </section>
  );
}

export default function PortraitPreview({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [result, setResult] = useState<Portraits | 'expired' | 'error'>();

  useEffect(() => {
    const element = dialog.current!;
    const controller = new AbortController();
    const close = () => element.close();
    element.showModal();

    // Don't retain a portrait sheet in a background tab or on an unattended screen.
    const expiry = setTimeout(close, 5 * 60_000);
    window.addEventListener('pagehide', close);
    document.addEventListener('visibilitychange', close);
    async function load() {
      try {
        const response = await fetch('/admin/portraits', {
          method: 'POST',
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)])
        });
        if (response.status === 401) return setResult('expired');
        if (!response.ok) throw new Error();
        setResult((await response.json()) as Portraits);
      } catch {
        if (!controller.signal.aborted) setResult('error');
      }
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(expiry);
      window.removeEventListener('pagehide', close);
      document.removeEventListener('visibilitychange', close);
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="portraits-title"
      className="m-auto max-h-[92dvh] w-[min(60rem,94vw)] max-w-none overscroll-contain rounded-xl bg-white text-[#173b50] backdrop:bg-[#102f40]/55"
    >
      <div className="sticky top-0 flex items-center justify-between gap-2 bg-[#eaf3f7] px-4 py-4 sm:px-8 sm:py-5">
        <div>
          <p className="mb-1 flex items-center gap-2 text-sm font-medium">
            <LockKeyhole className="size-4 shrink-0" aria-hidden="true" /> Nur für die Redaktion
          </p>
          <h2
            id="portraits-title"
            className="text-2xl font-bold leading-tight tracking-tight sm:text-3xl"
          >
            Menschen bei Apostel
          </h2>
        </div>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Vorschau schließen"
          onClick={() => dialog.current?.close()}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      <div className="space-y-8 px-4 py-6 sm:px-8 sm:py-8">
        {!result ? (
          <p role="status">Porträts werden aus ChurchTools geladen …</p>
        ) : result === 'expired' ? (
          <p role="alert">
            Deine Sitzung ist abgelaufen.{' '}
            <a className="underline" href="/admin?bereich=menschen">
              Erneut anmelden
            </a>
          </p>
        ) : result === 'error' ? (
          <p role="alert">
            Die Porträts lassen sich gerade nicht laden. Schließe die Vorschau und versuche es noch
            einmal.
          </p>
        ) : (
          <>
            <Team title="Hauptamtliches Team" people={result.employees} />
            <hr className="border-[#d6e2e8]" />
            <Team title="Kirchengemeinderat" people={result.council} compact />
            <p className="text-sm text-[#50616c]">
              Interne Ansicht aus ChurchTools. Wer in beiden Teams mitarbeitet, erscheint zweimal.
              Die Vorschau schließt sich beim Tabwechsel oder nach fünf Minuten.
            </p>
          </>
        )}
      </div>
    </dialog>
  );
}
