"""Public static components only. Never serve user data here."""
from pathlib import Path

from homeassistant.components.http import StaticPathConfig

DOMAIN = "ha_ui_core_alexius30"


async def async_setup_entry(hass, entry):
    if DOMAIN not in hass.data:
        await hass.http.async_register_static_paths([
            StaticPathConfig("/ha-ui-core-alexius30", str(Path(__file__).parent / "www"), False)
        ])
        hass.data[DOMAIN] = True
    return True


# Static routes live until restart. Require restart when removing the entry.
