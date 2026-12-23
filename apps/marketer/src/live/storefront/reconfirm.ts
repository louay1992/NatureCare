// A price that moves between her review and her confirmation (owner, 22 December 2026, section 2). The server prices the
// order again inside the transaction that saves it and refuses one whose terms changed; this is the app's side: the price
// she reviewed stays the reference until she agrees to another, so a new one is never put in its place silently. She sees
// both, with the effect on the total and on her profit, and confirms again. Pure logic only (the card is PriceChange.tsx).
import type { Catalog, Item } from "../model";
import type { OptionsPacket } from "./checkoutOptions";
import { expressRefused, type Service } from "./expressLive.ts";
import { liveOffer } from "./offers.ts";
import { productIndex } from "./options.ts";
import { wheelSaleBonus } from "../plus/wheelStock.ts";
import { liveFreeOffer } from "../../../../../packages/naturecare-ui/src/freeOffer.ts";
import { readDealOffer, readDeliveryOffer } from "../../../../../packages/naturecare-ui/src/deals.ts";

type PricedLine = { product_id?: string; name: string; qty: number; unit_price: number; profit?: number; offer?: unknown };
/** A priced order as she sees it: her sale's quote, a balance quote (its lines carry no profit), or the offline estimate. */
export type Priced = { items: PricedLine[]; items_total: number; delivery_fee: number | null; total: number | null; discount?: number;
  delivery_discount?: number; collection_fee?: number | null; reward_voucher?: Parameters<typeof wheelSaleBonus>[0];
  /** The Express she chose: its difference is on the customer's total or off her profit, never in the server's quote. */
  express?: Service };
/** One thing that moved. `null`: it was not there (a new free piece), or it is gone (an offer that ended). */
export type PriceRow = { key: string; label: string; unit: "money" | "count"; before: number | null; after: number | null };
export type PriceChange = { rows: PriceRow[]; total: { before: number | null; after: number | null }; profit: { before: number; after: number } | null };

const cents = (n: number) => Math.round(n * 100) / 100;
const same = (a: number | null, b: number | null) => a === b || (a != null && b != null && Math.abs(a - b) < 0.005);

/** Her profit on the order; null when its lines carry none (a purchase from her balance). */
export function orderMargin(q: Priced): number | null {
  if (!q.items.some((line) => typeof line.profit === "number")) return null;
  return cents(q.items.reduce((sum, line) => sum + (line.profit ?? 0) * line.qty, 0) + wheelSaleBonus(q.reward_voucher));
}

/** A product's lines apart by what makes their price differ: the free pieces, the half-price piece, a bundle's pieces. */
const partOf = (line: PricedLine) => {
  const role = (line.offer as { role?: unknown } | null | undefined)?.role;
  return role === "free" || role === "half" || role === "combo" ? role : line.unit_price === 0 ? "free" : "";
};
const partLabel: Record<string, (name: string) => string> = {
  "": (name) => `سعر القطعة · ${name}`, free: (name) => `${name} (مجاناً)`, half: (name) => `القطعة المخفّضة · ${name}`, combo: (name) => `ضمن الباقة · ${name}`,
};
function parts(q: Priced) {
  const out = new Map<string, { part: string; name: string; unit: number; qty: number }>();
  for (const line of q.items) {
    const part = partOf(line), key = `${line.product_id ?? line.name}:${part}`, held = out.get(key);
    if (held) held.qty += line.qty;
    else out.set(key, { part, name: line.name, unit: Number(line.unit_price), qty: line.qty });
  }
  return out;
}

