import { readFile } from "node:fs/promises";
import { isoDay } from "./when.ts";

// Human observations only. No caller identifier, free text or synthetic attempt
// can be imported. Each new release replaces the complete reviewed cohort.
const fields = {
  channel:["Handset","Live web"],
  language:["Telugu","Hindi","English","Tamil","Kannada","Malayalam","Marathi","Bengali","Punjabi","Gujarati","Odia","Mixed"],
  task:["Market comparison","Price alert","Train lookup","Weather","Reminder","Document","Other task"],
  result:["Independent","With help","Unanswered","Incorrect","Disconnected"],
  ring:["Not requested","Scheduled only","Rang, no answer","Answered","Acknowledged","Failed"],
  checked:["Not checked","Matches","Conflict","Not applicable"]
};
const invalid=():never=>{throw Error("Invalid field cohort");};
export function observed(input:unknown) {
  if (!Array.isArray(input) || input.length>10000) return invalid();
  const waits:number[]=[];
  let independent=0, helped=0, requested=0, answered=0, acknowledged=0, conflicts=0, matched=0;
  for (const row of input) {
    if (!row || typeof row!=="object" || Object.keys(row).length!==8 || row.publicConsent!==true ||
        !Object.entries(fields).every(([key,allowed])=>allowed.includes(row[key])) ||
        typeof row.seconds!=="string" || (row.seconds!=="" && (!/^(0|[1-9]\d{0,4})(\.\d)?$/.test(row.seconds) || Number(row.seconds)>86400))) return invalid();
    const success=row.result==="Independent" || row.result==="With help";
    if (row.checked==="Conflict" && success) return invalid();
    if (row.result==="Independent") independent++;
    if (row.result==="With help") helped++;
    if (row.ring!=="Not requested") requested++;
    if (row.ring==="Answered" || row.ring==="Acknowledged") answered++;
    if (row.ring==="Acknowledged") acknowledged++;
    if (row.checked==="Conflict") conflicts++;
    if (row.checked==="Matches") matched++;
    if (row.seconds!=="" && (success || row.result==="Incorrect")) waits.push(Number(row.seconds));
  }
  // Do not release tiny cohorts or any potentially identifying breakdowns.
  if (input.length<5) return {published:false as const};
  waits.sort((a,b)=>a-b);
  const n=waits.length;
  const median=n<5 ? null : Math.round(5*(waits[Math.floor((n-1)/2)]!+waits[Math.floor(n/2)]!))/10;
  return {published:true as const, attempts:input.length,independent,helped,requested,answered,acknowledged,
    conflicts,matched,timed:n,median};
}

export async function fieldOutcomes(file=new URL("../data/field-cohort.json",import.meta.url)) {
  try {
    const text=await readFile(file,"utf8");
    if (text.length>3_000_000) return invalid();
    const data=JSON.parse(text);
    if (!data || typeof data.reviewed!=="string" || !/^20\d\d-\d\d-\d\d$/.test(data.reviewed) ||
        !Number.isFinite(Date.parse(data.reviewed)) || new Date(data.reviewed).toISOString().slice(0,10)!==data.reviewed ||
        data.reviewed>isoDay()) return invalid();
    const summary=observed(data.rows);
    return summary.published?{...summary,reviewed:data.reviewed}:summary;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code==="ENOENT") return {published:false as const};
    throw Error("Field results unavailable");
  }
}
