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
