import { element as el, bar } from "./v1.js";
export const colors = [
  "#e17c46",
  "#e5a323",
  "#3988ce",
  "#269b78",
  "#8b7ac8",
  "#d45353",
  "#8b929b",
];
export const icons = {
  flash: ["Leistung", 1],
  gauge: ["Energie", 2],
  thermometer: ["Temperatur", 0],
  "water-percent": ["Feuchtigkeit", 2],
  "battery-50": ["Batterie", 3],
  car: ["Fahrzeuge", 4],
  "white-balance-sunny": ["Photovoltaik", 1],
  "door-open": ["Kontakte", 4],
  wifi: ["Netzwerk", 6],
  "power-plug": ["Verbraucher", 3],
  "clock-outline": ["Zeitwerte", 2],
  layers: ["Sonstige", 6],
  "view-dashboard": ["Übersicht", 2],
  database: ["Datenverwaltung", 3],
  timer: ["Speicherintervalle", 1],
  filter: ["Filter", 4],
  cog: ["Einstellungen", 6],
};
export function icon(key, color) {
  const [title, index] = icons[key] || icons.layers;
  const node = el("ha-icon");
  node.setAttribute("icon", "mdi:" + key);
  node.setAttribute("aria-hidden", "true");
  node.style.cssText =
    "color:" +
    (color || colors[index]) +
    ";--mdc-icon-size:26px;display:inline-flex;vertical-align:middle;margin:4px;filter:drop-shadow(0 1px 1px #0002)";
  if (!customElements.get("ha-icon")) node.textContent = "●";
  return node;
}
export function btn(label, fn) {
  const b = el("button", label);
  b.type = "button";
  b.onclick = fn;
  return b;
}
export function line(...nodes) {
  const r = el("div", null, "line");
  r.append(...nodes);
  return r;
}
export function appearance(model) {
  const root = el("div", null, "fields");
  function render() {
    root.replaceChildren();
    for (const [key, items] of [
      ["icon", Object.keys(icons)],
      ["color", colors],
    ]) {
      const row = el("div", null, "segments");
      for (const value of items) {
        const b = btn(null, () => {
          model[key] = value;
          render();
        });
        b.setAttribute("aria-label", key === "icon" ? icons[value][0] : value);
        b.setAttribute("aria-pressed", String(model[key] === value));
        b.title = b.getAttribute("aria-label");
        b.append(
          icon(
            key === "icon" ? value : "circle",
            key === "color" ? value : model.color,
          ),
        );
        row.append(b);
      }
      root.append(row);
    }
  }
  render();
  return root;
}
export function reorder(items, title, change) {
  const box = el("div", null, "fields");
  items.forEach((v, i) => {
    const move = (n) => {
      const copy = items.slice();
      copy.splice(i + n, 0, ...copy.splice(i, 1));
      change(copy);
    };
    const up = btn("↑", () => move(-1)),
      down = btn("↓", () => move(1));
    up.disabled = !i;
    down.disabled = i === items.length - 1;
    up.setAttribute("aria-label", title(v) + " höher");
    down.setAttribute("aria-label", title(v) + " tiefer");
    box.append(line(i + 1 + ". " + title(v), line(up, down)));
  });
  return box;
}
export function selection(set,matches,refresh,onCount){
  const sync=()=>onCount(set.size);
  const update=fn=>{fn();sync();refresh()};
  return {
    sync,
    tools:line(
      btn("Alle Treffer",()=>update(()=>matches().forEach(x=>set.add(x)))),
      btn("Auswahl leeren",()=>update(()=>set.clear())),
    ),
    check(id){
      const c=el("input");
      c.type="checkbox";
      c.checked=set.has(id);
      c.setAttribute("aria-label","Auswahl "+id);
      c.onchange=()=>{
        if(c.checked)set.add(id);else set.delete(id);
        sync();
      };
      return c;
    },
  };
}

export function confirmRemoval(main,name){
  return new Promise(resolve=>{
    const dialog=el("dialog");
    dialog.setAttribute("aria-label","Entfernen bestätigen");
    const cancel=btn("Abbrechen",()=>dialog.close());
    const remove=btn("Entfernen",()=>dialog.close("remove"));
    remove.className="danger-action";
    dialog.append(el("h2","Eintrag wirklich entfernen?"),el("strong",name),
      el("p","Die Änderung wird in den Entwurf übernommen."),line(cancel,remove));
    dialog.onclose=()=>{dialog.remove();resolve(dialog.returnValue==="remove")};
    main.append(dialog);
    dialog.showModal();
    cancel.focus();
  });
}

export function busyIndicator(main){
  const node=el("div",null,"busy-indicator");
  node.setAttribute("role","status");
  node.hidden=true;
  main.before(node);
  return message=>{
    node.hidden=!message;
    main.setAttribute("aria-busy",String(!!message));
    node.replaceChildren();
    if(message)node.append(el("strong",message),el("progress"));
  };
}
export function conditions(fields, options, apply) {
  const box = el("div", null, "fields"),
    checks = [];
  function paint() {
    box.replaceChildren();
    for (const [key, title] of Object.entries(fields)) {
      const s = el("select");
      s.setAttribute("aria-label", "UND " + title);
      s.add(new Option(title, ""));
      for (const [id, label] of options(key)) s.add(new Option(label, id));
      s.onchange = () => {
        if (
          s.value &&
          !checks.some(
            ([k, v]) => k === key && (key !== "label" || v === s.value),
          )
        )
          checks.push([key, s.value, s.selectedOptions[0].text]);
        paint();
      };
      box.append(s);
    }
    checks.forEach(([k, v, t], i) =>
      box.append(
        btn(fields[k] + " · " + t + " ×", () => {
          checks.splice(i, 1);
          paint();
        }),
      ),
    );
    const add = btn("UND-Filter anlegen", () =>
      apply(checks.map(([k, v]) => [k, v])),
    );
    add.disabled = checks.length < 2;
    box.append(add);
  }
  paint();
  return box;
}
export function compare(before,after){
  const box=el("div",null,"comparison"), delta=after-before;
  if(!delta){box.append(el("b","Unverändert · "+before.toLocaleString("de-AT")));return box}
  for(const [name,value] of [["Bisher",before],["Nachher",after]]){
    const meter=el("meter");meter.max=Math.max(before,after);meter.value=value;
    meter.setAttribute("aria-label",name);
    box.append(el("span",name+" · "+value.toLocaleString("de-AT")),meter);
  }
  const stat=el("strong",(delta>0?"+":"")+delta.toLocaleString("de-AT")+(before?" · "+(delta*100/before).toFixed(1)+" %":""));
  stat.style.color=delta>0?"var(--warning-color,#bd7821)":"var(--success-color,#169674)";
  box.append(stat);return box;
}
export function binaryActions(id,value,change){
  return [["include","Freigeben","#137650"],["exclude","Ausschließen","#ae3345"]].map(([key,title,color])=>{
    const b=el("button",title);b.type="button";b.style.setProperty("--tone",color);
    b.setAttribute("aria-label",title+" "+id);b.setAttribute("aria-pressed",String(value===key));
    b.onclick=()=>change(value===key?"":key);return b;
  });
}
