import {metric as metricMarkup} from "./dashboard-v1.mjs";
export const apiVersion = 1;
export const number = new Intl.NumberFormat("de-DE");
export function element(tag, text, cls="") {
  const node=document.createElement(tag);
  node.className=cls;
  if(text!=null) node.textContent=text;
  return node;
}
export function card(title) {
  const box=element(customElements.get("ha-card")?"ha-card":"section",null,"card");
  box.append(element("h2",title));
  return box;
}
export function metric(values) {
  const template=element("template");
  template.innerHTML=metricMarkup(values);
  return template.content.firstElementChild;
}
export function bar(label,value,max) {
  const row=element("div",null,"bar");
  const track=element("progress");
  track.max=Math.max(1,max); track.value=value;
  track.setAttribute("aria-label",label);
  row.append(element("span",label),element("b",number.format(value)),track);
  return row;
}
export function segments(items,change) {
  const group=element("div",null,"segments");
  items.forEach((name,i)=>{
    const button=element("button",name);
    button.type="button";
    button.setAttribute("aria-pressed",String(!i));
    button.onclick=()=>{
      for(const b of group.children)b.setAttribute("aria-pressed",String(b===button));
      change(i);
    };
    group.append(button);
  });
  return group;
}
export function pagedList(data,render,size=20) {
  let page=0, items=data;
  const root=element("div"), rows=element("div"), foot=element("div",null,"line");
  const prev=element("button","Zurück"), next=element("button","Weiter"), count=element("span");
  count.setAttribute("role","status");
  foot.append(prev,count,next);root.append(rows,foot);
  function paint(){
    const start=page*size,end=Math.min(items.length,start+size);
    const nodes=items.slice(start,end).map(render);
    if(nodes.length!==rows.childNodes.length || nodes.some((node,i)=>node!==rows.childNodes[i]))
      rows.replaceChildren(...nodes);
    prev.disabled=!page;next.disabled=end>=items.length;
    count.textContent=end? (start+1)+"–"+end+" von "+items.length:"Keine Treffer";
  }
  prev.onclick=()=>{page--;paint()};
  next.onclick=()=>{page++;paint()};
  paint();
  return {root,position:()=>page,filter(fn,offset=0){items=data.filter(fn);page=Math.min(offset,Math.max(0,Math.ceil(items.length/size)-1));paint()}};
}
export const styles=`
:host{display:block;color-scheme:light;--bg:var(--primary-background-color,#f3f6f9);--paper:var(--card-background-color,#fff);--ink:var(--primary-text-color,#182c40);--sub:var(--secondary-text-color,#53687a);--edge:var(--divider-color,#dce4ec);--accent:var(--primary-color,#007c76);color:var(--ink);background:var(--bg);font:15px/1.45 var(--primary-font-family,system-ui,sans-serif);font-variant-numeric:tabular-nums;min-height:100%;container-type:inline-size}
:host([dark]){color-scheme:dark;--bg:#101a24;--paper:#192836;--ink:#edf5fa;--sub:#afc3d1;--edge:#344759;--accent:#51d5be}
*{box-sizing:border-box;min-width:0;overflow-wrap:anywhere}
main.page{container-type:inline-size}main.page,main{max-width:1120px;margin:auto;padding:clamp(12px,3cqw,32px);display:grid;gap:16px}
.line,.segments{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:16px}
.card,.panel,.metric,.plant-card,.chart-panel{display:block;min-width:0;background:var(--paper);border:1px solid var(--edge);border-radius:var(--ha-card-border-radius,18px);padding:20px;box-shadow:var(--ha-card-box-shadow,0 2px 6px #1231)}
h1,h2{margin:0;letter-spacing:-.025em}h1{font-size:clamp(23px,4cqw,32px)}h2{font-size:17px;margin-bottom:14px}
.metric-top{display:flex;align-items:center;gap:10px;font-weight:600}.metric-detail{color:var(--sub);font-size:13px}.value{display:block;font-size:clamp(24px,3cqw,34px);letter-spacing:-.04em}
small,.muted{color:var(--sub);font-size:13px;font-weight:450;letter-spacing:normal}
button,select,input{font:inherit;color:inherit;min-height:44px;background:var(--paper);border:1px solid var(--edge);border-radius:11px;padding:8px 13px;max-width:100%}
button,select{cursor:pointer}button:disabled{opacity:.5;cursor:default}
button:hover:not(:disabled),button[aria-pressed=true]{background:color-mix(in srgb,var(--accent) 12%,var(--paper));border-color:var(--accent)}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.page #main-navigation button{display:inline-flex;align-items:center;gap:4px;color:var(--ink);background:var(--paper);border:1px solid var(--edge);font:inherit;border-radius:11px;padding:8px 13px}.page #main-navigation button:is(:hover,[aria-pressed=true]){background:color-mix(in srgb,var(--accent) 12%,var(--paper));border-color:var(--accent)}.view{display:grid;gap:var(--space)}.segments{justify-content:start;gap:6px}.bar{display:grid;grid-template-columns:1fr auto;gap:6px;margin:14px 0}
progress{grid-column:1/-1;width:100%;height:8px;border:0;border-radius:8px;overflow:hidden;accent-color:var(--accent);background:var(--edge)}
progress::-webkit-progress-bar{background:var(--edge)}progress::-webkit-progress-value{background:var(--accent);border-radius:8px}
.item{border-top:1px solid var(--edge);padding:12px 0}.item>div{flex:1 1 200px}
input[type=search]{width:100%;margin:14px 0}
:host{height:100%;overflow:auto;--space:16px;--radius:12px;--ok:#167962;--warn:#a86108;--bad:#ba3547}
:host([dark]){--ok:#51d5be;--warn:#ffc376;--bad:#ff9caa}
.notice{display:flex;align-items:center;gap:12px;padding:12px var(--space);border-radius:var(--radius);background:color-mix(in srgb,var(--tone) 9%,var(--paper));border-inline-start:4px solid var(--tone)}
.notice b{color:var(--tone)}.fields{display:grid;gap:12px}.fields label{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.fields label span{flex:1 1 140px}.fields input{accent-color:var(--accent)}
.plot{width:100%;height:160px;color:var(--accent);display:block}.plot line{stroke:var(--edge)}.plot polyline{stroke:currentColor;stroke-width:2.5;fill:none;vector-effect:non-scaling-stroke}.scrub{width:100%;accent-color:var(--accent);padding:0}.axis{display:flex;justify-content:space-between}.menu{border:0;background:transparent;font-size:22px}
:host([panel]){min-height:0;display:block;overflow:auto;height:100%;padding-bottom:env(safe-area-inset-bottom)}
@container(max-width:540px){.card,.panel,.metric,.plant-card,.chart-panel{padding:14px}.grid,main{gap:10px}button,select{padding:8px 10px;font-size:14px}}
`;

