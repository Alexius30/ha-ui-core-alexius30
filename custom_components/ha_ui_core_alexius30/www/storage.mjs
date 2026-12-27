import {application,leaveDialog} from "./application.mjs";
import {
  icon,
  appearance,
  selection,
  reorder,
  conditions,
  binaryActions, confirmRemoval, busyIndicator,
  colors,
  icons,
} from "./components.js";
// The server owns the deadline. UI timers only refresh the visible countdown.
export function trialPanel(box, initial, command, {el, text, line, button, notice, dirty}) {
  const view=el("div",null,"fields"), actions=el("div",null,"line"), error=text("");
  const stop=button("Not-Aus",()=>request("stop"));
  const refresh=button("Teststatus aktualisieren",()=>request("status"));
  const clock=el("b","");
  error.setAttribute("role","alert");
  box.append(view,clock,error,line(stop,refresh),actions);
  const phases={running:"Aufzeichnung läuft",finished:"Zeitlimit erreicht",manual:"Manuell gestoppt",
    failed:"Schreibfehler",interrupted:"Unterbrochen",overflow:"Puffer voll"};
  const time=value=>value?new Date(value).toLocaleString("de-AT"):"–";
  let state=initial, generation=0, timer;
  function show(s){
    state=s;
    clearTimeout(timer);
    actions.replaceChildren();
    clock.textContent="";
    stop.hidden=!s.configured;
    view.replaceChildren(text("Nur timeseries_trial · ha_history bleibt schreibgeschützt"));
    if(!s.configured){
      view.append(text("Optional über „Neu konfigurieren“ beide Testzugänge einrichten. Kein automatischer Start."));
      return;
    }
    if(s.run){
      view.append(el("b",(phases[s.phase]||"Status prüfen")+" · "+time(s.started)),
        text("Test-ID "+s.run),
        text("Simuliert "+(s.simulated??"–")+" · Bestätigt "+(s.confirmed??"–")+
          " · Wiederholungen "+(s.retries??0)+" · Fehler "+(s.failures??0)+
          " · Letzter Block "+(s.last_ms??"–")+" ms"));
    }
    if(s.phase==="running"||s.busy){
      const start=performance.now();
      function tick(){
        if(!box.isConnected)return;
        const elapsed=(performance.now()-start)/1000;
        const left=Math.max(0,Math.ceil((s.remaining||0)-elapsed));
        clock.textContent=s.busy?"Status wird geprüft …":"Restzeit "+Math.floor(left/60)+":"+String(left%60).padStart(2,"0");
        if(elapsed>=5||s.busy||!left)request("status");
        else timer=setTimeout(tick,1000);
      }
      timer=setTimeout(tick,1000);
      return;
    }
    if(!s.run){
      actions.append(button("10-Minuten-Test starten",()=>{
        if(dirty()){error.textContent="Änderungen zuerst speichern oder verwerfen.";return;}
        if(confirm("Jetzt bis zu 10 Minuten echte Messwerte inklusive Attribute in timeseries_trial schreiben? Die Daten bleiben bis zur bestätigten Löschung erhalten."))request("start");
      }));
      return;
    }
    actions.append(button("Test auswerten",()=>request("review")));
    if(!s.report)return;
    const r=s.report;
    const match=s.simulated===r.total&&s.confirmed===r.total&&!r.invalid&&!r.gaps&&!r.repeated;
    view.append(notice(match&&r.total?"info":"warning",
        !r.total?"Keine Messpunkte vorhanden.":match?"Zähler stimmen überein.":"Abweichungen oder unbekannte Zähler prüfen."),
      text("Datenbank "+r.total+" · Entitäten "+r.entities+" · Einheiten/Messarten "+r.units),
      text("Erster Messpunkt "+time(r.first_at)+" · Letzter Messpunkt "+time(r.last_at)),
      text("Sequenzlücken "+r.gaps+" · Gleiche Entität und Zeit "+r.repeated+" · Ungültig "+r.invalid));
    actions.append(button("Testblock löschen",()=>{
      if(confirm("Nur Test "+s.run+" mit "+r.total+" Messpunkten endgültig löschen und den Lauf abschließen?"))request("delete");
    }));
  }
  async function request(action){
    const id=++generation;
    clearTimeout(timer);
    actions.replaceChildren();
    error.textContent="";
    clock.textContent="Anfrage läuft …";
    stop.hidden=false;
    refresh.disabled=true;
    try{
      const result=await command(action,state.run,state.token);
      if(id!==generation)return;
      show(result);
      if(action==="delete")clock.textContent="Testblock gelöscht und Entfernung geprüft.";
    }catch(e){
      if(id!==generation)return;
      clock.textContent="";
      error.textContent=(e?.message||"Anfrage fehlgeschlagen.")+" Status erneut prüfen. Not-Aus auch über ha_timeseries_storage.stop_trial.";
    }finally{if(id===generation)refresh.disabled=false;}
  }
  show(initial);
  if(initial.configured)request("status");
}

