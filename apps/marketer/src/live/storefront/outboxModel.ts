// Orders created without a connection (owner batch, 2 December 2026; development plan §5.4). An order the marketer
// confirms offline is kept on the phone with its request id and sent when the server is reachable again. The id never
// changes between attempts, so a send whose answer was lost is answered by the server with the same order
// (commerce_submit_order is idempotent per request id). Pure logic only; the hook lives in ../outbox.ts.
import type { Catalog, Customer, Item, Quote } from "../model";
import type { Meaning } from "./meaning";
import type { OptionsPacket } from "./checkoutOptions";
import { productIndex } from "./options.ts";
import { linePreview } from "./freeOffers.ts";
import { orderMargin, type Priced } from "./reconfirm.ts";

export type OutboxState = "queued" | "sending" | "sent" | "failed" | "review";
export type OutboxPacket = {
  p_request: string;
  /** Empty until the server priced the order; once set it is kept for every resend of the same id. */
  p_revision: string;
  p_province: string;
  p_area: string;
  p_customer: Customer;
  p_items: Item[];
  /** Door delivery and payment on delivery (a prepaid order is never queued); priced again by the v2 quote. */
  p_options?: OptionsPacket;
};
export type OutboxTotals = { items_total: number; delivery_fee: number | null; total: number | null; profit: number };
export type OutboxEntry = {
  id: string;
  packet: OutboxPacket;
  expected: OutboxTotals;
  lines: { name: string; qty: number }[];
  place: string;
  state: OutboxState;
  attempts: number;
  createdAt: number;
  updatedAt: number;
  /** A submit with a fixed revision left the phone at least once: the order may already exist on the server. */
  reached?: boolean;
  error?: string;
  review?: { revision: string; items_total: number; delivery_fee: number; total: number; reason: string; priced?: Priced };
  /** The price she confirmed, line by line, so a new one is shown beside it (absent on entries kept by older builds). */
  priced?: Priced;
  orderId?: string;
  sentAt?: number;
};

// A line's `offer` is only set on a predicted free line (role «free», phase 5), so the review shows it as the quote would.
export type OfflineEstimate = OutboxTotals & { lines: { name: string; qty: number; unit_price: number; offer?: unknown }[]; missing: string[]; place: string;
  /** The same estimate as a quote reads, with each line's product and her profit. */
  priced?: Priced };

const cents = (n: number) => Math.round(n * 100) / 100;

/** What the order would cost from the catalogue saved on the phone (prices may have changed since). */
export function offlineEstimate(catalog: Catalog, cart: Item[], province: string, area: string, doorFee: number | null = 0): OfflineEstimate {
  const byId = productIndex(catalog);
  const missing: string[] = [];
  const lines: OfflineEstimate["lines"] = [];
  let itemsTotal = 0;
  let profit = 0;
  const free: OfflineEstimate["lines"] = [];
  const items: Priced["items"] = [], gifts: Priced["items"] = [];
  for (const item of cart) {
    const product = byId.get(item.product_id);
    if (!product) { missing.push(item.product_id); continue; }
    // A free-piece offer (phase 5): a bundle's paid pieces and a removed offer at the regular price with her profit, and
    // the free pieces after the lines, as the server will add them.
    const priced = linePreview(product, item.qty, String(item.profit), item.offer === false);
    const unit = priced.line ? priced.unit : cents(Number(product.price) + Number(item.profit));
    const each = priced.line ? priced.profit : Number(item.profit);
    lines.push({ name: product.name, qty: item.qty, unit_price: unit });
    items.push({ product_id: product.id, name: product.name, qty: item.qty, unit_price: unit, profit: each });
    itemsTotal += unit * item.qty;
    profit += each * item.qty;
    const extra = priced.free?.line;
    if (extra && priced.free) {
      const o = priced.free.offer;
      free.push({ name: extra.name, qty: extra.qty, unit_price: 0, offer: { id: o.id, kind: o.kind, role: "free", title: o.title, buy_qty: o.buy_qty, get_qty: o.get_qty,
        gift_product_id: o.gift_product_id, gift_name: o.gift_name, ends_at: o.ends_at, for_product: product.id } });
      gifts.push({ product_id: extra.product_id, name: extra.name, qty: extra.qty, unit_price: 0, profit: 0, offer: { role: "free" } });
    }
  }
  lines.push(...free);
  const place = catalog.areas.find((a) => a.id === area);
  // The door fee comes from the options read when the checkout opened; unknown (null) leaves the fee to the server.
  const fee = place?.delivery_fee == null || doorFee == null ? null : Number(place.delivery_fee) + Number(doorFee);
  const provinceName = catalog.provinces.find((p) => p.id === province)?.name;
  return {
    items_total: cents(itemsTotal), delivery_fee: fee, total: fee == null ? null : cents(itemsTotal + fee), profit: cents(profit),
    lines, missing, place: [provinceName, place?.name].filter(Boolean).join(" · "),
    priced: { items: [...items, ...gifts], items_total: cents(itemsTotal), delivery_fee: fee, total: fee == null ? null : cents(itemsTotal + fee) },
  };
}

