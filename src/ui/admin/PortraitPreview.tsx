import { X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Roster } from '../../lib/portrait';
import PortraitEditor, { type Team } from './PortraitEditor';
import { Button } from './shadcn/controls';

type Session = { roster: Roster; signal: AbortSignal };

export default function PortraitPreview({
  initialTeam,
  onClose
}: {
  initialTeam: Team;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [result, setResult] = useState<Session | 'expired' | 'error'>();
  const [dirty, setDirty] = useState(false);

  // Restore focus natively, but remove the private data without waiting for the queued close event.
  const close = useCallback(() => {
    dialog.current?.close();
    onClose();
  }, [onClose]);

  function requestClose() {
    if (!dirty || window.confirm('Unveröffentlichte Änderungen verwerfen und schließen?')) close();
  }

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
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          // Escape belongs to the active drag before it belongs to the dialog.
          if (!event.currentTarget.querySelector('[data-dragging]')) requestClose();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      aria-label="Menschen bei Apostel"
      className="@container m-auto max-h-[100dvh] w-full max-w-none overscroll-contain open:flex open:flex-col [@media(max-height:36rem)]:open:block bg-white text-[#173b50] backdrop:bg-[#102f40]/55 sm:max-h-[92dvh] sm:w-[min(50rem,94vw)] sm:rounded-xl"
    >
      <div className="flex items-center justify-between gap-2 px-4 pt-3 sm:px-6 @max-[16rem]:px-2">
        <p className="text-sm text-[#50616c]">
          Nach 5 Minuten oder beim Tabwechsel gehen Entwürfe verloren.
        </p>
        <Button
          size="icon"
          variant="ghost"
          className="max-h-[48px] max-w-[48px]"
          aria-label="Bearbeitung schließen"
          onClick={requestClose}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      {result && typeof result === 'object' ? (
        <PortraitEditor {...result} initialTeam={initialTeam} onDirty={setDirty} />
      ) : (
        <div className="px-4 py-4 sm:px-6 @max-[16rem]:px-2">
          {!result ? (
            <p role="status">Porträts werden aus ChurchTools geladen …</p>
          ) : result === 'expired' ? (
            <p role="alert">
              Deine Sitzung ist abgelaufen oder dir fehlt die Berechtigung.{' '}
              <a className="underline" href="/admin?bereich=menschen">
                Erneut anmelden
              </a>
            </p>
          ) : (
            <p role="alert">
              Die Porträts lassen sich gerade nicht laden. Schließe die Bearbeitung und versuche es
              noch einmal.
            </p>
          )}
        </div>
      )}
    </dialog>
  );
}
