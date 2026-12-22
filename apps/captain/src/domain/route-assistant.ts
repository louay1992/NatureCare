// Local recommendations only. An area is a captain's choice, never inferred from GPS.
// Do not persist a suggestion to areaOrder, reorder an in-use list on incoming replies,
// or consider an invitation to call permission to start / complete a delivery.
import { ascii, awaitingPayment, orderActionAllowed } from "./model.ts";
import type { Order } from "./types.ts";
import type { ReplyList } from "@naturecare/ui/src/orderConfirmation";

const localPhone = (value: string) => value.replace(/^(?:00)?963(?=9)/, "0");
const clean = (s: string) => ascii(s).toLowerCase().replace(/[\u0640\u064B-\u065F\u0670]/g, "")
  .replace(/[أإآٱ]/g, "ا").trim().replace(/\s+/g, " ");

export function matchesRouteSearch(o: Order, query: string, area = "") {
  const q = clean(query);
  if (!q) return true;
  if (q.startsWith("#")) return q.length > 1 && String(o.order_no).includes(q.slice(1).trim());
  if (String(o.order_no).includes(q) || clean(o.customer_name).includes(q) || clean(area).includes(q)) return true;
  if (/^[0-9+ ().-]+$/.test(q)) {
    const phone = ascii(o.customer_phone ?? "").replace(/\D/g, "");
    const digits = q.replace(/\D/g, "");
    if (digits && (phone.includes(digits) || localPhone(phone).includes(localPhone(digits)))) return true;
  }
  return o.order_items.some(item => clean(item.products.name).includes(q));
}

type Region = { key: string; orders: Order[] };
export type RouteSignals = {
  replies?: ReplyList;
  hasBlock?: (o: Order) => boolean;
  postponed?: (o: Order) => boolean;
  dueCall?: (o: Order) => boolean;
};

export function routeBlocked(o: Order, signals: RouteSignals) {
  const r = signals.replies?.[o.id];
  return !!(awaitingPayment(o) || signals.hasBlock?.(o) || r?.review || r?.approval === "dispute" || r?.approval === "unknown");
}

function eligible(o: Order, signals: RouteSignals) {
  const r = signals.replies?.[o.id];
  return (o.status === "in_delivery" || o.status === "assigned") &&
    o.fulfillment_type !== "shipping" && o.order_source !== "captain_sale" &&
    !signals.postponed?.(o) && !routeBlocked(o, signals) &&
    !(r?.required && r.approval === "pending") &&
    orderActionAllowed(o, o.status === "assigned" ? "in_delivery" : "delivered");
}

export type Suggestion = { order: Order; why: string; area: string };

/** Walk areas as supplied by the captain. Prefer his manual order within each
 *  group, then an imminent commitment, a confirmed delivery and an active stop.
 *  Never silently move a blocked stop to the front, even after an explicit pin. */
export function suggestStop(groups: Region[], signals: RouteSignals, now: number,
  manual: ReadonlyMap<string, number>, pin = ""): Suggestion | undefined {
  for (const group of groups) {
    let pick: Suggestion | undefined;
    let rank = Infinity;
    let earliest = Infinity;
    for (const order of group.orders) {
      if (!eligible(order, signals)) continue;
      const reply = signals.replies?.[order.id];
      const confirmed = reply?.approval === "confirmed";
      const active = order.status === "in_delivery";
      const time = Date.parse(order.captain_eta || reply?.eta || "");
      const imminent = time <= now + 15 * 60_000;
      const override = manual.get(order.id);
      const pinned = pin === order.id;
      const priority = pinned ? -Infinity : override !== undefined ? override - manual.size :
        imminent ? 0 : confirmed && active ? 1 : active ? 2 : confirmed ? 3 : 4;
      const eta = imminent ? time : Infinity;
      if (priority > rank || (priority === rank && eta >= earliest)) continue;
      rank = priority;
      earliest = eta;
      pick = { order, area: group.key, why: pinned ? "مثبّت مؤقتاً" : override !== undefined ? "حسب ترتيبك" :
        imminent ? (time < now ? "تجاوز الموعد" : "اقترب الموعد") :
        confirmed ? "أكّد الزبون" : active ? "قيد التوصيل" : "حسب ترتيب المناطق" };
    }
    if (pick) return pick;
  }
}

export function departureChecks(orders: Order[], signals: RouteSignals) {
  return orders.flatMap(order => {
    const reply = signals.replies?.[order.id];
    const confirmed = reply?.approval === "confirmed" && !reply.review;
    const call = !!signals.dueCall?.(order);
    return confirmed || call ? [{ order, confirmed, call, blocked: routeBlocked(order, signals), at: reply?.decision_at }] : [];
  });
}

/** Existing IDs retain their slots as long as they remain in the current group.
 * Incoming rows join the end of their own area. A deliberate pin takes priority
 * inside that area only. Live changes always use the latest order object. */
export function routeRows(groups: Region[], previous: readonly string[], promote = "") {
  const places = new Map(previous.map((id, i) => [id, i]));
  return groups.flatMap(group => group.orders.slice().sort((a, b) => {
    const index = (id: string) => id === promote ? -1 : places.get(id) ?? places.size;
    return index(a.id) - index(b.id);
  }));
}