/** What moved between two prices of the same order, in the order she reads it; null when nothing she sees did. */
export function priceChange(before: Priced, after: Priced): PriceChange | null {
  const change = comparePrices(before, after), { total, profit } = change;
  return change.rows.length || !same(total.before, total.after) || (profit && !same(profit.before, profit.after)) ? change : null;
}
/** The same two prices side by side, whether or not anything moved. */
export function comparePrices(before: Priced, after: Priced): PriceChange {
  const rows: PriceRow[] = [];
  const was = parts(before), now = parts(after);
  for (const key of new Set([...was.keys(), ...now.keys()])) {
    const a = was.get(key), b = now.get(key), { part, name } = (b ?? a)!;
    const free = part === "free";
    const from = a ? (free ? a.qty : a.unit) : null, to = b ? (free ? b.qty : b.unit) : null;
    if (!same(from, to)) rows.push({ key, label: partLabel[part](name), unit: free ? "count" : "money", before: from, after: to });
  }
  const sum = (key: string, label: string, a: number | null | undefined, b: number | null | undefined) => {
    const from = a ? Number(a) : null, to = b ? Number(b) : null;
    if (!same(from, to)) rows.push({ key, label, unit: "money", before: from, after: to });
  };
  if (before.delivery_fee != null) sum("delivery", "أجرة التوصيل", before.delivery_fee, after.delivery_fee);
  sum("collection", "رسوم التحصيل", before.collection_fee, after.collection_fee);
  sum("discount", "خصم العرض", before.discount, after.discount);
  sum("delivery_discount", "توصيل مجاني", before.delivery_discount, after.delivery_discount);
  const paid = (q: Priced, payer: Service["payer"]) => (q.express?.payer === payer ? q.express.extra : 0);
  sum("express-customer", "فرق Express على الزبون", paid(before, "customer"), paid(after, "customer"));
  sum("express-profit", "فرق Express من ربحك", paid(before, "profit"), paid(after, "profit"));
  const bill = (q: Priced) => (q.total == null ? null : Number(q.total) + paid(q, "customer"));
  const total = { before: bill(before), after: bill(after) };
  const hers = (q: Priced) => { const margin = orderMargin(q); return margin == null ? null : cents(margin - paid(q, "profit")); };
  const a = hers(before), b = hers(after);
  const profit = a == null || b == null ? null : { before: a, after: b };
  return { rows, total, profit };
}

/** What she asked the price of. Her consent to wait, the customer and the door address are not part of it. */
export type Request = { balance: boolean; province: string; area: string; items: readonly Item[]; options: Pick<OptionsPacket, "delivery_mode" | "payment_method"> | null;
  gift: string | null; voucher: string | null };
export function requestKey(r: Request): string {
  return JSON.stringify([r.balance, r.province, r.area, r.items.map((i) => [i.product_id, i.qty, r.balance ? 0 : i.profit, i.offer !== false]).sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    r.options ? [r.options.delivery_mode, r.options.payment_method] : null, r.gift, r.voucher]);
}

/** The last price she agreed to, and the requests it answers (the same order may be asked again without a gift the server
 *  dropped or with a payment method it replaced). Kept with the draft, so closing the app forgets nothing. */
export type Seen<Q extends Priced = Priced> = { keys: string[]; quote: Q;
  /** The delivery she chose and confirmed with that price. */
  express?: Service;
  /** The delivery she chose before a change of her own to the order: not confirmed with this price, and not forgotten. */
  chosen?: Service };

/** The Express she chose for this order; undefined when she chose regular delivery, or nothing yet. In another `area` than
 *  the one she chose it for, its difference is not known (0) until the server prices it there. */
export function chosenExpress(seen: Seen | null, area?: string): Service | undefined {
  const service = seen?.express ?? seen?.chosen;
  if (!service || service.payer === "regular") return undefined;
  return area && service.area && service.area !== area ? { ...service, extra: 0 } : service;
}

/** What she agreed to for this request, if she did: only then can a new price be said to have moved or not. A price
 *  asked again while it stands on her screen (`onScreen`) is the same order, whatever the request reads by now. */
export const agreedPrice = <Q extends Priced>(seen: Seen<Q> | null, key: string, onScreen = false) =>
  (seen && (onScreen || seen.keys.includes(key)) ? seen : null);

