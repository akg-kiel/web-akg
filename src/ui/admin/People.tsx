import { ArrowUpRight, ChevronRight, RefreshCw, Search } from 'lucide-react';
import { useCallback, useState, type ReactNode } from 'react';
import type { PeopleCheck } from '../../lib/server/people';
import PortraitPreview from './PortraitPreview';
import { teamLabels, teams, type Team } from './PortraitEditor';
import { Button, Input, NativeSelect } from './shadcn/controls';

const counts = [
  ['total', 'Aktiv in berücksichtigter Rolle'],
  ['individual', 'Einzeln übermittelt (staff)'],
  ['both', 'Gruppe 564 und staff'],
  ['marked', 'Freigabe für die Vorschau (Gruppe 564)']
] as const;

function roleSummary(team: PeopleCheck['council']) {
  return (
    team.roles.map(({ name, count }) => `${name} (${count})`).join(', ') ||
    'Keine Rolle berücksichtigt'
  );
}

export default function People({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [team, setTeam] = useState<Team>();
  const closePreview = useCallback(() => setTeam(undefined), []);
  const [checking, setChecking] = useState(!enabled);
  return (
    <>
      {enabled && (
        <section className="mt-2 mb-7 max-w-4xl" aria-label="Personen bearbeiten">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <p className="text-[#50616c]">Wähle den Bereich, den du bearbeiten möchtest.</p>
            <a
              href="/gemeinde/menschen#kgr"
              className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[#006c9e] hover:underline"
            >
              Auf der Website ansehen <ArrowUpRight aria-hidden="true" className="size-4" />
            </a>
          </div>
          <div className="divide-y divide-[#deeaef] rounded-xl border border-[#cedde4] bg-white">
            {teams.map((key) => (
              <button
                type="button"
                key={key}
                className="group flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-5 text-left first:rounded-t-xl last:rounded-b-xl hover:bg-[#f4fafc] sm:px-6"
                aria-haspopup="dialog"
                onClick={() => setTeam(key)}
              >
                <span>
                  <span className="block text-lg font-bold group-hover:text-[#006c9e]">
                    {teamLabels[key]}
                  </span>
                  <span className="mt-1 block text-sm text-[#50616c]">
                    {key === 'employees'
                      ? 'Büroteam für Kontakt, Aufgaben, Reihenfolge und Sichtbarkeit'
                      : 'Reihenfolge und Sichtbarkeit. Die Ämter kommen aus ChurchTools.'}
                  </span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-[#006c9e]" aria-hidden="true" />
              </button>
            ))}
          </div>
          {team && <PortraitPreview initialTeam={team} onClose={closePreview} />}
        </section>
      )}
      <details
        className="mt-4"
        open={checking}
        onToggle={(event) => setChecking(event.currentTarget.open)}
      >
        <summary className="w-fit cursor-pointer py-3 font-semibold text-[#006c9e]">
          Rollen und Freigaben in ChurchTools prüfen
        </summary>
        {checking && children}
      </details>
    </>
  );
}

export function RoleCheck({ check, refresh }: { check: PeopleCheck; refresh: () => void }) {
  const { council, employees, offers } = check;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const granted = offers.filter((offer) => offer.roles.length > 0).length;
  const search = query.trim().toLowerCase();
  const matches = offers.filter(({ name, roles }) => {
    if (filter === 'granted' && !roles.length) return false;
    if (filter === 'missing' && roles.length) return false;
    return name.toLowerCase().includes(search);
  });

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[#50616c]">Die Prüfung selbst veröffentlicht nichts.</p>
        <Button variant="outline" className="max-w-full" onClick={refresh}>
          <RefreshCw aria-hidden="true" /> Erneut prüfen
        </Button>
      </div>
      <div className="grid rounded-xl border border-[#cedde4] bg-white lg:grid-cols-2">
        <section className="min-w-0 border-b border-[#cedde4] px-4 py-5 sm:px-6 lg:border-r lg:border-b-0">
          <h2 className="text-lg font-bold" id="people-teams">
            Kirchengemeinderat und Hauptamtliche
          </h2>
          <p className="mt-1 text-sm text-[#50616c]">
            Wer in beiden Gruppen mitarbeitet, zählt in beiden Spalten.
          </p>
          <table
            aria-labelledby="people-teams"
            className="mt-4 w-full table-fixed text-right text-sm tabular-nums sm:text-base"
          >
            <thead>
              <tr className="text-[#50616c]">
                <th scope="col" className="w-3/5 py-2 text-left font-medium">
                  Prüfung
                </th>
                <th scope="col">
                  <abbr className="no-underline" title="Kirchengemeinderat">
                    KGR
                  </abbr>
                </th>
                <th scope="col" aria-label="Hauptamtliches Team">
                  Team
                </th>
              </tr>
            </thead>
            <tbody>
              {counts.map(([key, label]) => (
                <tr key={key} className="border-t border-[#deeaef] last:font-bold">
                  <th scope="row" className="py-3 text-left [font-weight:inherit]">
                    {label}
                  </th>
                  <td>{council[key]}</td>
                  <td>{employees[key]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 rounded-lg bg-[#eaf3f7] p-4 text-sm">
            <h3 className="font-bold">Wer ist auf der Website zu sehen?</h3>
            <p className="mt-1">
              Wer eine der berücksichtigten Rollen hat und in Gruppe 564 aktiv ist, erscheint mit
              vollständigem Namen und aktuellem Foto in der Vorschau. Ausgeblendete Personen bleiben
              verborgen. Änderungen in ChurchTools gelten ab dem nächsten Seitenaufruf.
            </p>
            <p className="mt-2">
              Fehlt die Freigabe? Schick der Person den Link zur{' '}
              <a
                href="https://akg-kiel.church.tools/publicgroup/564"
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-[#00648e] underline underline-offset-2"
              >
                Selbstanmeldung für Gruppe 564
              </a>
              .
            </p>
            <p className="mt-2">
              Für akg-kiel.de bleibt die zusätzliche Einzelübermittlung (staff) erforderlich.
            </p>
          </div>
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer py-3 font-semibold text-[#006c9e]">
              Welche Rollen zählen?
            </summary>
            <p>
              <strong>KGR (23):</strong> {roleSummary(council)}
            </p>
            <p className="mt-1">
              <strong>Hauptamtliche (115):</strong> {roleSummary(employees)}
            </p>
            <p className="mt-2 text-[#50616c]">
              Im KGR steht „Leitung“ für den Vorsitz, „Co-Leitung“ für die Stellvertretung und
              „Kontakt im KGR“ für den ständigen Beisitz.
            </p>
          </details>
        </section>
        <section className="min-w-0 px-4 py-5 sm:px-6">
          <h2 id="people-offers" className="text-lg font-bold">
            Ansprechpersonen für Gruppen
          </h2>
          {offers.length === 0 ? (
            <p className="mt-3">Zurzeit gibt es keine öffentlichen Angebote.</p>
          ) : (
            <>
              <p className="mt-1 text-sm text-[#50616c]">
                Für {granted} von {offers.length} Angeboten hat ChurchTools Rollen freigegeben. Die
                Liste zeigt keine persönlichen Freigaben.
              </p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <div className="relative min-w-0">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#50616c]"
                  />
                  <Input
                    type="search"
                    className="pl-9"
                    placeholder="Gruppe suchen"
                    aria-label="Gruppe suchen"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </div>
                <NativeSelect
                  aria-label="Rollenfreigabe"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                >
                  <option value="all">Alle Gruppen</option>
                  <option value="missing">Ohne Freigabe ({offers.length - granted})</option>
                  <option value="granted">Mit Freigabe ({granted})</option>
                </NativeSelect>
              </div>
              <p className="mt-3 text-sm text-[#50616c]" role="status">
                {matches.length
                  ? matches.length + ' Treffer'
                  : 'Keine Gruppe passt zu deiner Suche.'}
              </p>
              {matches.length > 0 && (
                <ul
                  aria-labelledby="people-offers"
                  tabIndex={0}
                  className="mt-1 max-h-80 divide-y divide-[#deeaef] overflow-y-auto pe-2 lg:max-h-96"
                >
                  {matches.map(({ name, roles }, i) => (
                    <li
                      key={i}
                      className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3"
                    >
                      <span className="font-semibold">{name}</span>
                      {roles.length ? (
                        <span className="text-sm text-[#50616c]">{roles.join(', ')}</span>
                      ) : (
                        <span className="text-sm font-medium text-[#99410f]">
                          Keine Rollenfreigabe
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}
