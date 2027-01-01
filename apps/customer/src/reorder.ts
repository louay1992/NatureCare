// «أعد الطلب» (docs/customer-app-plan.ar.md §5.1, phase 4; acceptance A25): one of her orders priced again today
// (customer_reorder_preview, migration 20261222200000: the pieces she kept; a returned piece is not bought again), as
// pure rules over the server's answer: how each line's price moved, told in words with its icon key (never colour
// alone), why a line cannot be ordered now, the sentence that heads the comparison, the totals then and now, what the
// confirmation takes from it, and her cart with its lines added. No React here, so node tests read it.
import type { QuoteReply } from "./account.ts";
import { cartReducer, lineFor, lineKey, maxQty, orderLimit, type Cart } from "./cart.ts";
import type { ContactForm, ServerItem } from "./checkout.ts";
import { money, piecesText, plural } from "./format.ts";
import { pictureOf, type OpenStore } from "./model.ts";
import type { DoorAddress } from "./orders.ts";

export type ReorderChange = "same" | "up" | "down" | "missing";
export type MissingReason = "not_in_store" | "unavailable" | "short";
export type ReorderLine = {
  product_id: string; option_id?: string; name?: string; image?: string; qty: number;
  then_unit_price: number; then_line_total: number; now_unit_price?: number; now_line_total?: number;
  change: ReorderChange; reason?: MissingReason; available?: number;
};
export type ReorderPlace = { id: string; name: string; province_id: string; province: string } | null;
export type ReorderArea = { then: ReorderPlace; now: ReorderPlace; changed: boolean };
export type ReorderStore = { name: string | null; code: string | null; changed: boolean; then_name?: string | null };
export type QuoteOk = Extract<QuoteReply, { status: "ok" }>;
export type ReorderOk = {
  status: "ok"; order: { order_no: number | string; created_at: string };
  lines: ReorderLine[]; missing: ReorderLine[]; area: ReorderArea; store: ReorderStore;
  delivery: { then: "street" | "door"; now: "street" | "door" };
  totals: { then_total: number; now_total: number; then_items: number; now_items: number; then_delivery: number; now_delivery: number };
  request: { province: string; area: string; items: ServerItem[]; options: { delivery_mode?: string; door_address?: DoorAddress } };
  contact: { name: string | null; phone: string | null; address: string | null; contact_phone: string | null };
  quote: QuoteOk;
};
export type ReorderAnswer =
  | ReorderOk
  | { status: "nothing"; missing: ReorderLine[]; area: ReorderArea; store: ReorderStore }
  | { status: "area_unserved"; area: ReorderArea; store: ReorderStore }
  | { status: "needs_order_profit"; missing: ReorderLine[]; area: ReorderArea; store: ReorderStore }
  /** New customer orders paused, everywhere or in the area: nothing priced; tracking, delivery and returns go on. */
  | { status: "intake_paused"; area: ReorderArea; store: ReorderStore }
  | { status: "paused" | "closed"; store: ReorderStore }
  | { status: "not_found" | "not_linked" };

export type Meaning = "done" | "attention" | "problem" | "info";

/** Why a line is not in today's order, in her words. */
export function missingWords(line: Pick<ReorderLine, "reason" | "available">) {
  switch (line.reason) {
    case "short": return line.available ? `المتوفر ${piecesText(line.available)} فقط في منطقتك الآن` : "غير متوفر بالكمية كاملة في منطقتك الآن";
    case "unavailable": return "غير متوفر في منطقتك الآن";
    default: return "لم يعد في المعرض";
  }
}

/** How a line's price moved: its words, its meaning and its icon. The words always say it; the icon and colour repeat them. */
export function changeLook(line: Pick<ReorderLine, "change" | "reason" | "available">): { label: string; meaning: Meaning; icon: ReorderChange } {
  switch (line.change) {
    case "up": return { label: "ارتفع السعر", meaning: "attention", icon: "up" };
    case "down": return { label: "انخفض السعر", meaning: "done", icon: "down" };
    case "same": return { label: "السعر نفسه", meaning: "info", icon: "same" };
    default: return { label: missingWords(line), meaning: "problem", icon: "missing" };
  }
}

/** «٢ × ١١٥ ل.س»: a line's pieces and unit price, then or now. */
export const piecesAt = (qty: number, unit: number) => `${qty.toLocaleString("ar-SY")} × ${money(unit)}`;

const counted = (n: number) => plural(n, "منتج واحد", "منتجين", "منتجات", "منتجاً");
// «٣ منتجات غير متاحة» (3–10, plural) but «١١ منتجاً غير متاح» (11 and above, the singular accusative).
const notAvailable = (n: number) => (n === 1 ? "منتج واحد غير متاح الآن" : n === 2 ? "منتجان غير متاحين الآن"
  : `${plural(n, "", "", "منتجات", "منتجاً")} ${n % 100 >= 3 && n % 100 <= 10 ? "غير متاحة" : "غير متاح"} الآن`);
