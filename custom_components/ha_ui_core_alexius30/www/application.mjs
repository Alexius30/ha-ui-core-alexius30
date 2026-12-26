import {mount,element as el,segments} from "./v1.js";
import {icon} from "./components.js";

export function application(host,{title,pages,active=pages[0]?.[0],change,extraStyles=""}) {
  if(!pages.length || new Set(pages.map(([id])=>String(id))).size!==pages.length)
    throw new Error("Navigation benötigt eindeutige Seiten.");
  const main=mount(host,title);
  main.classList.add("page");
  main.querySelector("h1").id="dashboard-title";
  main.before(el("style",extraStyles+sharedStyles));
  const nav=segments(pages.map(p=>p[1]),i=>{
    const id=pages[i][0];
    select(id);
    change(id);
  });
  nav.id="main-navigation";
  nav.setAttribute("role","navigation");
  nav.setAttribute("aria-label","Hauptnavigation");
  const content=el("div",null,"view"), status=el("p",null,"hint");
  content.id="view";
  status.id="global-status";
  status.setAttribute("role","status");
  function select(id){
    pages.forEach(([key],i)=>{
      const b=nav.children[i];
      b.setAttribute("aria-pressed",String(key===id));
      if(key===id)b.setAttribute("aria-current","page");
      else b.removeAttribute("aria-current");
    });
  }
  pages.forEach(([key,,glyph],i)=>{
    const b=nav.children[i];
    b.dataset.page=key;
    if(glyph)b.prepend(icon(glyph.replace(/^mdi:/,"")));
  });
  select(active);
  main.append(nav,content,status);
  return {main,nav,content,select};
}

const sharedStyles = `
main.page .card,main.page fieldset,main.page form{border:1px solid var(--edge,var(--divider-color,#8896aa66));border-radius:16px;padding:clamp(10px,2cqw,18px)}
main.page :is(select,input:not([type=checkbox],[type=radio],[type=color]),button){border-radius:10px;min-height:36px;max-width:100%;font:inherit}
main.page :is(select,input,button):focus-visible{outline:3px solid var(--primary-color,#168bab);outline-offset:2px}
main.page :is(input,select){border:1px solid color-mix(in srgb,currentColor 30%,transparent);padding:7px 10px}
main.page input[type=checkbox]{accent-color:var(--primary-color,#148575);width:18px;height:18px}
main.page .item{border:1px solid var(--edge);background:color-mix(in srgb,var(--accent) 4%,var(--paper));border-radius:13px;padding:10px;margin-block:7px}
main.page .item p{margin:2px 0;font-size:13px}
main.page .filter-row>div:first-of-type{flex:1 1 200px}
main.page .filter-row button{font-size:13px;font-weight:650;padding:7px 10px;color:inherit;background:color-mix(in srgb,var(--tone) 14%,transparent);border:1px solid var(--tone)}
main.page .filter-row button[aria-pressed=true]{background:var(--tone);color:white}
main.page .profile{font-size:13px;max-width:min(100%,260px);background:color-mix(in srgb,#4999ed 15%,var(--paper));color:inherit}
main.page form,main.page .editor{display:grid;gap:12px;background:var(--paper);border-left:4px solid var(--accent)}
main.page dialog{color:inherit;background:var(--paper,var(--card-background-color));border:1px solid var(--edge);border-radius:18px;max-width:min(440px,92vw);box-shadow:0 12px 40px #0004}
main.page dialog::backdrop{background:#07142588}
main.page dialog button{display:block;width:100%;margin-top:10px}
main.page .comparison{display:grid;gap:6px;padding:10px;background:var(--bg);border-radius:12px}
main.page .comparison meter{width:100%;height:18px}
main.page #main-navigation{display:flex;flex-wrap:wrap;gap:6px;border-bottom:1px solid var(--edge);padding-bottom:12px}
main.page #main-navigation button{border:1px solid transparent;background:transparent;font-weight:600}
main.page #main-navigation button[aria-current=page]{color:var(--ink);background:color-mix(in srgb,#158bf5 23%,var(--paper));border-color:#168dea}
main.page #main-navigation button[aria-current=page] ha-icon{color:#168dea!important}
main.page .line[hidden]{display:none}
main.page .brand{display:flex;align-items:center;gap:8px;flex:1}
main.page .brand ha-icon{padding:7px;background:#158bf51a;border-radius:12px}
main.page .control-panel input[type=search]{margin:0}
main.page .storage-status .notice{padding:7px 12px}
main.page .storage-status p{margin:0}
main.page .filter-row .source{min-height:18px}
main.page .filter-row button{min-width:118px}
main.page .action-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px}
main.page .action-grid .metric{display:grid;grid-template-columns:auto 1fr auto;align-content:start;align-items:center;text-align:left;gap:4px 12px;color:inherit;border:1px solid color-mix(in srgb,var(--tone) 55%,var(--edge));background:color-mix(in srgb,var(--tone) 10%,var(--paper));cursor:pointer}
main.page .action-grid .metric:hover{border-color:var(--tone);box-shadow:0 2px 9px #0002}
.action-grid .metric-top{grid-column:2}.action-grid .value{grid-column:2}.action-grid .metric-detail{grid-column:1/-1}
.action-grid .metric>ha-icon,.filter-row>ha-icon{background:color-mix(in srgb,currentColor 15%,transparent);padding:6px;border-radius:10px;grid-row:1/3}
.action-grid .metric:after{content:"›";grid-area:1/3;font-size:22px}
main.page .control-panel{background:color-mix(in srgb,#4895ef 8%,var(--paper));border:1px solid var(--edge);border-radius:14px;padding:12px;display:grid;gap:10px;margin-block:10px}
main.page .control-panel label{display:grid;gap:4px;font-size:13px;font-weight:600;flex:1 1 155px;min-width:0}
main.page .control-panel :is(input,select){width:100%;font-weight:400}
main.page .control-panel .line{align-items:end}
main.page .primary-action{background:#086ac5;color:white;border:1px solid #086ac5}
main.page .filter-row b{overflow-wrap:anywhere}
main.page .filter-row button[aria-pressed=true]:before{content:"✓ "}
main.page .filter-row .source{color:var(--sub);font-size:12px}
main.page .filter-row .blocked{color:var(--error-color,#dc525b);font-weight:bold}
main.page .draft-strip{position:sticky;bottom:6px;z-index:2;background:var(--paper);border:1px solid var(--edge);border-radius:12px;box-shadow:0 2px 12px #0002;padding:10px}
main.page .draft-strip:empty{display:none}
main.page .draft-strip:has(details[open]){max-height:45vh;overflow:auto}
main.page .draft-strip summary{cursor:pointer;font-weight:600}
@container(max-width:520px){main.page .filter-row{gap:6px}main.page .profile{flex:1 0 100%;max-width:100%}}
`;

export function leaveDialog(main,save,discard,proceed){
  if(main.querySelector("dialog[open]"))return;
  const dialog=el("dialog");
  dialog.append(el("h2","Ungespeicherte Änderungen"),el("p","Möchtest du die Änderungen vor dem Wechsel speichern?"));
  for(const [name,fn] of [["Speichern und wechseln",save],["Änderungen verwerfen",discard],["Entwurf behalten und wechseln",proceed],["Weiter bearbeiten",null]]){
    const button=el("button",name);
    button.onclick=async()=>{dialog.close();if(fn&&await fn()!==false&&fn!==proceed)proceed()};
    dialog.append(button);
  }
  dialog.onclose=()=>dialog.remove();
  main.append(dialog);dialog.showModal();
}
