import {escape as e} from "./ui.mjs";

const names={info:"Info",debug:"Debug",warning:"Warnung",error:"Fehler",critical:"Kritisch",fatal:"Fatal"};
export const logStyles=`<style>
details.log-row{container-type:inline-size;display:block;padding:0;min-width:0;border-bottom:1px solid var(--divider-color,#8884);overflow-wrap:anywhere}
details.log-row>summary{display:grid;grid-template-columns:5em 6em minmax(0,30%) minmax(0,1fr) 1em;align-items:center;gap:10px;padding:8px 6px;cursor:pointer;font-size:14px;line-height:20px;list-style:none}
.log-row>summary::-webkit-details-marker{display:none}
.log-row>summary::after{content:"›";font-size:20px;justify-self:center}
.log-row[open]>summary::after{transform:rotate(90deg)}
.log-row>summary:hover,.log-row[open]>summary{background:var(--secondary-background-color,#8881)}
.log-row>summary>*{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.log-row time{font-variant-numeric:tabular-nums;color:var(--secondary-text-color,inherit)}
.log-row b{background:color-mix(in srgb,currentColor 12%,transparent);border-radius:6px;text-align:center;font-size:12px;padding:1px 3px}
.log-row> :not(summary){margin:8px 12px}
@container(max-width:560px){
details.log-row>summary{grid-template-columns:5em 5.5em minmax(0,1fr) 1em;gap:5px}
.log-row>summary span{grid-row:2;grid-column:1/5;white-space:normal}
.log-row>summary::after{grid-column:4;grid-row:1}}
</style>`;

export function logSummary(t,level,where,message,resolved=false){
  const key=level.toLowerCase();
  const color=resolved?"success":key==="warning"?"warning":["error","fatal","critical"].includes(key)?"error":"primary";
  const label=resolved?"Behoben":names[key]||level;
  return `<time>${new Date(t*1000).toLocaleTimeString("de-AT",{hour:"2-digit",minute:"2-digit",second:"2-digit"})}</time><b style="color:var(--${color}-color,inherit)">${e(label)}</b><strong>${e(where)}</strong><span>${e(message)}</span>`;
}

export function localSummary([t,,level,,,message,rule]){
  const parts=message.split(" · ");
  const decision=["Blockiert","Soll"].includes(parts[1]?.split(" ")[0]);
  const where=decision?"Freigabeprüfung "+parts.shift():rule?"Laderegel "+rule:"Energy Manager";
  let action=parts[0];
  if(action==="Blockiert")action="Ladestart blockiert";
  else if(action.startsWith("Soll "))action="Startbedingungen geprüft";
  else if(/^L[123]$/.test(action))action+=" · Ladestrom weicht ab";
  else if(parts[1]&&!/^(Ist|Soll|sensor\.|number\.|select\.|binary_sensor\.)/.test(parts[1]))action+=" · "+parts[1];
  return logSummary(t,level,where,action.replace(/ \([^()]+\)$/,""));
}