export function mount(host,title) {
  const root=host.shadowRoot ?? host.attachShadow({mode:"open"});
  const main=element("main"), head=element("header",null,"line");
  const theme=element("button",host.hasAttribute("dark")?"Hellmodus":"Dunkelmodus");
  theme.onclick=()=>theme.textContent=host.toggleAttribute("dark")?"Hellmodus":"Dunkelmodus";
  if(host.panel || location.pathname.startsWith("/alexius30-")){
    host.setAttribute("panel","");
    const menu=element("button","☰","menu");menu.setAttribute("aria-label","Menü");
    menu.onclick=()=>host.dispatchEvent(new CustomEvent("hass-toggle-menu",{bubbles:true,composed:true}));
    head.append(menu);
  }
  head.append(element("h1",title),theme);
  main.append(head);
  root.replaceChildren(element("style",styles),main);
  return main;
}

export function notice(level,message){
  const [tone,label]=({ok:["ok","Aktiv"],warning:["warn","Hinweis"],error:["bad","Fehler"],critical:["bad","Kritisch"],fatal:["bad","⚠ FATAL"]})[level]??["accent","Info"];
  const row=element("div",null,"notice");
  row.style.setProperty("--tone","var(--"+tone+")");
  row.setAttribute("role",["error","critical","fatal"].includes(level)?"alert":"status");
  row.append(element("b",label),element("span",message));
  return row;
}

