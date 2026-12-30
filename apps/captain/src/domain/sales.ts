// The captain's own sales as he reads them: which wait to be handed over, what each is called, the day it stands under,
// what is his in it, and what stops a cart with the way to mend it. No amount of a sale is decided here: the totals stay
// in operations.ts and offers.ts, and the server says the last word.
import { countAr, PIECES, type CountForms } from "./arabic.ts";
import { matchesEntry } from "./directory.ts";
import { ascii, money } from "./model.ts";
import { isFreeItem, itemFree, privateQtyMax, productClearance, productOffer, saleFree } from "./offers.ts";
import { cartProblem, isPrivate, type CartLine } from "./operations.ts";
import { damascus, damascusDay, shiftDay } from "./operations34.ts";
import type { CatalogProduct, Item, Order, SalesSummary } from "./types.ts";
import { grouped } from "../../../../packages/naturecare-ui/src/offer.ts";
import { clearanceLeftText, provincesText } from "../../../../packages/naturecare-ui/src/deals.ts";

/** Kinds of goods in a category. */
export const SORTS: CountForms = { one: "صنف واحد", two: "صنفان", few: "أصناف", many: "صنفاً" };
export const SALES: CountForms = { one: "بيع واحد", two: "بيعان", few: "مبيعات", many: "بيعاً" };

export type SaleState = "open" | "done" | "off";
/** open: the pieces are still with him. done: handed over and paid. off: cancelled, the pieces came back. */
export const saleState = (o: Pick<Order, "status">): SaleState => (o.status === "delivered" ? "done" : o.status === "cancelled" || o.status === "returned" ? "off" : "open");

export const salesOf = (orders: Order[]) => orders.filter(isPrivate).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

/** What the sale is called: its first sold product, all its pieces (the free ones with them) and how many other products it holds. */
export function saleFirst(o: Pick<Order, "order_items">) {
  const paid = o.order_items.filter((i) => !isFreeItem(i));
  return { first: paid[0] ?? o.order_items[0], pieces: o.order_items.reduce((n, i) => n + Number(i.qty), 0), others: Math.max(0, paid.length - 1) };
}
export const othersText = (n: number) => (n < 1 ? "" : n === 1 ? "مع صنف آخر" : n === 2 ? "مع صنفين آخرين" : `مع ${n} ${n % 100 >= 3 && n % 100 <= 10 ? "أصناف أخرى" : "صنفاً آخر"}`);

const cents = (n: number) => Math.round(n * 100) / 100;
/** His profit, from the price he asked over the administration's, and what is left of the total for the administration. */
export function saleFigures(o: Pick<Order, "order_items" | "total">) {
  const profit = cents(o.order_items.reduce((n, i) => {
    const own = i.list_price == null ? 0 : (Number(i.unit_price) - Number(i.list_price)) * Number(i.qty);
    return n + (Number.isFinite(own) ? own : 0);
  }, 0));
  return { profit, owed: cents(Number(o.total) - profit) };
}

/** When the sale happened, for its day and its hour: handed over, or written down while it waits. */
export const saleAt = (o: Pick<Order, "status" | "delivered_at" | "created_at">) => (o.status === "delivered" && o.delivered_at ? o.delivered_at : o.created_at);

const weekdays = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const months = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
/** A day by its name: «اليوم», «أمس», «الجمعة 25 كانون الأول». */
export function dayWords(day: string, now = Date.now()) {
  const today = damascusDay(now);
  if (day === today) return "اليوم";
  if (day === shiftDay(today, -1)) return "أمس";
  const p = damascus(day + "T12:00:00Z");
  return `${weekdays[p.dow]} ${p.d} ${months[p.m - 1]}`;
}

export type SaleDay = { day: string; title: string; rows: Order[]; /** Sales that were not cancelled, and what they came to. */ count: number; sum: number };
export function saleDays(rows: Order[], now = Date.now()): SaleDay[] {
  const days: SaleDay[] = [];
  for (const o of [...rows].sort((a, b) => Date.parse(saleAt(b)) - Date.parse(saleAt(a)))) {
    const day = damascusDay(saleAt(o));
    let last = days.at(-1);
    if (last?.day !== day) days.push((last = { day, title: dayWords(day, now), rows: [], count: 0, sum: 0 }));
    last.rows.push(o);
    if (saleState(o) !== "off") { last.count++; last.sum = cents(last.sum + Number(o.total)); }
  }
  return days;
}