const leftOut = (n: number) => (n === 1 ? "منتجاً واحداً لن يدخل الطلب الجديد" : n === 2 ? "منتجين لن يدخلا الطلب الجديد"
  : `${plural(n, "", "", "منتجات", "منتجاً")} لن تدخل الطلب الجديد`);

/** The sentence over the comparison: what moved, what cannot come, and that nothing is ordered before she confirms. */
export function headline(answer: Pick<ReorderOk, "lines" | "missing">): string {
  const up = answer.lines.filter((l) => l.change === "up").length;
  const down = answer.lines.filter((l) => l.change === "down").length;
  const gone = answer.missing.length;
  const parts: string[] = [];
  if (up) parts.push(`ارتفع سعر ${counted(up)}`);
  if (down) parts.push(`انخفض سعر ${counted(down)}`);
  if (gone) parts.push(notAvailable(gone));
  const said = parts.length ? `${parts.join("، و")}.` : "الأسعار اليوم كما دفعتها في طلبك السابق.";
  return `${said} لن يُسجَّل طلب قبل أن تؤكد.`;
}

/** What changed in where it goes and how: another area she chose, a door delivery the area no longer offers, another store. */
export function placeNotes(answer: Pick<ReorderOk, "area" | "delivery" | "store">): string[] {
  const notes: string[] = [];
  const { then, now, changed } = answer.area;
  if (changed && now) notes.push(`يصل الطلب الجديد إلى ${now.name}${then ? `، بدلاً من ${then.name}` : ""}، وأجرة التوصيل أجرة هذه المنطقة.`);
  if (answer.delivery.then === "door" && answer.delivery.now !== "door") notes.push("التوصيل إلى باب البيت غير متاح في هذه المنطقة الآن، فحسبنا التسليم في الشارع.");
  if (answer.store.changed && answer.store.name) {
    notes.push(`${answer.store.then_name ? `طلبك السابق كان من ${answer.store.then_name}. ` : ""}يُطلب الجديد من ${answer.store.name}، المعرض الذي يتابعه حسابك الآن.`);
  }
  return notes;
}

export type TotalRow = { key: "items" | "delivery" | "total"; label: string; then: number; now: number; strong?: boolean };
/** The totals then and now. Today's leave out what cannot be ordered now. */
export function totalRows(t: ReorderOk["totals"]): TotalRow[] {
  return [
    { key: "items", label: "المنتجات", then: Number(t.then_items), now: Number(t.now_items) },
    { key: "delivery", label: "التوصيل", then: Number(t.then_delivery), now: Number(t.now_delivery) },
    { key: "total", label: "الإجمالي", then: Number(t.then_total), now: Number(t.now_total), strong: true },
  ];
}

/** Today against the old order, in words, and what the move means. A line left out is not a saving: when one is, the
 *  total's move is said with its reason, and the prices are compared on the lines that come only. */
export function differenceWords(answer: Pick<ReorderOk, "lines" | "missing" | "totals">): { text: string; meaning: Meaning | "none" } {
  const move = (d: number, more: string, less: string, same: string) => (d > 0 ? `${more} ${money(d)}` : d < 0 ? `${less} ${money(-d)}` : same);
  const tone = (d: number): Meaning | "none" => (d > 0 ? "attention" : d < 0 ? "done" : "none");
  const total = Math.round(Number(answer.totals.now_total) - Number(answer.totals.then_total));
  if (!answer.missing.length) return { text: move(total, "أكثر بـ", "أقل بـ", "المبلغ نفسه كطلبك السابق") + (total ? " من طلبك السابق" : ""), meaning: tone(total) };
  const kept = answer.lines.filter((l) => l.change !== "missing");
  const prices = Math.round(kept.reduce((n, l) => n + Number(l.now_line_total ?? 0) - Number(l.then_line_total), 0));
  const why = `الإجمالي ${total < 0 ? "أقل" : total > 0 ? "أكثر" : "كما كان"} لأن ${leftOut(answer.missing.length)}.`;
  return { text: `${why} ${move(prices, "أسعار ما يدخله أكثر بـ", "أسعار ما يدخله أقل بـ", "أسعار ما يدخله كما كانت")}.`, meaning: tone(prices) };
}

/** What the confirmation takes from the comparison: exactly the request the fresh quote answered (its lines, place and
 *  delivery), the quote itself, and the old order's recipient and address to fill the form (she may change any of it). */
export type ReorderDraft = {
  order: string; code: string; province: string; area: string; items: ServerItem[]; door: DoorAddress;
  quote: QuoteOk; contact: ReorderOk["contact"];
  /** The order this reorder had already given when she confirmed again, as the comparison told her. */
  after?: string;
};
export function checkoutDraft(order: string, answer: ReorderOk, after?: string): ReorderDraft {
  const door = answer.request.options.delivery_mode === "door" ? answer.request.options.door_address ?? null : null;
  return { order, code: answer.store.code ?? "", province: answer.request.province, area: answer.request.area, items: answer.request.items,
    door, quote: answer.quote, contact: answer.contact, ...(after ? { after } : {}) };
}

