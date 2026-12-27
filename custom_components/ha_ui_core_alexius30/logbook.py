"""Bounded local journal. Only registered event codes cross integration boundaries."""
from collections import OrderedDict, Counter
import json
import os
from time import time
from uuid import uuid4

DEFAULT = dict(days=30, mb=20, capacity=1000, level="info", persist=True, group=True)
LEVELS = ("debug", "info", "warning", "error", "critical", "fatal")
TEXT = {
    "ha_ui_core_alexius30": {"archive.failed": "Logarchiv nicht lesbar – RAM-Betrieb",
                             "core.started": "Logcenter gestartet",
                             "settings.saved": "Protokolleinstellungen gespeichert"},
    "ha_timeseries_storage": {"storage.started": "Timeseries gestartet",
                              "filters.changed": "Filter geändert",
                              "groups.changed": "Gruppen oder Kategorien geändert",
                              "entities.new": "Neue Entitäten erkannt",
                              "config.conflict": "Intervallkonflikt",
                              "ui.failed": "Darstellung fehlgeschlagen",
                              "startup.failed": "Integrationsstart abgebrochen – Konfiguration prüfen",
                              "config.saved": "Konfiguration gespeichert",
                              "config.invalid": "Konfigurationsprüfung fehlgeschlagen",
                              "config.failed": "Konfigurationszugriff fehlgeschlagen",
                              "db.connection": "Datenbankverbindung unterbrochen",
                              "writer.paused": "Aufzeichnung pausiert"},
    "ha_energy_manager": {"history.unavailable": "Historie nicht verfügbar",
                          "storage.failed": "Energiespeicherung fehlgeschlagen",
                          "charging.check": "Automatikprüfung fehlgeschlagen"},
}


FATAL = {
    "auth.retry_blocked": "Anmeldeschleife gestoppt – Gefahr einer IP-Sperre",
    "integration.crash": "Integration ausgefallen",
    "server.risk": "Betrieb von Home Assistant gefährdet",
}
for codes in TEXT.values():
    codes.update(FATAL)


def validate(settings):
    if (set(settings) != set(DEFAULT) or settings["level"] not in LEVELS
            or any(type(settings[k]) is not bool for k in ("persist", "group"))
            or any(type(settings[k]) is not int or not 1 <= settings[k] <= limit
                   for k, limit in (("days", 365), ("capacity", 20000), ("mb", 100)))):
        raise ValueError("Invalid settings")
    return settings.copy()


class Journal:
    def __init__(self, changed=lambda: None, clock=time):
        self.settings = DEFAULT.copy()
        self.rows = OrderedDict()
        self.index = {}
        self.changed = changed
        self.clock = clock

    def prune(self):
        cutoff = self.clock() - self.settings["days"] * 86400
        before = len(self.rows)
        while self.rows and (len(self.rows) > self.settings["capacity"] or
                             next(iter(self.rows.values()))["last"] < cutoff):
            key, row = self.rows.popitem(last=False)
            identity = (row["source"], row["code"], row["cause"], row["level"])
            if self.index.get(identity) == key:
                del self.index[identity]
        if before != len(self.rows):
            self.changed()

    def put(self, row):
        key = row["id"]
        self.rows[key] = row
        self.rows.move_to_end(key)
        identity = (row["source"], row["code"], row["cause"], row["level"])
        if not row["resolved"]:
            self.index[identity] = key
        elif self.index.get(identity) == key:
            del self.index[identity]

    def emit(self, source, code, level="info", *, cause=None, resolved=False):
        if code in FATAL:
            level = "fatal"
        if code not in TEXT.get(source, {}) or level not in LEVELS:
            return None
        self.prune()
        now = self.clock()
        identity = (source, code, cause, level)
        if resolved:
            # Successful checks only close their own incidents.
            found = None
            for row in list(self.rows.values()):
                if (row["source"], row["code"], row["cause"], row["level"]) == identity and not row["resolved"]:
                    self.put(dict(row, resolved=True, last=now))
                    found = row["id"]
            if found:
                self.changed()
            return found
        if LEVELS.index(level) < LEVELS.index(self.settings["level"]):
            return None
        if cause is not None and cause not in self.rows:
            return None
        row = self.rows.get(self.index.get(identity)) if self.settings["group"] else None
        if row and (level not in ("debug", "info") or now - row["last"] <= 60):
            row = dict(row, count=row["count"] + 1, last=now)
        else:
            row = dict(id=uuid4().hex, source=source, code=code, level=level, cause=cause,
                       first=now, last=now, count=1, resolved=False)
        self.put(row)
        self.prune()
        self.changed()
        return row["id"]

    def query(self, source="", level="", search="", page=0, active=False):
        self.prune()
        search = search.casefold()
        matches, stats, days = [], Counter(), Counter()
        today = int(self.clock() // 86400)
        for row in reversed(self.rows.values()):
            src, code = row["source"], row["code"]
            message = TEXT[src][code]
            incident = row["level"] not in ("debug", "info") and not row["resolved"]
            if ((source and src != source) or (level and row["level"] != level)
                    or (active and not incident)
                    or search not in f"{src} {code} {message} {row['id']}".casefold()):
                continue
            if incident and row["level"] == "fatal":
                stats["fatal"] += 1
            if incident:
                stats["dependent" if row["cause"] else "root"] += 1
            if row["level"] not in ("debug", "info"):
                days[int(row["first"] // 86400)] += 1
            stats["events"] += row["count"]
            matches.append(row)
        page = min(page, max(0, (len(matches)-1)//20))
        entries = []
        for row in matches[page*20:page*20+20]:
            chain, parent = [], row["cause"]
            while parent and len(chain) < 20:
                cause = self.rows.get(parent)
                if cause is None:
                    chain.append("Ursache außerhalb des Puffers")
                    break
                chain.append(cause["source"] + " · " + TEXT[cause["source"]][cause["code"]])
                parent = cause["cause"]
            entries.append(dict(row, message=TEXT[row["source"]][row["code"]], chain=chain))
        return dict(entries=entries, stats=dict(stats), total=len(matches), page=page,
                    days=[(d*86400, days[d]) for d in range(today-6, today+1)],
                    sources=list(TEXT), settings=self.settings.copy())

    def restore(self, settings, rows):
        self.settings = validate(settings)
        for row in rows:
            if row["code"] in TEXT.get(row["source"], {}):
                self.put(row)
        self.prune()


def read_file(path):
    if not path.exists():
        return DEFAULT.copy(), []
    data = json.loads(path.read_bytes())
    return data["settings"], data["rows"]


def write_file(path, settings, rows):
    """Atomic replacement in the HA storage directory, called off the event loop."""
    header = b'{"settings":' + json.dumps(settings).encode() + b',"rows":['
    remaining = settings["mb"] * 1_000_000 - len(header) - 2
    saved = []
    if settings["persist"]:
        for row in reversed(rows):
            item = json.dumps(row, separators=(",", ":")).encode()
            remaining -= len(item) + 1
            if remaining < 0:
                break
            saved.append(item)
    temp = path.with_suffix(".tmp")
    try:
        with temp.open("wb") as file:
            file.write(header)
            file.write(b",".join(reversed(saved)))
            file.write(b"]}")
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def async_describe_events(hass, async_describe_event):
    """HA discovers this local journal as a logbook platform. No events to register."""