// The server owns rule evaluation, validation and persistence. No state subscriptions.
export function configure(host, ui, {title,pages,fields,states,classNames={},requestData,source,reportFailure,readHistory,readCapture,trial}) {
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
    listPosition = null;
  const banner = el("div",null,"storage-status"),
    actions = el("div"),
    content = el("div", null, "fields");
  const {main,nav,select:markPage,content:body}=application(host,{title,pages,change(id){
    const go=()=>{page=id;markPage(id);if(data)render()};
    if(content.querySelector(".inline-edit")&&page!==id&&!confirm("Offenen Editor verwerfen?")){
      markPage(page);return;
    }
    if(dirty&&page!==id){
      markPage(page);
      leaveDialog(main,()=>request("save"),()=>{clearTimeout(timer);generation++;dirty=false;cfg=structuredClone(baseline);data.config=baseline;data.results=original;save.disabled=true;flash("Entwurf verworfen")},go);
    }else if(page!==id)go();
  }});
  host.classList.add("storage-panel");
  main.classList.add("storage-view");
  const busy=busyIndicator(main);
  const preview = button("Vorschau prüfen", () => request("preview"));
  const save = button("Speichern", () => request("save"));
  const reload = button("Aktualisieren", () => {
    if (!dirty || confirm("Ungespeicherte Änderungen verwerfen?"))
      request("read");
  });
  const heading=main.querySelector("h1");
  const brand=el("div",null,"brand");
  heading.before(brand);
  brand.append(icon("database","#2394f5"),heading);
  const strip=el("div",null,"draft-strip");
  let refreshFilters;
  const toolbar=line(banner,actions);
  toolbar.classList.add("storage-toolbar");
  body.append(toolbar,content,strip);
  save.classList.add("primary-action");
  const caption=(label,node)=>{
    const wrap=el("label",label);
    wrap.append(node);
    return wrap;
  };
  const number=new Intl.NumberFormat("de-AT",{maximumFractionDigits:2});
  const timed=r=>r?.seconds?86400/r.seconds:0;
  function daily(r,profiles){
    if(!r)return "–";
    if(!r.seconds)return r.status==="included"?"ereignisabhängig":"0";
    return number.format(timed(r))+(profiles.get(r.group)?.mode==="combined"?" (Zeitanteil)":"");
  }
  const flash = (message, level = "info") =>
    banner.replaceChildren(notice(level, message));
  let timer,generation=0,pendingRequest=null;
  const warn=e=>{if(host.isConnected&&(dirty||content.querySelector(".inline-edit"))){e.preventDefault();e.returnValue=""}};
  window.addEventListener("beforeunload",warn);
  host.cleanup=()=>{clearTimeout(timer);window.removeEventListener("beforeunload",warn)};
  host.resume=()=>window.addEventListener("beforeunload",warn);
  function changed(refresh=true){
    dirty=true;save.disabled=false;generation++;
    clearTimeout(timer);
    strip.textContent="Ungespeicherte Änderungen · Vorschau ausstehend";
    timer=setTimeout(()=>request("preview"),400);
  }
  function render() {
    try {
      const current=host.shadowRoot.activeElement;
      const key=current?.getAttribute("aria-label")||current?.name;
      const start=current?.selectionStart,end=current?.selectionEnd;
      const top=host.scrollTop;
      draw();
      if(key){
        const next=content.querySelector('[aria-label="'+CSS.escape(key)+'"],[name="'+CSS.escape(key)+'"]');
        next?.focus({preventScroll:true});
        if(start!=null&&next?.setSelectionRange)next.setSelectionRange(start,end);
      }
      host.scrollTop=top;
    }
    catch (error) {
      console.error("Storage UI", error);
      flash("Darstellung fehlgeschlagen. Konfiguration neu laden.", "error");
      reportFailure?.();
    }
  }
  let saving=false;
  async function request(action,reviewed,filters){
    if(saving)return false;
    if(action!=="save")return send(action,reviewed,filters);
    if(content.querySelector(".inline-edit")){
      flash("Bitte zuerst den offenen Editor übernehmen oder abbrechen.","warning");
      return false;
    }
    const invalid=content.querySelector("form:invalid");
    if(invalid){invalid.reportValidity();return false}
    saving=true;
    main.inert=true;
    busy("Konfiguration wird gespeichert …");
    try{return await send(action,reviewed,filters)}
    finally{saving=false;main.inert=false;busy("")}
  }
  async function send(action,reviewed,filters) {
    clearTimeout(timer);
    const token=generation;

    if(pendingRequest){
      await pendingRequest.catch(()=>{});
      if(token!==generation||pendingRequest)return false;
    }
    const previewing=action==="preview";
    if(!previewing)main.inert=true;
    if(!data)banner.textContent="Laden …";
    try{
      pendingRequest=Promise.resolve(requestData(action,structuredClone(cfg),data?.revision,reviewed,filters));
      const response=await pendingRequest;
      if(token!==generation)return false;
      const sameInventory=data && (response.rows===data.rows ||
        (!response.inventory_id && page===2 && response.rows.length===data.rows.length &&
          response.rows.every((r,i)=>r.entity===data.rows[i].entity)));
      const anchor=page===2 && previewing ? [...content.querySelectorAll(".filter-row")].find(node=>node.getBoundingClientRect().top>=0):null;
      const offset=anchor?.getBoundingClientRect().top;
      data=response;
      if(data.capture)data.capture.receivedAt=Date.now();
      if(!previewing)cfg=structuredClone(data.config);
      if(action==="import"){dirty=true;selected={}}
      if (action === "read" || action === "save") {
        original = data.results;
        baseline = structuredClone(cfg);
        selected = {};
      }

      if (action === "read" || action === "save") dirty = false;
      save.disabled = !dirty;
      actions.replaceChildren(
        line(
          text("Version " + data.version + " · Stand " + data.revision),
          line(reload, preview, save),
        ),
      );
      flash(
        action === "save"
          ? "Konfiguration lokal gespeichert."
          : dirty
            ? "Entwurf geprüft · noch nicht gespeichert."
            : "Konfigurationsbetrieb · keine aktive Aufzeichnung.",
      );
      if(data.summary)flash(data.summary+" · Noch nicht gespeichert","warning");
      if(previewing && page===2 && sameInventory && refreshFilters){
        refreshFilters();
        showComparison();
      }else if(previewing && (content.querySelector(".inline-edit") || page===3&&content.querySelector("form:focus-within"))) {
        showComparison();
      } else render();
      if(anchor?.isConnected){
        const delta=anchor.getBoundingClientRect().top-offset;
        if(delta){
          if(host.scrollHeight>host.clientHeight)host.scrollTop+=delta;
          else window.scrollBy(0,delta);
        }
      }
      return true;
    } catch (error) {
      if(token!==generation)return false;
      flash(
        error.message || "Konfiguration konnte nicht geladen werden.",
        "error",
      );
      if (!data) actions.replaceChildren(reload);
      if(dirty)strip.textContent=action==="save"?"Speichern fehlgeschlagen · Entwurf behalten":"Vorschau nicht aktuell · bitte erneut prüfen";
      return false;
    } finally {
      pendingRequest=null;
      if(!saving)main.inert=false;
    }
  }
  function showComparison(){
    strip.replaceChildren();
    if(!dirty||!original)return;
    const profiles=c=>new Map(c.groups.map(g=>[g.id,g]));
    const before=profiles(baseline),after=profiles(data.config);
    const key=r=>JSON.stringify([r.field,r.value]);
    const old=new Map(baseline.rules.map(r=>[key(r),r]));
    const changedKeys=new Set();
    for(const r of data.config.rules){
      const k=key(r),prev=old.get(k);
      if(prev?.action!==r.action||prev?.group!==r.group)changedKeys.add(k);
      old.delete(k);
    }
    for(const k of old.keys())changedKeys.add(k);
    const touched=(rules)=>rules.map(r=>changedKeys.has(key(r)));
    const was=touched(baseline.rules),now=touched(data.config.rules);
    const updated=new Set([...after].filter(([id,g])=>JSON.stringify(g)!==JSON.stringify(before.get(id))).map(([id])=>id));
    const delta=[];
    let from=0,to=0,impact=0,excluded=0,included=0,events=false;
    for(const [id,r] of Object.entries(data.results)){
      const prev=original[id];
      from+=timed(prev);to+=timed(r);
      if(r.status==="included"&&prev?.status!=="included")included++;
      if((prev?.status==="included"&&(!prev.seconds||before.get(prev.group)?.mode==="combined"))||
         (r.status==="included"&&(!r.seconds||after.get(r.group)?.mode==="combined")))events=true;
      const effective=prev?.status!==r.status||prev?.seconds!==r.seconds||prev?.group!==r.group||updated.has(r.group);
      if(effective)impact++;
      if(r.status==="excluded"&&prev?.status!=="excluded")excluded++;
      if(effective||r.hits.some(i=>now[i])||prev?.hits.some(i=>was[i]))delta.push(id);
    }
    const detail=el("details");
    const summary=changedKeys.size+" Filter geändert · "+impact+(impact===1?" wirksame Änderung":" wirksame Änderungen");
    detail.append(el("summary","Änderungsvorschau · "+summary+" · "+included+" neu freigegeben · "+excluded+(excluded===1?" neuer Ausschluss":" neue Ausschlüsse")),
      text("Ø Messpunkte/Tag · Zeitanteil geschätzt: "+number.format(from)+" → "+number.format(to)),
      text("Ereignisse sind ohne Aufzeichnung nicht messbar. Bereits inaktive Entitäten sparen keine weiteren Messpunkte."));
    if(delta.length)detail.append(searchable(delta,id=>{
      const a=original[id],b=data.results[id];
      return line(el("b",id),text((states[a?.status]||"–")+" → "+states[b.status]),
        text(daily(a,before)+" → "+daily(b,after)+" / Tag"),
        text(b.pattern|| (b.winner!=null?fields[data.config.rules[b.winner].field]+" · "+data.config.rules[b.winner].value:"")));
    },(id,q)=>id.includes(q)).root);
    const diff=to-from;
    const signed=new Intl.NumberFormat("de-AT",{signDisplay:"exceptZero",maximumFractionDigits:2});
    const change=el("strong",signed.format(diff)+(from?" ("+signed.format(diff/from*100)+" %)":""));
    change.className=diff<0?"decrease":diff>0?"increase":"";
    const totals=line(el("b","Zeitanteil / Tag · geschätzt"),number.format(from)+" → "+number.format(to),change);
    totals.classList.add("volume");
    if(events)totals.append(el("small","Ereignisse nicht bezifferbar"));
    strip.append(totals,detail);
    strip.scrollTop=0;
  }
  function draw() {
    refreshFilters=null;
    content.replaceChildren();
    const known = data.known;
    showComparison();
    const inventory = {...data.inventory, combined:cfg.rules.filter(r=>r.field==="combined").map(r=>r.value)};
    const pending = {};
    for (const key of Object.keys(fields)) {
      if(page!==0&&key!==field)continue;
      const items=inventory[key] ?? [];
      const seen = new Set(known?.[key] || []);
      pending[key] = new Set(known && key!=="combined" ? items.filter((id) => !seen.has(id)) : []);
    }

    const rows = new Map(data.rows.map((row) => [row.entity, row]));
    const title = (key, id) =>
      key === "device_class" ? classNames[id]||id : key === "entity" ? rows.get(id)?.name || id : data.names[key]?.[id] || id;
    const section = (name) => {
      const box = card(name);
      content.append(box);
      return box;
    };
    const navigate = (key, fresh = false, status="") => {
      query="";listPosition=null;
      selected={};field = key;
      onlyNew = fresh;
      filter = status;
      nav.querySelector('[data-page="2"]')?.click();
    };
    if (page === 0) {
      if(trial&&data.trial){
        const box=section("Temporärer Schreibtest");
        trialPanel(box,data.trial,async(...args)=>{
          const result=await trial(...args);
          if(box.isConnected)data.trial=result;
          return result;
        },{el,text,line,button,notice,dirty:()=>dirty});
      }
      const grid=el("div",null,"action-grid"),counts=new Map();
      for(const r of Object.values(data.results))counts.set(r.status,(counts.get(r.status)||0)+1);
      const tile=(status,label,detail,glyph,color,n=counts.get(status)||0)=>{
        const node=button("",()=>navigate("entity",status==="new",status==="new"?"":status));
        node.className="metric card";
        node.style.setProperty("--tone",color);
        node.append(icon(glyph,color),...metric({label,value:number.format(n),detail}).childNodes);
        grid.append(node);
      };
      tile("included","Freigegeben","Für die Aufzeichnung vorgesehen","check-circle","#24aa70");
      tile("excluded","Ausgeschlossen","Durch Filter gesperrt","cancel","#e25362");
      tile("unselected","Zu prüfen","Ohne wirksame Zuordnung","magnify","#e8a223");
      tile("conflict","Intervallkonflikte","Widersprüchliche Profile","alert","#338eed");
      tile("","Alle Entitäten","Aktueller HA-Bestand","database","#3988ce",rows.size);
      if(known)tile("new","Neue Entitäten","Seit der Bestandsprüfung","plus-circle","#9679db",pending.entity.size);
      if(counts.get("paused"))tile("paused","Pausiert","Erfassung ausgesetzt","pause","#e8a223");
      if(counts.get("provisional"))tile("provisional","Vorläufig","Zur Erfassung vorgesehen","clock-outline","#338eed");
      content.append(grid);
      if (data.capture?.live_events != null && readCapture) {
        const box=section("Erfassungsstatus · Simulation"), metrics=el("div",null,"action-grid");
        const status=text("");
        status.setAttribute("aria-live","polite");
        const when=value=>value ? new Date(value).toLocaleString("de-AT") : "–";
        const breakdown=el("details");
        const reasons={interval:"Intervall noch offen",minimum:"Mindestabstand",
          threshold:"Unter Mindeständerung",unchanged:"Unverändert",
          non_numeric:"Kein Zahlenvergleich möglich",late:"Verspätet"};
        const renderStatus=s=>{
          status.textContent=(s.listening ? "HA-Empfang aktiv" : "HA-Empfang inaktiv")
            + (s.pending ? " · Initialisierung offen für "+number.format(s.pending)+" Entitäten" : "")
            + " · Stand "+when(s.receivedAt);
          breakdown.hidden=!s.deferred_reasons;
          if(!breakdown.hidden){
            const fmt=number.format;
            const list=entries=>entries.sort((a,b)=>b[1]-a[1])
              .map(([name,n])=>name+" ("+fmt(n)+")").join(" · ") || "Keine";
            const profiles=s.deferred_profiles.map(({id,name,count})=>[
              name ?? (id==="@default"?"Standard":id==="@other"?"Weitere":"Entfernt ("+id+")"),count]);
            breakdown.replaceChildren(el("summary","Zähler prüfen · Gründe und Profile"),
              text("Eingänge · HA "+fmt(s.live_events)+" + Initialisierung "+fmt(s.seed)
                +" + Intervallprüfung "+fmt(s.timer)+" = "+fmt(s.events)),
              text("Ergebnisse · Simuliert "+fmt(s.simulated)+" + gefiltert "+fmt(s.filtered)
                +" + übersprungen "+fmt(s.deferred)+" + entfernt "+fmt(s.ignored)
                +" + ungültig "+fmt(s.invalid)+" = "+fmt(s.events)),
              text("Übersprungen nach Grund · "+list(Object.entries(s.deferred_reasons)
                .map(([id,n])=>[reasons[id]??id,n]))),
              text("Dieselben Werte nach Profil · "+list(profiles)));
          }
          metrics.replaceChildren(...[
            ["Zur Erfassung vorgesehen",s.eligible_entities,"Freigegeben oder vorläufig"],
            ["HA-Ereignisse",s.live_events,"Inklusive gefilterter · zuletzt "+when(s.last_live)],
            ["Simulierte Messpunkte",s.simulated,"Inklusive Start und Intervallen · zuletzt "+when(s.last_sample)],
            ["Gefiltert",s.filtered,"Durch Regeln ausgeschlossen"],
            ["Übersprungen",s.deferred,s.deferred_reasons?"Keine Warteschlange · Gründe unten":"Keine Warteschlange"],
            ["Ungültig",s.invalid,"Nicht verwertbare Werte oder Ereignisse"]
          ].map(([label,n,detail])=>metric({label,value:number.format(n),detail})));
        };
        const refresh=button("Status aktualisieren",async()=>{
          refresh.disabled=true;
          try {
            const snapshot=await readCapture();
            snapshot.receivedAt=Date.now();
            renderStatus(snapshot);
            if(box.isConnected)data.capture=snapshot;
          } catch {
            breakdown.hidden=true;
            metrics.replaceChildren();
            status.textContent="Status nicht verfügbar. Verbindung und Administratorrechte prüfen.";
          } finally {refresh.disabled=false;}
        });
        box.append(text("Seit Integrationsstart · Gespeicherte Einstellungen · Simulation ohne Daueraufzeichnung"),line(status,refresh),metrics,breakdown);
        renderStatus(data.capture);
      }
      const reviewButton=button("Entitäten prüfen",()=>navigate("entity",false,"unselected"));
      reviewButton.className="primary-action";
      const reviewLine=line(line(icon("alert","#e8a223"),el("b",(counts.get("unselected")||0)+" Entitäten ohne Zuordnung")),reviewButton);
      reviewLine.classList.add("item");
      if(counts.get("unselected"))content.append(reviewLine);
      const info = section("Wichtige Hinweise");
      info.append(
        notice(
          "warning",
          data.trial?"Keine Daueraufzeichnung. Ein manueller Test schreibt ausschließlich in die Testdatenbank.":"Keine aktive Aufzeichnung. Filter und Intervalle werden ausschließlich simuliert.",
        ),
      );
      const conflicts = counts.get("conflict");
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
      const review=el("details",null,"card");
      review.append(el("summary","Bestand nach Merkmalen"));
      content.append(review);
      for (const [key, label] of Object.entries(fields))
        if(inventory[key]?.length)review.append(
          line(
            text(label + " · " + (inventory[key] ?? []).length),
            button(known ? pending[key].size + " neu · " + label : label, () =>
              navigate(key, !!known && key!=="combined"),
            ),
          ),
        );
    }
    if (page === 1) {
      const db = section("Datenbanken");
      if (readHistory) {
        if (data.history_configured === true)
          db.append(text("Lesezugriff eingerichtet · Verbindung bei Bedarf prüfen"));
        else if (data.history_configured === false)
          db.append(text("Lesezugriff deaktiviert · In Home Assistant über „Neu konfigurieren“ einrichten"));
        const output = el("div", null, "fields");
        output.setAttribute("aria-live","polite");
        const check = button("Lesetest starten", async () => {
          check.disabled = true;
          output.replaceChildren(text("Verbindung und Struktur werden geprüft …"));
          try {
            const result = await readHistory();
            output.replaceChildren(
              el("b","Lesetest erfolgreich · "+new Date().toLocaleString("de-AT")),
              text("PostgreSQL "+result.postgres+" · TimescaleDB "+result.timescale+
                " · "+result.chunks+" Chunks · Kompression "+(result.compression?"aktiviert":"aus")+
                (result.time_index==null?"":" · Zeitindex "+(result.time_index?"vorhanden":"nicht gefunden"))),
              text("Letzte Messpunkte · UTC · "+result.samples.length+" Treffer"));
            if (result.tls === false) output.prepend(notice("warning","Verbindung unverschlüsselt (kein TLS)"));
            if (result.tls === true) output.prepend(text("Transport mit TLS verschlüsselt"));
            for (const row of result.samples) {
              const item = el("div",null,"item");
              item.append(el("b",row.entity),text(row.time),
                text([row.value,row.measurement,row.state].filter(v=>v!=null).join(" · ")));
              output.append(item);
            }
          } catch (error) {
            output.replaceChildren(notice("error",error.message));
          } finally {
            check.disabled = false;
          }
        });
        check.disabled = data.history_configured === false;
        db.append(text("ha_history · Nur Lesen · Einmalige Prüfung mit bis zu zehn Messpunkten"),check,output);
      } else db.append(text("Keine Datenbankprüfung verfügbar."));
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
            button("Vormerkung entfernen", async () => {
              if(!await confirmRemoval(main,p.source+" → "+p.target))return;
              cfg.plans=cfg.plans.filter(plan=>plan!==p);
              render();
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
      ...cfg.groups.map((g) => [g.id, g.name+" · "+(["fixed","combined"].includes(g.mode)?g.seconds+" s":modes[g.mode])]),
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
      const groups = section("Speicherprofile");
      const categories = el("div",null,"fields");
      groups.append(text("Ein Profil legt fest, wann zugeordnete Entitäten gespeichert werden."));
      function edit(old, group, anchor=host.shadowRoot.activeElement) {
        const open=content.querySelector(".inline-edit");
        if(open&&!confirm("Offenen Editor verwerfen?"))return;
        open?.remove();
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
                    category: "",
                  }
                : {}),
            };
        const form = el("form", null, "fields"),
          name = input(group ? "Profilname" : "Kategoriename", model.name);
        name.required = true;
        name.maxLength = 255;
        const title = el("h2", group ? "Speicherprofil" : "Kategorie");
        const design=el("details");
        design.append(el("summary","Symbol und Farbe"),appearance(model));
        form.append(title, caption(group?"Profilname":"Kategoriename",name), design);
        if (group) {
          const cat = select(
            "Kategorie",
            [
              ...(cfg.categories.some(c=>c.name==="Sonstige")?[]:[["", "Sonstige"]]),
              ...cfg.categories.map((c) => [c.id, c.name]),
            ],
            model.category||cfg.categories.find(c=>c.name==="Sonstige")?.id||"",
          );
          cat.required = false;
          form.resolveCategory=()=>{
            if(cat.value!=="@new")return cat.value;
            const c={...freshModel(),name:cat.selectedOptions[0].text};
            cfg.categories.push(c);
            return c.id;
          };
          cat.onchange = () => (model.category = cat.value);
          const mode = select(
            "Aufzeichnungsstrategie",
            Object.entries(modes),
            model.mode,
          );
          const settings = el("div", null, "control-panel"),
            forecast = text("");
          const enabled = input("Aktiv", "", "checkbox");
          enabled.checked = model.active;
          const count = input(
            "Entitäten für Prognose",
            members(model.id).length,
            "number",
          );
          count.min = 0;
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
          const explanation=text("");
          function refresh() {
            explanation.textContent={
              fixed:"Speichert regelmäßig, auch bei gleichem Wert.",
              change:"Speichert bei jedem neuen Zustand.",
              threshold:"Speichert erst ab der angegebenen Differenz.",
              combined:"Speichert bei ausreichender Änderung, spätestens nach dem Intervall."
            }[model.mode];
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
            line(caption("Gruppierung",cat),button("Neue Kategorie",()=>{
              const value=prompt("Name der Gruppierung")?.trim();
              if(!value||value.length>255)return;
              const found=cfg.categories.find(c=>c.name.toLowerCase()===value.toLowerCase());
              if(!found){cat.querySelector('option[value="@new"]')?.remove();cat.add(new Option(value,"@new"));cat.value="@new"}
              else cat.value=found.id;
            })),
            el("h3","Aufzeichnung"),caption("Strategie",mode),explanation,
            settings,
            line("Aktiv", enabled),
            el("h3","Mengenschätzung"),line("Entitäten für Prognose", count),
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
          if(group)model.category=form.resolveCategory();
          if(group&&!model.category){
            let fallback=cfg.categories.find(c=>c.name==="Sonstige");
            if(!fallback){fallback={...freshModel(), name:"Sonstige"};cfg.categories.push(fallback)}
            model.category=fallback.id;
          }
          form.remove();
          if (old) Object.assign(old, model);
          else items.push(model);
          changed();render();
        };
        const submit = el(
          "button",
          old
            ? "Übernehmen"
            : group
              ? "Profil hinzufügen"
              : "Kategorie hinzufügen",
        );
        submit.type = "submit";
        form.append(line(submit, button("Abbrechen", ()=>form.remove())));
        form.classList.add("inline-edit");
        (anchor?.closest(".item")||anchor?.parentElement||categories).after(form);
        name.focus();
      }
      const organize=el("details");
      organize.append(el("summary","Gruppierung bearbeiten"),categories);
      categories.append(reorder(cfg.categories,c=>c.name,items=>{cfg.categories=items;changed()}));
      for (const c of cfg.categories)
        categories.append(
          line(
            icon(c.icon, c.color),
            c.name,
            button("Bearbeiten", () => edit(c, false)),
            button("Löschen", async () => {
              if (cfg.groups.some((g) => g.category === c.id))
                return flash("Kategorie noch in Verwendung.", "warning");
              if(!await confirmRemoval(main,c.name))return;
              cfg.categories.splice(cfg.categories.indexOf(c), 1);render();
              changed();
            }),
          ),
        );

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
          button("Neues Profil", () => edit(null, true)),
          sort,
        ),
      );
      if(cfg.categories.length)groups.append(organize);
      groups.querySelector("button").classList.add("primary-action");
      const category = (g) =>
        cfg.categories.find((c) => c.id === g.category)?.name || "";
      const ordered = [...cfg.groups].sort((a, b) =>
        sorting === "count"
          ? members(b.id).length - members(a.id).length
          : sorting === "category"
            ? category(a).localeCompare(category(b))
            : a.name.localeCompare(b.name),
      );
      const categoryNames=sorting==="category"
        ? cfg.categories.filter(c=>ordered.some(g=>g.category===c.id)).map(c=>c.name)
        : new Set(ordered.map(category));
      for(const categoryName of categoryNames){
        groups.append(el("h3",categoryName),searchable(
          ordered.filter(g=>category(g)===categoryName),
          (g) => {
            const details = el("details", null, "item"),
              head = el(
                "summary",
                g.name +
                  " · " +
                  (g.active ? (["fixed","combined"].includes(g.mode)?g.seconds+" s":modes[g.mode]) : "Pausiert") +
                  " · " +
                  members(g.id).length +
                  " Entitäten",
              );
            head.prepend(icon(g.icon, g.color));
            const fixed = ["fixed", "combined"].includes(g.mode);
            const n = Math.round((members(g.id).length * 86400) / g.seconds);
            const panel=el("div",null,"item");
            details.className="";
            panel.append(line(details,button("Bearbeiten",()=>edit(g,true))));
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

                button("Entfernen", async () => {
                  if (cfg.rules.some((r) => r.group === g.id))
                    return flash("Profil noch in Verwendung.", "warning");
                  if(!await confirmRemoval(main,g.name))return;
                  cfg.groups.splice(cfg.groups.indexOf(g), 1);panel.remove();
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
            return panel;
          },
          (g, q) => (g.name + " " + category(g)).toLowerCase().includes(q),
        ).root,
      );
      }
      const strategies=section("Aufzeichnungsstrategien");
      strategies.append(text("Fest · Regelmäßig im gewählten Abstand."),text("Änderung · Bei neuem Zustand."),
        text("Mindeständerung · Ab einer festgelegten Differenz."),text("Kombiniert · Bei Mindeständerung oder nach Ablauf des Intervalls."));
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
        const categoryName=data.categories?.[key]||"Sonstige";
        const matches=data.rows.filter(r=>r.device_class===key);
        const box=el("details",null,"item");
        box.append(el("summary",categoryName+" · "+name+" · "+matches.length+" Entitäten"));
        const reuse=select("Profil für "+key,[["","Neu · "+name],...opts.slice(1)],cfg.groups.find(g=>g.name===name)?.id||"");
        const strategy=select("Strategie für "+key,[...Object.entries(modes),["exclude","Ausschließen"]],mode);
        const categoryInput=input("Kategorie für "+key,categoryName);
        const period=input("Intervall",seconds,"number"), limit=input("Mindeständerung",threshold,"number");
        const chosen=new Set(matches.map(r=>r.entity));
        const sync=()=>{
          const create=!reuse.value && strategy.value!=="exclude";
          categoryInput.parentElement.hidden=!create;
          period.parentElement.hidden=!create||!["combined","fixed"].includes(strategy.value);
          limit.parentElement.hidden=!create||!["combined","threshold"].includes(strategy.value);
          reuse.disabled=strategy.value==="exclude";
          strategy.disabled=!!reuse.value&&strategy.value!=="exclude";
        };
        reuse.onchange=strategy.onchange=sync;
        box.append(text("Geräteklasse · "+key+" · "+[...new Set(matches.map(r=>r.unit||"ohne Einheit"))].join(", ")),
          line("Kategorie",categoryInput),line("Speicherprofil",reuse),line("Strategie",strategy),line("Sekunden",period),line("Mindeständerung",limit),
          searchable(matches,r=>{
            const check=input(r.entity,"","checkbox");check.checked=chosen.has(r.entity);
            check.onchange=()=>check.checked?chosen.add(r.entity):chosen.delete(r.entity);
            return line(check,r.name,r.entity);
          },(r,q)=>(r.name+r.entity).toLowerCase().includes(q)).root,
          button("In Entwurf übernehmen",()=>{
            if(!cfg.groups.some(g=>g.id===reuse.value)&&reuse.value&&reuse.value!=="@default")
              return flash("Profil nicht mehr vorhanden.","warning");
            let group=reuse.value;
            if(!chosen.size)return flash("Bitte Entitäten auswählen","warning");
            if(strategy.value==="exclude")group="";
            else if(!group){
              if(!Number.isInteger(+period.value)||+period.value<1||+period.value>86400||!(+limit.value>0))return flash("Intervall und Mindeständerung prüfen","error");
              const categoryName=categoryInput.value.trim();
              if(!categoryName||categoryName.length>255)return flash("Kategorie prüfen","warning");
              let cat=cfg.categories.find(c=>c.name.toLowerCase()===categoryName.toLowerCase());
              if(!cat){cat={...freshModel(),name:categoryName};cfg.categories.push(cat)}
              group=id();
              let unique=name;
              while(cfg.groups.some(g=>g.name.toLowerCase()===unique.toLowerCase()))unique+=" +";
              cfg.groups.push({...freshModel(),id:group,name:unique,icon:symbol,mode:strategy.value,seconds:+period.value,threshold:+limit.value,minimum:0,active:true,category:cat.id});
            }
            const action=group?"include":"exclude";
            if(chosen.size===matches.length)cfg.rules.push({field:"device_class",value:key,action,group});
            else for(const value of chosen)if(!cfg.rules.some(r=>r.field==="entity"&&r.value===value))cfg.rules.push({field:"entity",value,action,group});
            box.remove();changed();
          }));
        sync();suggestions.append(box);
      }
      if (suggestions.childElementCount === 1)
        suggestions.append(text("Keine offenen Vorschläge"));
    }
    if (page === 2) {
      const box = section("Freigaben und Ausschlüsse");
      const file=el("input");file.type="file";file.accept=".json";file.hidden=true;
      file.onchange=async()=>{
        try{
          const raw=JSON.parse(await file.files[0].text());
          if(raw.format==="timeseries-v1"&&!confirm("Profile und Filter im Entwurf ersetzen?"))return;
          await request("import",null,raw);
        }catch{flash("Ungültige JSON-Datei","error")}
      };
      const transfer=el("details",null,"card");
      transfer.append(el("summary","Erweiterte Funktionen"));
      const shortcut=(glyph,title,description,fn)=>{
        const b=button("",fn),body=el("span");
        body.append(el("b",title),el("small",description));
        b.append(icon(glyph,"#409fee"),body,"›");
        return b;
      };
      const shortcuts=el("div",null,"shortcut-grid");
      transfer.append(file,shortcuts);
      shortcuts.append(shortcut("pencil","Speicherprofile bearbeiten","Profile und Intervalle verwalten",()=>nav.querySelector('[data-page="4"]').click()),
        shortcut("tune","Weitere Filteroptionen","Geräteklassen, Labels und Bereiche",()=>type.focus()),
        shortcut("upload","Filter importieren","Gespeicherte Filter übernehmen",()=>file.click()),
        shortcut("download","Filter exportieren","Aktuelle Konfiguration sichern",()=>{
        const url=URL.createObjectURL(new Blob([JSON.stringify({format:"timeseries-v1",...cfg},null,2)],{type:"application/json"}));
        const link=el("a");link.href=url;link.download="timeseries-filter.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      }));
      for(const [key,items] of Object.entries(cfg.migration||{})){
        const entries=Array.isArray(items)?items:Object.entries(items).map(([k,v])=>k+" · "+v);
        const details=el("details");
        details.append(el("summary",({review_old_trackers:"Tracker prüfen",excluded_state_fields:"Ausgeschlossene Attribute",additional_entity_rules:"Namensmuster",reasons:"Begründungen",excluded_measurements:"Messwertbezeichnungen"})[key]+" · "+entries.length));
        details.ontoggle=()=>{if(details.open&&details.childElementCount===1)details.append(searchable(entries,text,(v,q)=>v.toLowerCase().includes(q)).root)};
        transfer.append(details);
      }
      box.append(
        text(
          "Ausschlüsse haben Vorrang. Profilwahl gibt direkt frei. Erben entfernt das direkte Profil.",
        ),
      );
      const types=Object.entries(fields).filter(([k])=>inventory[k]?.length||k==="combined");
      const sets=new Map();
      const dormant=cfg.rules.filter(r=>r.field!=="combined"&&!inventorySets(r.field).has(r.value));
      function inventorySets(key){
        if(!sets.has(key))sets.set(key,new Set(inventory[key]||[]));
        return sets.get(key);
      }
      if(dormant.length)transfer.append(text(dormant.length+" gespeicherte Filter ohne aktuelle Treffer bleiben erhalten."));
      if(!types.some(([k])=>k===field)){field=types[0][0];filter="";onlyNew=false}
      const type = select("Filtertyp", types, field);
      type.onchange = () => {
        selected={};listPosition=null;field = type.value;
        filter = "";
        query = "";
        onlyNew = false;
        render();
      };
      const controls=el("div",null,"control-panel");
      box.append(controls);
      const status = select("Filterstatus", [["","Alle Zustände"]],"");
      status.onchange = () => {
        listPosition=null;filter = status.value;
        render();
      };
      controls.append(
        line(
          caption("Filtertyp",type),
          caption("Zustand",status),
          ...(known && field!=="combined" && (onlyNew||pending[field]?.size)?[button(onlyNew ? "Alle anzeigen" : "Nur neue", () => {
            onlyNew = !onlyNew;listPosition=null;
            render();
          })]:[]),
        ),
      );
      const rules = new Map(
        cfg.rules.filter((r) => r.field === field).map((r) => [r.value, r]),
      );
      const ids = [...(inventory[field]||[])];
      const picked = (selected[field] ??= new Set());
      if(picked.size){
        const valid=new Set(ids);
        for(const v of picked)if(!valid.has(v))picked.delete(v);
      }
      async function assign(values, action, group, bulk = false) {
        if (!values.length)
          return flash("Bitte Einträge auswählen.", "warning");
        if(!action && !await confirmRemoval(main,bulk?values.length+" direkte Filter":label(field,values[0]))){
          for(const v of values)visibleRows.get(v)?.update();
          return;
        }
        const targets = new Set(values);
        if(!action)for(const v of targets)if(!rules.has(v))targets.delete(v);
        if (bulk && action === "include")
          for (const [v, r] of rules)
            if (r.action === "exclude") targets.delete(v);
        if(!targets.size)return flash("Keine passenden direkten Filter oder alle Ziele sind geschützt.","warning");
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
        for(const v of targets){
          if(action)rules.set(v,{field,value:v,action,group:action==="include"?group:""});else rules.delete(v);
        }
        if(bulk){bulkControls.sync();target.value="";choose("include")}
        if(field==="combined"){return}
        if(bulk)list.refresh(list.position());
        else for(const v of targets)visibleRows.get(v)?.update();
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
      if(field!=="entity")for (const row of rows.values()) {
        const values =
          field === "label"
            ? row.labels
            : field === "combined"
              ? data.results[row.entity].hits
                  .map((i) => data.config.rules[i])
                  .filter((r) => r?.field === "combined")
                  .map((r) => r.value)
              : [row[field]];
        for (const v of values) {
          if (!affected.has(v)) affected.set(v, []);
          affected.get(v).push(row.entity);
        }
      }
      if(field==="combined"){
        const matching=ids.filter(v=>affected.has(v));
        ids.length=0;
        for(const v of matching)ids.push(v);
      }
      const visibleRows=new Map();
      const facets={...states,...(field==="entity"?{missing:"Ohne Geräteklasse"}:{mixed:states.mixed||"Gemischt"}),
        rules:"Direkter Filter",inherited:"Geerbte Zuordnung"};
      const groups=new Map();
      const names=new Map();
      function searchText(v){
        if(!names.has(v)){
          const item=field==="entity"?rows.get(v):null;
          names.set(v,[label(field,v),v,item?.unit,data.names.device?.[item?.device],classNames[item?.device_class]].join(" ").toLowerCase());
        }
        return names.get(v);
      }
      function matches(v,key){
        if(!key)return true;
        if(key==="rules")return rules.has(v);
        if(key==="missing")return !rows.get(v)?.device_class;
        if(field!=="entity"){
          const summary=groups.get(v);
          return key==="mixed"?summary.status==="mixed":key==="inherited"?summary.inherited:
            summary.status===key||(["unselected","conflict"].includes(key)&&summary.counts.has(key));
        }
        const r=data.results[v];
        if(key==="inherited")return r?.winner!=null && data.config.rules[r.winner]?.field!==field;
        return r?.status===key;
      }
      function aggregate(){
        if(field==="entity")return;
        for(const v of ids){
          const counts=new Map();
          let inherited=false;
          for(const id of affected.get(v)||[]){
            const r=data.results[id];
            counts.set(r.status,(counts.get(r.status)||0)+1);
            if(r.winner!=null&&data.config.rules[r.winner]?.field!==field)inherited=true;
          }
          groups.set(v,{counts,inherited,status:counts.size===1?counts.keys().next().value:"mixed"});
        }
      }
      const eligible=(v,q)=>(!onlyNew||pending[field]?.has(v))&&(!q||searchText(v).includes(q));
      function options(){
        const q=query.toLowerCase().trim();
        const candidates=onlyNew||q?ids.filter(v=>eligible(v,q)):ids;
        status.replaceChildren(new Option("Alle Zustände · "+candidates.length,""));
        for(const [key,name] of Object.entries(facets)){
          let n=0;
          for(const v of candidates)if(matches(v,key))n++;
          if(n||filter===key)status.add(new Option(name+" · "+n,key));
        }
        status.value=filter;
      }
      aggregate();options();
      const match=(v,q)=>eligible(v,q)&&matches(v,filter);
      const multi=el("details",null,"bulk-panel");
      const heading=el("summary","Sammelvergabe");
      const bulkControls=selection(picked,()=>ids.filter(v=>match(v,query.toLowerCase().trim())),
        ()=>list.refresh(list.position()),n=>{
          heading.textContent=n?n+" ausgewählt":"Sammelvergabe";
          multi.open=n>0;
        });
      const target=select("Sammelprofil",opts,"");
      let action="include";
      const choices=binaryActions("Auswahl",action,value=>choose(value||"include"));
      function choose(value){
        action=value;
        choices.forEach((b,i)=>b.setAttribute("aria-pressed",String(i===Number(value==="exclude"))));
        if(action==="exclude")target.value="";
      }
      target.onchange=()=>choose("include");
      const apply=button("Auf Auswahl anwenden",()=>assign([...picked],action,target.value,true));
      apply.className="primary-action";
      const tools=line(...choices,target,apply,bulkControls.tools,
        button("Filter entfernen",()=>assign([...picked],"","",true)));
      tools.classList.add("bulk-actions");
      multi.append(heading,tools,text("Sammelfreigaben behalten bestehende Ausschlüsse bei."));
      box.append(multi);
      bulkControls.sync();
      function resultLine(key) {
        const result = data.results[key],
          winner = data.config.rules[result?.winner];
        const details = el("details"),
          head = el(
            "summary",
            describe(result) +
              (winner ? " · " + label(winner.field, winner.value) : ""),
          );
        if(result?.status!=="conflict"){
          const summary=el("strong",result?.pattern?"Ausgeschlossen · "+result.pattern:head.textContent);
          summary.style.color=result?.status==="excluded"?"var(--error-color,#c64a51)":result?.status==="included"?"var(--success-color,#168560)":"inherit";
          return summary;
        }
        details.append(head);
        for (const i of result?.hits || []) {
          const r = data.config.rules[i];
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
          const cached=visibleRows.get(v);
          if(cached?.row.isConnected){
            cached.update();
            return cached.row;
          }
          if(visibleRows.size>=40)for(const [id,obj] of visibleRows)if(!obj.row.isConnected)visibleRows.delete(id);
          const row=el("div",null,"line item filter-row"),desc=el("div"),item=field==="entity"?rows.get(v):null;
          const sourceLine=el("div",null,"source");
          const symbol={power:"flash",energy:"gauge",battery:"battery-50",humidity:"water-percent",temperature:"thermometer",signal_strength:"wifi"};
          desc.append(el("b",item?v:field==="combined"?label(field,v):title(field,v)));
          if(item){
            const value=host.hass?.states?.[v]?.state;
            const device=data.names.device?.[item.device]||item.device||"Ohne Gerät";
            desc.append(text([device,classNames[item.device_class]||item.device_class||"Ohne Geräteklasse",item.unit||"Ohne Einheit"].join(" · ")),sourceLine);
            desc.title=item.name||v;
            if(value!=null)desc.firstChild.append(el("small","  ·  "+value+" "+(item.unit||"")));
          }else{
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
          const group=select("Profil "+v,[],"");
          group.className="profile";
          group.onchange=()=>{
            const r=data.results[v],rule=rules.get(v);
            let target=group.value;
            if(target==="custom"){
              const seconds=Number(prompt("Intervall in Sekunden (1–86400)",r?.seconds||cfg.interval));
              if(!Number.isInteger(seconds)||seconds<1||seconds>86400){group.value=rule?.group||"";return}
              let profile=cfg.groups.find(g=>g.mode==="fixed"&&g.seconds===seconds&&g.active);
              if(!profile){
                let cat=cfg.categories.find(c=>c.name==="Individuell");
                if(!cat){cat={...freshModel(),name:"Individuell"};cfg.categories.push(cat)}
                profile={...freshModel(),name:seconds+" s",category:cat.id,seconds,mode:"fixed",active:true,threshold:1,minimum:0};
                while(cfg.groups.some(g=>g.name===profile.name))profile.name+=" +";
                cfg.groups.push(profile);opts.push([profile.id,profile.name+" · "+seconds+" s"]);
              }
              target=profile.id;
            }
            assign([v],target?"include":"",target);
          };
          const check=bulkControls.check(v);
          const buttons=binaryActions(v,null,()=>{});
          const update=()=>{
            const r=item?data.results[v]:null,direct=rules.get(v),winner=data.config.rules[r?.winner];
            const effective=item?r?.status:groups.get(v)?.status;
            const action=effective==="excluded"?"exclude":effective==="included"?"include":null;
            check.checked=picked.has(v);
            buttons.forEach((b,i)=>{
              const key=i?"exclude":"include";
              b.setAttribute("aria-pressed",String(action===key));
              b.onclick=()=>assign([v],direct?.action===key?"":key,direct?.group||"");
            });
            const inherited=r?.group||r?.seconds;
            const name=groupName(r?.group||"@default")+(r?.seconds?" · "+r.seconds+" s":"");
            group.replaceChildren(new Option(direct?.group?"Zuweisung entfernen":inherited?(winner?.field!=="entity"?"Geerbt · ":"")+name:"Profil wählen",""),
              ...opts.slice(1).map(([id,title])=>new Option(title,id)),new Option("Individuelles Intervall …","custom"));
            group.value=direct?.group||"";
            sourceLine.className="source";
            sourceLine.replaceChildren();
            if(!item){
              const details=desc.querySelector("details");
              const summary=groups.get(v);
              details.querySelector("summary").textContent=(summary.status==="mixed"?"Gemischt · ":"")+
                [...summary.counts].map(([key,n])=>n+" "+states[key]).join(" · ")+
                (direct?" · Direkt: "+(direct.action==="include"?"Freigabe":"Ausschluss"):"");
              if(details.open&&details.childElementCount>1){details.lastElementChild.remove();details.ontoggle()}
              return;
            }
            const origin=winner&&winner.field!=="entity"?label(winner.field,winner.value):"";
            const warning=r?.pattern||r?.status==="excluded"&&origin;
            if(r?.status==="conflict")sourceLine.append(resultLine(v));
            else if(warning){sourceLine.classList.add("blocked");sourceLine.textContent="Gesperrt durch "+warning}
            else {
              const amount=r?.seconds?number.format(timed(r))+" / Tag"+(byId(r.group)?.mode==="combined"?" (Zeitanteil)":""):r?.status==="included"?"Ereignisabhängig":"";
              sourceLine.textContent=[origin,["paused","provisional"].includes(r?.status)?states[r.status]:"",amount].filter(Boolean).join(" · ");
            }
          };
          row.append(check,icon(symbol[item?.device_class]||"layers"),desc,...buttons,group);
          visibleRows.set(v,{row,update});
          update();
          return row;
        },
        match,
        "Name, ID oder Einheit suchen",
      );
      list.search.value = query;
      let frame;
      list.search.addEventListener("input",()=>{
        query=list.search.value;
        cancelAnimationFrame(frame);
        frame=requestAnimationFrame(options);
      });
      if(query||filter||onlyNew||listPosition)list.refresh(listPosition?.()||0);
      listPosition=list.position;
      controls.firstChild.append(caption("Suche",list.search));
      box.append(list.root);
      content.append(transfer);
      refreshFilters=()=>{
        if(field==="combined"){render();return}
        aggregate();options();
        list.refresh(list.position());
      };
    }
    if (page === 3) {
      const priority = section("Priorität der Profilzuordnung");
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
