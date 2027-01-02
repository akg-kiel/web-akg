# Lokale Entwicklung und technische Abnahme

## Basis und Installation

AKG-57 übernimmt `web-konzerte` main `48c64ea` nach der zusammengeführten
Stack-Migration PR #28. Die Versionen stammen aus dessen Lockfile:
Astro 7.2.10, Cloudflare-Adapter 14.2.6, React-Integration 6.0.4, React 19.2.8,
React Aria Components 1.20.0, Tailwind 4.3.2 via PostCSS und Vite+ 0.2.2.
Die Entwicklungsumgebung nutzt devenv mit Node 22 und pnpm 11 aus Nix.
React bleibt für notwendige Islands verfügbar; native HTML-Interaktion hat Vorrang.
Keine Konzert-/Mail-Logik und keine zusätzliche direkte Kalenderbibliothek werden übernommen.

[Nix](https://nix.dev/install-nix) und Bash bilden die Grundlage.
[devenv](https://devenv.sh/getting-started/) darf global installiert sein;
für diesen Einstieg die Nix-Features `nix-command` und `flakes` aktivieren.
Globale persönliche Werkzeuge wie Pi, Node oder npm-Pakete sind erlaubt, aber
keine Voraussetzung für Projektbefehle. Die devenv-Shell stellt alle benötigten
Projektwerkzeuge und Laufzeitbibliotheken bereit; darin haben die Projektversionen Vorrang.

Optional startet `./scripts/devenv.sh` devenv profilfrei über `nix run` aus der
Nixpkgs-Revision in `devenv.lock`. Nur dieser Aufruf aktiviert die Nix-Features
selbst. Der Starter ist eine lokale Komfortoption, kein projektübergreifender Standard;
alle unten gezeigten `devenv`-Aufrufe funktionieren auch mit `./scripts/devenv.sh`.

Das funktioniert ohne NixOS auf Linux und macOS; unter Windows ist WSL2 nötig.
Nixpkgs 26.05 unterstützt x86_64 und ARM64 einschließlich Intel-Macs.
Im Projektverzeichnis:

```sh
devenv up
```

`devenv.nix` stellt Node 22.23.4, pnpm 11.27.0, Bash, Coreutils, Git und curl
bereit, unter Linux zusätzlich `ldd` für die Browser-Laufzeitprüfung.
`devenv.yaml` und `devenv.lock` pinnen die Nix-Quellen. Der gemeinsame Nix-Store
ist lediglich ein Paketcache; die Werkzeuge werden keinem globalen Profil hinzugefügt.
JavaScript-Abhängigkeiten einschließlich Vite+ bleiben projektlokal in
`package.json` und `pnpm-lock.yaml`. Beim Shell-Start werden keine npm-Pakete
installiert. pnpm darf keine andere Paketmanager-Version nachladen
(`pmOnFail: error`) und installiert Abhängigkeiten nicht implizit vor Skriptaufrufen
(`verifyDepsBeforeRun: error`): Nicht synchronisierte Abhängigkeiten führen zum
Abbruch statt zu einer automatischen Installation. `enableGlobalVirtualStore: false`
hält das Installationslayout in CI und bereinigten devenv-Shells identisch. Der
paketübergreifende Content-Addressable-Store bleibt als Downloadcache nutzbar.

Chromium und Headless Shell samt Laufzeitbibliotheken kommen aus
`pkgs.playwright-driver.selectBrowsers`. Firefox, WebKit und FFmpeg werden nicht
mitinstalliert, weil die vorhandenen Tests sie nicht benötigen. Fonts und Fontconfig
kommen ebenfalls aus Nix. `PLAYWRIGHT_BROWSERS_PATH` verweist auf den Nix-Store,
nicht auf einen globalen Browser oder den gemeinsamen Playwright-Downloadcache.
Der lokale Playwright-Client ist passend zum bestehenden Nix-Pin auf **1.59.1**
angeglichen. Der Browser-Test prüft diese Versionsgleichheit vor dem Start.
Host-Abhängigkeitsprüfungen bleiben aktiviert; weder `playwright install` noch
`--with-deps`, apt oder sudo sind Teil des Projekt-Setups.

Auf Linux setzt devenv `MINIFLARE_WORKERD_PATH` auf einen Nix-Wrapper nach der
`web-konzerte`-Referenz. Dieser löst das installierte Binary dynamisch über
`wrangler → miniflare → workerd` auf und startet es mit dem Loader sowie libstdc++
aus der gepinnten Nix-Toolchain. So funktioniert Workerd auch ohne die üblichen
`/lib`-Loaderpfade. Weder npm-Binaries noch pnpm-Store oder Host werden verändert;
die Workerd-Version bleibt exakt im pnpm-Lockfile fixiert. macOS verwendet keinen
solchen Wrapper.

devenv übernimmt auch die Projektbedienung: `devenv up` startet nach dem Setup
den lokalen Entwicklungsserver; `devenv tasks run project:setup`, `project:check`,
`project:build` und `project:quality` sind die gemeinsamen Aufgaben. Check, Build,
Quality und Server hängen vom Frozen-Lockfile-Setup ab. Die JavaScript-Logik bleibt
in den portablen Paket-Skripten. Die devenv-Aufgaben rufen dafür projektlokales
`pnpm exec vp run <Aufgabe>` auf; auch die Skript-Verkettungen verwenden `vp run`.
pnpm übernimmt Installation und Lockfile, `pnpm exec` startet lediglich das lokale
VP-Binary. `vp install` und `vp env` werden nicht verwendet; zusätzlicher Task-Cache
wird nicht eingeschaltet. Es gibt keinen zweiten JavaScript-Build-Graphen in Nix.
Das Öffnen einer Shell löst weiterhin keine Installation aus.

Der lokale Worker liefert registrierte, freigegebene Fotos, Logo und Schrift direkt aus dem Assets-Binding: Der Astro-Dev-Router kann sonst für vorhandene Bilder eine HTML-404 liefern. Im gebauten Worker bleibt die normale Astro-/Cloudflare-Assetbehandlung maßgeblich.

Der Server bindet an `127.0.0.1` und erhält einen freien Port ab 4321; die URL steht
im Serverlog. Ctrl+C beendet den Vordergrund-Stack, `devenv processes down` einen
mit `devenv up -d` gestarteten Hintergrund-Stack. Der Entwicklungsprozess ist bei
`devenv test` ausgeschaltet, damit Build und Vorschau nicht mit einem zweiten
Workerd-Prozess auf dieselbe lokale SQLite-Datei zugreifen.

Die Setup-Installation richtet weiterhin den Vite+-Pre-Commit-Hook ein. Git-Kommandos im
Terminal ebenfalls innerhalb der Projekt-Shell ausführen; devenv ergänzt keine
zweiten Git-Hooks.

Toolchain-Updates erfolgen mit `devenv update nixpkgs`. Anschließend
Node-/pnpm-Version und `PLAYWRIGHT_VERSION` in der Shell prüfen, `packageManager`
sowie `devDependencies.playwright-core` bei Bedarf angleichen und
`devenv test --clean` ausführen. Änderungen an beiden Lockfiles
bewusst prüfen und übernehmen.

Die lokale Website läuft standardmäßig auf `http://127.0.0.1:4321`, bei belegtem
Port auf dem im Serverlog genannten freien Folgeport. Keine Zugangsdaten sind
für die Installation nötig. `.dev.vars.example` enthält einen leeren Token-Platzhalter
und geschlossene Freigabeschalter. Der eingeschränkte WEB-AKG-Lesezugang wurde
am 28.10.2026 ausschließlich für den Test in der ignorierten lokalen `.dev.vars`
bereitgestellt (Dateimodus 0600). Root- und generierte Kopie wurden anschließend
entfernt; keine zusätzliche dauerhafte Tokenablage. Nur `WEB_AKG_CT_API_TOKEN` wurde als `CHURCHTOOLS_TOKEN`
übernommen, nicht der separate Administrationszugang. Für die beauftragte private
Sichtprüfung waren dort `SERVICES_APPROVED=true` und `GROUPS_APPROVED=true` gesetzt;
die eingecheckte Worker-Konfiguration bleibt geschlossen. Das ist keine
öffentliche Freigabe; den Entwicklungsserver ausschließlich an `127.0.0.1` binden. Niemals Token in Quellcode, Browservariablen (`PUBLIC_*`), Logs,
Kommandoparameter oder Git übernehmen.

`pnpm exec vp run types` erzeugt `worker-configuration.d.ts` mit
`wrangler types --env-file .dev.vars.example`; echte Secrets werden dabei nicht
gelesen. Nach Änderungen an der Worker-Konfiguration erneut ausführen.

## Daten- und Veröffentlichungsgrenzen

- `SERVICES_APPROVED = "false"` bleibt geschlossen, bis „in Planung“ in der
  Gottesdienstquelle bereinigt und die Veröffentlichung ausdrücklich freigegeben ist.
- `GROUPS_APPROVED = "false"` bleibt in der öffentlichen Konfiguration geschlossen,
  bis AKG-74 fachlich bestätigt ist. Die private lokale Gruppenansicht verwendet
  nur öffentlich anonym lesbare, aktive Angebote der Typen 1/2/3/5.
- Öffentlich bleiben Personen, Mitgliederlisten, Gruppenbilder und zusätzliche Kalender aus.
- Leere/nicht verfügbare Daten bleiben echte Fehler-/Leerzustände, keine
  WordPress- oder Demo-Fallbacks.
- ChurchTools-Zugriff bleibt serverseitig. Ein erfolgreicher technischer Test
  ersetzt keine fachliche, Datenschutz- oder Rechtstextfreigabe.

## Prüfungen

Innerhalb von `devenv shell`:

```sh
pnpm exec vp run test
pnpm exec vp run check
pnpm exec vp run build
pnpm exec vp run quality
```

`devenv test --clean` führt mit bereinigter Umgebung zuerst die Aufgaben
`project:setup` und `project:quality`, dann `pnpm exec vp run test:preview` aus.
Das entspricht `pnpm install --frozen-lockfile`, `pnpm exec vp run quality` und dem
bestehenden Preview-Gate.
Damit gehören Installation, Build sowie das vollständige Browser-Gate zur selben
projektgebundenen Entwicklungsumgebung. Das bedeutet eine eigenständig
funktionierende Toolumgebung, keine Container- oder Sicherheitsisolation.

`test` nutzt Node-Test-Runner und `assert`, ohne zusätzliches Testframework.
`check` führt Tests, `vp check .` und Astro-Typprüfung aus; `quality` ruft
`vp run check` und `vp run build` auf. `build` generiert
Bindings, prüft Astro/TypeScript, baut die Website und prüft die erzeugten
Cloudflare-Dateien. Keine globale Formatierung fremder Arbeitsdateien:
gezielt `pnpm exec vp fmt <Dateien>` verwenden.

Der Build-Check prüft unter anderem den Worker-Namen `web-akg`, geschlossene
Freigaben, fehlende Produktionsrouten/Mail-Bindings, Ausschluss von `server/`
aus Assets und fehlende Token-Bindings im öffentlichen Build. Er verwirft auch
die frühere Entwurfsgalerie, ihre Exporte und die zugehörigen Stockfoto-Dateien.
Die frühere Galerie-URL muss im HTTP-Test mit 404 antworten. Das ist kein
Nachweis einer vollständigen Geheimnisprüfung oder fachlichen Freigabe.

Die GitHub-Action läuft nur für Pull Requests nach `main`, wie in der Referenz:
Checkout, Nix, devenv aus der gepinnten Nixpkgs-Revision und `devenv test --clean`.
Bei einem Fehler wiederholt CI den Preview-Test sichtbar in `devenv shell --clean`,
weil devenv 2.1 dessen Ausgabe verschluckt. Der ursprüngliche Gate-Fehler bleibt
auch dann ein Fehler, wenn der diagnostische Wiederholungslauf besteht.
Das gemeinsame Gate umfasst die Frozen-Lockfile-Installation, Quality und eine
kurzzeitige lokale gebaute Vorschau für HTTP-, axe- und Tastaturprüfungen.
Nur der devenv-Einstieg wird ins CI-Profil installiert. Die Projektwerkzeuge,
Browser und Bibliotheken kommen aus der Projekt-Shell; zusätzliche globale
Node-/pnpm-/Browser-Installationen oder Hostpakete sind nicht nötig.
Abschließend prüft CI, dass `devenv.lock` und `pnpm-lock.yaml` unverändert geblieben sind. Keine Deployment-Jobs
oder Cloudflare-Zugangsdaten in GitHub Actions. Automatische Deployments übernimmt
separat Cloudflare Workers Builds. Dessen Vite+-Build prüft Framework-Typen und
Worker-/Asset-Grenzen; Tests, Format/Lint und Browser-Prüfung liegen im GitHub-PR-Gate.

### Review-Regressionsgate

`test:preview` prüft zuerst den unveränderten öffentlichen Build: fehlende Tokens,
geschlossene Datenfreigaben und alle zur Ausgabe vorgesehenen Fotovarianten aus
`src/lib/photos.mjs`. Alle Bilder müssen 200/image-webp und den Indexierungsschutz
liefern. Fotos haben Nachweise, aber keine Vergrößerung und keine eigenen Tabstopps.
Das Browser-Gate prüft die öffentlichen Seiten auf fünf Breiten, axe bei 390 und 1440 px,
Tastatur, funktionierendes Menü ohne JavaScript, Bildausfall und 200-%-Textvergrößerung.
Danach wird dieser Server beendet. `scripts/check-offer-preview.mjs` kopiert nur
explizit benannte Quell-/Konfigurationsdateien in ein wegwerfbares Tempverzeichnis;
keine `.dev.vars`, Secrets, Repository-Metadaten oder vorhandenen Build-Artefakte.

Nur diese Kopie erhält synthetische Gottesdienste, Meldungen und Angebote – jeweils mehr als die Startseite anzeigt, damit ihre Anzeigegrenzen tatsächlich geprüft werden. Eine Foto-Freigabeüberschreibung ist nicht nötig. Ihr Worker hat einen separaten Namen, deaktivierte Preview-URLs
und einen ausschließlich an `127.0.0.1:8788` gebundenen Server. Die echten Quellen und
Deployment-Artefakte bleiben unverändert; die Kopie wird nach der Prüfung gelöscht.
Keine Fixtures oder Testschalter im produktiven Inhaltspfad. Der zweite Browserlauf
prüft alle drei Teaser-Ziele, native No-JS-Details, namens- und beschreibungsbasierte
GET-Suche und Nulltreffer/Rückkehr. Damit bleiben diese Pfade auch bei geschlossenen
öffentlichen Datenfreigaben in CI abgedeckt.

Der Wegwerf-Build initialisiert außerdem eine lokale D1-Datenbank und einen
zufälligen Testzugang. `scripts/check-admin.mjs` prüft Anmeldung, fremde Origins,
Tastatur, axe, Auswahl, Rotation, fehlgeschlagene und konkurrierende Veröffentlichungen,
die anonyme Startseite und die Sperre nach dem Abmelden.

### Validierung der vollständigen devenv-Umgebung (2026-10-30)

`./scripts/devenv.sh test --clean` ist auf ARM-Linux erfolgreich: Frozen-Lockfile-
Installation, 22 Node-Tests, Format/Lint, Astro-Typprüfung, Produktions-Build,
Cloudflare-Build-Grenzen und vollständiges Preview-/Browser-Gate. Beide Lockfiles
blieben während des Gates unverändert. Alle verwendeten Projektprogramme wurden
aus der Nix-Umgebung aufgelöst; globales Node, pnpm, devenv und Chromium waren nicht nötig.

Auf ARM-Linux wurden die Nix-Browser tatsächlich ausgeführt: HTTP-/Smoke-Prüfungen,
zwölf Seiten bei 320/390/768/1024/1440 px, axe ohne Verstöße, keine Clientfehler
oder externen Ressourcen sowie Tastatur, JavaScript-freie Fallbacks,
Bilddialog, reduzierte Bewegung und 200-%-Textgröße erfolgreich. Der frühere
Blocker durch Ubuntu-Browser und fehlende Hostbibliotheken entfällt.

Shell-Derivation, Playwright-Version und Browser-Set wurden für x86_64-Linux,
ARM-macOS und Intel-macOS erfolgreich evaluiert, dort aber nicht gebaut oder
ausgeführt. GitHub Actions und Cloudflare Workers Builds wurden nicht remote gestartet.
Die Agent-Laufzeit benötigt weiterhin nur für den Testprozess das Entfernen ihrer
unbrauchbaren `XDG_RUNTIME_DIR`-Vorgabe; das ist kein Projekt-Workaround.
Tokens, Freigabeschalter und bestehende Browser-Assertions bleiben unverändert.

### CI-Umgebungswechsel und Preview-Header (2026-11-13)

Der frische Diagnose-Push `d839649` erzeugte einen erfolgreichen Cloudflare-Build
`d0b9edac-abc4-4cb6-87fb-fab5b5cf38e7`. GitHub-Lauf `43432535047` zeigte dagegen
den zuvor versteckten Fehler: `ERR_PNPM_VERIFY_DEPS_BEFORE_RUN`, weil sich
`enableGlobalVirtualStore` zwischen Installation mit `CI=true` und dem
bereinigten Testprozess änderte. Der Fehler ist damit nicht x86-spezifisch:
`CI=true devenv test --clean` reproduzierte ihn auch auf ARM-Linux.

Die explizite Einstellung `enableGlobalVirtualStore: false` behebt diesen
Layoutwechsel, ohne Abhängigkeitsprüfung, Frozen-Lockfile oder Browser-Gate zu
umgehen. Derselbe lokale CI-Regressionslauf besteht danach mit 24 Tests,
Format/Lint, Astro ohne Fehler/Warnungen, Build und vollständigem Preview-Gate.
Der alte, vor der devenv-Migration gestagte Ubuntu-24.04-Pin wird nicht übernommen:
Die Browser kommen jetzt aus Nix und benötigen keine Playwright-Hostinstallation.

Cloudflare dokumentiert für `workers.dev`-Previews einen eigenen
`X-Robots-Tag: noindex`. Die gemeinsamen HTTP-Prüfungen erlauben nur dort diesen
Header oder die vollständige Anwendungsvorgabe `noindex, nofollow`. Lokal und auf
Custom Domains bleibt die vollständige Vorgabe Pflicht; fehlendes `noindex` wird
nirgends akzeptiert. Zwei Regressionstests sichern diese Unterscheidung ab.
Der Worker und das HTML-Metatag bleiben unverändert bei `noindex, nofollow`.

## Cloudflare-Build und lokale Laufzeit

Astro rendert statische Seiten vor; datenabhängige Routen wählen gezielt SSR mit
`export const prerender = false`. `build.client = '.'` legt Assets in `dist/`
und den Worker in `dist/server/` ab. `public/.assetsignore` schließt `server`
von der Asset-Auslieferung aus. Sessions sind deaktiviert. Slashlose URLs aus
AKG-58 haben Vorrang vor der Referenz.

Der Worker läuft vor **allen** Assets (`run_worker_first = true`) und ergänzt
`X-Robots-Tag: noindex, nofollow`, MIME-Sniffing-, Frame-, Referrer- und
Permissions-Schutz. Die CSP beschränkt Basis-URLs, Frames und Objekte; sie ist
bewusst keine vollständige Script-Allowlist. Auch abgefangene Laufzeitfehler
erhalten diese Header. Es gibt keinen Host- oder Produktionsschalter.
`noindex` schützt nicht vor unbefugtem Lesen.

Auf Nutzerwunsch vom 13.11.2026 gilt diese Indexierungssperre auch für den späteren
Produktivbetrieb, nicht nur für die Vorschau. `robots.txt` lässt Crawling zu, damit
Suchmaschinen die HTTP-/HTML-noindex-Anweisung lesen können; ein pauschales
`Disallow: /` kann stattdessen extern verlinkte URLs ohne Inhaltsprüfung im Index
belassen ([Google-Dokumentation](https://developers.google.com/search/docs/crawling-indexing/block-indexing)).
Keine Sitemap wird angeboten. Das ist kein Zugriffsschutz und garantiert weder
Unbekanntheit der URL noch sofortige Entfernung bereits bestehender Suchtreffer.

Das Kompatibilitätsdatum `2026-01-19` bleibt aus der Referenz erhalten, passend
zum fixierten Wrangler/Workerd-Stand. Zusätzlich aktiviert `fetch_iterable_type_support`
gezielt die Unterstützung für AsyncIterable-Response-Bodies (AKG-125). Ohne diesen
Schalter erkennt Astro den Worker durch `nodejs_compat` als Node, und sowohl
SSR als auch Prerendering liefern `[object Object]` statt HTML. Der Build-Check
prüft deshalb auch echte HTML-Bodies, nicht nur Status und Header. Siehe
[Astro #14511](https://github.com/withastro/astro/issues/14511) und die
[Cloudflare-Kompatibilitätsflags](https://developers.cloudflare.com/workers/configuration/compatibility-flags/).
Eine allgemeine Datumsaktualisierung muss zusammen mit dem Runtime-Upgrade geprüft werden.

Nach dem Build kann der tatsächliche Worker lokal geprüft werden:

```sh
devenv shell -- pnpm exec vp run preview --host 127.0.0.1 --port 4321
# In einem zweiten Terminal:
devenv shell -- node scripts/check-cloudflare-build.mjs --origin=http://127.0.0.1:4321
devenv shell -- node scripts/smoke.mjs http://127.0.0.1:4321
```

Für den vollständigen, selbst startenden Vorschautest nach einem erfolgreichen Build:

```sh
devenv shell -- pnpm exec vp run test:preview
```

Browser, Fonts und Bibliotheken stehen bereits in der Nix-Umgebung zur Verfügung.
Port 8787 muss frei sein. Der Test beendet seinen Server auch bei Fehlern. `playwright-core` und `axe-core` sind ausschließlich
Entwicklungsabhängigkeiten; weder Browser noch Auditbibliothek gelangen in die Website.

`pnpm exec vp run test:browser <URL>` prüft die öffentlichen Seiten bei 320/390/768/1024/1440 px, axe WCAG
2.2 A/AA auf Mobil/Desktop, Skip-Link, Menütastatur, Escape, Fokus bei Breakpointwechsel,
200-%-Textgröße, JavaScript-freie Navigation und das Ausbleiben externer Requests.
Für echte Daten die [private Live-Vorschau](churchtools.md#private-live-vorschau)
und dort den separaten Browsercheck mit `EXPECT_LIVE_CHURCHTOOLS=1` verwenden.
Er verlangt tatsächlich gerenderte Angebote, Gottesdienste und Meldungen und prüft
Beitragsseiten, Termin-Einträge, Teaser-Ziele, aufgeklappte Angebote, Suche/Nulltreffer und Zurücksetzen ohne JS.
Ohne Token bleiben die Standardtests reproduzierbar mit geschlossenen Gates.
Das ersetzt keine echte Screenreader- oder Geräteprüfung.

Build und lokale Server im selben Worktree nacheinander ausführen: parallele
Workerd-Prozesse können dieselbe lokale SQLite-State-Datei sperren
(`SQLITE_BUSY_RECOVERY`). Vor einem erneuten Build die eigenen lokalen Server
beenden; fremde Prozesse oder deren State nicht löschen.

Der optionale Laufzeitcheck prüft Header an Startseite, Datenrouten, statischen
Seiten, CSS, 404 und einem verbotenen Server-Asset sowie slashlose Weiterleitungen. Dazu kommen manuelle Tastatur-/Mobil-/Desktop-
Prüfungen der UI. Ein laufender Entwicklungsserver allein bestätigt die
Produktions-Asset-Routing-Regeln nicht.

Lokales Deployment-Paket prüfen, **ohne Upload oder Bereitstellung**:

```sh
devenv shell -- ./node_modules/.bin/vp run deploy --dry-run --outdir .wrangler/dry-run
```

`dist/` und `.wrangler/` sind generiert und werden nicht eingecheckt. Kein
Server-Bundle als öffentliches Asset veröffentlichen. Der Cloudflare-Vite-Adapter
kopiert lokale `.dev.vars` beim Build nach `dist/server/.dev.vars` für `astro preview`.
Nach Änderungen der lokalen Zugangsdaten deshalb neu bauen. Diese Datei ist nur
ein lokales Geheimnisartefakt: nicht veröffentlichen, archivieren oder als CI-Artefakt
hochladen; Dateimodus 0600 setzen. `server/` bleibt von öffentlichen Assets ausgeschlossen.
Die HTTP-Checks verlangen 404 auch für `/server/.dev.vars`, `/.dev.vars` und `/.env`.

## Cloudflare Workers Builds

Seit der Einrichtung am 2026-10-26: Worker `web-akg`, Production-Branch `main`
und automatische Branch-Previews. Es gibt kein zweites Produkt `web-akg-preview`
und kein Cloudflare-Pages-Projekt. Die Tabelle beschreibt die Soll-Konfiguration
für die Vite+-Aufgaben, nicht die aktuell im Dashboard gespeicherten Werte.

| Einstellung         | Wert                                                                          |
| ------------------- | ----------------------------------------------------------------------------- |
| Repository          | `akg-kiel/web-akg`                                                            |
| Root directory      | `/`                                                                           |
| Production: Build   | Nur `main`; `./node_modules/.bin/vp run build` mit automatischer Installation |
| Production: Deploy  | `./node_modules/.bin/vp run deploy` (startet das lokale `wrangler deploy`)    |
| Preview             | Alle Branches außer `main`; `pnpm exec wrangler preview`                      |
| Toolchain           | `PNPM_VERSION=11.27.0`; Node 22 passend zur Projektumgebung, dort 22.23.4     |
| Build-Cache         | aktiviert                                                                     |
| Worker-Hauptadresse | `workers_dev=false`, keine Domain/Route angebunden                            |
| Version-URLs        | `preview_urls=true`                                                           |

Für den Production-Trigger zuerst sicherstellen, dass die Aufgabe `deploy` auf
`main` vorhanden ist. Dann in Cloudflare unter **Settings → Build** die oben
stehenden Production-Befehle setzen und `SKIP_DEPENDENCY_INSTALL` für diesen
Build entfernen. Die Preview-Befehle nicht ändern. Eine eventuell gemeinsam
verwendete Build-Variable nicht ungeprüft für beide Pfade ändern; wenn sie
bestehen bleiben muss, den Production-Build explizit installieren lassen:

```sh
pnpm install --frozen-lockfile && ./node_modules/.bin/vp run build
```

Ein wiederhergestellter Cache ersetzt keine Installation. Der fehlgeschlagene Lauf
`84e5e34e-ec2d-4475-8558-e4b57d836b1a` vom 03.11.2026 übersprang sie und brach
bereits vor Astro mit `ERR_PNPM_VERIFY_DEPS_BEFORE_RUN` ab. pnpm 11.27.0 entsprach
in diesem Log schon `packageManager`; Node 22.23.2 erfüllte die Projektanforderung.
Das war kein erneuter Astro-Virtual-Module-Fehler. Ältere Oktober-Läufe hatten
dagegen die Astro-Kompilierung selbst übersprungen. Ein grüner Parallelpfad belegt
nicht die Korrektur des roten Pfads. Alle Check-Runs mit `?filter=all` prüfen und
Start-/Abschlussmeldungen derselben Build-ID nicht doppelt zählen.

Cloudflare verwendet seine eigene Build-Umgebung, nicht devenv; die Worker-Runtime
bleibt workerd. Nach erfolgreichem Astro-Build findet Wrangler automatisch
`dist/server/wrangler.json` über `.wrangler/deploy/config.json`. Ein explizites
`--config` ist nicht erforderlich; ungebündeltes `src/worker.ts` ist kein Ersatz.
Die Aufgabe `deploy` veröffentlicht den bereits gebauten Worker; sie baut nicht
neu und ist nicht für Feature-Branches gedacht. Der Cloudflare-Preview-Befehl
bleibt `pnpm exec wrangler preview`. Die Projektaufgabe `preview` startet
stattdessen nur einen lokalen Astro-Server.

Der vorhandene, vom Nutzer gewählte Cloudflare-Build-Token bleibt in Cloudflare;
keine Kopie in GitHub, Quelltext oder öffentlichen Build-Artefakten.

Der aktuelle Branch-Pfad erzeugt **Worker Previews**, ohne Production zu aktivieren.
Der historische `versions upload`-Pfad erzeugt dagegen **Version-URLs**, deren
Bindings und Ressourcen mit Production geteilt sein können. Diese Modelle nicht
verwechseln oder ungeprüft gegeneinander austauschen. Vor Laufzeit-Secrets immer
die tatsächlichen Preview-Bindings und die Ressourcenisolation prüfen. Der
API-Token für die Einrichtung gehört nicht in Build-Variablen oder Laufzeit-Secrets.

Der erste MVP-Preview-Push erfolgte am 26.10.2026 auf `t3/build-web-akg-mvp`.
PR #4 (`t3/akg-127-taste-redesign`) ist inzwischen gemergt; `main` enthält die
Astro-Anwendung, nicht nur Dokumentation. Der anschließende Merge-Auftrag
für AKG-129 war ebenfalls auf den damaligen PR beschränkt.
Vollständig übernommene Remote-Branches werden nach erfolgreicher Prüfung bereinigt;
aktive fremde Worktrees und unveröffentlichte Arbeit bleiben erhalten. Build-Ergebnis,
konkrete Version und HTTP-Abnahme stehen im jeweiligen Linear-Issue. Eine
Trigger-Einrichtung allein ist kein erfolgreicher Remote-E2E-Build. Ein Merge nach
`main` kann den bestehenden Production-Build auslösen und benötigt weiterhin einen
eigenen Auftrag; automatischer Feature-Branch-Push allein autorisiert keinen Merge.

`akg-kiel.de`, DNS, `SERVICES_APPROVED=false` und die Anwendungsschutzregeln bleiben
unverändert. Auch Production-Builds bleiben bis zur gesonderten Launch-Freigabe
`noindex`. Version-URLs sind öffentlich, sobald eine Version existiert;
**noindex ist keine Zugriffskontrolle**. Für private Inhalte vorab Cloudflare Access
oder eine getrennte geschützte Umgebung einrichten.

### Redaktion in einer Branch-Vorschau

Unter `/admin?bereich=menschen` öffnet „Hauptamtliche“ oder „Kirchengemeinderat“
die jeweilige Liste. Unter „Sortieren“ verschiebst du Personen am Griff per
Maus oder Finger oder mit den Pfeiltasten in der Zeile. „Fertig“ beendet
den Sortiermodus, ohne zu veröffentlichen. Der Schalter neben dem Namen
steuert die Sichtbarkeit. Ohne Freigabe in Gruppe 564 steht der Name am
Listenende mit gesperrtem Schalter, nicht in der Sortierung. Über die Anzahl
„ohne Freigabe“ springst du dorthin. Bei den Hauptamtlichen
lässt sich die Aufgabe direkt unter dem Namen bearbeiten (Klartext, maximal
100 Zeichen, keine Namen oder Kontaktdaten). „Veröffentlichen“ schreibt beide
Listen gemeinsam. Entwürfe bleiben beim Wechsel **zwischen den Listen** erhalten,
nicht beim Schließen, Browsertab-Wechsel oder nach fünf Minuten. Bei einem
Versionskonflikt oder geänderten Zuordnungen den Dialog neu öffnen.

Die [geschützte Freigabeprüfung](churchtools.md#geschützte-prüfung-menschen-akg-137)
ist unabhängig vom Editor. Sie läuft beim Aufklappen oder über „Erneut prüfen“,
bei abgeschaltetem Editor direkt beim Öffnen des Bereichs. Mitgliedschaften und
Rollen werden in ChurchTools geändert.

`/admin` öffnet die Gruppen, `/admin?bereich=beitraege` die Beiträge. Beide
Bereiche haben eigene Auswahlen und Versionsnummern. Nach der Anmeldung
lädt der Editor den jeweils anderen Bereich einmal im Hintergrund. Beim
Wechsel und bei Zurück/Vor bleiben Entwürfe und Filter erhalten, nicht
beim Neuladen. Vor dem Veröffentlichen prüft der Server die Freigaben
und die Version erneut.

Vor der ersten Veröffentlichung im jeweiligen Bereich zeigt die Startseite die ersten drei
öffentlichen Gruppen bzw. die drei neuesten öffentlichen Beiträge. Danach
erscheinen nur noch Einträge aus dem jeweiligen Pool. Neue Beiträge bleiben
unter `/aktuelles` automatisch sichtbar. Ein leer veröffentlichter Pool lässt
nur den Link zur Übersicht stehen.

Jeden Montag um 0 Uhr (Europe/Berlin) rückt der Pool um die Zahl der freien
Plätze weiter. Bis zu drei angeheftete Einträge stehen in Pool-Reihenfolge
vorn. Bei drei Anheftungen pausiert der Wechsel. ChurchTools bleibt die Quelle:
Nicht mehr öffentliche Einträge werden ausgeblendet und sind nicht erneut
auswählbar. Bei D1-Ausfall bleiben die Links zu den Übersichten erhalten.
Zwei offene Entwürfe im selben Bereich können sich nicht unbemerkt überschreiben.

Nur an das geprüfte Deployment des freigegebenen Branches binden, **nicht**
an die gemeinsame Preview-Basiskonfiguration, den Produktions-Worker oder Git:

- `EDITORIAL`: separate EU-D1. Zuerst `migrations/0001_editorial.sql` für
  Gruppen und befristete Sitzungs-Hashes, dann `migrations/0002_homepage_news.sql`
  für Beiträge ausführen. Für bestehende Gruppenredaktionen genügt die zweite
  Migration. Sie ergänzt die Beitragstabelle ohne Änderung der Gruppenauswahl.
  Für die Porträts `migrations/0003_portrait_layout.sql` hinzufügen. Sie speichert
  nur pseudonyme Zuordnungsschlüssel, Reihenfolge, Sichtbarkeit, Aufgabenbereiche,
  die Büroteam-Auswahl und eine Versionsnummer. Ohne `office: true` bleibt ein
  Eintrag auf das Team beschränkt (auch bei bestehenden Layouts).
  Die Gruppenfreigabe fügt neue berechtigte Personen automatisch hinzu. Ohne D1 keine Porträts auf der öffentlichen Branch-Vorschau.
- `PREVIEW_ADMIN_ORIGIN`: exakter HTTPS-Origin der stabilen `workers.dev`-Branch-URL,
  ohne abschließenden Schrägstrich. Andere Hosts, auch die Deployment-URL,
  erhalten keinen Zugang. Nur der lokale Test verwendet `127.0.0.1`.
- `PREVIEW_ADMIN_SHA256`: Secret mit dem kleingeschriebenen SHA-256-Hexdigest
  eines zufälligen Schlüssels (24 kryptografisch zufällige Bytes als 32 Zeichen
  Base64url, Text ohne Zeilenumbruch hashen). Kein selbst gewähltes Passwort oder
  ChurchTools-Token verwenden. Klartext nur privat außerhalb des Projekts aufbewahren.
  Sitzungen laufen nach einer Stunde ab. Abmelden widerruft die einzelne Sitzung,
  Schlüsselwechsel alle Sitzungen der Vorschau.
- `PREVIEW_PORTRAITS=true`: nur für die ausdrücklich autorisierte interne
  [Porträtvorschau](churchtools.md#interne-porträtvorschau-akg-138). Damit
  sieht die angemeldete Redaktion echte Namen und Fotos direkt auf
  `/gemeinde#kgr` und `/gemeinde#team` sowie in beiden Listen der Redaktion. Der geschützte Einstieg
  `/admin?ziel=menschen` führt nach Anmeldung direkt zum Kirchengemeinderat.
  Nicht auf geteilten oder weiteren Vorschauen setzen. Fehlt der Schalter,
  bleibt im Dashboard nur die Statistik. Der Schalter gibt keine
  [öffentlichen Porträts](churchtools.md#öffentliche-porträts-akg-140) frei.
  Bei Widerruf Schalter entfernen und ggf. Zugang
  wechseln. Mit JavaScript werden die Porträts beim Wechsel des Browsertabs
  oder nach fünf Minuten ausgeblendet. Auf gemeinsam genutzten Geräten
  abmelden und den Tab schließen.
- Für die öffentliche Anzeige auf dem freigegebenen Branch:
  `APPROVED_PORTRAITS_ORIGIN` muss exakt der stabilen HTTPS-Origin entsprechen.
  Nur `PREVIEW_PORTRAIT_GROUP=564` aktiviert die dynamische Freigabe. Das ist
  kein konfigurierbarer Gruppenabruf. Alte Prüfsummen-Secrets nicht übernehmen.
- Bestehende, bereits bearbeitete Vorschau-Layouts vor Aktivierung einmalig auf
  `keyVersion: 2` umstellen. Den bisherigen Schlüssel (Gruppe, Person, Rolle,
  Name) je aktiver Zuordnung eindeutig abgleichen und durch `portraitKey`
  (Gruppe, Person) ersetzen. Dabei auch ausgeblendete und aktuell nicht
  freigegebene Zuordnungen berücksichtigen. Keine Namen oder CT-IDs speichern.
  Nur bei unveränderter Version schreiben, Version erhöhen und Reihenfolge,
  Ausblendungen und Aufgaben prüfen. Unbekannte Formate sperren die Anzeige,
  damit kein zuvor ausgeblendetes Profil versehentlich sichtbar wird.

Nach automatischen Builds die Bindings des neuen Deployments prüfen und ggf.
nur dort erneut setzen, einschließlich der separat freigegebenen Datenquellen.
Ohne vollständige Konfiguration bleiben Schreibzugriffe gesperrt. Zum Abschalten
den Hash entfernen. **Vor Produktivbetrieb** diesen Testzugang durch ChurchTools
OAuth mit serverseitiger Berechtigung für „Website Team“ ersetzen. Keine
Produktionsfreigabe durch den Preview-Test.

### Rücknahme

Für eine genehmigte Rücknahme zuerst vorherige Version und gegebenenfalls
Binding-/Datenänderungen prüfen. `wrangler rollback <VERSION_ID> --config
dist/server/wrangler.json` betrifft die aktive Bereitstellung; ein reiner
Version-Preview-Link wird dadurch nicht gelöscht. Dessen Zugriff oder Löschung
gesondert planen. Kein automatischer Rollback und keine DNS-Änderung. Ein
Launch auf `akg-kiel.de` benötigt einen eigenen Auftrag samt Freigaben und Konfiguration.

## Quellen

- [Playwright-Browserpakete im gepinnten Nixpkgs](https://github.com/NixOS/nixpkgs/blob/08d3a97586f6b6343b3b5e799980773629432610/pkgs/development/web/playwright/driver.nix)
- [Workers Best Practices](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/)
- [Worker-first Asset-Routing](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/)
- [Wrangler-Konfiguration](https://developers.cloudflare.com/workers/wrangler/configuration/)
- [Wrangler-Typgenerierung](https://developers.cloudflare.com/workers/wrangler/commands/general/#types)
- [Workers Builds: Konfiguration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)
- [Workers Builds: Branches](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/)
- [Build-Image und Toolversionen](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/)
- [Worker Previews und ihr noindex-Header](https://developers.cloudflare.com/workers/previews/)
- [Version-URLs](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/)
- [pnpm: Global Virtual Store](https://pnpm.io/settings/node-modules#enableglobalvirtualstore)
- [devenv 2.1: verschluckte Testausgabe](https://github.com/cachix/devenv/issues/2939)

Zusätzlich wurden das installierte `wrangler/config-schema.json` und die
mit Wrangler generierten Runtime-Typen geprüft.
