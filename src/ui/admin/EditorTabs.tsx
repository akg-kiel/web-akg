import { memo, useEffect, useState } from 'react';
import type { Section } from '../../lib/featured';
import type { EditorData } from '../../lib/server/editor-data';
import { siteName } from '../../lib/site';
import Dashboard from './Dashboard';
import { Button } from './shadcn/controls';

const tabs = [
  { section: 'groups', label: 'Gruppen', href: '/admin' },
  { section: 'news', label: 'Beiträge', href: '/admin?bereich=beitraege' }
] as const;

type Props = {
  section: Section;
  editor: EditorData | null;
};

export default function EditorTabs({ section, editor }: Props) {
  const [active, setActive] = useState(section);

  useEffect(() => {
    function restore() {
      setActive(
        new URL(location.href).searchParams.get('bereich') === 'beitraege' ? 'news' : 'groups'
      );
    }
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);

  useEffect(() => {
    document.title = (active === 'news' ? 'Beiträge' : 'Gruppen') + ' · ' + siteName;
  }, [active]);

  return (
    <>
      <nav
        aria-label="Startseite bearbeiten"
        className="mb-6 flex gap-6 border-b border-[#cedde4] font-semibold"
      >
        {tabs.map((tab) => (
          <a
            key={tab.section}
            href={tab.href}
            aria-current={active === tab.section ? 'page' : undefined}
            onClick={(event) => {
              if (
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.altKey ||
                event.shiftKey
              )
                return;
              event.preventDefault();
              if (tab.section === active) return;
              history.pushState(null, '', tab.href);
              setActive(tab.section);
            }}
          >
            {tab.label}
          </a>
        ))}
      </nav>
      {/* Keep drafts and filters in their own mounted editors across history changes. */}
      {tabs.map((tab) => (
        <div key={tab.section} hidden={active !== tab.section}>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {tab.label} auf der Startseite
          </h1>
          <Panel tab={tab} initial={tab.section === section ? editor : undefined} />
        </div>
      ))}
    </>
  );
}

// The requested panel is server-rendered. Warm the other after hydration without blocking it.
const Panel = memo(function Panel({
  tab,
  initial
}: {
  tab: (typeof tabs)[number];
  initial?: EditorData | null;
}) {
  const { section, label, href } = tab;
  const [data, setData] = useState(initial);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    if (data !== undefined) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/admin/selection?section=' + section, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
          cache: 'no-store'
        });
        if (response.status === 401 || response.status === 403) setExpired(true);
        if (!response.ok) throw new Error();
        setData((await response.json()) as EditorData);
      } catch {
        if (!controller.signal.aborted) setData(null);
      }
    }
    void load();
    return () => controller.abort();
  }, [data, section]);

  if (data) return <Dashboard section={section} {...data} />;
  return (
    <div className="mt-5 min-h-64 rounded-xl border border-[#cedde4] bg-white p-6">
      {data === undefined ? (
        <p role="status">{label} werden geladen …</p>
      ) : expired ? (
        <p role="alert">
          Deine Sitzung ist abgelaufen.{' '}
          <a className="underline" href={href}>
            Erneut anmelden
          </a>
        </p>
      ) : (
        <>
          <p role="alert">
            Die Auswahl lässt sich gerade nicht laden. Deine gespeicherte Auswahl bleibt erhalten.
          </p>
          <Button variant="outline" className="mt-4" onClick={() => setData(undefined)}>
            Erneut versuchen
          </Button>
        </>
      )}
    </div>
  );
});
