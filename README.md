# HA UI Core · Alexius30

Eigenständiges Community-Projekt von Alexius30. 
Für ein Testsystem den Ordner custom_components/ha_ui_core_alexius30 unter
/config/custom_components/ ablegen, HA neu starten und HA UI Core · Alexius30
über Geräte & Dienste hinzufügen. HACS-Metadaten liegen bei. HACS und HA
sind noch nicht live getestet.

Katalog unter /ha-ui-core-alexius30/index.html öffnen.
Statische Dateien sind öffentlich erreichbar. Nur Code und Beispieldaten
ausliefern. Nach Entfernen der Integration HA neu starten.

## Einbindung

    const ui = await import("/ha-ui-core-alexius30/v1.js");
    if (ui.apiVersion !== 1) throw Error("API v1 erforderlich");
    const main = ui.mount(host, "Energie");
    main.append(ui.metric({label:"PV", value:2840, unit:"W"}));

host ist ein eigenes HTML-Element mit offenem Shadow DOM. Fehler im
Frontend abfangen und anzeigen. Keine Backend-Abhängigkeit eintragen.
API v1 umfasst mount, metric, bar, segments, card, pagedList, element,
styles und number. Inkompatible Änderungen in einer neuen v2.js anbieten.
Nach Updates die Seite neu laden.

## HACS (Beta)

Unter HACS → Benutzerdefinierte Repositories die URL
https://github.com/Alexius30/ha-ui-core-alexius30 als Integration eintragen.
Vorabversionen anzeigen, die Beta herunterladen, Home Assistant neu starten
und die Integration hinzufügen. Die Bibliothek stellt keine eigenen
Sensoren bereit. Der Katalog verwendet ausschließlich Beispieldaten.

## Entwicklung

Für den Browsertest Python mit Playwright und Chromium installieren.
Im Projektordner `python tests/check_catalog.py` ausführen.

## Versionen und Releases

Die aktuelle Version steht im [Manifest](custom_components/ha_ui_core_alexius30/manifest.json). Nach einem Push oder Merge auf
`main` veröffentlicht GitHub Actions erst nach erfolgreicher Prüfung einen
Release mit identischer Versionsnummer ohne v-Präfix. Pull Requests und
Feature-Branches veröffentlichen nichts. Ein manueller Lauf auf main durchläuft
dieselben Prüfungen. Bereits veröffentlichte Commits erzeugen keinen zweiten Release.

Ohne Versionsänderung steigt die laufende Alpha-, Beta-, RC- oder Patchnummer.
Beispiel: 0.1.0b9 → 0.1.0b10. Eine höhere Version im Manifest hat Vorrang.
Für den Wechsel auf stabil explizit 0.1.0 setzen. Vorabversionen in HACS aktivieren.
Die Automatik benötigt Schreibrechte für Tags und bei automatischer Erhöhung für main.
Bei parallelen Änderungen schützt ein nicht erzwungener, atomarer Push vor Überschreiben.

## Katalog in Home Assistant

Nach Einrichtung und Neustart erscheint **UI Core · Alexius30** für Administratoren
in der Seitenleiste. Die Standalone-Seite bleibt unter /ha-ui-core-alexius30/index.html
erreichbar. Sie enthält nur Beispieldaten. Beim Entfernen verschwindet das Panel,
die statischen Ressourcen bleiben bis zum Neustart erreichbar.

API v1 ab 0.1.0b3 enthält zusätzlich:

- chart(title, points, unit) für gleichmäßig verteilte Werte mit label und value,
  per Maus, Tastatur und Touch auswählbar.
- editor(fields, change) für checkbox, number, range und Auswahllisten.
  change(key, value) erhält valide Änderungen. Speichern bleibt Aufgabe der Integration.
- notice(level, message) für ok, warning, error und info.
- searchable(items, render, match, placeholder) mit root, search und refresh().
  match(item, query) erhält den Suchbegriff in Kleinbuchstaben.

## Logcenter ab 0.1.0b4