/** By the sale's whole number, or by a product in it. */
export function saleFind(rows: Order[], text: string) {
  const query = ascii(text).trim();
  if (!query) return rows;
  return rows.filter((o) => String(o.order_no) === query || (!/^\d+$/.test(query) && o.order_items.some((i) => matchesEntry(query, i.products?.name ?? ""))));
}

export type ProfitDay = { day: string; /** Its number in the month, under its bar. */ number: string; title: string; profit: number };
/** The last days of the period he looks at, fourteen at most, the empty ones with them. */
export function profitDays(by: SalesSummary["by_day"], days: number, now = Date.now()): ProfitDay[] {
  const known = new Map(by.map((d) => [d.day, Number(d.profit) || 0])), today = damascusDay(now), length = Math.min(14, days);
  return Array.from({ length }, (_, n) => {
    const day = shiftDay(today, n - length + 1);
    return { day, number: String(Number(day.slice(-2))), title: dayWords(day, now), profit: known.get(day) ?? 0 };
  });
}

/** After a failed sending: with no answer the sale may stand on the server, so it is asked again by the same number and nothing in it may change. */
export const saleOutcome = (error: unknown, noAnswer: (error: unknown) => boolean): "lost" | "refused" => (noAnswer(error) ? "lost" : "refused");

export type CartNote = {
  id: string; title: string;
  /** A price that moved: what it was and what it is now. */ from?: number; to?: number;
  fix: { label: string; qty: number } | { label: string; price: true } | { label: string; profit: true };
};
/** What stops the cart, line by line, first what one touch can mend. */
export function cartNotes(lines: CartLine[], withProfit: boolean, now = Date.now()): CartNote[] {
  const notes: CartNote[] = [];
  for (const line of lines) {
    const { product: p, qty } = line, max = privateQtyMax(p, now), named = { id: p.id };
    if (qty > max || qty < 1) {
      const enough = Number(p.available) >= qty;
      notes.push({ ...named, title: !(Number(p.available) > 0) ? `نفد ${p.name} من مخزونك` : enough ? cartProblem([{ ...line, profit: 0 }], false, now) ?? `راجع كمية ${p.name}` : `المتاح من ${p.name} ${countAr(Number(p.available), PIECES)} فقط`,
        fix: max > 0 ? { label: `اجعلها ${max}`, qty: max } : { label: "احذفه", qty: 0 } });
    } else if (line.was != null && line.was !== Number(p.admin_price)) {
      notes.push({ ...named, title: `تغيّر سعر ${p.name}`, from: line.was, to: Number(p.admin_price), fix: { label: "اعتمد السعر الجديد", price: true } });
    } else if (cartProblem([line], withProfit, now)) {
      notes.push({ ...named, title: `راجع ربحك في ${p.name}`, fix: { label: "راجع الربح", profit: true } });
    }
  }
  return notes;
}

/** Today's prices laid over the cart. A price that moved keeps the one he knew until he accepts the new one. */
export function settleCart(lines: CartLine[], products: CatalogProduct[]): CartLine[] {
  const current = new Map(products.map((p) => [p.id, p]));
  return lines.map((line) => {
    const product = current.get(line.product.id) ?? { ...line.product, available: 0 }, known = line.was ?? Number(line.product.admin_price), { was: _, ...rest } = line;
    return known === Number(product.admin_price) ? { ...rest, product } : { ...rest, product, was: known };
  });
}

/** What a product's offer gives, in a seller's few words: the price before it, what is won (gold), and what is only good to know. */
export function offerWords(p: CatalogProduct, now = Date.now()) {
  const deal = productOffer(p, now), free = saleFree(p, now), clearance = productClearance(p), value = Number(deal?.offer.discount_value);
  const discount = !deal ? "" : deal.offer.discount_type === "percent" ? `خصم ${grouped(value)}%` : deal.offer.discount_type === "amount" ? `خصم ${grouped(value)}` : "عرض";
  return {
    was: deal?.regular,
    gold: free ? (free.kind === "bundle" ? `اشترِ ${free.buy_qty} وخذ ${free.get_qty}` : "معه هدية") : discount,
    quiet: clearance ? [clearanceLeftText(clearance.remaining), provincesText(clearance.provinces)].filter(Boolean).join("، ") : "",
    ends: deal?.offer.ends_at ?? free?.ends_at ?? undefined,
  };
}

/** What he can still add of it, or why he cannot. */
export function leftWords(p: CatalogProduct, inCart: number, now = Date.now()) {
  const available = Math.max(0, Number(p.available) || 0), max = privateQtyMax(p, now);
  if (!available) return "نفد";
  if (inCart < max) return "متاح " + (available - inCart).toLocaleString("en-US");
  return max < available ? "بلغت حد العرض" : "كلها في السلة";
}

