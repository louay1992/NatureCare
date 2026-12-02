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

/** For every order that has a match, the ids of its matches: a parcel at the company (stage handed_to_carrier, in_transit,
 *  arrived, delivery_failed or return_started, status in_delivery) pairs with an order awaiting hand-over (status assigned),
 *  with the same items multiset, shipping company, province and captain. Orders without a match are absent. */
export function findReassignMatches(orders: Order[]): Record<string, string[]> {
  const sources = orders.filter(atCompany), targets = orders.filter(waiting);
  const out: Record<string, string[]> = {};
  const add = (id: string, other: string) => { (out[id] ||= []).push(other); };
  for (const s of sources) {
    const key = itemsKey(s);
    if (!key || !s.shipping_company_id) continue;
    for (const t of targets) {
      if (t.id === s.id || t.captain_id !== s.captain_id || t.shipping_company_id !== s.shipping_company_id) continue;
      if ((t.province_id ?? null) !== (s.province_id ?? null) || itemsKey(t) !== key) continue;
      add(s.id, t.id);
      add(t.id, s.id);
    }
  }
  return out;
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

/** True when every word of `query` is in the customer's name or phone, the order number, the waybill or the company's name
 *  (Arabic and Persian digits count as Latin; case ignored). An empty query matches everything. */
export function shippingSearchMatches(o: Pick<Order, "customer_name" | "customer_phone" | "order_no" | "waybill_no">, query: string, company?: string | null): boolean {
  const latin = (v: string) => v.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776)).toLowerCase();
  const words = latin(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = latin([o.customer_name, o.customer_phone, "#" + o.order_no, o.waybill_no, company].filter(Boolean).join(" ")) + " " + latin(o.customer_phone || "").replace(/\D/g, "");
  return words.every((w) => hay.includes(w));
}
