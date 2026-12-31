import { RefreshCw, Search, UsersRound } from 'lucide-react';
import { useCallback, useState } from 'react';
import type { PeopleCheck } from '../../lib/server/people';
import PortraitPreview from './PortraitPreview';
import { Button, Input, NativeSelect } from './shadcn/controls';

const counts = [
  ['total', 'Aktiv in berücksichtigter Rolle'],
  ['individual', 'Einzeln übermittelt (staff)'],
  ['marked', 'In Gruppe 564'],
  ['both', 'Gruppe 564 und staff']
] as const;

function roleSummary(team: PeopleCheck['council']) {
  return (
    team.roles.map(({ name, count }) => `${name} (${count})`).join(', ') ||
    'Keine Rolle berücksichtigt'
  );
}

export default function People({
  check,
  refresh
}: {
  check: PeopleCheck & { portraitsEnabled?: boolean };
  refresh: () => void;
}) {
  const { council, employees, offers } = check;
  const [preview, setPreview] = useState(false);
  const closePreview = useCallback(() => setPreview(false), []);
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
      <div className="mt-2 mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[#50616c]">
          Hier prüfst du die Freigaben aus ChurchTools. Die Prüfung selbst veröffentlicht nichts.
        </p>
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
            Die Spalte „Team“ zeigt die Hauptamtlichen. Wer auch im KGR mitarbeitet, zählt in beiden
            Spalten.
          </p>
          {check.portraitsEnabled && (
            <div className="mt-5">
              <Button
                className="max-w-full"
                aria-haspopup="dialog"
                onClick={() => setPreview(true)}
              >
                <UsersRound aria-hidden="true" /> Porträts bearbeiten
              </Button>
              <p className="mt-2 text-sm text-[#50616c]">
                Lege Reihenfolge und Sichtbarkeit für jedes Team getrennt fest. Für Hauptamtliche
                kannst du einen Aufgabenbereich ergänzen.
              </p>
              {preview && <PortraitPreview onClose={closePreview} />}
            </div>
          )}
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
              Die öffentliche Vorschau zeigt nur bestätigte Personen mit aktiver Rolle, die nicht
              ausgeblendet sind. Einzelne Personen sind auch ohne Eintrag in Gruppe 564 ausdrücklich
              bestätigt.
            </p>
            <p className="mt-2">
              Für akg-kiel.de bleiben der Eintrag in Gruppe 564 und die Einzelübermittlung (staff)
              erforderlich.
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
