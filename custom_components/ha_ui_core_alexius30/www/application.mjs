import {mount,element as el,segments} from "./v1.js";
import {icon} from "./components.js";

export function application(host,{title,pages,active=pages[0]?.[0],change,extraStyles=""}) {
  if(!pages.length || new Set(pages.map(([id])=>String(id))).size!==pages.length)
    throw new Error("Navigation benötigt eindeutige Seiten.");
  const main=mount(host,title);
  main.classList.add("page");
  main.querySelector("h1").id="dashboard-title";
  if(extraStyles) main.before(el("style",extraStyles));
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
