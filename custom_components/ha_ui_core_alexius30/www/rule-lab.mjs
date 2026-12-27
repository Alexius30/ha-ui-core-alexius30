import {escape,section} from "./ui.mjs";

const statusText=test=>test.injected?"⚠ Simulierter Fehler · Schutzreaktion geprüft":test.ok?"✓ Bestanden":"⚠ Nicht bestanden";

export function protocol(report) {
  const {results,...context}=report;
  const lines=["Energy Manager · Laderegelprüfung · Simulation",JSON.stringify(context,null,2)];
  for(const test of results){
    lines.push("",test.name+" · "+statusText(test));
    test.steps.forEach((step,i)=>lines.push((i+1)+". "+step.join(" · ")));
    if(test.reason)lines.push(test.reason);
  }
  return lines.join("\n");
}

export function showReport(target,report){
  const text=protocol(report);
  const passed=report.results.filter(t=>t.ok).length;
  target.innerHTML=section("Laderegelprüfung · "+passed+" / "+report.results.length+" bestanden",
    '<p class="hint">'+escape(report.scope)+" · "+escape(report.rules[0].name)+
    ' · Virtuelle Hardwarefreigabe. Kein Nachweis der realen Gerätefunktion.</p>'+
    report.results.map(test=>'<details class="plain-details" '+(test.ok||test.injected?"":"open")+'><summary>'+
      escape(statusText(test)+" · "+test.name)+'</summary>'+
      (test.reason?'<p>'+escape(test.reason)+'</p>':"")+
      '<ol>'+test.steps.map(step=>'<li>'+escape(step.join(" · "))+'</li>').join("")+'</ol></details>').join("")+
    '<div class="rule-actions"><button type="button" class="secondary" data-lab-copy>Protokoll kopieren</button>'+
    '<button type="button" class="secondary" data-lab-download>Protokoll herunterladen</button></div>'+
    '<p class="hint" role="status" data-lab-status></p>'+
    '<textarea aria-label="Vollständiges Protokoll" readonly hidden rows="10"></textarea>');
  const status=target.querySelector("[data-lab-status]");
  target.querySelector("[data-lab-copy]").onclick=async()=>{
    try{
      await navigator.clipboard.writeText(text);
      status.textContent="Vollständiges Protokoll kopiert.";
    }catch{
      const field=target.querySelector("textarea");
      field.hidden=false;field.value=text;field.focus();field.select();
      status.textContent="Automatisches Kopieren gesperrt. Markierten Text manuell kopieren.";
    }
  };
  target.querySelector("[data-lab-download]").onclick=()=>{
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"}));
    a.download="Laderegelpruefung-"+report.anchor.replace(/[^0-9T]/g,"")+".txt";
    target.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
}