Als Administrator UI Core → Logcenter öffnen. Nur die HA-Verbindung bietet
Zugriff auf Ereignisse. Die statische Vorschau bleibt ein Komponentenkatalog.
Bei Integrationseinbindung logView(hass, domain, fallback) aus logs.js verwenden.
Filter, Seiten mit 20 Einträgen, Uhrzeiten in Browserzeit, Tagesgrenzen in UTC.
Die Verlaufsgrafik zählt neue Gruppen am ersten Meldetag. Die Ereigniskachel
zählt alle gespeicherten Wiederholungen. Offene Meldungen sind Warnungen oder
Fehler ohne Erfolgsmeldung. Eine fehlende Ursachen-ID beweist keine Hauptursache.

### Optionale Python-Schnittstelle

Auf dem HA-Eventloop bei Bedarf hass.data.get("ha_ui_core_alexius30") prüfen.
Bei einem Dictionary den optionalen Callback logs_v1(source, code, level,
cause=None, resolved=False) verwenden. Nur registrierte Codes aus logbook.TEXT
werden angenommen. Keine Rohmeldungen, Verbindungsdaten oder Messwerte übertragen.
Die Rückgabe ist eine zentrale ID oder None. Ursachen nur explizit verknüpfen.
Bei erfolgreicher Prüfung mit identischer Quelle, Code, Stufe und Ursache
resolved=True senden. Folgeereignisse bleiben bis zur eigenen Prüfung offen.
Die Integration bleibt für ihr HA-Logging selbst verantwortlich.

### Aufbewahrung

Lokaler Ringpuffer mit maximal 1000 Gruppen, 30 Tagen und 20 MB Archiv als
Standard. Die zuerst erreichte Grenze gilt. Das Archiv ist ein begrenztes
Abbild des Puffers unter .storage/ha_ui_core_alexius30.logs.json, unabhängig
von TimescaleDB. Änderungen werden nach zwei Sekunden gebündelt geschrieben,
beim regulären Stop abschließend gesichert. Abschalten der Speicherung entfernt
archivierte Einträge, der RAM-Puffer bleibt aktiv. Bei nicht lesbarem Archiv
bleibt die Datei erhalten und das Logcenter bis zur Reparatur inaktiv.

## Dashboard API v1

`dashboard-v1.mjs` stellt Navigation, Überschriften, Abschnitte, Kennzahlen,
`axisLayout(width, startMs, endMs, zone, unit, bounds)` und
`chartFilters(series, unit, toggle)` bereit. Die HTML-Helfer erwarten für
Inhalt und Aktionen vertrauenswürdiges Markup. Datenbeschriftungen werden
maskiert. Filter werden außerhalb des Canvas platziert. Die konsumierende
Integration liefert Messwerte. UI Core lädt ECharts bei Bedarf aus vendor/.

## Gemeinsamer Seitenaufbau

application.mjs stellt den Seitenrahmen, die Navigation, den Inhaltsbereich und die Statusmeldung bereit. pages enthält je Seite eine eindeutige ID, den Namen und das Icon. change erhält die gewählte ID. energy.mjs und storage.mjs werden nur von der jeweiligen Integration geladen. Änderungen an gemeinsamem Layout, Karten und Navigation in application.mjs, v1.js und dashboard-v1.mjs pflegen.

### Betriebsdiagnose und Freigabe

Fatal kennzeichnet Systemrisiken wie eine erkannte Anmeldeschleife, den Ausfall
einer Integration oder eine Gefährdung des HA-Servers. Ein einzelner fehlender
Zugriff ist kein Nachweis einer IP-Sperre. Bei abgewiesenem Zugriff werden
weitere automatische Abrufe der betroffenen Ansicht unterbunden.

Nach erfolgreicher Main-Prüfung übernimmt release.yml die geprüfte Version.
Der Lauf prüft Veröffentlichung, Vorabstatus und Tag-Ziel. Bei Unterbrechung
den Veröffentlichungslauf erneut starten. Bestehende Tags bleiben unverändert.
