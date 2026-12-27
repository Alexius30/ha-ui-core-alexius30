"""Admin panel and optional logging. The public static directory contains only code and example data."""
from pathlib import Path

from homeassistant.components import frontend
from homeassistant.components.http import StaticPathConfig

DOMAIN = "ha_ui_core_alexius30"
PANEL = "alexius30-ui-catalog"
STATIC = "/ha-ui-core-alexius30"


async def async_setup_entry(hass, entry):
    if DOMAIN not in hass.data:
        await hass.http.async_register_static_paths([
            StaticPathConfig(STATIC, str(Path(__file__).parent / "www"), False)
        ])
        hass.data[DOMAIN] = {}
    from .log_api import setup
    await setup(hass)
    frontend.async_register_built_in_panel(
        hass, component_name="custom", frontend_url_path=PANEL,
        sidebar_title="UI Core · Alexius30", sidebar_icon="mdi:view-dashboard-outline",
        require_admin=True,
        config={"_panel_custom": {
            "name": "alexius30-catalog", "embed_iframe": False,
            "trust_external": False, "module_url": f"{STATIC}/catalog.js",
            "handle_safe_area": False,
        }},
    )
    return True


async def async_unload_entry(hass, entry):
    state = hass.data[DOMAIN]
    state.pop("logs_v1", None)
    state.pop("logs_v2", None)
    state.pop("register_logs", None)
    service = state.pop("service", None)
    if service:
        await service.close()
    frontend.async_remove_panel(hass, PANEL, warn_if_unknown=False)
    return True