// Emit only valid changes. Consumers own persistence and domain-specific rules.
export function editor(fields,change){
  const form=element("form",null,"fields");
  form.onsubmit=e=>e.preventDefault();
  for(const {key,label,type,value,options,min,max,step} of fields){
    const row=element("label"),input=element(options?"select":"input");
    if(options)for(const [id,title] of options)input.add(new Option(title,id));
    else input.type=type;
    input.name=key;
    for(const [k,v] of Object.entries({min,max,step}))if(v!=null)input[k]=v;
    if(type==="checkbox")input.checked=Boolean(value);
    else {input.value=value;input.required=true}
    input.oninput=()=>{
      if(input.checkValidity())change(key,type==="checkbox"?input.checked:
        ["number","range"].includes(type)?input.valueAsNumber:input.value);
    };
    row.append(element("span",label),input);
    form.append(row);
  }
  return form;
}

export function chart(title,points,unit){
  const box=card(title);
  if(!points.length||points.some(p=>!Number.isFinite(p.value))){
    box.append(notice("warning","Keine vollständige Datenreihe"));return box;
  }
  const svg=tag=>document.createElementNS("http://www.w3.org/2000/svg",tag);
  const plot=svg("svg"),line=svg("polyline"),cursor=svg("line");
  plot.setAttribute("viewBox","0 0 600 160");
  plot.setAttribute("preserveAspectRatio","none");
  plot.setAttribute("class","plot");
  plot.setAttribute("aria-hidden","true");
  let low=0,high=0;
  for(const p of points){low=Math.min(low,p.value);high=Math.max(high,p.value)}
  const last=points.length-1,x=i=>last?600*i/last:300,y=v=>150-140*(v-low)/(high-low||1);
  for(const val of new Set([low,0,high])){
    const guide=svg("line");
    guide.setAttribute("x2","600");
    for(const a of ["y1","y2"])guide.setAttribute(a,y(val));
    plot.append(guide);
  }
  line.setAttribute("points",points.map((p,i)=>x(i)+","+y(p.value)).join(" "));
  cursor.setAttribute("y2",160);
  const dot=svg("circle");dot.setAttribute("r",5);dot.setAttribute("fill","currentColor");
  plot.append(line,cursor,dot);
  const output=element("output",null,"value"),range=element("input",null,"scrub");
  range.type="range";range.min=0;range.max=last;range.setAttribute("aria-label",title);
  function show(i){
    range.value=i;
    const p=points[i];
    output.textContent=p.label+" · "+number.format(p.value)+" "+unit;
    range.setAttribute("aria-valuetext",output.textContent);
    cursor.setAttribute("x1",x(i));cursor.setAttribute("x2",x(i));
    dot.setAttribute("cx",x(i));dot.setAttribute("cy",y(p.value));
  }
  range.oninput=()=>show(range.valueAsNumber);
  plot.onpointerdown=plot.onpointermove=e=>{
    const rect=plot.getBoundingClientRect();
    if(rect.width)show(Math.round(last*Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width))));
  };
  const axis=element("div",null,"axis muted");
  axis.append(element("span",points[0].label),element("span",points[last].label));
  box.append(output,plot,axis,range);
  show(last);
  return box;
}

export function searchable(items,render,match,placeholder="Suchen"){
  const root=element("div"),search=element("input"),list=pagedList(items,render);
  search.type="search";search.placeholder=placeholder;search.setAttribute("aria-label",placeholder);
  let frame;
  function refresh(offset=0){
    const query=search.value.trim().toLowerCase();
    list.filter(item=>match(item,query),offset);
  }
  search.oninput=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>refresh())};
  root.append(search,list.root);
  return {root,refresh,search,position:list.position};
}
