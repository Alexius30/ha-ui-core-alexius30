import {logStyles,logSummary} from "./log-row.mjs";
import {element as el,card,metric,chart,notice,editor} from "./v1.js";

const labels={ha_ui_core_alexius30:"UI Core",ha_timeseries_storage:"Timeseries Storage",ha_energy_manager:"Energy Manager"};
const levels={debug:"Debug",info:"Info",warning:"Warnung",error:"Fehler",critical:"Kritisch",fatal:"Fatal"};
const categories={state:"Zustandswechsel",decision:"Regelentscheidungen",command:"Steuerbefehle",config:"Konfiguration",incident:"Fehler und Behebungen",trace:"Diagnose"};
const time=t=>new Date(t*1000).toLocaleString("de-AT");
const button=(label,fn)=>{const b=el("button",label);b.onclick=fn;return b};
function select(label,values){
  const node=el("select");node.setAttribute("aria-label",label);node.add(new Option(label,""));
  for(const [key,value] of Object.entries(values))node.add(new Option(value,key));
  return node;
}

class LogView extends HTMLElement{
  connectedCallback(){
    const {hass,source=""}=this;
    const filters=el("div",null,"segments"),scope=select("Alle Integrationen",labels);
    scope.value=source;
    const level=select("Alle Stufen",levels),search=el("input"),active=el("input");
    const category=select("Alle Kategorien",categories), period=select("Gesamter Zeitraum",{"1":"Letzte Stunde","24":"Letzte 24 Stunden","168":"Letzte 7 Tage"});
    const diagnosis=el("div",null,"line"), duration=select("Diagnose aus",{"5":"5 min","15":"15 min","60":"60 min"});
    const diagState=el("span",null,"muted");
    diagnosis.append(duration,button("Diagnose übernehmen",()=>refresh({diagnose:Number(duration.value)})),diagState);
    search.type="search";search.placeholder="Code, Ereignis oder ID";search.maxLength=128;
    search.setAttribute("aria-label",search.placeholder);
    active.type="checkbox";
    const toggle=el("label","Nur offen ");toggle.append(active);
    const results=el("div",null,"fields"),settings=el("div"),status=el("div");
    let page=0,seq=0,timer,blocked=false;
    const refresh=async options=>{
      if(!this.isConnected||blocked)return;
      const request=++seq;
      try{
        const data=await hass.callWS({type:"ha_ui_core_alexius30/logs",source:scope.value,
          category:category.value,since:period.value?Math.floor(Date.now()/1000)-Number(period.value)*3600:0,
          level:level.value,search:search.value,active:active.checked,page,...options});
        if(request!==seq||!this.isConnected)return;
        page=data.page;
        for(const name of data.sources||[])if(![...scope.options].some(o=>o.value===name))scope.add(new Option(name,name));
        status.replaceChildren();
        const d=data.diagnostic;
        diagState.textContent=d?.until>Date.now()/1000?(labels[d.source]||"Alle Integrationen")+" bis "+time(d.until):"Diagnose inaktiv";
        if(data.stats.fatal) {
          const alert=el("strong","⚠ FATAL · "+data.stats.fatal+" offene Systemrisiken – sofort prüfen");
          alert.setAttribute("role","alert");
          alert.style.cssText="display:block;background:#970020;color:white;padding:12px;border-radius:8px";
          status.append(alert);
        }
        if(data.failed)status.append(notice("warning","Lokales Schreiben fehlgeschlagen. Daten nur im Arbeitsspeicher."));
        else if(options?.settings)status.append(notice("ok","Einstellungen gespeichert"));
        const grid=el("div",null,"grid");
        for(const [key,label] of [["root","Offen ohne Ursache"],["dependent","Offene Folgeereignisse"],["events","Ereignisse inkl. Wiederholungen"]])
          grid.append(metric({label,value:data.stats[key]||0}));
        const opened=new Set([...results.querySelectorAll("details[open]")].map(x=>x.dataset.id));
        results.replaceChildren();
        grid.append(chart("Neue Warnungen und Fehler · UTC",data.days.map(([day,value])=>({
          label:new Date(day*1000).toISOString().slice(5,10),value})),"Einträge"));
        const list=card("Ereignisse · "+data.total);
        list.insertAdjacentHTML("beforeend",logStyles);
        const children=new Map();
        for(const row of data.entries)if(row.cause){
          if(!children.has(row.cause))children.set(row.cause,[]);
          children.get(row.cause).push(row);
        }
        for(const e of data.entries){
          const item=el("details",null,"item"),summary=el("summary");
          item.dataset.id=e.id;
          item.open=opened.has(e.id);
          item.className="log-row";
          const sourceName=labels[e.source]||e.source;
          const rule=e.subject?.split(" · ")[0];
          const where=rule&&e.code.startsWith("charging.")&&e.subject.includes(" · ")
            ?(e.code==="charging.blocked"?"Freigabeprüfung ":"Laderegel ")+rule
            :e.subject||sourceName;
          summary.innerHTML=logSummary(e.last,e.level,where,e.message,e.resolved);
          item.append(summary,el("p",sourceName+" · "+(e.subject||e.code)+" · "+e.message),
            el("p",levels[e.level]+" · "+e.code+" · "+e.id,"muted"),
            el("p","Erstmals "+time(e.first)+" · Zuletzt "+time(e.last)+" · "+e.count+"×"));
          if(e.expected!=null||e.actual!=null){
            const pair=el("div",null,"grid");
            pair.append(metric({label:"Soll",value:e.expected??"Unbekannt"}),metric({label:"Ist",value:e.actual??"Unbekannt"}));
            item.append(pair);
          }
          for(const [i,cause] of e.chain.entries())item.append(el("div","↳ "+(i+1)+" · "+cause));
          if(e.cause)item.append(el("p","Ursachen-ID "+e.cause,"muted"));
          for(const child of children.get(e.id)||[])item.append(el("p","↳ "+child.message+" · "+(child.resolved?"Behoben":"Folgeereignis")));
          list.append(item);
        }
        if(!data.total)list.append(el("p","Keine passenden Ereignisse."));
        const prev=button("Zurück",()=>{page--;refresh()}),next=button("Weiter",()=>{page++;refresh()});
        prev.disabled=!page;next.disabled=(page+1)*20>=data.total;
        const nav=el("div",null,"line");nav.append(prev,el("span","Seite "+(page+1)),next);
        list.append(nav);results.append(list);
        results.append(grid);
        if(!source&&!settings.childElementCount){
          const draft={...data.settings},panel=card("Globale Einstellungen");
          const policy=editor([{key:"profile",label:"Protokollierungsprofil",value:draft.profile||"smart",options:[["smart","Intelligent"],["minimal","Minimal"],["custom","Benutzerdefiniert"]]}],(_,v)=>{draft.profile=v;choices.hidden=v!=="custom"});
          const choices=el("fieldset");
          choices.hidden=draft.profile!=="custom";
          for(const [key,name] of Object.entries(categories)){
            const label=el("label"),box=el("input");
            box.type="checkbox";box.checked=draft.categories?.includes(key)??true;
            box.onchange=()=>{draft.categories=[...choices.querySelectorAll("input:checked")].map(x=>x.value)};
            box.value=key;label.append(box,el("span",name));choices.append(label);
          }
          panel.append(policy,choices,el("p","Kritische Ereignisse bleiben aktiv. Diagnose gilt für die ausgewählte Integration.","muted"));
          const form=editor(Object.entries({days:"Aufbewahrung (Tage)",mb:"Archiv (MB)",capacity:"Puffer (Einträge)",
            level:"Protokoll ab",persist:"Lokal speichern",group:"Wiederholungen bündeln"}).map(([key,label])=>({
              key,label,value:draft[key],type:key==="level"?"select":typeof draft[key]==="boolean"?"checkbox":"number",
              options:key==="level"?Object.entries(levels):undefined,min:1,max:({days:365,mb:100,capacity:20000})[key]
            })),(key,value)=>draft[key]=value);
          panel.append(form,el("p","Kleinere Grenzen können alte Einträge entfernen. Ohne Speicherung wird das lokale Archiv geleert.","muted"),
            button("Logeinstellungen speichern",()=>{
              if(form.reportValidity()&&confirm("Globale Einstellungen inklusive Speicherbereinigung übernehmen?"))refresh({settings:draft});
            }));
          settings.append(panel);
        }
      }catch(error){
        if(error?.code==="unauthorized"||error?.code==="invalid_auth"){
          blocked=true;
          status.replaceChildren(notice("error","Zugriff verweigert. Weitere Abrufe gestoppt."));
          return;
        }
        if(request===seq){
          status.replaceChildren(notice("warning","Logcenter nicht erreichbar. HA-Protokoll prüfen."));
          this.fallback?.();
        }
      }
    };
    const reset=()=>{page=0;refresh()};
    search.oninput=()=>{clearTimeout(timer);timer=setTimeout(reset,250)};
    category.onchange=period.onchange=scope.onchange=level.onchange=active.onchange=reset;
    if(!source)filters.append(scope);
    filters.append(level,category,period,toggle,button("Protokoll aktualisieren",()=>refresh()));
    this.replaceChildren(el("h2","Logcenter"),filters,search,status,results,diagnosis,settings);
    this.cleanup=()=>{seq++;clearTimeout(timer)};
    refresh();
    if(hass.connection?.subscribeMessage){
      const token=this.cleanup;
      hass.connection.subscribeMessage(()=>refresh(),{type:"ha_ui_core_alexius30/logs",subscribe:true})
        .then(stop=>{if(token===this.cleanup)this.stop=stop;else stop()}).catch(()=>{
          if(token===this.cleanup)filters.append(notice("warning","Live-Updates ausgefallen. Bitte manuell aktualisieren."));
        });
    }
  }
  disconnectedCallback(){this.cleanup?.();this.cleanup=null;this.stop?.()?.catch?.(()=>{});this.stop=null}
}
if(!customElements.get("alexius30-log-view"))customElements.define("alexius30-log-view",LogView);
export function logView(hass,source="",fallback){
  return Object.assign(el("alexius30-log-view"),{hass,source,fallback});
}
