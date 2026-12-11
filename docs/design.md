# Gemeindewebsite · AKG-56

Der Rundbogen am Eingang der Petruskirche wird zum Rahmen für die Fotos der Gemeinde. Die Einladung zum ersten Besuch steht neben dem Blick in den Gottesdienst, auf kleinen Bildschirmen darüber. Im Abschnitt „Unsere Orte“ sieht man die Bögen am Gebäude selbst. Im Footer nimmt eine eigene Linienzeichnung der Kirche das Motiv wieder auf. Das Original-Logo bleibt unverändert.

## Orientierung und Gestaltung

- **Besuch:** „Mein erster Besuch“ führt direkt zu `/besuch`. Das ist die einzige gefüllte Aktion im Einstieg. Der Seitentitel, die Einladung und die Aktion sind unabhängig vom Foto lesbar. Die fünf Hauptziele bleiben über die Navigation erreichbar. Der interne Zugang führt erkennbar zu ChurchTools.
- **Termine und Meldungen:** Die Startseite und die jeweiligen Übersichten nutzen dieselben Datumszeilen. Auf der Startseite erscheinen höchstens ein Gottesdienst, drei Gruppen und drei Meldungen. Bei fehlenden Freigaben, leeren oder nicht erreichbaren Quellen bleiben der Hinweis und der Weg zur Übersicht sichtbar. Kein Beispieltermin, kein erfundener Treffpunkt.
- **Gemeinde:** Nur „Menschen kennenlernen“ verwendet das grüne Farbpaar. Ansonsten gelten die [AKG-Farbrollen und Medienfreigaben](brand-spec.md). Die variable Figtree und alle Fotos werden lokal geladen. Bildnachweise stehen außerhalb der Ausschnitte. Der Fokuspunkt des Gottesdienstfotos hält das Kreuz auch im schmalen Bogen sichtbar.
- **Unterseiten:** Ein hellblauer Kopf verbindet Brotkrumennavigation, Titel und Einführung. Darunter stehen die Inhalte und weiterführenden Ziele nebeneinander, auf schmalen Geräten untereinander. Die Website für Konzerte und das Café Dreimaster bleiben eigenständig.
- **Bedienung:** Das mobile Menü funktioniert als natives `details`. Nur mit aktiver Fokussteuerung überlagert es den Inhalt. Ohne JavaScript schiebt es ihn nach unten. Die kurzen CSS-Bewegungen ändern weder die Lesbarkeit noch den Zugriff auf Inhalte; bei reduzierter Bewegung entfallen sie.

## Entwurfsgrundlage und Prüfung

Die Mobbin-Referenzen [TheyDo](https://mobbin.com/sites/sections/a4431206-1ad1-4158-9451-a00691deb121?utm_source=other&utm_medium=ai-assistant&utm_source_platform=mcp) und [Customer.io](https://mobbin.com/sites/sections/ca975cb9-511e-4117-ace5-17ae19799a84?utm_source=other&utm_medium=ai-assistant&utm_source_platform=mcp) zeigen eine Einladung neben Fotos der Beteiligten bzw. einen hervorgehobenen Termin mit anschließender Liste. Übernommen wurden die Anordnung und die Gewichtung, keine fremden Medien. Design-Taste: „One motif“, Seed `1318271255`, mit bestehender Schrift und Palette. Für die Listen zählen die tatsächlich freigegebenen Felder, nicht beispielhafte Bilder oder Preise aus dem Entwurfsmuster.

`src/styles/site.css` enthält die gemeinsamen Regeln, `welcome.css` den Einstieg und `interior.css` die Unterseiten. `pnpm exec vp run test:preview` prüft den gebauten Worker einschließlich Tastatur, Bildausfall, Quellenzuständen, 200 % Textgröße und befüllten Testdaten. Die [Aufnahmen zu AKG-130](review-akg-130/README.md) dokumentieren den vorherigen Entwurf.
