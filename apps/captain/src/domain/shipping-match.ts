// Client-side hint for «استبدال المستلم»: which shipping orders could swap a parcel nobody collected with a new confirmed
// order. It mirrors the server's candidate rule (shipping_reassign_candidates) but is only a hint for a chip on the card;
// the server stays the judge (the reassign sheet asks it for the real rows).
import type { Order } from "./types";
import { atCompanyStages } from "./shipping.ts";

/** The items of an order as one comparable key: the same products and quantities, whatever the row order or splits.
 *  Null when a row has no product id or a non-positive quantity (it cannot be compared safely). */
export function itemsKey(o: Pick<Order, "order_items">): string | null {
  const totals = new Map<string, number>();
  for (const it of o.order_items || []) {
    if (!it.product_id || !(it.qty > 0)) return null;
    totals.set(it.product_id, (totals.get(it.product_id) || 0) + it.qty);
  }
  if (!totals.size) return null;
  return [...totals].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([id, q]) => id + ":" + q).join("|");
}

const atCompany = (o: Order) => o.fulfillment_type === "shipping" && o.status === "in_delivery" && !!o.shipping_stage && atCompanyStages.includes(o.shipping_stage);
const waiting = (o: Order) => o.fulfillment_type === "shipping" && o.status === "assigned" && o.shipping_stage === "awaiting_handoff";

const pairKey = (o: Order) => { const items = o.shipping_company_id ? itemsKey(o) : null; return items && JSON.stringify([o.shipping_company_id, o.captain_id, o.province_id ?? null, items]); };
/** The orders one parcel could change places with: those that wait for one, or the parcels at the company that nobody took. */
export function matchesOf(o: Order, orders: Order[]): Order[] {
  const other = atCompany(o) ? waiting : waiting(o) ? atCompany : null, key = other && pairKey(o);
  return other && key ? orders.filter((x) => x.id !== o.id && other(x) && pairKey(x) === key).sort((a, b) => a.order_no - b.order_no) : [];
}

/** Identify cards with a possible replacement without building every possible pair. */
export function findReassignableOrders(orders: Order[]): ReadonlySet<string> {
  const groups = new Map<string, { parcels: Set<string>; waiting: Set<string> }>();
  for (const order of orders) {
    const atCarrier = atCompany(order);
    if (!order.shipping_company_id || (!atCarrier && !waiting(order))) continue;
    const items = itemsKey(order);
    if (!items) continue;
    const key = JSON.stringify([order.shipping_company_id, order.captain_id, order.province_id ?? null, items]);
    let group = groups.get(key);
    if (!group) {
      group = { parcels: new Set(), waiting: new Set() };
      groups.set(key, group);
    }
    (atCarrier ? group.parcels : group.waiting).add(order.id);
  }
  const result = new Set<string>();
  for (const { parcels, waiting } of groups.values()) {
    if (!parcels.size || !waiting.size) continue;
    for (const id of parcels) if (waiting.size > 1 || !waiting.has(id)) result.add(id);
    for (const id of waiting) if (parcels.size > 1 || !parcels.has(id)) result.add(id);
  }
  return result;
}

// ---- «ذكّر الزبائن»: which cards were reminded today (kept in the captain's preferences as "YYYY-MM-DD:id,id") ----

/** The ids reminded on `day`; a record of another day is empty (the mark expires by itself at midnight). */
export function remindedToday(raw: string | null | undefined, day: string): Set<string> {
  const i = (raw || "").indexOf(":");
  if (i < 0 || raw!.slice(0, i) !== day) return new Set();
  return new Set(raw!.slice(i + 1).split(",").filter(Boolean));
}
/** The record after reminding `id` today (older days are dropped; at most 300 ids). */
export function markReminded(raw: string | null | undefined, day: string, id: string): string {
  const ids = [...remindedToday(raw, day)].filter((x) => x !== id);
  return day + ":" + [...ids, id].slice(-300).join(",");
}
/** Keeps only a well-formed record in the preferences. */
export const normalizeReminded = (raw: unknown): string =>
  typeof raw === "string" && /^\d{4}-\d{2}-\d{2}:[\w-]{1,60}(,[\w-]{1,60}){0,299}$/.test(raw) ? raw : "";

// ---- search inside «طلبات الشحن» ----

/** One search over a shipping order: name, phone, number, waybill, company and place. Digits in any script, and the letters people write in
 *  more than one way (ا and أ, ه and ة, ي and ى) are the same. Every word he typed must be in it. */
export function shippingSearchMatches(o: Pick<Order, "customer_name" | "customer_phone" | "order_no" | "waybill_no">, query: string, company?: string | null, place?: string | null): boolean {
  const plain = (v: string) => v.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776)).toLowerCase()
    .replace(/[\u0640\u064B-\u065F\u0670]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = plain([o.customer_name, o.customer_phone, "#" + o.order_no, o.waybill_no, company, place].filter(Boolean).join(" ")) + " " + plain(o.customer_phone || "").replace(/\D/g, "");
  return words.every((w) => hay.includes(w));
}
