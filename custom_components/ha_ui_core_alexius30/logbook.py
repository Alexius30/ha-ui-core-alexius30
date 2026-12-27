"""Bounded local journal. Only registered event codes cross integration boundaries."""
from collections import OrderedDict, Counter
import json
import os
import re
from time import time
from uuid import uuid4

DEFAULT = dict(profile="smart", categories=["state","decision","command","config","incident"], days=30, mb=20, capacity=1000, level="info", persist=True, group=True)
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


TEXT["ha_energy_manager"].update({
    "reading.invalid":"Messwert nicht verwendbar",
    "charging.blocked":"Ladestart blockiert", "charging.state":"Regelzustand geändert",
    "charging.command":"Steuerbefehl", "charging.failure":"Ladeüberwachung fehlgeschlagen",
    "charging.trace":"Automatik geprüft", "charging.stopped":"Stopp nicht bestätigt"})
TEXT["ha_timeseries_storage"].update({"trial.failed":"Testaktion fehlgeschlagen",
    "trial.state":"Schreibtest", "trial.overflow":"Schreibpuffer voll"})
CATEGORIES = set(DEFAULT["categories"]) | {"trace"}
CHECKS = {
    "archive.failed":("Lesbares Archiv","Lesefehler"),
    "startup.failed":("Integration gestartet","Start abgebrochen"),
    "config.conflict":("Ein eindeutiges Intervall","Mehrere Intervalle"),
    "config.failed":("Konfigurationszugriff erfolgreich","Zugriff fehlgeschlagen"),
    "config.invalid":("Gültige Konfiguration","Validierung fehlgeschlagen"),
    "ui.failed":("Ansicht geladen","Darstellungsfehler"),
    "db.connection":("Datenbank erreichbar","Verbindung unterbrochen"),
    "writer.paused":("Aufzeichnung aktiv","Pausiert"),
    "charging.check":("Prüfung abgeschlossen","Ausnahme"),
    "history.unavailable":("Historie abrufbar","Abruf fehlgeschlagen"),
    "storage.failed":("Energie gespeichert","Schreibfehler"),
    "auth.retry_blocked":("Anmeldung erfolgreich","Wiederholung gesperrt"),
    "integration.crash":("Integration aktiv","Ausgefallen"),
    "server.risk":("Stabiler Betrieb","Systemrisiko"),
}

def clean(value):
    text = " ".join(str(value).split())
    if re.search(r"(?i)bearer|password|passwort|secret|token|api[_-]?key|authorization|://", text):
        return "[geschützt]"
    return text[:360]

def identity_key(row):
    return tuple(row.get(k, "") for k in ("source","code","cause","level","subject"))

FATAL = {
    "auth.retry_blocked": "Anmeldeschleife gestoppt – Gefahr einer IP-Sperre",
    "integration.crash": "Integration ausgefallen",
    "server.risk": "Betrieb von Home Assistant gefährdet",
}
for codes in TEXT.values():
    codes.update(FATAL)


