# AKG-59 · Öffentliche ChurchTools-Daten im MVP

## Private Live-Vorschau

Nach dem [Setup](../README.md#projekt-bedienen) den normalen Dev-Server stoppen.
Aus dem Projektverzeichnis mit dem eingeschränkten WEB-AKG-Lesezugang starten:

```sh
devenv shell -- pnpm exec vp run dev:churchtools ../ct-api/.env
```

Das Argument ist der Pfad zur vorhandenen Datei **außerhalb** des Worktrees,
nicht der Token. Ohne Argument muss `WEB_AKG_CT_API_TOKEN` bereits in der
Prozessumgebung gesetzt sein. Das Skript übernimmt aus der Datei ausschließlich
diesen Schlüssel, nie `CT_API_TOKEN`. Die Datei nicht per `source` laden.

Astro startet mit automatischem Neuladen auf `127.0.0.1` (Port siehe Log).
Startseite, `/gottesdienste` mit direkt lesbaren Terminen je Monat, `/aktuelles` mit Beitragsseiten und
`/angebote` verwenden dieselben serverseitigen Filter wie der reguläre Worker.
Nur diese lokale Instanz öffnet beide Freigabeschalter für die Sichtprüfung.
Für Skripte und Styles greift in dieser Vorschau der Vite-Devserver; der Worker
prüft weiterhin die Medienfreigaben. Die temporäre Wrangler-Konfiguration enthält
nur den **Namen** des erforderlichen Secrets; der Wert kommt aus dem Prozess. Keine neue `.dev.vars`, kein Build
und keine Änderung an den öffentlichen Bindings. Keine Portfreigabe, Tunnel
oder Weitergabe der Inhalte. Mit Ctrl+C beenden, auch vor Build und Quality.

Für den Browsercheck bei laufendem Server (URL ggf. anpassen):

```sh
EXPECT_LIVE_CHURCHTOOLS=1 devenv shell -- pnpm exec vp run test:browser http://127.0.0.1:4321
```

Dieser Check erwartet mindestens einen Treffer je Quelle, folgt den Detailpfaden
und prüft die Gruppensuche ohne JavaScript. Live-Screenshots bleiben im Speicher.
Eine leere, aber funktionierende Quelle erfüllt diesen Sichttest bewusst nicht.

## Schnittstelle und Freigaben

`src/lib/server/churchtools.ts` liefert über `getServices`, `getNews` und `getGroups` jeweils ein `ContentResult<T>` mit `EventItem`, `NewsItem` oder `GroupOffer`. Die Startseite lädt alle drei über `getHomeContent`. Der Aufrufer übergibt das Server-Secret. Der bisherige optionale `cache`-Parameter wird ignoriert; die Laufzeit verwendet keine Cache-API-Instanz mehr. Das Modul liest keine Umgebung oder Dateien, importiert keine Cloudflare-Laufzeit und besitzt keinen globalen veränderlichen Cache. `fetch` und `now` sind zusätzliche Test-Seams; normale Aufrufer lassen sie weg.

- Ohne Token: `unavailable`, keine Netzwerk- oder Cache-Abfrage.
- Gottesdienste ohne **ausdrücklich** `servicesApproved: true`: `disabled`, ebenfalls ohne I/O. Diese Sperre hat Vorrang vor dem Tokenstatus und bestehenden Cache-Einträgen. Sie bleibt gesetzt, bis die fachliche Korrektur des Eintrags „in Planung“ aus AKG-75 bestätigt ist. Keine Titelheuristik.
- Erfolgreich, aber keine freigegebenen Inhalte: `empty`; sonst `ready`.
- Jeder Quellenfehler: `unavailable`, ohne Stale-Fallback. Keine Fixture-, WordPress- oder Repository-Ersatzdaten. Der bestehende Modellstatus `stale` bleibt für Aufrufer kompatibel, wird von diesen Ladern aber nicht mehr erzeugt.

**Kalender 2, News und öffentliche Gruppenangebote.** Gruppen benötigen zusätzlich ausdrücklich `groupsApproved: true`; ohne Freigabe gibt es weder Abruf noch Cachezugriff. Die eingecheckten Schalter `SERVICES_APPROVED` und `GROUPS_APPROVED` bleiben `false`. Der Nutzerauftrag ermöglicht eine private lokale Sichtprüfung, ist aber kein Abschluss von AKG-74/75. Kalender 1/3/4 und Gruppenbilder bleiben ausgeschlossen. Für Personen und Mitgliedschaften gilt ausschließlich die gesondert bestätigte Porträtansicht unten. Nur `/group/grouptypes` ergänzt die Gruppen um ihre Quellkategorie. Die Website-Freigaben werden bei jedem Quellenrefresh dynamisch geladen; keine zweite Liste von Beitragsgruppen im Code.

## Geschützte Prüfung „Menschen“ (AKG-137)

Nur der angemeldete Vorschau-Admin kann über `GET /admin/people` eine Prüfung
auslösen. Die Startseiteneditoren rufen keine Mitgliedschaften ab.
Die Porträtseite hat eine separate Prüfung (siehe unten). Voraussetzung sind der bestehende Lesezugang und die
Gruppenfreigabe. Kein generischer Gruppen- oder Personen-Lookup:

- Rollen aus `/group/roles` und `person`-Regeln aus `/website/data` (ohne
  `domainData`) werden über Gruppen-ID und Gruppentyp-Rollen-ID (`groupTypeRoleId`) verbunden.
  Für öffentliche Angebote zeigt die Redaktion nur Name und freigegebene
  Rollen an. Sie prüft keine Mitgliedschaften der einzelnen Angebote.
- Nur für KGR (23) und Hauptamtliche (115) mit passenden Regeln:
  `/groups/{id}/members` mit aktiver Mitgliedschaft und diesen Rollen.
  Für die auf Gruppe 564 umgestellte Vorschau zählt auch die unten beschriebene
  KGR-Stellvertretung.
  Der Server prüft Gruppe, Status und Rolle erneut. Er zählt pro Gruppe
  Personen mit `staff`-Eintrag, mit aktiver Mitgliedschaft in Gruppe 564
  und mit beidem. Eine Person kann in beiden Spalten vorkommen.
- Die Zuordnung läuft nur im Speicher des Requests. Keine Personenfelder
  an den Client, in Logs, in D1 oder in einen Cache. Bei fehlerhafter oder
  unvollständiger Antwort: 503 statt alter oder vermeintlich leerer Zahlen.

Die Statistik selbst veröffentlicht keine Daten. Die Spalten zählen
Zuordnungen vor der Prüfung von Namen und redaktionellen Ausblendungen.

## Öffentliche Porträts (AKG-140)

Die öffentliche Branch-Vorschau zeigt auf `/gemeinde` unter `#kgr` und `#team` Namen, Funktionen
und aktuelle Vorschaubilder ohne Anmeldung. Für diese Vorschau ersetzt die aktive
Mitgliedschaft in **564 „Einverständnis Kontaktdatenveröffentlichung auf Homepage“**
die bisherigen Einzelbestätigungen, Foto-Prüfsummen und Ausnahmen (AKG-141).
Gruppe 344 betrifft Online-Veranstaltungen und ist dafür nicht maßgeblich.
Alte Website-Einträge sind kein Beitritt: vorhandene Nachweise prüfen oder
die betroffenen Personen selbst in ChurchTools zustimmen lassen.

- Erforderlich sind der Lesezugang, `GROUPS_APPROVED=true`, die exakte
  [HTTPS-Origin und die ausdrückliche Aktivierung von Gruppe 564](development.md#redaktion-in-einer-branch-vorschau)
  sowie die Redaktionsdatenbank. Keine Freigabe über URL-Parameter.
- Nur aktive Personen in berücksichtigter Rolle im KGR (23) oder bei den
  Hauptamtlichen (115) mit aktiver Mitgliedschaft in 564 und vollständigem Namen.
  Die Rollen stammen aus `/website/data`. Zusätzlich ist in der Vorschau bei
  vorhandener KGR-Rollenfreigabe die vereinbarte KGR-Co-Leitung (17,
  `Co-Leitungsmitglied`) berücksichtigt. Auch sie benötigt Gruppe 564.
- Bei jedem Aufruf neu prüfen, vor dem Bildabruf filtern. Eine neue berechtigte
  Person erscheint automatisch, sofern nicht ausgeblendet. Namens-, Rollen- und
  Bildänderungen erfordern keine neue redaktionelle Freigabe. Keine persönlichen
  Kontaktfelder. Die Redaktion kann die Einwilligung niemals ersetzen.
- Im KGR bedeuten die Gruppentyp-Rollen 13 Vorsitz, 17 stellvertretender
  Vorsitz, 25 reguläres Mitglied (ohne Funktionstext) und 21 („Kontakt im
  KGR“) ständiger Beisitz. Für Hauptamtliche sind Aufgaben redaktionelle Angaben,
  keine Ableitungen aus CT-Leitungsrollen. Auf ausdrücklichen Wunsch wurden
  einmalig die bisherigen Aufgaben bei eindeutiger Zuordnung übernommen (AKG-141).
  Die weitere Pflege erfolgt nur im Dashboard. Ohne Eintrag steht der Name beim Bild.
- Unter `/kontakt#gemeindebuero` erscheinen nur ausdrücklich als Büroteam ausgewählte,
  sichtbare Hauptamtliche in derselben Reihenfolge mit denselben Aufgaben wie auf
  der Teamseite. Dort gelten auch nach der Anmeldung nur öffentliche Freigaben.
  Bei leerer Auswahl kein CT-Abruf, sonst kein KGR-Abruf und nur Bilder aus der Auswahl.
- Ein Austritt aus 564 entfernt das Profil beim nächsten Abruf von der Website.
  Im geschützten Editor bleibt nur der Name mit gesperrtem Schalter.
  Die Einstellungen für eine weiterhin aktive Teamzuordnung bleiben serverseitig erhalten.
  Bei Ausfall von CT oder der Redaktionstabelle erscheinen keine alten Profile.
  Zum vollständigen Abschalten die Origin-Bindung und den internen Schalter entfernen.
- Die Gemeindedomain verlangt unverändert freigegebene Rolle, Marker 564,
  `staff` sowie die fachlichen Freigaben aus AKG-78. Weder Vorschausecret
  noch D1-Auswahl der Vorschau gelten für die Gemeindedomain.

## Interne Porträtvorschau (AKG-138)

Die gesondert beauftragte Sichtprüfung ist **keine Veröffentlichungsfreigabe**.
Die Wahl einer der beiden Listen lädt mit `POST /admin/portraits` beide Bereiche einschließlich
redaktionell ausgeblendeter Einträge. `PUT /admin/portraits` prüft die
Zuordnungen erneut und speichert nur die Darstellung. Voraussetzungen sind
der [explizit konfigurierte Vorschau-Branch](development.md#redaktion-in-einer-branch-vorschau),
`PREVIEW_PORTRAITS=true`, gleicher Origin und eine vor und nach dem Laden gültige
Redaktionssitzung. Der GET für die Statistik enthält weiterhin keine Profile.
Bei jedem Öffnen und bei jedem Seitenabruf werden die Mitgliedschaften neu
geprüft. Nur im geschützten POST auf dem freigegebenen Branch erscheinen
aktive Personen in den vorgesehenen Rollen ohne Gruppe 564 namentlich
mit gesperrtem Schalter und Erklärung. Für diese Zeilen werden keine Fotos
abgerufen, keine Schlüssel, Aufgaben oder Kontaktdaten ausgeliefert und keine
Änderungen angenommen. Nicht nutzbare Profile (etwa ohne vollständigen
Namen) werden nur gezählt.
Redaktionelle Ausblendungen innerhalb der freigegebenen Liste sind davon unabhängig.

Auf `/gemeinde` greift die Ausblendung auch für angemeldete
Personen. Ist eine öffentliche Liste konfiguriert, gelten deren
Freigaberegeln für beide Ansichten. Ohne öffentliche Liste gilt die
ursprüngliche interne Prüfung (AKG-139). Diese Seite wird immer pro Anfrage gerendert, nie als
statische Datei oder Cache-Eintrag ausgeliefert (`private, no-store`, `Vary: Cookie`).
Nur bei aktivem Vorschau-Schalter und gültiger Sitzung werden interne
Porträts abgerufen. Vor der Ausgabe prüft die Seite die Sitzung erneut.
Anonym und nach Abmeldung gelten ausschließlich die öffentlichen Regeln.

- Die ursprüngliche interne Ansicht prüft die für KGR und Hauptamtliche freigegebenen Rollen, die
  aktiven Mitgliedschaften und den aktiven Marker 564 neu. Keine automatische
  Übernahme aus der bisherigen Website, kein `/persons`-Abruf. Rollen genügen
  für den [CT-Import als Entwurf](https://churchtools.academy/de/help/website-und-finder/oeffentlichkeitsarbeit/wie-verwalte-ich-die-freigaben-fur-die-churchtools-website/).
  Die interne Ansicht verlangt **keine** zusätzliche Einzelübermittlung
  (`staff`). Die strengeren Bedingungen für die öffentliche Nutzung in
  [content-models.md](content-models.md) und AKG-78 bleiben bestehen.
- Nur vollständiger Name, Vorschaubild und Funktion; keine CT-IDs, persönlichen
  Kontaktfelder oder Bild-URLs aus CT im Browser. Nur der Editor erhält
  zusätzlich einen pseudonymen Schlüssel je Zuordnung. Bei
  Doppelzuordnung ein Bildabruf, aber Darstellung in beiden Bereichen.
  Höchstens 30 unterschiedliche Personen pro Abruf. Bei fehlerhafter
  Mitgliedschaftsprüfung keine Daten; bei Bildfehlern nur der Name mit Initiale.
- Der Worker liest ausschließlich die kleinen JPEG-/PNG-Bilder vom bekannten
  CT-Bildpfad, ohne Login-Token oder Redirects (max. 96 KiB pro Bild).
  Bilddaten kommen in derselben privaten Antwort wie die Namen. Keine
  separaten Bildrouten, kein Cache, keine Speicherung in D1, Logs oder
  Testnachweisen. Niemals Screenshots der echten Porträts weitergeben.

## Geprüfter API-Vertrag

Geprüft anhand der installationsspezifischen [OpenAPI-Spezifikation](https://akg-kiel.church.tools/system/runtime/swagger/openapi.json) am 2026-10-26, ohne Token und ohne Abruf produktiver Inhaltsdatensätze. Der verbindliche fachliche Vertrag bleibt [content-models.md](content-models.md); AKG-59 und AKG-75 einschließlich Kommentare sowie der Meilenstein „2 · Technisches Fundament“ wurden gelesen. Projekt: **Website AKG**.

| Abruf                                           | Verwendete Form und Prüfung                                                                                                                                                                                                        |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/website/data`                         | `{ data: [{ domainType, domainId, … }], meta: { count } }`; nur `calendar` und `posts-in-group` werden ausgewertet. Bewusst **kein** `include[]=domainData`: keine unnötigen Staff-Namen oder anderen Objektinhalte.               |
| `GET /api/calendars/2/appointments?from=…&to=…` | `{ data: [{ appointment: { base, calculated }, … }], meta: { count } }`. Keine veralteten Top-Level-Aliase. `base.calendar.id=2`, `base.calendar.isPublic=true`, `base.isInternal=false`; Zeit aus `calculated.startDate/endDate`. |
| `GET /api/posts`                                | `{ data: [Post, …], meta: { count } }`; `group.domainIdentifier` muss zu einer aktuellen `posts-in-group`-Freigabe gehören, `group.domainType=group`, `groupVisibility=public`, `visibility=group_visible`, `isBanned=false`.      |

**Wichtige Schema-Details:** `isPublic` am Kalender ist laut aktuellem Schema ein veralteter Kategorieindikator, kein Berechtigungsnachweis. Deshalb wird der Terminabruf zusätzlich **anonym** durchgeführt; der Login-Token darf keine erweiterten Kalenderrechte vermitteln. Auch Beiträge (einschließlich Folgeseiten) und Gruppen werden anonym abgerufen. Ausschließlich `/website/data` und `/group/grouptypes` erhalten den Login-Header.

`/posts` verwendet keine Seitennummern: Nach jeweils 100 Datensätzen werden `before` (letztes `publishedDate`) und `last_post_identifier` (letzte `guid`) gesetzt. Ein nicht rückwärts fortschreitender Cursor wird abgelehnt. Es werden höchstens 10 Seiten gelesen; ein unvollständiger Feed wird nicht veröffentlicht. Von der Quelle gelieferte Links oder URLs werden nie verfolgt.

## Öffentliche Modelle

Gottesdienste enthalten ausschließlich `id`, `kind: 'service'`, `title`, `start`, `end`, `allDay`. Der Schlüssel `2:<Basis-ID>:<normalisierter berechneter Start>` unterscheidet Wiederholungen. Das Fenster beginnt am heutigen Datum in `Europe/Berlin` und endet exklusiv am entsprechenden Datum zwölf Monate später (Schalttag auf Monatsende begrenzt). Bereits beendete Termine werden vor jeder Rückgabe entfernt. Es werden keine Orte, Untertitel, Beschreibungen, Tags, Links oder Bilder ergänzt.

News enthalten ausschließlich `id` aus `guid`, `title`, optional `body`, `publishedAt`, optional `expiresAt` und `updatedAt`. Publikationsdaten müssen gültige ISO-Zeitstempel mit Zeitzone sein und dürfen nicht in der Zukunft liegen. Auch ein gesetztes zukünftiges `publicationDate` verhindert die Ausgabe. `expirationDate` muss explizit `null` oder ein gültiger zukünftiger Zeitstempel sein; ein fehlender oder kaputter Ablaufmarker wird nicht als „unbegrenzt“ interpretiert. Abgelaufene Beiträge werden vor jeder Rückgabe entfernt.

`body` ist **reiner Text**, einschließlich eventuell wörtlich enthaltener Markdown-/HTML-Zeichen. Es findet keine Interpretation oder HTML-Sanitisierungsheuristik statt. UI-Aufrufer verwenden normale escapende Textinterpolation, niemals `set:html`, `innerHTML` oder Markdown-Rendering. Beitragsschlüssel sind auf 1–128 ASCII-Buchstaben/Ziffern/Unterstriche/Bindestriche beschränkt, beginnen alphanumerisch und enthalten keine Pfadseparatoren oder Prozentzeichen. Pfadsegmente im UI zusätzlich mit `encodeURIComponent` bilden. Autoren, Reaktionen, Kommentare, Personen- und Bearbeiterdaten sowie Bilder erreichen das Modell nicht.

### Angebote und Gruppen

`getGroups` liest `/groups?visibility=public&limit=100&page=N` **anonym**, damit Token-Rechte keine zusätzlichen Gruppen in die Website tragen. Ausschließlich aktive Gruppen (`information.groupStatusId=1`), `settings.visibility=public`, `settings.isHidden=false` und Typen 1/2/3/5 sind zulässig. Typnamen kommen aus `/group/grouptypes`; Verwaltungsmerkmale/Bereiche werden ausgeschlossen. Status-ID 1 wurde am 28.10.2026 gegen die native Statusdefinition `active` geprüft, nicht aus Titeln abgeleitet. Ein vorhandenes Enddatum muss ein gültiges Kalenderdatum sein und darf nicht vor dem heutigen Berliner Datum liegen. Fehlende Enddaten bleiben offen; der Quellstatus ersetzt keine fachliche Aktualitätsprüfung.

Pagination: maximal zehn Seiten/1.000 Rohdatensätze; `current`, `limit`, `lastPage`, `total`, Seitenlängen und Gesamtstabilität werden geprüft. Doppelte numerische IDs/GUIDs, wechselnde Gesamtsummen oder unvollständige Seiten machen den gesamten Refresh ungültig. Keine vom Server gelieferten Folgelinks werden verfolgt.

Nur GUID, Name, Typname und vorhandene Beschreibung/Treffzeit/Wochentag/HTTPS-Gruppenhomepage erreichen `GroupOffer`; das optionale Enddatum bleibt für die Ablaufprüfung vor der Rückgabe erhalten. Beschreibungen sind escaped Plaintext, keine HTML-/Markdown-Ausführung. URLs mit Benutzername/Passwort oder anderem Protokoll werden weggelassen. Keine Rollen, Personen, Mitgliedszahlen, Bilder, Adressen oder weiteren Rohfelder gelangen in die Ausgabe.

Startseite: Namen der ersten drei Angebote in alphabetischer Reihenfolge mit Link zum jeweiligen Abschnitt. `/angebote`: serverseitige GET-Suche, Kategorien aus Quelldaten und native `details`; ein Teaser-Link öffnet seinen Abschnitt serverseitig per GUID. Kein JavaScript nötig, kein lokaler Angebotsbestand. HTML bleibt `Cache-Control: no-store`.

## Sicherheits- und Fehlergrenzen

- Fester Ursprung `https://akg-kiel.church.tools/api`; keine konfigurierbare Basis-URL.
- Authentifizierte Requests: `Authorization: Login <token>`. Alle Requests: `redirect: 'manual'`, `credentials: 'omit'`, `cache: 'no-store'`; jede explizite `3xx`-Antwort wird abgelehnt, ohne `Location` zu verfolgen. Workers unterstützt `redirect: 'error'` nicht: Es wirft vor dem Netzabruf einen `TypeError`. Der gemeinsame Abruf wurde beim ersten Live-Worker-Test korrigiert ([Cloudflare-Referenz](https://developers.cloudflare.com/workers/runtime-apis/request/#options)). Kein Redirect-Following über fremde Origins oder HTTPS→HTTP.
- Ein gemeinsames 10-Sekunden-Abbruchsignal pro Refresh umfasst Freigaben, Feed und Lesen der nativen Fetch-Response-Streams.
- Höchstens 1 MiB dekodierte Response-Bytes je Request, 1.000 Datensätze je Array, 100 Beiträge je Seite und 10 Beitragsseiten. JSON-Medientyp, UTF-8, Array-Form und `meta.count` müssen stimmen. Die Grenzen dürfen nur nach Quellenprüfung erhöht werden.
- Ungültige Einzelzeilen werden verworfen, nicht repariert. Logs enthalten ausschließlich eine aggregierte Anzahl verworfener Zeilen, niemals Rohantworten, Titel, IDs, Tokens oder fremde Fehlermeldungen.
- Alle Quellenfehler sind **fail closed**: ungültige Freigaben, Transportfehler, Timeout, Redirect-Verweigerung und HTTP-Fehler liefern `unavailable`, nie eine echte Leermenge oder einen alten Veröffentlichungsstand.

## Cache-Vertrag

**Review-Korrektur 13.11.2026:** Die frühere 30-Minuten-/6-Stunden-Regel ist für alle drei Inhaltstypen deaktiviert. Die Cache API besitzt keine atomare Schreibordnung, die Quelle liefert keine verwendete Publikationsrevision. Überlappende Abrufe konnten einen neueren Freigabeentzug durch einen älteren Snapshot überschreiben. Ein nicht atomarer Read-before-write-Vergleich oder ein Isolate-lokaler Lock wäre keine verlässliche Korrektur.

- News, Gruppen und Kalenderfreigaben werden bei jedem freigegebenen Aufruf neu gelesen. Nur innerhalb **einer** Startseitenanfrage teilen sich News und Kalender denselben Abruf von `/website/data`. Fällt er aus, bleiben die Gruppen unabhängig verfügbar. Fällt nur ein Inhaltstyp aus, funktionieren die übrigen weiter.
- Keine Cache-Lese-/Schreibzugriffe, kein Stale-Fallback und kein globaler In-Memory-Ersatz. Der bisherige optionale `cache`-Parameter wird nur zur Aufruferkompatibilität akzeptiert und ignoriert. Die Laufzeit reicht keine Cache-Bindung mehr hinein.
- Alte Cache-Einträge werden nicht mehr ausgewählt; vorhandene Einträge laufen nach ihrem bisherigen begrenzten TTL aus. Neue Antworten persistieren keine Veröffentlichungssnapshots.
- Jede erfolgreiche Antwort wird vor der Rückgabe erneut auf Felder und Zeitgrenzen projiziert. Ein noch laufender Gottesdienst bleibt über Berliner Mitternacht sichtbar; sein Start muss nicht am heutigen Tag liegen.
- Bewusster Preis: mehr serverseitige Quellenabrufe und keine Ausfallüberbrückung durch alte Inhalte. Zehn Sekunden Requestbudget, Größen-/Seitenlimits, fehlende-Token-Sperre und Freigabegates bleiben erhalten. HTML bleibt `no-store`.
- Caching erst wieder einführen, wenn eine autoritative Quellrevision oder eine tatsächlich atomare, anfragenübergreifende Ordnung vorliegt.

## Nachweis und offene Grenzen

```sh
node --experimental-strip-types --test scripts/churchtools.test.mjs
```

Die Tests verwenden ausschließlich synthetische anonyme Datensätze und einen synthetischen Auth-Header. Sie prüfen Sperren, echte Leerzustände gegenüber Fehlern, Privacy-Mapping, Wiederholungsschlüssel, dynamische Freigaben, Cache-Bypass, konkurrierende Abrufe/Entzug/Ablauf, ungültige Daten und IDs, Body-/Seitengrenzen sowie Cross-Origin- und Downgrade-Redirects. Keine echten Tokens oder Inhaltsantworten wurden beschafft oder gespeichert.

Am 28.10.2026 wurde der eingeschränkte Zugang des Kontos 9854 ausschließlich lokal verwendet. Node-Abruf mit den echten Modellen: 75 technisch gefilterte Gruppen und 30 Gottesdienst-Vorkommen; auch vorhandene News sind in der lokalen SSR-Vorschau sichtbar. Der bestandene vollständige Live-Worker-/Browser-Abgleich ist in [groups-integration.md](groups-integration.md) dokumentiert. Fachliche Gruppen-/Gottesdienst- und Personenfreigaben sowie Remote-Konfiguration bleiben getrennte Aufgaben. UI-Laufzeitbindung, zustandsabhängige Darstellung, Gesamt-Quality und Linear-Status sind Aufgaben der übergeordneten Integration; dieses Modul setzt keine Secrets und nimmt keine externen Änderungen vor.