/** The confirmation's form, filled from the old order. A contact phone the same as the recipient's is left empty. */
export function draftForm(draft: Pick<ReorderDraft, "contact" | "door">): ContactForm {
  const c = draft.contact;
  const d = draft.door ?? {};
  return {
    name: c.name ?? "", phone: c.phone ?? "", contactPhone: c.contact_phone && c.contact_phone !== c.phone ? c.contact_phone : "", backupPhone: "",
    address: c.address ?? "", note: "",
    door: { street: d.street ?? "", building: d.building ?? "", floor: d.floor ?? "", apartment: d.apartment ?? "", landmark: d.landmark ?? "" },
  };
}

/** «تعديل السلة»: today's lines into her cart, each at least at its count (a line already there at a larger count stays). A
 *  line her store no longer sells is not added, and is said. */
export function addToCart(cart: Cart, store: OpenStore, items: readonly ServerItem[], now = Date.now()): { cart: Cart; added: number; skipped: number } {
  let next = cart;
  let added = 0, skipped = 0;
  for (const item of items) {
    const product = store.products.find((p) => p.id === item.product_id);
    const line = product ? lineFor(store, product, item.option_id ?? null, item.qty) : null;
    if (!product || !line || (store.stockArea && item.qty > orderLimit(product, item.option_id))) { skipped += 1; continue; }
    const key = lineKey(line);
    const here = next.lines.find((l) => lineKey(l) === key);
    const before = next;
    if (here) { if (here.qty < item.qty) next = cartReducer(next, { type: "set", key, qty: item.qty, max: maxQty(product) }, now); }
    else next = cartReducer(next, { type: "add", line, max: maxQty(product) }, now);
    if (next === before && !here) skipped += 1; else added += 1;
  }
  return { cart: next, added, skipped };
}

/** One product family can contribute several independent variants to the same order. */
export const repeatKey = (line: Pick<ServerItem, "product_id" | "option_id">) => lineKey({ product_id: line.product_id, option_id: line.option_id ?? null });

export function repeatInfo(line: ReorderLine, cart: Cart | null, store: OpenStore | null) {
  const product = store?.products.find(p => p.id === line.product_id);
  const option = product?.options.find(o => o.id === line.option_id);
  const existing = cart?.lines.find(l => repeatKey(l) === repeatKey(line));
  // An absent catalogue must not overrule the successful preview. It can only limit new increases.
  const limit = product ? maxQty(product) : Math.min(line.qty, 99);
  const max = line.change === "missing" ? 0 : limit;
  return { max, existing: existing?.qty ?? 0, knownLimit: !!product, atLimit: !!product && (existing?.qty ?? 0) >= limit,
    option: option?.value ?? existing?.option, optionName: product?.option_name,
    soldOut: (option?.available ?? product?.available) === false, image: line.image || (product ? pictureOf(product, option) : undefined) || existing?.image };
}

export function repeatItems(items: ServerItem[], selected: Record<string, number>) {
  return items.flatMap(item => {
    const qty = selected[repeatKey(item)] ?? item.qty;
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) return [];
    return [{ ...item, qty }];
  });
}

/** Only an actual server quote for this selection may reach checkout. Its prices include recalculated
 * offers. An unavailable or unrecognised variant must be resolved rather than silently substituted. */
export function repeatQuote(base: ReorderOk, items: ServerItem[], quote: QuoteOk): ReorderOk | null {
  if (!items.length || quote.availability.some(a => ["unavailable", "blocked", "hidden", "no_coverage"].includes(a.state))) return null;
  const lines: ReorderLine[] = [];
  for (const item of items) {
    const original = base.lines.find(l => l.change !== "missing" && repeatKey(l) === repeatKey(item));
    if (!original) return null;
    const matches = quote.lines.filter(l => l.product_id === (item.option_id ?? item.product_id) && !l.free);
    if (!matches.length || matches.reduce((n, l) => n + l.qty, 0) !== item.qty) return null;
    const price = Math.max(...matches.map(l => Number(l.unit_price)));
    const total = matches.reduce((n, l) => n + Number(l.line_total), 0);
    lines.push({ ...original, qty: item.qty, now_unit_price: price, now_line_total: total,
      change: price === Number(original.then_unit_price) ? "same" : price > original.then_unit_price ? "up" : "down" });
  }
  const nowItems = quote.items_total - (quote.discount || 0);
  return { ...base, lines: [...lines, ...base.missing], request: { ...base.request, items }, quote,
    totals: { ...base.totals, now_total: quote.total, now_items: nowItems, now_delivery: quote.total - nowItems } };
}
