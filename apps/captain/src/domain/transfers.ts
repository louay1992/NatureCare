import { countAr, PIECES } from "./arabic.ts";
import { digits } from "./inventory.ts";

type TransferStatus = "in_transit" | "partial" | "completed";
const maxQuantity = 2147483647;
export const receiptFields = [
  ["received","سليم"],["damaged","تالف"],["missing","ناقص"],["excess","زائد"],
] as const;
type ReceiptField = typeof receiptFields[number][0];
type Transfer = {
  id: string; transfer_no: number; source_name: string; destination_name: string; captain_name: string;
  status: TransferStatus; shipping_reference: string;
};
export type TransferRow = Transfer & { remaining: number; differences: number };
export type TransferItem = Record<ReceiptField, number> & {
  product_id: string; name: string; shipped: number; remaining: number; returned: number; written_off: number;
};
export type TransferDetails = Transfer & {
  revision: number; note: string; dispatched_by: string; dispatched_at: string; items: TransferItem[];
  events: { revision: number; action: string; actor: string; date: string; payload: {note?: string} }[];
};
export type ReceiptDraft = Record<string, Partial<Record<ReceiptField,string>>>;

export function receiptPayload(items: TransferItem[], draft: ReceiptDraft, value: string) {
  const note = value.trim();
  const lines = items.filter(i=>i.shipped>0).map(item=>{
    const counts = {received:0,damaged:0,missing:0,excess:0};
    for(const [field] of receiptFields){
      const text=digits((draft[item.product_id]?.[field]||"").trim());
      const qty=Number(text);
      if((text&&!/^\d+$/.test(text))||!Number.isSafeInteger(qty)||qty>maxQuantity)
        throw Error("أدخل كمية صحيحة للمنتج " + item.name);
      counts[field]=qty;
    }
    const counted=counts.received+counts.missing+counts.damaged;
    if(counted>item.remaining)throw Error("الكميات تتجاوز المتبقي للمنتج " + item.name);
    if((counts.damaged||counts.missing||counts.excess)&&!note)throw Error("أدخل سبب فرق الاستلام.");
    return {product_id:item.product_id,...counts};
  }).filter(i=>receiptFields.some(([field])=>i[field]>0));
  if(!lines.length)throw Error("أدخل كمية واحدة على الأقل.");
  return {items:lines,note};
}

// ───────── Counting what arrived. He says only what differs (damaged, missing, not here yet, above the paper); the rest arrived sound. ─────────
export type ReceiptChange = "damaged" | "missing" | "later" | "excess";
type Row = ReceiptDraft[string] | undefined;
type Counted = Pick<TransferItem, "remaining">;
export function lineOf(item: Counted, row: Row) {
  const n = (key: ReceiptField) => Number(digits(row?.[key] ?? "")) || 0;
  const good = n("received"), damaged = n("damaged"), missing = n("missing"), excess = n("excess");
  return { good, damaged, missing, excess, later: Math.max(0, item.remaining - good - damaged - missing), done: !!(good || damaged || missing || excess), differs: !!(damaged || missing || excess) };
}
/** The four differences as the row the server's receipt is made of. */
export function fromChanges(item: Counted, change: Record<ReceiptChange, number>): ReceiptDraft[string] {
  const row: Record<ReceiptField, number> = { received: Math.max(0, item.remaining - change.damaged - change.missing - change.later), damaged: change.damaged, missing: change.missing, excess: change.excess };
  return Object.fromEntries(Object.entries(row).filter(([, n]) => n > 0).map(([key, n]) => [key, String(n)]));
}
/** One of the four becomes `to`: never more than what the others leave of what was sent; pieces above it have no such end. */
export function shiftReceipt(item: Counted, row: Row, key: ReceiptChange, to: number) {
  const line = lineOf(item, row), change = { damaged: line.damaged, missing: line.missing, later: line.done ? line.later : 0, excess: line.excess };
  const others = change.damaged + change.missing + change.later - (key === "excess" ? 0 : change[key]);
  change[key] = Math.max(0, Math.min(to, key === "excess" ? maxQuantity : item.remaining - others));
  return fromChanges(item, change);
}
export function receiptSums(items: TransferItem[], draft: ReceiptDraft) {
  const sums = { good: 0, damaged: 0, missing: 0, excess: 0, left: 0, sent: 0, matched: 0, of: 0 };
  for (const item of items) {
    const line = lineOf(item, draft[item.product_id]);
    sums.good += line.good; sums.damaged += line.damaged; sums.missing += line.missing; sums.excess += line.excess;
    sums.left += line.later; sums.sent += item.remaining;
    if (item.remaining > 0) { sums.of++; if (line.done) sums.matched++; }
  }
  return sums;
}
/** What he has not counted line by line, taken as whole in one press; `ids` lets the review say that he did so. */
export function matchRest(items: TransferItem[], draft: ReceiptDraft): { draft: ReceiptDraft; ids: string[] } {
  const rest = items.filter((x) => x.remaining > 0 && !lineOf(x, draft[x.product_id]).done);
  return { draft: { ...draft, ...Object.fromEntries(rest.map((x) => [x.product_id, { received: String(x.remaining) }])) }, ids: rest.map((x) => x.product_id) };
}
export function transferSays(t: Pick<TransferRow, "status" | "remaining" | "differences">) {
  const settles = t.differences > 0 ? `${countAr(t.differences, PIECES)} عند الإدارة للتسوية` : "";
  if (t.remaining > 0) {
    const n = countAr(t.remaining, PIECES);
    return t.status === "in_transit" ? `على الطريق إليك، ${n}` : [`بقيت منها ${n}`, settles && `و${settles}`].filter(Boolean).join("، ");
  }
  return settles || "استلمتها كاملة";
}

/** What he received and what the management settled, newest first. */
export const transferStory = <E extends Pick<TransferDetails["events"][number], "revision" | "action">>(events: readonly E[]) =>
  events.filter((x) => x.action === "receive" || x.action === "settle").sort((a, b) => b.revision - a.revision);
