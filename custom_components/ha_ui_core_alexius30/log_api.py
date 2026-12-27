"""Optional server-side log service. The browser has no event injection API."""
import asyncio
from datetime import timedelta
import logging
from pathlib import Path

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.const import EVENT_HOMEASSISTANT_STOP
from homeassistant.core import callback
from homeassistant.helpers.event import async_track_time_interval

from . import DOMAIN
from .logbook import Journal, read_file, validate, write_file

_LOGGER = logging.getLogger(__name__)


class Service:
    def __init__(self, hass):
        self.hass = hass
        self.path = Path(hass.config.path(".storage", DOMAIN + ".logs.json"))
        self.book = Journal(self.changed)
        self.lock = asyncio.Lock()
        self.pending = None
        self.listeners = set()
        self.failed = self.closed = self.read_only = False

    def changed(self):
        if not self.closed and self.pending is None:
            self.pending = self.hass.loop.call_later(2, self.schedule)

    @callback
    def schedule(self):
        self.pending = None
        self.hass.async_create_task(self.flush())

    async def flush(self, force=False):
        async with self.lock:
            if self.closed and not force:
                return
            try:
                if self.read_only:
                    raise OSError("Archive protected")
                await self.hass.async_add_executor_job(
                    write_file, self.path, self.book.settings.copy(), list(self.book.rows.values()))
                self.failed = False
            except Exception:
                if not self.failed:
                    _LOGGER.warning("Logspeicher nicht verfügbar, RAM-Puffer bleibt aktiv")
                self.failed = True
            for notify in tuple(self.listeners):
                try:
                    notify()
                except Exception:
                    self.listeners.discard(notify)

    async def maintain(self, now):
        self.book.prune()
        if self.failed and not self.read_only:
            self.changed()

    async def close(self, event=None):
        if self.closed:
            return
        self.closed = True
        self.cancel_timer()
        if event is None:
            self.cancel_stop()
        if self.pending:
            self.pending.cancel()
        self.listeners.clear()
        await self.flush(force=True)


@websocket_api.websocket_command({
    vol.Required("type"): DOMAIN + "/logs",
    vol.Optional("source", default=""): str,
    vol.Optional("level", default=""): str,
    vol.Optional("category", default=""): str,
    vol.Optional("since", default=0): int,
    vol.Optional("diagnose"): vol.In([0,5,15,60]),
    vol.Optional("search", default=""): vol.All(str, vol.Length(max=128)),
    vol.Optional("page", default=0): vol.All(int, vol.Range(min=0)),
    vol.Optional("active", default=False): bool,
    vol.Optional("settings"): dict,
    vol.Optional("subscribe", default=False): bool,
})
@websocket_api.async_response
async def logs(hass, connection, msg):
    key = msg["id"]
    if not connection.user.is_admin:
        connection.send_error(key, "unauthorized", "Administratorrechte erforderlich.")
        return
    service = hass.data[DOMAIN].get("service")
    if service is None or service.closed:
        connection.send_error(key, "unavailable", "Logcenter nicht aktiv.")
        return
    if msg["subscribe"]:
        def notify():
            connection.send_message(websocket_api.event_message(key, {"changed": True}))
        service.listeners.add(notify)
        connection.subscriptions[key] = lambda: service.listeners.discard(notify)
        connection.send_result(key)
        return
    book = service.book
    if "diagnose" in msg:
        book.diagnostic = dict(source=msg["source"], until=book.clock()+60*msg["diagnose"])
        service.changed()
    if "settings" in msg and service.read_only:
        connection.send_error(key, "read_only", "Archiv geschützt. Nur RAM-Betrieb.")
        return
    if "settings" in msg:
        try:
            book.settings = validate(msg["settings"])
        except ValueError:
            connection.send_error(key, "invalid", "Einstellungen prüfen.")
            return
        book.prune()
        book.emit(DOMAIN, "settings.saved")
        await service.flush()
    result = book.query(**{k: msg[k] for k in ("source", "level", "page", "active", "search","category","since")})
    connection.send_result(key, dict(result, failed=service.failed))


async def setup(hass):
    state = hass.data[DOMAIN]
    if not state.get("registered"):
        websocket_api.async_register_command(hass, logs)
        state["registered"] = True
    service = Service(hass)
    try:
        settings, rows = await hass.async_add_executor_job(read_file, service.path)
        service.book.restore(settings, rows)
    except Exception:
        _LOGGER.warning("Logarchiv nicht lesbar. Datei bleibt unverändert, HA-Logger aktiv.")
        service.book = Journal(service.changed)
        service.failed = service.read_only = True
        service.book.emit(DOMAIN, "archive.failed", "error")
    service.cancel_timer = async_track_time_interval(hass, service.maintain, timedelta(hours=1))
    service.cancel_stop = hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STOP, service.close)
    state.update(service=service, logs_v1=service.book.emit, logs_v2=service.book.emit, register_logs=service.book.register)
    service.book.emit(DOMAIN, "core.started")
