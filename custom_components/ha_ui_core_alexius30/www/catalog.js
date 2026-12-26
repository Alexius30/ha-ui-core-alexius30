import { icons, icon, appearance } from "./components.js";
import { logView } from "./logs.js";
import {
  mount,
  element as el,
  metric,
  card,
  bar,
  segments,
  notice,
  editor,
  chart,
  searchable,
} from "./v1.js";

function render(host) {
  const main = mount(host, "UI Core · Alexius30");
  const grid = el("div", null, "grid"),
    demo = card("Auslastung"),
    history = el("div");
  const examples = [
    ["PV-Produktion", 2840, 3900, "W"],
    ["Datenbankspeicher", 5566, 10000, "MB"],
  ];
  function show(i) {
    const [label, value, max, unit] = examples[i];
    demo.replaceChildren(
      demo.firstChild,
      bar(label + " · " + unit, value, max),
    );
    const series = i
      ? [5010, 5120, 5240, 5290, 5420, 5490, 5566]
      : [90, 620, 1700, 2420, 3200, 2100, 2840];
    history.replaceChildren(
      chart(
        label,
        series.map((value, j) => ({ label: j + 8 + ":00", value })),
        unit,
      ),
    );
  }
  grid.append(
    ...examples.map(([label, value, max, unit]) =>
      metric({
        label,
        value,
        unit,
        detail: Math.round((value / max) * 100) + " %",
      }),
    ),
  );
  const profile = card("Konfigurationseditor"),
    status = el("div");
  const model = { active: true, interval: 10, mode: "fixed", threshold: 5 };
  function update() {
    status.replaceChildren(
      notice(
        model.active ? "ok" : "warning",
        !model.active
          ? "Simulation pausiert"
          : model.mode === "fixed"
            ? "Alle " + model.interval + " s"
            : "Ab " + model.threshold + " W Änderung",
      ),
    );
  }
  profile.append(
    editor(
      [
        {
          key: "active",
          label: "Simulation aktiv",
          type: "checkbox",
          value: true,
        },
        {
          key: "mode",
          label: "Aufzeichnung",
          value: "fixed",
          options: [
            ["fixed", "Intervall"],
            ["change", "Änderung"],
          ],
        },
        {
          key: "interval",
          label: "Intervall in Sekunden",
          type: "number",
          min: 1,
          max: 3600,
          value: 10,
        },
        {
          key: "threshold",
          label: "Schwelle in Watt",
          type: "range",
          min: 0,
          max: 100,
          value: 5,
        },
      ],
      (key, value) => {
        model[key] = value;
        update();
      },
    ),
    status,
  );
  update();
  const list = card("Suche und Seitenwechsel");
  list.append(
    searchable(
      Array.from({ length: 42 }, (_, i) => "Messstelle " + (i + 1)),
      (name) => el("div", name, "item"),
      (name, q) => name.toLowerCase().includes(q),
    ).root,
  );
  const messages = card("Statusanzeigen");
  messages.append(
    segments(["Aktiv", "Hinweis", "Fehler"], (i) => {
      messages.lastChild.replaceWith(
        notice(
          ["ok", "warning", "error"][i],
          ["Bereit", "Auswahl prüfen", "Verbindung unterbrochen"][i],
        ),
      );
    }),
    notice("ok", "Bereit"),
  );
  const pair = el("div", null, "grid");
  pair.append(profile, messages);
  main.append(
    el("span", "Komponentenkatalog · API v1 · Beispieldaten", "muted"),
    grid,
    segments(["PV", "Speicher"], show),
    demo,
    history,
    pair,
    list,
  );
  show(0);
  const palette = card("Kategorien und Farben"),
    tiles = el("div", null, "grid");
  for (const [key, [name]] of Object.entries(icons)) {
    const tile = el("div", name);
    tile.prepend(icon(key));
    tiles.append(tile);
  }
  palette.append(tiles, appearance({ icon: "thermometer", color: "#e17c46" }));
  main.append(palette);
  if (host.hass || location.pathname.startsWith("/alexius30-ui-catalog")) {
    const catalog = el("div", null, "fields");
    catalog.append(...Array.from(main.children).slice(1));
    const body = el("div");
    body.append(catalog);
    let current = 0;
    function open(index) {
      current = index;
      body.replaceChildren(
        index === 0
          ? catalog
          : host.hass
            ? logView(host.hass)
            : notice("info", "Warte auf Home Assistant"),
      );
    }
    host.ready = () => {
      host.ready = null;
      if (current) open(current);
    };
    main.append(segments(["Komponentenkatalog", "Logcenter"], open), body);
  }
}
if (!customElements.get("alexius30-catalog"))
  customElements.define(
    "alexius30-catalog",
    class extends HTMLElement {
      set hass(value) {
        this._hass = value;
        this.ready?.();
      }
      get hass() {
        return this._hass;
      }
      connectedCallback() {
        if (!this.shadowRoot) render(this);
      }
    },
  );
