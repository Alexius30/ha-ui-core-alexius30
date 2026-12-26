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
export function metric({label,value,unit="",detail=""}) {
  const box=card(label);
  const output=element("strong",value??"–","value");
  output.append(element("small"," "+unit));
  box.append(output,element("span",detail,"muted"));
  return box;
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
    rows.replaceChildren(...items.slice(start,end).map(render));
    prev.disabled=!page;next.disabled=end>=items.length;
    count.textContent=end? (start+1)+"–"+end+" von "+items.length:"Keine Treffer";
  }
  prev.onclick=()=>{page--;paint()};
  next.onclick=()=>{page++;paint()};
  paint();
  return {root,filter(fn){items=data.filter(fn);page=0;paint()}};
}
export const styles=`
:host{display:block;color-scheme:light;--bg:var(--primary-background-color,#f3f6f9);--paper:var(--card-background-color,#fff);--ink:var(--primary-text-color,#182c40);--sub:var(--secondary-text-color,#53687a);--edge:var(--divider-color,#dce4ec);--accent:var(--primary-color,#007c76);color:var(--ink);background:var(--bg);font:15px/1.45 var(--primary-font-family,system-ui,sans-serif);font-variant-numeric:tabular-nums;min-height:100%;container-type:inline-size}
:host([dark]){color-scheme:dark;--bg:#101a24;--paper:#192836;--ink:#edf5fa;--sub:#afc3d1;--edge:#344759;--accent:#51d5be}
*{box-sizing:border-box;min-width:0;overflow-wrap:anywhere}
main{max-width:1120px;margin:auto;padding:clamp(12px,3cqw,32px);display:grid;gap:16px}
.line,.segments{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:16px}
.card{display:block;background:var(--paper);border:1px solid var(--edge);border-radius:var(--ha-card-border-radius,18px);padding:20px;box-shadow:var(--ha-card-box-shadow,0 2px 6px #1231)}
h1,h2{margin:0;letter-spacing:-.025em}h1{font-size:clamp(23px,4cqw,32px)}h2{font-size:17px;margin-bottom:14px}
.value{display:block;font-size:clamp(24px,3cqw,34px);letter-spacing:-.04em}
small,.muted{color:var(--sub);font-size:13px;font-weight:450;letter-spacing:normal}
button,select,input{font:inherit;color:inherit;min-height:44px;background:var(--paper);border:1px solid var(--edge);border-radius:11px;padding:8px 13px;max-width:100%}
button,select{cursor:pointer}button:disabled{opacity:.5;cursor:default}
button:hover:not(:disabled),button[aria-pressed=true]{background:color-mix(in srgb,var(--accent) 12%,var(--paper));border-color:var(--accent)}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.segments{justify-content:start;gap:6px}.bar{display:grid;grid-template-columns:1fr auto;gap:6px;margin:14px 0}
progress{grid-column:1/-1;width:100%;height:8px;border:0;border-radius:8px;overflow:hidden;accent-color:var(--accent);background:var(--edge)}
progress::-webkit-progress-bar{background:var(--edge)}progress::-webkit-progress-value{background:var(--accent);border-radius:8px}
.item{border-top:1px solid var(--edge);padding:12px 0}.item>div{flex:1 1 200px}
input[type=search]{width:100%;margin:14px 0}
@container(max-width:540px){.card{padding:14px}.grid,main{gap:10px}button,select{padding:8px 10px;font-size:14px}}
`;

export function mount(host,title) {
  const root=host.shadowRoot ?? host.attachShadow({mode:"open"});
  const main=element("main"), head=element("header",null,"line");
  const theme=element("button",host.hasAttribute("dark")?"Hellmodus":"Dunkelmodus");
  theme.onclick=()=>theme.textContent=host.toggleAttribute("dark")?"Hellmodus":"Dunkelmodus";
  head.append(element("h1",title),theme);
  main.append(head);
  root.replaceChildren(element("style",styles),main);
  return main;
}
