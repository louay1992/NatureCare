import type { StockRow } from "./stock.ts";
export const stockOrder = {
  priority: "الأولوية",
  available: "الأقل إتاحة",
  reserved: "الأكثر حجزاً",
  name: "الاسم",
};
export type StockOrder = keyof typeof stockOrder;
export function sortStock(rows:StockRow[], sort:StockOrder) {
  if (sort === "priority") return rows;
  return [...rows].sort((a,b) =>
    (sort==="available" ? a.available-b.available : sort==="reserved" ? b.reserved-a.reserved : 0)
    || a.name.localeCompare(b.name,"ar") || a.product_id.localeCompare(b.product_id));
}

// Do not reverse just one page or compute an amount across incomplete data.
// Stop if the snapshot changed between reads or the user already left.
export async function collectPages<T>(first:{rows:T[];total:number}, id:(row:T)=>string,
  read:(offset:number)=>Promise<{rows:T[];total:number}|undefined>, current:()=>boolean, through=first.total) {
  const rows = [...first.rows];
  const changed = () => Error("تغيّر السجل أثناء القراءة. حدّث النتائج.");
  // Only an already-paged priority list may request a prefix on refresh. Totals and
  // other sorts still read the entire result, or reject it when the source changes.
  if (!Number.isSafeInteger(first.total) || first.total < 0 || !Number.isSafeInteger(through) || through < 0) throw changed();
  const goal = Math.min(through, first.total);
  while (rows.length < goal) {
    if(!current()) return [];
    const next = await read(rows.length);
    if(!next || next.total!==first.total || !next.rows.length) throw changed();
    rows.push(...next.rows);
  }
  if(rows.length>first.total || new Set(rows.map(id)).size!==rows.length) throw changed();
  return rows;
}

export type ExtraFilters={min?:string; max?:string; oldest?:boolean; side?:string};
export function finerHistory(f:ExtraFilters) {
  return !!(f.min||f.max||f.oldest||(f.side && f.side!=="all"));
}
export function localHistory<T extends {qty:number}>(rows:T[],f:ExtraFilters) {
  const match=rows.filter(r=>(!f.min || Math.abs(r.qty)>=Number(f.min)) && (!f.max || Math.abs(r.qty)<=Number(f.max))
    && (f.side==="up"?r.qty>0:f.side==="down"?r.qty<0:true));
  return f.oldest?match.reverse():match;
}
