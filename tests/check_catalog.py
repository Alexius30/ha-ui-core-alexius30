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
    page.get_by_role("button", name="Fehler", exact=True).click()
    page.get_by_role("alert").wait_for(timeout=2000)
    page.get_by_role("checkbox").uncheck()
    page.get_by_text("Simulation pausiert").wait_for(timeout=2000)
    page.get_by_role("button",name="Weiter").click()
    assert page.locator(".item").first.inner_text()=="Messstelle 21"
    page.get_by_role("searchbox").fill("42")
    page.get_by_text("Messstelle 42",exact=True).wait_for(timeout=2000)
    page.locator(".scrub").press("Home")
    assert "8:00" in page.locator("output").inner_text()
    page.evaluate("""async()=>{
      const {logView}=await import("/logs.js");
      const hass={callWS:async q=>({total:q.search?0:1,page:0,stats:{root:1},days:[[172800,1]],settings:{days:30,capacity:1000,mb:20,persist:true,level:"info",group:true},entries:q.search?[]:[{first:1,last:2,source:"ha_timeseries_storage",level:"error",message:"Datenbankfehler",count:2,id:"1",code:"db.connection",chain:[]}]})};
      document.querySelector("alexius30-catalog").shadowRoot.querySelector("main").replaceChildren(logView(hass));
    }""")
    page.locator("summary").click(timeout=3000)
    assert "db.connection" in page.locator("details").inner_text()
    page.get_by_role("searchbox").fill("unbekannt")
    page.get_by_text("Keine passenden Ereignisse.").wait_for(timeout=3000)
    assert not errors, errors
    browser.close()
    server.shutdown()
