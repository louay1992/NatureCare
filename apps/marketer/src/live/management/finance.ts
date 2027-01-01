import { damascusDay, dateKey, parseDay } from "../storefront/calendar.ts";
import type { SalesMovement, SalesQuery, SalesStatement } from "./statementData.ts";

export const sources = ["بيعي الخاص","إشراف فريقي","إدارة مباشرة","عبر النائبات"] as const;
export const kinds = { profit:"الأرباح", return:"المرتجعات", payout:"القبض والحجز", hold:"الحجز", paid:"القبض المكتمل",
  release:"فكّ الحجز", bonus:"المكافآت", deposit:"الإيداعات", deduct:"الخصومات", adjust:"التسويات" };
const titles = ["ربح بيع خاص","حصّة إشراف","حصّة إدارة مباشرة","حصّة عبر نائبة"];
export function movementTitle(r: SalesMovement) {
  if (r.kind==="profit" && r.source!=null) return titles[r.source];
  return {profit:"إضافة ربح",return:"استرداد ربح مرتجع",hold:"حجز طلب قبض",paid:"تسوية طلب القبض",release:"إلغاء طلب القبض",
    bonus:"مكافأة",deposit:"إيداع",deduct:"خصم",adjust:"تسوية"}[r.kind];
}
export const ar = (n:number)=>String(n).replace(/[0-9]/g,x=>"٠١٢٣٤٥٦٧٨٩"[Number(x)]);
export function normalize(raw:string){
  return raw.trim().replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)&15)).replace(/\s+/g," ");
}
export function interval(days:number, end=damascusDay()) {
  const from=parseDay(end)!;
  from.setUTCDate(from.getUTCDate()-days+1);
  return {from:dateKey(from),to:end};
}
export function labels(q:SalesQuery) {
  return [q.source!=null?sources[q.source]:"",q.kind?kinds[q.kind]:"",q.teamId?"الفريق المحدد":"",q.query].filter(Boolean).join(" · ");
}
export function totals(rows:SalesMovement[]) {
  const amounts=[0,0,0,0];
  const byTeam=new Map<string,{id:string;team:string;via:string|null;amount:number}>();
  rows.forEach(r=>{
    if (r.source==null || (r.kind!=="profit" && r.kind!=="return")) return;
    amounts[r.source]+=r.delta;
    if (!r.teamId || r.source===0) return;
    const item=byTeam.get(r.teamId)??{id:r.teamId,team:r.team||"فريق سابق",via:r.route,amount:0};
    item.amount+=r.delta;
    byTeam.set(r.teamId,item);
  });
  return {amounts, teams:[...byTeam.values()].sort((a,b)=>b.amount-a.amount||a.team.localeCompare(b.team,"ar"))};
}
type Reader=(params:SalesQuery,signal?:AbortSignal)=>Promise<SalesStatement>;
export function checkedRows(first:SalesStatement, current:SalesMovement[], next:SalesStatement) {
  if(next.asOf!==first.asOf||next.count!==first.count || next.delta!==first.delta ||
    !next.rows.length || current.length+next.rows.length>first.count)
    throw Error("تغيّر الكشف. أعيدي التحديث.");
  const seen=new Set(current.map(x=>x.uid));
  for(const r of next.rows){
    if(seen.has(r.uid))throw Error("وردت حركة متكرّرة. أعيدي التحديث.");
    seen.add(r.uid);
  }
  return [...current,...next.rows];
}
export async function completeStatement(read:Reader, q:SalesQuery, signal:AbortSignal, report?:(n:number)=>void){
  const filter={...q,asc:true,limit:200,before:null,asOf:q.asOf??null};
  const first=await read(filter, signal);
  let page=first,rows=page.rows;
  const cursors=new Set<string>();
  while(page.next){
    signal.throwIfAborted();
    report?.(Math.floor(95*rows.length/Math.max(1,first.count)));
    if(cursors.has(page.next))throw Error("توقفت متابعة الكشف.");
    cursors.add(page.next);
    page=await read({...filter,asOf:first.asOf,before:page.next},signal);
    rows=checkedRows(first,rows,page);
  }
  signal.throwIfAborted();
  if(rows.length!==first.count||new Set(rows.map(r=>r.uid)).size!==rows.length||
    rows.some((r,i)=>Math.abs(r.before+r.delta-r.after)>.001 || i>0&&Date.parse(rows[i-1].at)>Date.parse(r.at))||
    Math.abs(rows.reduce((n,r)=>n+r.delta,0)-first.delta)>.001) throw Error("لم تتطابق الحركات مع الملخّص.");
  return {...first,rows,next:null};
}
