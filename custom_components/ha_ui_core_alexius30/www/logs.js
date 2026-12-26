import {element as el,card,metric,chart,notice,editor} from "./v1.js";

const labels={ha_ui_core_alexius30:"UI Core",ha_timeseries_storage:"Timeseries Storage",ha_energy_manager:"Energy Manager"};
const levels={debug:"Debug",info:"Info",warning:"Warnung",error:"Fehler",critical:"Kritisch",fatal:"Fatal"};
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
          level:level.value,search:search.value,active:active.checked,page,...options});
        if(request!==seq||!this.isConnected)return;
        page=data.page;
        status.replaceChildren();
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
        results.replaceChildren(grid,chart("Neue Warnungen und Fehler · UTC",data.days.map(([day,value])=>({
          label:new Date(day*1000).toISOString().slice(5,10),value})),"Einträge"));
        const list=card("Ereignisse · "+data.total);
        for(const e of data.entries){
          const item=el("details",null,"item"),summary=el("summary");
          summary.append(el("span",time(e.last)+" · "+labels[e.source],"muted"),
            notice(e.resolved?"ok":["critical","fatal"].includes(e.level)?"error":e.level,
              (e.resolved?"Behoben · ":"")+(e.level==="fatal"?"⚠ FATAL · ":"")+e.message+" × "+e.count));
          item.append(summary,el("p",levels[e.level]+" · "+e.code+" · "+e.id,"muted"),
            el("p","Erstmals "+time(e.first)));
          for(const [i,cause] of e.chain.entries())item.append(el("div","↳ "+(i+1)+" · "+cause));
          if(e.cause)item.append(el("p","Ursachen-ID "+e.cause,"muted"));
          list.append(item);
        }
        if(!data.total)list.append(el("p","Keine passenden Ereignisse."));
        const prev=button("Zurück",()=>{page--;refresh()}),next=button("Weiter",()=>{page++;refresh()});
        prev.disabled=!page;next.disabled=(page+1)*20>=data.total;
        const nav=el("div",null,"line");nav.append(prev,el("span","Seite "+(page+1)),next);
        list.append(nav);results.append(list);
        if(!source&&!settings.childElementCount){
          const draft={...data.settings},panel=card("Globale Einstellungen");
          const form=editor(Object.entries({days:"Aufbewahrung (Tage)",mb:"Archiv (MB)",capacity:"Puffer (Einträge)",
            level:"Protokoll ab",persist:"Lokal speichern",group:"Wiederholungen bündeln"}).map(([key,label])=>({
              key,label,value:draft[key],type:typeof draft[key]==="boolean"?"checkbox":"number",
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
    scope.onchange=level.onchange=active.onchange=reset;
    if(!source)filters.append(scope);
    filters.append(level,toggle,button("Protokoll aktualisieren",()=>refresh()));
    this.replaceChildren(filters,search,status,results,settings);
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