/** Why a fresh server quote needs her decision before sending, or null when it matches what she confirmed: the products,
 *  the delivery, then the whole total (a collection fee, an order offer) and her own profit. */
export function quoteChange(expected: OutboxTotals, quote: Pick<Quote, "items_total" | "delivery_fee" | "total"> & Partial<Quote>): string | null {
  const same = (a: number | null, b: number) => a != null && Math.abs(a - Number(b)) < 0.005;
  const items = same(expected.items_total, quote.items_total);
  const fee = expected.delivery_fee == null || same(expected.delivery_fee, quote.delivery_fee);
  if (!items && !fee) return "تغيّر سعر المنتجات وأجرة التوصيل منذ حفظ الطلب.";
  if (!items) return "تغيّر سعر المنتجات منذ حفظ الطلب.";
  if (!fee) return "تغيّرت أجرة التوصيل منذ حفظ الطلب.";
  if (expected.total != null && !same(expected.total, quote.total)) return "تغيّر إجمالي الطلب منذ حفظه.";
  const profit = quote.items ? orderMargin(quote as Priced) : null;
  return profit == null || same(expected.profit, profit) ? null : "تغيّر ربحك من الطلب منذ حفظه.";
}

/** «إعادة المحاولة» on a kept order. The server refused a failed one before creating anything, so it asks for today's
 *  price again under the same id; one still waiting for an answer goes out as the same packet, or it could be ordered twice. */
export function retried(entry: OutboxEntry): OutboxEntry {
  const next = { ...entry, state: "queued" as const, error: undefined };
  return entry.state === "failed" ? { ...next, attempts: 0, reached: false, packet: { ...entry.packet, p_revision: "" } } : next;
}

/** A refusal that means the price moved, not that the order is wrong: price it again and ask her. */
export const priceMoved = (message: string) => /تغيّر السعر|أجرة التوصيل؛ راجع/.test(message);

export function newEntry(packet: OutboxPacket, estimate: OfflineEstimate, now: number): OutboxEntry {
  return {
    id: packet.p_request, packet, expected: { items_total: estimate.items_total, delivery_fee: estimate.delivery_fee, total: estimate.total, profit: estimate.profit },
    lines: estimate.lines.map(({ name, qty }) => ({ name, qty })), place: estimate.place, ...(estimate.priced ? { priced: estimate.priced } : {}),
    state: "queued", attempts: 0, createdAt: now, updatedAt: now,
  };
}

/** Read what was stored on the phone: unknown shapes are dropped, an interrupted send is queued again, and sent
 *  entries are kept for a day so she can still see the confirmation. */
export function readOutbox(value: unknown, now: number): OutboxEntry[] {
  if (!Array.isArray(value)) return [];
  return value.filter((e): e is OutboxEntry => !!e && typeof e === "object" && typeof (e as OutboxEntry).id === "string"
    && !!(e as OutboxEntry).packet && typeof (e as OutboxEntry).packet.p_request === "string")
    .filter((e) => e.state !== "sent" || now - (e.sentAt ?? e.updatedAt) < 24 * 3600_000)
    .map((e) => (e.state === "sending" ? { ...e, state: "queued" as const } : e));
}

export function outboxCounts(entries: OutboxEntry[]) {
  const waiting = entries.filter((e) => e.state === "queued" || e.state === "sending").length;
  const attention = entries.filter((e) => e.state === "failed" || e.state === "review").length;
  return { waiting, attention, sent: entries.filter((e) => e.state === "sent").length, open: waiting + attention };
}

export const outboxStates: Record<OutboxState, { label: string; meaning: Meaning }> = {
  queued: { label: "بانتظار الاتصال", meaning: "attention" },
  sending: { label: "جارٍ الإرسال", meaning: "info" },
  sent: { label: "تم الإرسال", meaning: "done" },
  failed: { label: "تعذّر الإرسال", meaning: "problem" },
  review: { label: "تحتاج مراجعتك", meaning: "attention" },
};

/** Arabic count of saved orders: «طلب واحد»، «طلبان»، «3 طلبات»، «11 طلباً». */
export function ordersCount(n: number) {
  if (n === 1) return "طلب واحد";
  if (n === 2) return "طلبان";
  if (n >= 3 && n <= 10) return `${n} طلبات`;
  return `${n} طلباً`;
}
