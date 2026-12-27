import {isoDay} from "./when.ts";
type Event="join"|"help"|"family"|"tripAgreed"|"answered"|"familyDone";
interface Day {day:string;used:number;limit:number;join:number;help:number;family:number;tripAgreed:number;answered:number;familyDone:number;costPaise?:number}
type Ledger={used:number;quota:number;day:string;usage?:Day[]};
function row(d:Ledger,day=d.day):Day {
  const rows=d.usage??=[];
  let entry=rows.find(r=>r.day===day);
  if(!entry){
    entry={day,used:day===d.day?d.used:0,limit:d.quota,join:0,help:0,family:0,tripAgreed:0,answered:0,familyDone:0};
    rows.push(entry);
  }
  if(day===d.day) {entry.used=d.used;entry.limit=d.quota;}
  return entry;
}
export function rollLedger(d:Ledger,now:number){
  if (d.used || d.usage?.some(r=>r.day===d.day)) row(d);
  if (d.usage) d.usage=d.usage.filter(r=>r.day>=isoDay(now-29*86400_000));
}
export function countSponsored(d:Ledger,event:Event){
  row(d)[event]++;
}
/** Enter one final, reviewed allocation per closed day. No rates are assumed.
 * No individual requests or customer identifiers are needed for reporting. */
export function recordAllocation(d:Ledger,day:string,amount:string) {
  if(!/^\d{4}-\d\d-\d\d$/.test(day) || day>=d.day || !/^\d{1,9}$/.test(amount))return false;
  const r=d.usage?.find(entry=>entry.day===day);
  if(!r || !r.used || r.costPaise!==undefined)return false;
  r.costPaise=Number(amount);
  return true;
}
export function sponsorReport(d:Ledger){
  row(d);
  const days=[...d.usage!].sort((a,b)=>b.day.localeCompare(a.day)).map(e=>({...e}));
  const total=(rows:Day[],field:keyof Omit<Day,"day">)=>rows.reduce((n,e)=>n+(e[field]??0),0);
  const costed=days.filter(e=>e.costPaise!==undefined);
  const billed=total(costed,"used"),costPaise=total(costed,"costPaise");
  return {days,requests:total(days,"used"),billed,costPaise:billed?costPaise:null,
    averagePaise:billed?Math.round(costPaise/billed):null,remaining:Math.max(0,d.quota-d.used)};
}
