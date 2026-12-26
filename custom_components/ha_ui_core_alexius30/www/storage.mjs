import {application} from "./application.mjs";
import {
  icon,
  appearance,
  selection,
  reorder,
  conditions,
  compare,
  colors,
  icons,
} from "./components.js";
// The server owns rule evaluation, validation and persistence. No state subscriptions.
export function configure(host, ui, {title,pages,fields,states,requestData,source,reportFailure}) {
  const { element: el, card, metric, searchable, notice } = ui;

  let selected = {},
    query = "",
    sorting = "name",
    original,
    baseline;
  const line = (...children) => {
    const box = el("div", null, "line");
    box.append(...children);
    return box;
  };
  const text = (value) => el("p", value, "muted");
  const button = (label, fn) => {
    const b = el("button", label);
    b.type = "button";
    b.onclick = fn;
    return b;
  };
  function select(label, entries, value) {
    const s = el("select");
    s.setAttribute("aria-label", label);
    for (const [id, title] of entries) s.add(new Option(title, id));
    s.value = value;
    return s;
  }
  function input(label, value, type = "text") {
    const node = el("input");
    node.type = type;
    node.placeholder = label;
    node.setAttribute("aria-label", label);
    node.value = value;
    return node;
  }
  let data,
    cfg,
    dirty = false,
    page = 0,
    field = "entity",
    onlyNew = false,
    filter = "",
    busy = false;
  const banner = el("div"),
    actions = el("div"),
    content = el("div", null, "fields");
  const {main,nav,content:body}=application(host,{title,pages,change(id){
    page=id;
    if(data)render();
  }});
  const preview = button("Vorschau prüfen", () => request("preview"));
  const save = button("Speichern", () => request("save"));
  const reload = button("Aktualisieren", () => {
    if (!dirty || confirm("Ungespeicherte Änderungen verwerfen?"))
      request("read");
  });
  body.append(banner, actions, content);
  const flash = (message, level = "info") =>
    banner.replaceChildren(notice(level, message));
  function changed(refresh = true) {
    dirty = true;
    flash(
      "Ungespeichert · Ergebnisse gelten für die letzte Prüfung.",
      "warning",
    );
    save.disabled = false;
    if (refresh) request("preview");
  }
  function render() {
    try { draw(); }
    catch (error) {
      console.error("Storage UI", error);
      flash("Darstellung fehlgeschlagen. Konfiguration neu laden.", "error");
      reportFailure?.();
    }
  }
  async function request(action, reviewed) {
    if (busy) return;
    if (action !== "read" && content.querySelector("form:invalid")) {
      content.querySelector("form:invalid").reportValidity();
      return;
    }
    busy = true;
    main.inert = true;
    flash("Bestand wird geprüft …");
    try {
      const response = await requestData(action,cfg,data?.revision,reviewed);
      data = response;
      cfg = data.config;
      if (action !== "preview") {
        original = data.results;
        baseline = structuredClone(cfg);
        selected = {};
      }

      if (action !== "preview") dirty = false;
      save.disabled = !dirty;
      actions.replaceChildren(
        line(
          text("Version " + data.version + " · Stand " + data.revision),
          line(reload, preview, save),
        ),
      );
      flash(
        action === "save"
          ? "Konfiguration lokal gespeichert. Keine Messdaten geschrieben."
          : dirty
            ? "Entwurf geprüft · noch nicht gespeichert."
            : "Konfigurationsbetrieb · keine aktive Aufzeichnung.",
      );
      render();
    } catch (error) {
      flash(
        error.message || "Konfiguration konnte nicht geladen werden.",
        "error",
      );
      if (!data) actions.replaceChildren(reload);
    } finally {
      busy = false;
      main.inert = false;
    }
  }
  function draw() {
    content.replaceChildren();
    const known = data.known;
    if (dirty && original) {
      const diff = card("Änderungsvorschau");
      const entries = Object.entries(data.results);
      const delta = entries.filter(
        ([key, r]) =>
          JSON.stringify([
            r.status,
            r.seconds,
            r.group,
            cfg.groups.find((g) => g.id === r.group),
          ]) !==
          JSON.stringify([
            original[key]?.status,
            original[key]?.seconds,
            original[key]?.group,
            baseline.groups.find((g) => g.id === original[key]?.group),
          ]),
      );
      const volume = (results) =>
        Math.round(
          Object.values(results).reduce(
            (sum, r) => sum + (r.seconds ? 86400 / r.seconds : 0),
            0,
          ),
        );
      diff.append(
        text(
          delta.length +
            " betroffene Entitäten · " +
            delta.filter(
              ([k, r]) =>
                r.status === "included" && original[k]?.status !== "included",
            ).length +
            " neue Freigaben · " +
            entries.filter(([, r]) => r.status === "excluded").length +
            " ausgeschlossen",
        ),
        text("Messpunkte pro Tag · nur Zeitanteil"),
        compare(volume(original), volume(data.results)),
      );
      if (delta.length) {
        const detail = el("details");
        detail.append(
          el("summary", "Änderungen anzeigen"),
          searchable(
            delta,
            ([k, r]) =>
              text(
                k +
                  " · " +
                  (original[k]?.seconds || states[original[k]?.status] || "–") +
                  " → " +
                  (r.seconds || states[r.status]),
              ),
            ([k], q) => k.includes(q),
          ).root,
        );
        diff.append(detail);
      }
      content.append(diff);
    }
    const inventory = {...data.inventory, combined:cfg.rules.filter(r=>r.field==="combined").map(r=>r.value)};
    const pending = {};
    for (const key of Object.keys(fields)) {
      const items=inventory[key] ?? [];
      const seen = new Set(known?.[key] || []);
      pending[key] = new Set(known && key!=="combined" ? items.filter((id) => !seen.has(id)) : []);
    }

    const rows = new Map(data.rows.map((row) => [row.entity, row]));
    const title = (key, id) =>
      key === "entity" ? rows.get(id)?.name || id : data.names[key]?.[id] || id;
    const section = (name) => {
      const box = card(name);
      content.append(box);
      return box;
    };
    const navigate = (key, fresh = false) => {
      field = key;
      onlyNew = fresh;
      filter = "";
      nav.querySelector('[data-page="2"]')?.click();
    };
    if (page === 0) {
      const grid = el("div", null, "grid"),
        stats = Object.values(data.results);
      const tile = metric({
        label: "Neue Entitäten",
        value: pending.entity.size,
        detail: known ? "Seit der Bestandsprüfung" : "Erstbestand offen",
      });
      tile.append(button("Neue prüfen", () => navigate("entity", !!known)));
      grid.append(
        tile,
        metric({
          label: "Entitäten im Bestand",
          value: rows.size,
          detail: "Aktuell in HA mit Zustand",
        }),
        metric({
          label: "Freigegeben",
          value: stats.filter((r) => r.status === "included").length,
          detail: "Filtervorschau",
        }),
      );
      content.append(grid);
      const info = section("Wichtige Hinweise");
      info.append(
        notice(
          "warning",
          "Keine Datenbank verbunden. Filter und Intervalle werden ausschließlich simuliert.",
        ),
      );
      const conflicts = stats.filter((r) => r.status === "conflict").length;
      if (conflicts)
        info.append(
          notice("error", conflicts + " Intervallkonflikte. Filter prüfen."),
        );
      if (!known) {
        info.append(
          text(
            "Erstbestand als Vergleichsbasis merken. Damit wird keine Entität automatisch freigegeben.",
          ),
        );
        const accept = button("Erstbestand bestätigen", () =>
          request("save", data.inventory),
        );
        accept.disabled = dirty;
        info.append(accept);
      }
      const review = section("Bestand überprüfen");
      for (const [key, label] of Object.entries(fields))
        review.append(
          line(
            text(label + " · " + (inventory[key] ?? []).length),
            button(known ? pending[key].size + " neu · " + label : label, () =>
              navigate(key, !!known && key!=="combined"),
            ),
          ),
        );
    }
    if (page === 1) {
      section("Datenbanken").append(
        text(
          "Keine Verbindung eingerichtet. TimescaleDB wird in diesem Schritt weder abgefragt noch verändert.",
        ),
      );
      const missing = (known?.entity || []).filter((id) => !rows.has(id));
      const old = section("Altdaten prüfen");
      old.append(
        text(
          "Prüfgrenze " +
            cfg.review_days +
            " Tage · Datenalter erst mit Datenbankzugriff prüfbar. " +
            missing.length +
            " bisher bekannte IDs haben aktuell keinen HA-Zustand. Das ist kein Löschgrund.",
        ),
      );
      if (missing.length)
        old.append(
          searchable(
            missing,
            (id) => text(id),
            (id, q) => id.includes(q),
          ).root,
        );
      const plans = section("Zusammenführung vormerken");
      plans.append(
        text(
          "Nur Prüfauftrag für Umbenennung oder Gerätetausch. Verlauf und Einheiten müssen vor einer späteren Übernahme geprüft werden.",
        ),
      );
      const from = input("Bisherige Entitäts-ID", ""),
        to = input("Neue Entitäts-ID", "");
      plans.append(
        line(
          from,
          to,
          button("Vormerken", () => {
            const source = from.value.trim(),
              target = to.value.trim();
            if (
              source === target ||
              !rows.has(target) ||
              !(rows.has(source) || missing.includes(source))
            )
              return flash(
                "Zwei unterschiedliche bekannte IDs und ein aktuelles Ziel angeben.",
                "error",
              );
            cfg.plans.push({ source, target });
            changed();
          }),
        ),
      );
      cfg.plans.forEach((p, i) =>
        plans.append(
          line(
            text(p.source + " → " + p.target),
            button("Vormerkung entfernen", () => {
              cfg.plans.splice(i, 1);
              changed();
            }),
          ),
        ),
      );
    }
    const byId = (id) => cfg.groups.find((g) => g.id === id);
    const modes = {
      fixed: "Festes Zeitintervall",
      change: "Bei Zustandsänderung",
      threshold: "Ab Mindeständerung",
      combined: "Mindeständerung oder maximales Zeitintervall",
    };
    const groupName = (id) =>
      byId(id)?.name || (id === "@default" ? "Standardintervall" : "Erben");
    const opts = [
      ["", "Erben"],
      ["@default", "Standard · " + cfg.interval + " s"],
      ...cfg.groups.map((g) => [g.id, g.name]),
    ];
    const describe = (r) =>
      r
        ? states[r.status] +
          (r.seconds ? " · " + r.seconds + " s" : "") +
          (byId(r.group)
            ? " · " + groupName(r.group) + " · " + modes[byId(r.group).mode]
            : "")
        : "";
    const label = (k, v) =>
      k === "combined"
        ? JSON.parse(v)
            .map(([a, b]) => fields[a] + " " + title(a, b))
            .join(" UND ")
        : fields[k] + " · " + title(k, v);
    const id = () =>
      Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
    const freshModel = () => ({
      id: id(),
      name: "",
      icon: "timer",
      color: "#3988ce",
    });
    if (page === 4) {
      const categories = section("Kategorien");
      function edit(old, group) {
        const model = old
          ? { ...old }
          : {
              ...freshModel(),
              ...(group
                ? {
                    mode: "fixed",
                    seconds: 60,
                    minimum: 0,
                    threshold: 1,
                    active: true,
                    category: cfg.categories[0]?.id || "",
                  }
                : {}),
            };
        const form = el("form", null, "fields"),
          name = input(group ? "Gruppenname" : "Kategoriename", model.name);
        name.required = true;
        name.maxLength = 255;
        const title = el("h2", group ? "Speichergruppe" : "Kategorie");
        form.append(title, name, appearance(model));
        if (group) {
          const cat = select(
            "Kategorie",
            [
              ["", "Kategorie wählen"],
              ...cfg.categories.map((c) => [c.id, c.name]),
            ],
            model.category,
          );
          cat.required = true;
          cat.onchange = () => (model.category = cat.value);
          const mode = select(
            "Aufzeichnungsstrategie",
            Object.entries(modes),
            model.mode,
          );
          const settings = el("div", null, "fields"),
            forecast = text("");
          const enabled = input("Aktiv", "", "checkbox");
          enabled.checked = model.active;
          const count = input(
            "Entitäten für Prognose",
            Math.max(1, members(model.id).length),
            "number",
          );
          count.min = 1;
          function predict() {
            const n = model.active
              ? (count.valueAsNumber * 86400) / model.seconds
              : 0;
            forecast.textContent = !model.active
              ? "Pausiert"
              : !["fixed", "combined"].includes(model.mode)
                ? "Ereignisabhängige Datenmenge"
                : Number.isFinite(n)
                  ? [n, n * 30]
                      .map((v) => Math.round(v).toLocaleString("de-AT"))
                      .join(" / ") +
                    " Messpunkte pro Tag / 30 Tage" +
                    (model.mode === "combined" ? " · nur Zeitanteil" : "")
                  : "";
          }
          function refresh() {
            settings.replaceChildren();
            for (const [key, t] of [
              ["seconds", "Sekunden"],
              ["minimum", "Mindestabstand (s)"],
              ["threshold", "Mindeständerung in Sensoreinheit"],
            ]) {
              if (
                (key === "seconds" &&
                  !["fixed", "combined"].includes(model.mode)) ||
                (key === "minimum" && model.mode === "fixed") ||
                (key === "threshold" &&
                  !["threshold", "combined"].includes(model.mode))
              )
                continue;
              const node = input(t, model[key], "number");
              node.required = true;
              node.min =
                key === "minimum" ? 0 : key === "threshold" ? 0.000001 : 1;
              if (key === "threshold") node.step = "any";
              else node.max = 86400;
              node.oninput = () => {
                if (node.validity.valid) model[key] = node.valueAsNumber;
                predict();
              };
              settings.append(line(t, node));
            }
            predict();
          }
          enabled.onchange = () => {
            model.active = enabled.checked;
            predict();
          };
          count.oninput = predict;
          mode.onchange = () => {
            model.mode = mode.value;
            refresh();
          };
          refresh();
          form.append(
            line("Kategorie", cat),
            mode,
            settings,
            line("Aktiv", enabled),
            line("Entitäten für Prognose", count),
            forecast,
          );
        }
        const items = group ? cfg.groups : cfg.categories;
        form.onsubmit = (e) => {
          e.preventDefault();
          model.name = name.value.trim();
          if (
            !model.name ||
            items.some(
              (x) =>
                x !== old && x.name.toLowerCase() === model.name.toLowerCase(),
            )
          )
            return flash("Eindeutigen Namen angeben.", "error");
          if (model.mode === "combined" && model.minimum > model.seconds)
            return flash("Mindestabstand zu groß.", "error");
          if (old) Object.assign(old, model);
          else items.push(model);
          changed();
        };
        const submit = el(
          "button",
          old
            ? "Übernehmen"
            : group
              ? "Gruppe hinzufügen"
              : "Kategorie hinzufügen",
        );
        submit.type = "submit";
        form.append(line(submit, button("Abbrechen", draw)));
        content.prepend(form);
        name.focus();
      }
      categories.append(
        button("Neue Kategorie", () => edit(null, false)),
        reorder(
          cfg.categories,
          (c) => c.name,
          (items) => {
            cfg.categories = items;
            changed();
          },
        ),
      );
      for (const c of cfg.categories)
        categories.append(
          line(
            icon(c.icon, c.color),
            c.name,
            button("Bearbeiten", () => edit(c, false)),
            button("Löschen", () => {
              if (cfg.groups.some((g) => g.category === c.id))
                return flash("Kategorie noch in Verwendung.", "warning");
              cfg.categories.splice(cfg.categories.indexOf(c), 1);
              changed();
            }),
          ),
        );
      const groups = section("Speichergruppen");
      const membersMap = new Map();
      for (const [key, result] of Object.entries(data.results)) {
        if (!membersMap.has(result.group)) membersMap.set(result.group, []);
        membersMap.get(result.group).push(key);
      }
      function members(key) {
        return membersMap.get(key) || [];
      }
      const sort = select(
        "Sortierung",
        [
          ["name", "Name"],
          ["category", "Kategorie"],
          ["count", "Entitäten"],
        ],
        sorting,
      );
      sort.onchange = () => {
        sorting = sort.value;
        render();
      };
      groups.append(
        line(
          button("Neue Gruppe", () => edit(null, true)),
          sort,
        ),
      );
      const category = (g) =>
        cfg.categories.find((c) => c.id === g.category)?.name || "";
      const ordered = [...cfg.groups].sort((a, b) =>
        sorting === "count"
          ? members(b.id).length - members(a.id).length
          : sorting === "category"
            ? category(a).localeCompare(category(b))
            : a.name.localeCompare(b.name),
      );
      groups.append(
        searchable(
          ordered,
          (g) => {
            const details = el("details", null, "item"),
              head = el(
                "summary",
                g.name +
                  " · " +
                  category(g) +
                  " · " +
                  members(g.id).length +
                  " Entitäten",
              );
            head.prepend(icon(g.icon, g.color));
            const fixed = ["fixed", "combined"].includes(g.mode);
            const n = Math.round((members(g.id).length * 86400) / g.seconds);
            details.append(
              head,
              text(
                g.active
                  ? modes[g.mode] +
                      (fixed
                        ? " · " +
                          g.seconds +
                          " s · " +
                          n +
                          " pro Tag (Zeitanteil)"
                        : "")
                  : "Pausiert",
              ),
              line(
                button("Bearbeiten", () => edit(g, true)),
                button("Entfernen", () => {
                  if (cfg.rules.some((r) => r.group === g.id))
                    return flash("Gruppe noch in Verwendung.", "warning");
                  cfg.groups.splice(cfg.groups.indexOf(g), 1);
                  changed();
                }),
              ),
            );
            if (!members(g.id).length)
              details.append(text("Keine wirksame Zuordnung"));
            else
              details.ontoggle = () => {
                if (details.open) {
                  details.append(
                    searchable(members(g.id), text, (v, q) => v.includes(q))
                      .root,
                  );
                  details.ontoggle = null;
                }
              };
            return details;
          },
          (g, q) => (g.name + " " + category(g)).toLowerCase().includes(q),
        ).root,
      );
      const suggestions = section("Vorschläge aus HA-Metadaten");
      const proposals = {
        temperature: ["Temperatur", "thermometer", "combined", 300, 0.1],
        humidity: ["Luftfeuchtigkeit", "water-percent", "combined", 300, 1],
        battery: ["Batterie", "battery-50", "combined", 600, 1],
        energy: ["Energie", "gauge", "change", 60, 1],
        power: ["Leistung", "flash", "fixed", 10, 1],
        door: ["Kontakte", "door-open", "change", 60, 1],
        window: ["Fenster", "door-open", "change", 60, 1],
        signal_strength: ["Signalstärke", "wifi", "exclude", 60, 1],
      };
      for (const key of data.inventory.device_class || []) {
        const proposal = Object.hasOwn(proposals, key) && proposals[key];
        if (
          !proposal ||
          cfg.rules.some((r) => r.field === "device_class" && r.value === key)
        )
          continue;
        const [name, symbol, mode, seconds, threshold] = proposal;
        suggestions.append(
          line(
            icon(symbol),
            name +
              " · " +
              (mode === "exclude"
                ? "Ausschluss"
                : modes[mode] +
                  (mode === "change" ? "" : " · " + seconds + " s")),
            button("In Entwurf übernehmen", () => {
              let group = "";
              if (mode !== "exclude") {
                let cat = cfg.categories.find(
                  (c) => c.name.toLowerCase() === "vorschläge",
                );
                if (!cat) {
                  cat = { ...freshModel(), name: "Vorschläge" };
                  cfg.categories.push(cat);
                }
                group = id();
                let unique = name;
                while (
                  cfg.groups.some(
                    (g) => g.name.toLowerCase() === unique.toLowerCase(),
                  )
                )
                  unique += " +";
                cfg.groups.push({
                  name: unique,
                  id: group,
                  icon: symbol,
                  color: colors[icons[symbol][1]],
                  mode,
                  seconds,
                  minimum: 0,
                  threshold,
                  active: true,
                  category: cat.id,
                });
              }
              cfg.rules.push({
                field: "device_class",
                value: key,
                action: group ? "include" : "exclude",
                group,
              });
              changed();
            }),
          ),
        );
      }
      if (suggestions.childElementCount === 1)
        suggestions.append(text("Keine offenen Vorschläge"));
    }
    if (page === 2) {
      const box = section("Freigaben und Ausschlüsse");
      box.append(
        text(
          "Ausschlüsse haben Vorrang. Gruppenwahl gibt direkt frei. Erben entfernt die direkte Gruppe.",
        ),
      );
      const type = select("Filtertyp", Object.entries(fields), field);
      type.onchange = () => {
        field = type.value;
        filter = "";
        query = "";
        onlyNew = false;
        render();
      };
      const status = select(
        "Filterstatus",
        [
          ["", "Alle Zustände"],
          ["rules", "Mit Filter"],
          ["unused", "Unbenutzt"],
          ...(field === "entity"
            ? [
                ["inherited", "Geerbt"],
                ["missing", "Fehlende Klasse"],
                ...Object.entries(states),
              ]
            : []),
        ],
        filter,
      );
      status.onchange = () => {
        filter = status.value;
        render();
      };
      box.append(
        line(
          type,
          status,
          button(onlyNew ? "Alle anzeigen" : "Nur neue", () => {
            onlyNew = !onlyNew;
            render();
          }),
        ),
      );
      const rules = new Map(
        cfg.rules.filter((r) => r.field === field).map((r) => [r.value, r]),
      );
      const ids = [
        ...new Set([...(data.inventory[field] || []), ...rules.keys()]),
      ];
      const used = new Set(Object.values(data.results).flatMap((r) => r.hits));
      const picked = (selected[field] ??= new Set());
      function assign(values, action, group, bulk = false) {
        if (!values.length)
          return flash("Bitte Einträge auswählen.", "warning");
        const targets = new Set(values);
        if (bulk && action !== "exclude")
          for (const [v, r] of rules)
            if (r.action === "exclude") targets.delete(v);
        cfg.rules = cfg.rules.filter(
          (r) => r.field !== field || !targets.has(r.value),
        );
        if (action)
          for (const value of targets)
            cfg.rules.push({
              field,
              value,
              action,
              group: action === "include" ? group : "",
            });
        if (bulk) picked.clear();
        changed();
      }
      if (field === "combined") {
        const details = el("details");
        details.append(el("summary", "Kriterien kombinieren"));
        details.ontoggle = () => {
          if (details.open && details.childElementCount === 1)
            details.append(
              conditions(
                Object.fromEntries(
                  Object.entries(fields).filter(([k]) => k !== "combined"),
                ),
                (k) => (data.inventory[k] ?? []).map((v) => [v, title(k, v)]),
                (pairs) => {
                  const value = JSON.stringify(pairs.sort());
                  if (!rules.has(value)) assign([value], "include", "");
                },
              ),
            );
        };
        box.append(details);
      }
      const affected = new Map();
      for (const row of rows.values()) {
        const values =
          field === "label"
            ? row.labels
            : field === "combined"
              ? data.results[row.entity].hits
                  .map((i) => cfg.rules[i])
                  .filter((r) => r?.field === "combined")
                  .map((r) => r.value)
              : [row[field]];
        for (const v of values) {
          if (!affected.has(v)) affected.set(v, []);
          affected.get(v).push(row.entity);
        }
      }
      const match = (v, q) => {
        const r = data.results[v],
          item = rows.get(v),
          rule = rules.get(v);
        return (
          (!onlyNew || pending[field]?.has(v)) &&
          (!filter ||
            (filter === "rules"
              ? rule
              : filter === "unused"
                ? rule && !used.has(cfg.rules.indexOf(rule))
                : filter === "inherited"
                  ? r?.winner != null && cfg.rules[r.winner]?.field !== "entity"
                  : filter === "missing"
                    ? item && (!item.device_class || !item.state_class)
                    : r?.status === filter)) &&
          (label(field, v) + " " + v + " " + (item?.unit || ""))
            .toLowerCase()
            .includes(q)
        );
      };
      const bulk = selection(
        picked,
        () => ids.filter((v) => match(v, query.toLowerCase().trim())),
        draw,
      );
      const action = select(
          "Sammelfilter",
          [
            ["include", "Freigeben"],
            ["exclude", "Ausschließen"],
            ["", "Filter entfernen"],
          ],
          "include",
        ),
        target = select("Sammelgruppe", opts, "");
      target.onchange = () => (action.value = "include");
      action.onchange = () => {
        if (action.value !== "include") target.value = "";
      };
      box.append(
        bulk.tools,
        line(
          action,
          target,
          button("Auf Auswahl anwenden", () =>
            assign([...picked], action.value, target.value, true),
          ),
        ),
        text("Sammelaktionen behalten bestehende Ausschlüsse bei."),
      );
      function resultLine(key) {
        const result = data.results[key],
          winner = cfg.rules[result?.winner];
        const details = el("details"),
          head = el(
            "summary",
            describe(result) +
              (winner ? " · " + label(winner.field, winner.value) : ""),
          );
        details.append(head);
        for (const i of result?.hits || []) {
          const r = cfg.rules[i];
          if (r)
            details.append(
              text(
                (i === result.winner
                  ? "Wirksam"
                  : result.status === "conflict"
                    ? "Prüfen"
                    : "Weitere Zuordnung") +
                  " · " +
                  label(r.field, r.value) +
                  " · " +
                  (r.action === "exclude" ? "Ausschluss" : groupName(r.group)),
              ),
            );
        }
        return details;
      }
      const list = searchable(
        ids,
        (v) => {
          const row = el("div", null, "line item"),
            desc = el("div"),
            rule = rules.get(v),
            item = rows.get(v);
          desc.append(
            el("b", field === "combined" ? label(field, v) : title(field, v)),
          );
          if (field !== "combined")
            desc.append(text(v + (pending[field]?.has(v) ? " · Neu" : "")));
          if (item) {
            desc.append(
              text(
                [
                  item.unit,
                  item.device_class || "Ohne Geräteklasse",
                  item.state_class || "Ohne Zustandsklasse",
                ]
                  .filter(Boolean)
                  .join(" · "),
              ),
              resultLine(v),
            );
          } else {
            const children = affected.get(v) || [],
              details = el("details");
            details.append(el("summary", children.length + " Entitäten"));
            details.ontoggle = () => {
              if (details.open && details.childElementCount === 1)
                details.append(
                  searchable(
                    children,
                    (k) => line(k, resultLine(k)),
                    (k, q) => k.includes(q),
                  ).root,
                );
            };
            desc.append(details);
          }
          const choice = select(
            "Filter " + v,
            [
              ["", "Kein Filter"],
              ["include", "Freigeben"],
              ["exclude", "Ausschließen"],
            ],
            rule?.action || "",
          );
          const group = select("Gruppe " + v, opts, rule?.group || "");
          choice.onchange = () => assign([v], choice.value, group.value);
          group.onchange = () => assign([v], "include", group.value);
          row.append(bulk.check(v), desc, choice, group);
          return row;
        },
        match,
        "Name, ID oder Einheit suchen",
      );
      list.search.value = query;
      list.search.addEventListener("input", () => (query = list.search.value));
      list.refresh();
      box.append(list.root);
    }
    if (page === 3) {
      const priority = section("Priorität der Gruppenzuordnung");
      priority.append(
        reorder(
          cfg.priority,
          (k) => fields[k],
          (list) => {
            cfg.priority = list;
            changed();
          },
        ),
        button("Standard wiederherstellen", () => {
          cfg.priority = Object.keys(fields);
          changed();
        }),
      );
      const general = section("Allgemeine Einstellungen");
      const levels = [
        ["info", "Informationen"],
        ["warning", "Warnungen"],
        ["error", "Fehler"],
        ["critical", "Kritisch"],
        ["fatal", "Fatal"],
      ];
      general.append(
        ui.editor(
          [
            {
              key: "interval",
              label: "Standardintervall in Sekunden",
              type: "number",
              min: 1,
              max: 86400,
              value: cfg.interval,
            },
            {
              key: "review_days",
              label: "Altdaten prüfen ab Tagen",
              type: "number",
              min: 1,
              max: 36500,
              value: cfg.review_days,
            },
            {
              key: "provisional",
              label: "Neue Entitäten vorläufig einplanen",
              type: "checkbox",
              value: cfg.provisional,
            },
            {
              key: "log_level",
              label: "Lokales Protokoll ab",
              options: levels,
              value: cfg.log_level,
            },
          ],
          (key, value) => {
            cfg[key] = value;
            changed(false);
          },
        ),
      );
      const log = section("Systemprotokoll");
      const fallback = () => {
        log.replaceChildren(
          log.firstChild,
          text(
            "Lokaler Rückfall · bis zu 100 Ereignisse seit Laden der Integration.",
          ),
        );
        if (!(data.events ?? []).length)
          log.append(text("Keine Ereignisse vorhanden."));
        for (const event of data.events ?? [])
          log.append(
            notice(
              event.level,
              new Date(event.time).toLocaleString("de-AT") +
                " · " +
                event.code +
                " · " +
                event.message,
            ),
          );
      };
      log.append(text("Zentrales Protokoll wird geladen …"));
      import("./logs.js")
        .then(({ logView }) => {
          if (!log.isConnected) return;
          log.replaceChildren(
            log.firstChild,
            text(
              "Timeseries Storage · globale Filter und Aufbewahrung im UI Core",
            ),
            logView(host.hass, source, fallback),
          );
        })
        .catch(fallback);
    }
  }
  flash("Warte auf Home Assistant …");
  host.ready = () => {
    host.ready = null;
    request("read");
  };
  if (host.hass) host.ready();
}