/** A new price arrived for `key` (`effective`: the same request as the server's answer left it). For the order she already
 *  saw a price of, that price stays the reference while anything differs; for anything else the new one becomes it. */
export function pricedAgain<Q extends Priced>(seen: Seen<Q> | null, key: string, effective: string, quote: Q, onScreen = false): Seen<Q> {
  const known = agreedPrice(seen, key, onScreen);
  if (known && priceChange(known.quote, quote)) return { ...known, keys: [...new Set([...known.keys, key, effective])] };
  const chosen = known ? undefined : chosenExpress(seen);
  return { ...(known?.express ? { express: known.express } : {}), ...(chosen ?? known?.chosen ? { chosen: chosen ?? known?.chosen } : {}), keys: [...new Set([key, effective])], quote };
}

/** Passes an answer on only while the order it was asked for is still hers. */
export type Held = <A>(answer: Promise<A>) => Promise<A>;
/** Her order while its price is being asked. The answer belongs to the order it was asked for: once she changes the order,
 *  neither a price nor a failure on its way reaches her, and the question ends there instead of keeping her waiting. */
export function orderWatch() {
  let order = 0, leave = () => {};
  return {
    /** Another area, cart, profit, delivery, payment, gift, voucher or payer: another order. */
    changed() { order++; leave(); },
    /** Runs `ask`, whose every answer comes through `held`; undefined when the order changed before it ended. */
    async price<T>(ask: (held: Held) => Promise<T>): Promise<T | undefined> {
      const mine = order, gone = new Promise<never>((_, reject) => { leave = () => reject(Error("the order changed")); });
      gone.catch(() => {});
      const held: Held = (answer) => Promise.race([answer, gone]).finally(() => { if (order !== mine) throw Error("the order changed"); });
      try { const done = await ask(held); return order === mine ? done : undefined; }
      catch (problem) { if (order !== mine) return undefined; throw problem; }
    },
  };
}

/** A refusal that means the price on her screen is no longer the price: nothing was created, and it is asked again. */
export const quoteRefused = (message: string) => /^تغيّر السعر|^تغيّر المبلغ|^تغيّرت خيارات المنطقة/.test(message.trim()) || expressRefused(message);

/** What the catalogue on the phone says about this order's price. It changes when a sync (or an offer's end) touches one
 *  of its products or its delivery fee, and then the price on her screen is checked again; nothing else asks. */
export function priceStamp(catalog: Catalog, items: readonly Item[], area: string, now = Date.now()): string {
  const byId = productIndex(catalog);
  return JSON.stringify([catalog.areas.find((a) => a.id === area)?.delivery_fee ?? null, items.map((item) => {
    const p = byId.get(item.product_id);
    if (!p) return [item.product_id, null];
    const deal = liveOffer(p, now)?.offer;
    return [p.id, p.price, item.profit > p.max_profit, p.max_order_qty != null && item.qty > p.max_order_qty, deal?.id ?? null,
      deal?.remaining != null && item.qty > deal.remaining, liveFreeOffer(p.free_offer, now)?.id ?? null, readDealOffer(p.deal_offer, now)?.id ?? null,
      readDeliveryOffer(p.delivery_offer, now)?.id ?? null];
  })]);
}

/** The names of the products in her cart, kept with the draft: a product a sync took out of the catalogue still says what
 *  it is beside her quantity. The same object when nothing moved. */
export function cartNames(held: Record<string, string>, items: readonly Item[], catalog: Catalog): Record<string, string> {
  const byId = productIndex(catalog), next: Record<string, string> = {};
  for (const { product_id: id } of items) { const name = byId.get(id)?.name ?? held[id]; if (name) next[id] = name; }
  const keys = Object.keys(next);
  return keys.length === Object.keys(held).length && keys.every((id) => held[id] === next[id]) ? held : next;
}
