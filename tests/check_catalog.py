"""Check the real catalogue and the API v1 module over HTTP."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from threading import Thread

from playwright.sync_api import sync_playwright

www = "custom_components/ha_ui_core_alexius30/www"
handler = partial(SimpleHTTPRequestHandler, directory=www)
with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(f"http://127.0.0.1:{server.server_port}/index.html")
    for width in (320, 360, 1280):
        page.set_viewport_size({"width": width, "height": 900})
        for label in ("Dunkelmodus", "Hellmodus"):
            page.get_by_role("button", name=label).click()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        for label, expected in (("Speicher", "Datenbankspeicher"), ("PV", "PV-Produktion")):
            page.get_by_role("button", name=label, exact=True).click()
            assert expected in page.locator(".bar").inner_text()
    assert not errors, errors
    browser.close()
    server.shutdown()
