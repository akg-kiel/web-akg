import { LockKeyhole, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Roster } from '../../lib/portrait';
import PortraitEditor from './PortraitEditor';
import { Button } from './shadcn/controls';

type Session = { roster: Roster; signal: AbortSignal };

export default function PortraitPreview({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [result, setResult] = useState<Session | 'expired' | 'error'>();

  // Restore focus natively, but remove the private data without waiting for the queued close event.
  const close = useCallback(() => {
    dialog.current?.close();
    onClose();
  }, [onClose]);

  useEffect(() => {
    const controller = new AbortController();
    dialog.current!.showModal();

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
        if (response.status === 401 || response.status === 403) return setResult('expired');
        if (!response.ok) throw new Error();
        const roster = (await response.json()) as Roster;
        if (
          !Number.isSafeInteger(roster.version) ||
          !Array.isArray(roster.employees) ||
          !Array.isArray(roster.council)
        )
          throw new Error();
        setResult({ roster, signal: controller.signal });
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
  }, [close]);

  return (
    <dialog
      ref={dialog}
      onCancel={close}
      aria-labelledby="portraits-title"
      className="@container m-auto max-h-[92dvh] w-[min(60rem,94vw)] max-w-none scroll-pb-[min(12rem,30dvh)] overscroll-contain rounded-xl bg-white text-[#173b50] backdrop:bg-[#102f40]/55"
    >
      <div className="flex items-center justify-between gap-2 bg-[#eaf3f7] px-4 py-3 sm:px-8 @max-[16rem]:px-2">
        <h2
          id="portraits-title"
          className="text-xl font-bold leading-tight tracking-tight sm:text-2xl"
        >
          Menschen bei Apostel
        </h2>
        <Button
          size="icon"
          variant="ghost"
          className="max-h-[48px] max-w-[48px]"
          aria-label="Vorschau schließen"
          onClick={close}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      <div className="px-4 py-4 sm:px-8 @max-[16rem]:px-2">
        {!result ? (
          <p role="status">Porträts werden aus ChurchTools geladen …</p>
        ) : result === 'expired' ? (
          <p role="alert">
            Deine Sitzung ist abgelaufen oder dir fehlt die Berechtigung.{' '}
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
          <p className="flex items-start gap-2 text-sm text-[#50616c]">
            <LockKeyhole
              className="mt-0.5 size-4 shrink-0 @max-[16rem]:hidden"
              aria-hidden="true"
            />
            Die Vorschau schließt sich beim Tabwechsel oder nach fünf Minuten. Beim Schließen wird
            dein Entwurf verworfen.
          </p>
        )}
      </div>
      {result && typeof result === 'object' && <PortraitEditor {...result} />}
    </dialog>
  );
}