def validate(settings):
    settings = {"profile":"smart", "categories":DEFAULT["categories"].copy(), **settings}
    if (settings["profile"] not in ("smart","minimal","custom")
            or not isinstance(settings["categories"],list)
            or any(not isinstance(x,str) or x not in CATEGORIES for x in settings["categories"])):
        raise ValueError("Invalid policy")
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
        self.diagnostic = {"source":"", "until":0}

    def register(self,source,events):
        """Server-only registration of fixed labels. Do not accept client event text."""
        if not re.fullmatch(r"[a-z0-9_]{1,64}",source) or not 1<=len(events)<=100:
            raise ValueError("Invalid source")
        if any(not re.fullmatch(r"[a-z0-9_.]{1,80}",code) or code in FATAL
               or not isinstance(label,str) or not label or clean(label)!=label
               or TEXT.get(source,{}).get(code,label)!=label for code,label in events.items()):
            raise ValueError("Invalid event")
        TEXT.setdefault(source,FATAL.copy()).update(events)

    def prune(self):
        cutoff = self.clock() - self.settings["days"] * 86400
        before = len(self.rows)
        while self.rows and (len(self.rows) > self.settings["capacity"] or
                             next(iter(self.rows.values()))["last"] < cutoff):
            key = next((k for k,r in self.rows.items() if r["resolved"] or r["level"] not in ("fatal","critical")),None)
            if key is None:
                if len(self.rows)<=self.settings["capacity"]:
                    break
                key=next(iter(self.rows))
            if len(self.rows)<=self.settings["capacity"] and self.rows[key]["last"]>=cutoff:
                break
            row = self.rows.pop(key)
            identity = identity_key(row)
            if self.index.get(identity) == key:
                del self.index[identity]
        if before != len(self.rows):
            self.changed()

    def put(self, row):
        key = row["id"]
        self.rows[key] = row
        self.rows.move_to_end(key)
        identity = identity_key(row)
        if not row["resolved"]:
            self.index[identity] = key
        elif self.index.get(identity) == key:
            del self.index[identity]

    def emit(self, source, code, level="info", *, cause=None, resolved=False, subject="", expected=None, actual=None, category=None):
        if code in FATAL:
            level = "fatal"
        if code not in TEXT.get(source, {}) or level not in LEVELS:
            return None
        self.prune()
        now = self.clock()
        subject = clean(subject)
        identity = (source, code, cause, level, subject)
        category = category or ("incident" if level not in ("info","debug") else
                                "config" if code.startswith(("config.","filters.","groups.")) else "state")
        if category not in CATEGORIES:
            return None
        if resolved:
            # Successful checks only close their own incidents.
            found = None
            for row in list(self.rows.values()):
                if identity_key(row) == identity and not row["resolved"]:
                    self.put(dict(row, resolved=True, last=now))
                    found = row["id"]
            if found:
                self.changed()
            return found
        diagnosing = now < self.diagnostic["until"] and self.diagnostic["source"] in ("",source)
        profile = self.settings["profile"]
        if level not in ("critical","fatal") and not diagnosing and (
                LEVELS.index(level) < LEVELS.index(self.settings["level"])
                or profile=="minimal" and level in ("debug","info")
                or profile=="custom" and category not in self.settings["categories"]):

            return None
        if cause is not None and cause not in self.rows:
            if level not in ("fatal","critical"):
                return None
            cause=None
            identity=(source,code,None,level,subject)
        row = self.rows.get(self.index.get(identity)) if self.settings["group"] else None
        if row and level in ("debug","info") and (row.get("actual"),row.get("expected")) != (
                clean(actual) if actual is not None else None,clean(expected) if expected is not None else None):
            row=None
        if row and (level not in ("debug", "info") or now - row["last"] <= 60):
            row = dict(row, count=row["count"] + 1, last=now)
        else:
            row = dict(id=uuid4().hex, source=source, code=code, level=level, cause=cause,
                       first=now, last=now, count=1, resolved=False)
        if expected is None and actual is None and level not in ("info","debug"):
            expected, actual = CHECKS.get(code, ("Erfolgreicher Ablauf", TEXT[source][code]))
        if (expected is None) != (actual is None):
            return None
        row.update(subject=subject, category=category, label=TEXT[source][code])
        if expected is not None:
            row.update(expected=clean(expected), actual=clean(actual))
        self.put(row)
        self.prune()
        self.changed()
        return row["id"]

    def query(self, source="", level="", search="", page=0, active=False, category="", since=0):
        self.prune()
        search = search.casefold()
        matches, stats, days = [], Counter(), Counter()
        today = int(self.clock() // 86400)
        for row in reversed(self.rows.values()):
            src, code = row["source"], row["code"]
            message = TEXT.get(src,{}).get(code,row.get("label",code))
            incident = row["level"] not in ("debug", "info") and not row["resolved"]
            if ((source and src != source) or (level and row["level"] != level)
                    or (active and not incident) or row["last"] < since or (category and category!=row.get("category"))
                    or search not in (f"{src} {code} {message} " + " ".join(str(x) for x in row.values())).casefold()):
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
                chain.append(cause["source"] + " · " + TEXT.get(cause["source"],{}).get(cause["code"],cause.get("label",cause["code"])))
                parent = cause["cause"]
            entries.append(dict(row, message=TEXT[row["source"]][row["code"]], chain=chain))
        return dict(entries=entries, stats=dict(stats), total=len(matches), page=page,
                    days=[(d*86400, days[d]) for d in range(today-6, today+1)],
                    diagnostic=self.diagnostic, sources=sorted(set(TEXT)|{r["source"] for r in self.rows.values()}), settings=self.settings.copy())

    def restore(self, settings, rows):
        self.settings = validate(settings)
        for row in sorted(rows,key=lambda r:r["last"]):
            if row["code"] in TEXT.get(row["source"], {}) or row.get("label"):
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
        ordered=sorted(reversed(rows),key=lambda r:r["resolved"] or r["level"] not in ("critical","fatal"))
        for row in ordered:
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
