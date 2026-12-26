export function render(host,ui){
const {element:el,card,metric,bar,segments,searchable,number,mount,notice,editor,chart}=ui;
const main=mount(host,"Langzeitspeicher");
const sample=[
 ["Netzleistung","W",8640],["PV-Leistung","W",4320],["Batterieleistung","W",2880],
 ["Wallbox","W",960],["Außentemperatur","°C",96],["Garage","Kontakt",14,1],
 ["R4 Batterieladestand","%",23,1],["Signalstärke","dBm",720,2]
];
const names=["Aktiv","Neu","Ausgeschlossen"];
const data=sample.map(([name,unit,n,state=0])=>({name,unit,n,state}));
for(let i=1;i<=Number(host.dataset.extra||0);i++)data.push({name:"Temperatur Messstelle "+i,unit:"°C",n:96,state:0});
for(const e of data){
 e.id="sensor."+e.name.toLowerCase().replaceAll(" ","_");
 e.search=[e.name,e.id,e.unit].join(" ").toLowerCase();
}
const metrics=el("div",null,"grid"),pair=el("div",null,"grid");
const top=card("Meiste Messpunkte · 24 h"),sim=card("Intervall simulieren"),compare=el("div");
const interval=editor([{key:"interval",label:"Neues Intervall",value:30,
 options:[1,5,10,30,60,300].map(n=>[n,n+" s"])}],(_,value)=>project(Number(value)));
function project(seconds=30){
 const after=86400/seconds,max=Math.max(8640,after);
 compare.replaceChildren(bar("Bisher · 10 s",8640,max),bar("Entwurf",after,max),
 el("strong",new Intl.NumberFormat("de-DE",{style:"percent",maximumFractionDigits:1,signDisplay:"exceptZero"}).format(after/8640-1)+" pro Tag","value"));
}
project();
sim.append(el("span","Netzleistung"),interval,compare,el("span","Modell für feste Intervalle bei durchgehendem Betrieb.","muted"));
pair.append(top,sim);
const panel=card("Entitäten"),note=el("span",null,"muted");
let mode=0;
const tabs=segments(["Alle",...names],i=>{mode=i;filter()});
function summary(){
 const selected=data.filter(e=>e.state!==2),total=selected.reduce((sum,e)=>sum+e.n,0);
 metrics.replaceChildren(metric({label:"Datenbank",value:"5.566",unit:"MB",detail:"Beispielgröße"}),
 metric({label:"Messpunkte / Tag",value:number.format(total),detail:"Beispiel mit aktueller Auswahl"}),
 metric({label:"Aufzeichnung",value:selected.length,unit:"von "+data.length,detail:data.filter(e=>e.state===1).length+" vorläufig aktiv"}));
 const ranked=selected.sort((a,b)=>b.n-a.n).slice(0,5);
 top.replaceChildren(top.firstChild,...ranked.map(e=>bar(e.name,e.n,ranked[0].n)));
 if(!ranked.length)top.append(el("span","Keine aktive Entität"));
}
const list=searchable(data,e=>{
 const row=el("div",null,"line item"),info=el("div"),select=el("select");
 info.append(el("b",e.name+" · "+e.unit),el("div",e.id,"muted"));
 select.setAttribute("aria-label",e.name);
 names.forEach((name,i)=>select.add(new Option(name,i,false,i===e.state)));
 select.onchange=()=>{
   e.state=Number(select.value);summary();
   if(mode){filter();list.search.focus()}
 };
 row.append(info,select);return row;
},(e,q)=>(!mode||e.state===mode-1)&&e.search.includes(q),"Name, ID oder Einheit suchen");
function filter(){
 list.refresh();
 note.textContent=mode===2?"Neue Entitäten werden bis zur Entscheidung aufgezeichnet.":"";
}
panel.append(tabs,note,list.root);
const history=chart("Messpunkte pro Stunde · Beispiel",[780,840,910,960,1030,870,720,665].map(
 (value,i)=>({label:(i+8)+":00",value})),"Messpunkte");
main.append(notice("info","Interaktive Vorschau · Beispieldaten · Keine Datenbankverbindung. Änderungen gelten bis zum Neuladen."),metrics,pair,panel,history);
summary();
}

