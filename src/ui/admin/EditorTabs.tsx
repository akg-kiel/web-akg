import { memo, useEffect, useState } from 'react';
import { adminTab, adminTabs as tabs } from '../../lib/admin-tabs';
import type { PeopleCheck } from '../../lib/server/people';
import type { EditorData } from '../../lib/server/editor-data';
import { siteName } from '../../lib/site';
import Dashboard from './Dashboard';
import People, { RoleCheck } from './People';
import { Button } from './shadcn/controls';

type Props = {
  section: (typeof tabs)[number]['section'];
  editor: EditorData | null;
  portraitsEnabled: boolean;
};

export default function EditorTabs({ section, editor, portraitsEnabled }: Props) {
  const [active, setActive] = useState(section);

  useEffect(() => {
    function restore() {
      setActive(adminTab(new URL(location.href)).section);
    }
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);

  useEffect(() => {
    document.title = tabs.find((tab) => tab.section === active)!.label + ' · ' + siteName;
  }, [active]);

  return (
    <>
      <nav
        aria-label="Website-Redaktion"
        className="mb-6 flex flex-wrap gap-x-3 border-b border-[#cedde4] font-semibold sm:gap-x-6"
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
      {tabs.map((tab) =>
        tab.section === 'people' && active !== 'people' ? null : (
          <div key={tab.section} hidden={active !== tab.section}>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {tab.label}
              {tab.section !== 'people' && ' auf der Startseite'}
            </h1>
            {tab.section === 'people' ? (
              <People enabled={portraitsEnabled}>
                <Panel tab={tab} />
              </People>
            ) : (
              <Panel tab={tab} initial={tab.section === section ? editor : undefined} />
            )}
          </div>
        )
      )}
    </>
  );
}

// Only mount the membership check when requested; its availability must not block editing.
const Panel = memo(function Panel({
  tab,
  initial
}: {
  tab: (typeof tabs)[number];
  initial?: EditorData | null;
}) {
  const { section, label, href } = tab;
  const [data, setData] = useState<EditorData | PeopleCheck | null | undefined>(initial);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    if (data !== undefined) return;
    const controller = new AbortController();
    async function load() {
      try {
        const endpoint =
          section === 'people' ? '/admin/people' : '/admin/selection?section=' + section;
        const response = await fetch(endpoint, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
          cache: 'no-store'
        });
        if (response.status === 401 || response.status === 403) setExpired(true);
        if (!response.ok) throw new Error();
        setData((await response.json()) as EditorData | PeopleCheck);
      } catch {
        if (!controller.signal.aborted) setData(null);
      }
    }
    void load();
    return () => controller.abort();
  }, [data, section]);

  if (data && 'offers' in data)
    return <RoleCheck check={data} refresh={() => setData(undefined)} />;
  if (data && section !== 'people') return <Dashboard section={section} {...data} />;
  return (
    <div className="mt-5 min-h-64 rounded-xl border border-[#cedde4] bg-white p-6">
      {data === undefined ? (
        <p role="status">
          {section === 'people' ? 'Freigaben werden geprüft …' : label + ' werden geladen …'}
        </p>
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
            {section === 'people'
              ? 'Die ChurchTools-Freigaben lassen sich gerade nicht prüfen.'
              : 'Die Auswahl lässt sich gerade nicht laden. Deine gespeicherte Auswahl bleibt erhalten.'}
          </p>
          <Button variant="outline" className="mt-4 max-w-full" onClick={() => setData(undefined)}>
            Erneut versuchen
          </Button>
        </>
      )}
    </div>
  );
});
