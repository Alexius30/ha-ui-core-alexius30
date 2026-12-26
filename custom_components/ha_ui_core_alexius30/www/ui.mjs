/** Shared UI primitives. Keep markup and semantic colors independent of data sources. */
export const escape = value => String(value ?? "").replace(/[&<>"']/g, char =>
  ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"})[char]);
export {icon,navigation,heading,section,metric} from "./dashboard-v1.mjs";
export function formatPrice(value) {
  return value == null || !Number.isFinite(Number(value)) ? "–" :
    Number(value).toLocaleString("de-AT", {minimumFractionDigits:4, maximumFractionDigits:4});
}
export function dateTime(value, timeZone, options = {}) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString("de-AT", {
    timeZone, day:"2-digit", month:"2-digit", hour:"2-digit", minute:"2-digit", ...options
  }) : "–";
}

export function editorSection(title,body,hint=""){
  return '<section class="editor-section"><h4>'+escape(title)+'</h4>'+body+
    (hint?'<small>'+escape(hint)+'</small>':"")+'</section>';
}
export function choiceList(options){
  return options.map(([key,label],i)=>`<label class="rule-toggle"><input type="radio" name="decision" value="${escape(key)}" ${i?"":"checked"}>${escape(label)}</label>`).join("");
}
