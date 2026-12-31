import { RefreshCw, Search, UsersRound } from 'lucide-react';
import { useState } from 'react';
import type { PeopleCheck } from '../../lib/server/people';
import PortraitPreview from './PortraitPreview';
import { Button, Input, NativeSelect } from './shadcn/controls';

const counts = [
  ['total', 'Aktiv mit freigegebener Rolle'],
  ['individual', 'Einzeln übermittelt (staff)'],
  ['marked', 'In Gruppe 564'],
  ['both', 'Gruppe 564 und staff']
] as const;

function roleSummary(team: PeopleCheck['council']) {
  return (
    team.roles.map(({ name, count }) => `${name} (${count})`).join(', ') ||
    'Keine Rolle freigegeben'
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
                <UsersRound aria-hidden="true" /> Porträts ansehen
              </Button>
              <p className="mt-2 text-sm text-[#50616c]">
                Die interne Ansicht kann weitere Personen zeigen, die auf der Website noch nicht zu
                sehen sind.
              </p>
              {preview && <PortraitPreview onClose={() => setPreview(false)} />}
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
            {council.individual + employees.individual === 0 &&
              council.total + employees.total > 0 && (
                <p className="mt-1">
                  Für diese Teams gibt es keine Einzelübermittlung (staff). Sie bleibt für den
                  späteren Betrieb auf akg-kiel.de erforderlich.
                </p>
              )}
            <p className="mt-1">
              Auf der öffentlichen Vorschauseite erscheinen nur die ausdrücklich bestätigten
              Porträts. Die Rolle und der Eintrag in Gruppe 564 müssen weiterhin aktiv sein.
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
              Aus diesen Rollen leiten wir keine Aufgaben wie Pastorat, Gemeindebüro oder Vorsitz
              ab.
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
