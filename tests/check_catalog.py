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
      const hass={callWS:async q=>({total:q.search?0:1,page:0,stats:{root:1,fatal:1},days:[[172800,1]],settings:{days:30,capacity:1000,mb:20,persist:true,level:"info",group:true},entries:q.search?[]:[{first:1,last:2,source:"ha_timeseries_storage",level:"fatal",message:"Datenbankfehler",expected:"Lesetest erfolgreich",actual:"timeout",count:2,id:"1",code:"db.connection",chain:[]}]})};
      document.querySelector("alexius30-catalog").shadowRoot.querySelector("main").replaceChildren(logView(hass));
    }""")
    page.get_by_text("offene Systemrisiken",exact=False).wait_for(timeout=3000)
    assert "Lesetest erfolgreich" not in page.locator("summary").inner_text()
    assert "Timeseries Storage" in page.locator("summary").inner_text()
    assert page.locator("summary").bounding_box()["height"] < 45
    page.locator("summary").click(timeout=3000)
    assert "db.connection" in page.locator("details").inner_text()
    assert "Lesetest erfolgreich" in page.locator("details").inner_text() and "timeout" in page.locator("details").inner_text()
    page.get_by_role("searchbox").fill("unbekannt")
    page.get_by_text("Keine passenden Ereignisse.").wait_for(timeout=3000)
    page.evaluate("""async()=>{
      const ui=await import('/dashboard-v1.mjs');
      const filters=ui.chartFilters([{name:'Photovoltaik Dach Ost und West',color:'orange'},
        {name:'Netzbezug',color:'blue'}],'€/kWh',(name,on)=>window.lastToggle=[name,on]);
      document.body.replaceChildren(filters);
      const layout=ui.axisLayout(300,0,172800000,'Europe/Vienna','€/kWh',[-0.1234,0.5]);
      if(!layout.xAxis.axisLabel.formatter(0).includes(String.fromCharCode(10)))throw Error('Missing date');
    }""")
    page.set_viewport_size({"width":320,"height":800})
    first=page.locator(".series-filters button").first
    first.click()
    assert page.evaluate("lastToggle[1]===false")
    page.locator(".series-filters button").last.click()
    assert page.locator(".series-filters [aria-pressed=true]").count()==1
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.goto(f"http://127.0.0.1:{server.server_port}/index.html")
    page.evaluate("""async()=>{
    const {trialPanel}=await import('./storage.mjs');
const el=(tag,label)=>{const a=document.createElement(tag);a.textContent=label||"";return a};
const button=(name,fn)=>{const a=el('button',name);a.onclick=fn;return a};
const line=(...x)=>{const a=el('div');a.append(...x);return a};
window.calls=[];window.confirm=()=>true;
const init={configured:true},run={...init,phase:'running',run:'123',remaining:600},done={...run,phase:'manual',confirmed:2,simulated:2};
trialPanel(document.body.appendChild(el('section')),init,async(action,id,token)=>{
calls.push([action,id,token]);
return {status:init,start:run,stop:done,review:{...done,token:'ok',report:{total:2,invalid:0,repeated:0,gaps:0}},delete:init}[action]
},{el,button,line,text:x=>el('p',x),notice:(_,x)=>el('p',x),dirty:()=>false});

    }""")
    page.set_default_timeout(2000)
    def click(label): page.get_by_text(label,exact=True).click()
    click('10-Minuten-Test starten')
    click('Not-Aus')
    assert not page.get_by_text('Testblock löschen').count()
    click('Test auswerten')
    page.evaluate('window.confirm=()=>false')
    click('Testblock löschen')
    assert len(page.evaluate('calls'))==4
    page.evaluate('window.confirm=()=>true')
    click('Testblock löschen')
    assert page.evaluate('calls.at(-1)')==['delete','123','ok']
    page.evaluate("""async()=>{
      const {mountRules}=await import("/rules.mjs");
      document.body.innerHTML='<div id="session"></div><div id="lab"></div>';
      const api=async(path,options)=>{
        const payload=JSON.parse(options?.body||"{}");
        if(payload.action==="simulate"){
          window.simulated=payload;
          return {json:async()=>({scope:"Einzelregel",anchor:"2026-12-27T18:14:29Z",
            rules:[payload.rule],results:[{name:"Start",ok:true,steps:[["18:14","Anstecken"],["18:15","Soll On","Ist On"]]}]})};
        }
        return {json:async()=>({rules:[],revision:1,approved:[]})};
      };
      mountRules(document.querySelector("#lab"),api,[]);
    }""")
    page.locator("[data-rule-new]").click()
    keep=page.locator('[name="keep_on_restart"]')
    assert not keep.is_checked()
    keep.check()
    page.locator("[data-lab-run]").click()
    page.locator("[data-lab-copy]").wait_for()
    assert page.evaluate("window.simulated.action")== "simulate"
    assert page.evaluate("window.simulated.rule.keep_on_restart") is True
    with page.expect_download() as downloaded:
        page.locator("[data-lab-download]").click()
    protocol=downloaded.value.path().read_text()
    assert "Anstecken" in protocol and "Soll On" in protocol and "Ist On" in protocol
    page.evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}});true")
    page.locator("[data-lab-copy]").click()
    assert page.evaluate("window.copied")==protocol
    assert not errors, errors
    browser.close()
    server.shutdown()