/** How long today's offer still runs, by the hour. */
export function dealLeft(endsAt: string, now = Date.now()) {
  const left = Date.parse(endsAt) - now, hours = Math.floor(left / 3_600_000), minutes = Math.max(1, Math.floor(left / 60_000));
  if (!(left > 0)) return "انتهى العرض";
  const say = (n: number, one: string, two: string, few: string, many: string) => (n === 1 ? `بقيت ${one}` : n === 2 ? `بقيت ${two}` : n <= 10 ? `بقي ${n} ${few}` : `بقيت ${n} ${many}`);
  return hours ? say(hours, "ساعة واحدة", "ساعتان", "ساعات", "ساعة") : say(minutes, "دقيقة واحدة", "دقيقتان", "دقائق", "دقيقة");
}

/** What the free pieces of a line mean for the one who takes it. */
export function freeWords({ kind, pieces, qty, name }: { kind: "bundle" | "gift"; pieces: number; qty: number; name: string }) {
  const free = pieces === 1 ? "قطعة" : countAr(pieces, PIECES);
  if (kind === "bundle") return `معها ${free} مجاناً، فيأخذ ${qty + pieces}`;
  return pieces === 1 ? `معها هدية: ${name}` : `معها ${free} هدية: ${name}`;
}

/** Between the day he sold it and today. */
export const priceShift = (was: number, now: number, currency: string) => (was === now ? "السعر كما هو" : `كان ${money(was, "")}، وصار ${money(now, currency)}`);

export type RepeatRow = { id: string; name: string; image?: string | null; want: number; /** How many of it he can take today. */ can: number; was: number; now: number };
/** An old sale against today's prices and what he holds. `part` is the same sale with only what is there. */
export function repeatRows(o: Order, products: CatalogProduct[], now = Date.now()) {
  const known = new Map(products.map((p) => [p.id, p])), rows = new Map<string, RepeatRow>();
  for (const i of o.order_items) {
    if (isFreeItem(i)) continue;
    const id = i.product_id ?? i.id, p = known.get(id), old = rows.get(id), was = Number(i.list_price ?? i.unit_price);
    rows.set(id, { id, name: p?.name ?? i.products?.name ?? "منتج", image: p?.image, want: (old?.want ?? 0) + Number(i.qty), can: 0, was, now: Number(p?.admin_price ?? was) });
  }
  for (const row of rows.values()) { const p = known.get(row.id); row.can = p ? Math.min(row.want, privateQtyMax(p, now)) : 0; }
  const list = [...rows.values()];
  const part: Order = { ...o, order_items: list.filter((r) => r.can > 0).map((r) => ({ ...o.order_items.find((i) => (i.product_id ?? i.id) === r.id && !isFreeItem(i))!, qty: r.can })) };
  return { rows: list, short: list.some((r) => r.can < r.want), part };
}

/** One line of a sale that is written down: what a piece of it cost, or why it is free. */
export function saleItemWords(i: Item, currency: string) {
  const offer = itemFree(i);
  return offer?.role === "free" ? { free: true, text: offer.kind === "basket" ? "هدية السلة" : "هدية العرض" } : { free: false, text: `${money(i.unit_price, currency)} للقطعة` };
}

/** The bill the customer keeps: what they took and what they paid. What is his in it is never written there. */
export function saleShareText(o: Order, currency: string) {
  return [
    `إيصال البيع ${o.order_no} من NatureCare`,
    ...o.order_items.map((i) => {
      const what = `${i.products?.name ?? "منتج"}، `, qty = Number(i.qty);
      return isFreeItem(i) ? `${what}${qty === 1 ? "" : countAr(qty, PIECES) + "، "}هدية` : `${what}${countAr(qty, PIECES)}: ${money(cents(Number(i.unit_price) * qty), currency)}`;
    }),
    ...(Number(o.discount) > 0 ? [`الخصم: ${money(o.discount, currency)}`] : []),
    `المدفوع نقداً: ${money(o.total, currency)}`,
  ].join("\n");
}

/** What a sending that failed leaves behind. `sent`: the request left the phone. `answered`: the server refused it in words. */
export const saleAfter = (before: "idle" | "lost", { sent, answered }: { sent: boolean; answered: boolean }): "idle" | "lost" => (!sent ? before : answered ? "idle" : "lost");
