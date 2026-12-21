import type { Item, Product, ProductOption, Quote } from "../model.ts";
import { lineFor } from "../model.ts";
import { optionAvailable } from "../storefront/options.ts";
import { offerPrefill } from "../storefront/offers.ts";
import { reviewedAvailability, type CheckResult } from "../storefront/availability.ts";
import {
  allowedMethods,
  isShipping,
  methodLabel,
  type CheckoutChoice,
  type CheckoutOptions,
} from "../storefront/checkoutOptions.ts";
import { isFreeLine } from "../../../../../packages/naturecare-ui/src/freeOffer.ts";
import { readBasket } from "../../../../../packages/naturecare-ui/src/basket.ts";
import { formatMoney } from "../../design/format.ts";
import type { Selection } from "./message.ts";

export class ReviewProblem extends Error {}
export function available(p: Product) {
  return (!p.family || !!(p as ProductOption).option_value) && optionAvailable(p as ProductOption);
}
export function cartProblem(state: {
  ready: boolean;
  pending: unknown;
  storageError: unknown;
  ad: unknown;
  rewardVoucher: unknown;
  basketGift: unknown;
  sending: boolean;
  fromBalance: boolean;
  cart: Item[];
}) {
  if (state.fromBalance) return "عم تشتري من رصيدك. خلّينا نخلي طلب الزبونة منفصل.";
  if (!state.ready || state.storageError || state.pending || state.sending)
    return "السلة مشغولة أو بانتظار التحقق. خلي هالمسودة لوقت تاني.";
  if (state.ad || state.rewardVoucher || state.basketGift || state.cart.some((i) => !!i.wait))
    return "بالسلة إعلان أو هدية أو قسيمة أو موافقة انتظار. كمّليها أول شي.";
  return "";
}

export function prepare(
  s: Selection,
  index: Map<string, Product>,
  saved: Record<string, number>,
  merge: Item[] = [],
) {
  if (!s.province || !s.area || !s.lines.length || !["buy", "ask"].includes(s.intent))
    throw new ReviewProblem("حدّدي المنطقة والمنتجات قبل الحساب.");
  const items = merge.map((x) => ({ ...x }));
  const notes: string[] = [];
  const selected = new Set<string>();
  for (const line of s.lines) {
    const p = line.id && index.get(line.id);
    if (!p || !available(p) || line.unit) throw new ReviewProblem("اختاري عبوة متاحة وأكدي عدد القطع.");
    if (selected.has(p.id)) throw new ReviewProblem("نفس العبوة مكررة. اجمعي الكمية بسطر واحد.");
    selected.add(p.id);
    const previous = items.find((i) => i.product_id === p.id);
    const offer = offerPrefill(p, saved[p.id]);
    const profit = previous?.profit ?? offer.amount ?? saved[p.id] ?? 0;
    if (previous) notes.push("احتفظت بربح السلة لنفس العبوة.");
    else if (offer.note) notes.push(p.name + " · " + offer.note);
    else if (saved[p.id] == null) notes.push(p.name + " · ما في ربح محفوظ. حسبتها بلا ربح.");
    if (!Number.isInteger(line.qty) || line.qty < 1) throw new ReviewProblem("راجعي عدد القطع.");
    try {
      const item = lineFor(p, String((previous?.qty ?? 0) + line.qty), String(profit));
      if (previous) previous.qty = item.qty;
      else items.push(item);
    } catch (error) {
      throw new ReviewProblem((error as Error).message);
    }
  }
  return { items, notes };
}

export function checkChoice(choice: CheckoutChoice, opts: CheckoutOptions | null) {
  if (
    !opts ||
    opts.methods?.length === 0 ||
    !allowedMethods(opts).includes(choice.payment) ||
    (choice.mode === "door" && (!opts.door_enabled || isShipping(opts))) ||
    (choice.payment === "shamcash_prepaid" && opts.prepaid_ready === false)
  )
    throw new ReviewProblem("تغيّرت طرق الدفع أو التوصيل. اختاري من الخيارات الحالية.");
}
const money = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0;
export function checkQuote(q: Quote, items: Item[], choice: CheckoutChoice, opts: CheckoutOptions) {
  if (
    !q ||
    !q.revision ||
    !Array.isArray(q.items) ||
    !q.items.length ||
    !money(q.delivery_fee) ||
    !money(q.total) ||
    !money(q.items_total) ||
    !money(q.discount ?? 0) ||
    !money(q.delivery_discount ?? 0) ||
    (q.fulfillment === "shipping" && choice.payment === "cash" && q.collection_fee === undefined) ||
    (q.collection_fee != null && !money(q.collection_fee)) ||
    q.reward_voucher ||
    (q.payment_method ?? "cash") !== choice.payment ||
    (q.delivery_mode ?? "street") !== choice.mode ||
    isShipping(q) !== isShipping(opts) ||
    (q.delivery_discount ?? 0) > q.delivery_fee
  )
    throw new ReviewProblem("ما وصل عرض كامل بأجرة مؤكّدة. ما في إجمالي لحد ما نعيد الفحص.");
  const expected =
    q.items_total + q.delivery_fee + (q.collection_fee ?? 0) - (q.delivery_discount ?? 0) - (q.discount ?? 0);
  if (Math.abs(q.total - expected) > 0.01)
    throw new ReviewProblem("الأرقام ما تطابقت مع الإجمالي. راجعي العرض من السلة.");
  const quantities = new Map<string, number>();
  for (const l of q.items) {
    if (
      !l.product_id ||
      !Number.isInteger(l.qty) ||
      l.qty < 1 ||
      !money(l.unit_price) ||
      !money(l.profit) ||
      l.profit > l.unit_price
    )
      throw new ReviewProblem("في سطر ناقص بالسعر. أعيدي الفحص.");
    if (!isFreeLine(l) && !items.some((item) => item.product_id === l.product_id))
      throw new ReviewProblem("تغيّرت بنود العرض.");
    quantities.set(l.product_id, (quantities.get(l.product_id) ?? 0) + l.qty);
  }
  const availability = (q as Quote & { availability?: { state: string; shared_with?: string }[] }).availability;
  if (
    availability &&
    (!Array.isArray(availability) || availability.some((l) => l.state !== "immediate" || l.shared_with))
  )
    throw new ReviewProblem("ما تأكّد توفر كل البنود والهدايا بهالمنطقة. راجعي الكمية.");
  if (
    items.some(
      (i) =>
        q.items.filter((l) => l.product_id === i.product_id && !isFreeLine(l)).reduce((n, l) => n + l.qty, 0) !==
        i.qty,
    )
  )
    throw new ReviewProblem("كمية العرض غير مطابقة لطلبك. ما غيّرت الكمية.");
  return Array.from(quantities, ([product_id, qty]) => ({ product_id, qty }));
}
export function checkStock(result: CheckResult | null, s: Selection, lines: { product_id: string; qty: number }[]) {
  if (!reviewedAvailability(result, s.province, s.area, lines)) {
    const missing = result?.items.find((i) => i.state !== "immediate");
    const detail =
      missing?.state === "on_request" ? "متوقع عند الطلب، مو متوفر فوراً." : "ما تأكّد توفر كامل الكمية بهالمنطقة.";
    throw new ReviewProblem([missing?.name, detail, "ما حجزت ولا غيّرت شي."].filter(Boolean).join(" · "));
  }
}

export function publicSummary(q: Quote) {
  return {
    lines: q.items.map(({ name, qty, unit_price }) => ({ name, qty, price: unit_price })),
    total: q.total,
    fee: q.delivery_fee - (q.delivery_discount ?? 0),
    collection: q.collection_fee ?? 0,
    discount: q.discount ?? 0,
    shipping: isShipping(q),
    payment: methodLabel(q.payment_method ?? "cash", isShipping(q)),
  };
}
export function replyFor(summary: ReturnType<typeof publicSummary>) {
  const { lines, total, fee, collection, discount, shipping, payment } = summary;
  return [
    "يا هلا فيكي 🌿",
    ...lines.map((l) => l.name + " × " + l.qty + " · " + formatMoney(l.price * l.qty)),
    (shipping ? "الشحن " : "التوصيل ") + formatMoney(fee),
    collection ? "رسم التحصيل " + formatMoney(collection) : "",
    discount ? "الحسم " + formatMoney(discount) : "",
    "المجموع " + formatMoney(total) + " · " + payment,
    "هاد السعر حسب المتوفر هلأ، منأكّد قبل تثبيت الطلب.",
  ]
    .filter(Boolean)
    .join("\n");
}
export function giftNames(q: Quote) {
  return (
    readBasket(q.basket)
      ?.gifts.map((g) => g.name + " × " + g.get_qty)
      .join(" أو ") || "ما في هدية سلة مؤكّدة"
  );
}
export function changes(a: Quote, b: Quote) {
  const result: string[] = [];
  const change = (title: string, left: string, right: string) => {
    if (left !== right) result.push(title + " من " + left + " إلى " + right);
  };
  const items = (q: Quote) =>
    q.items.map((i) => i.name + " × " + i.qty + " · " + formatMoney(i.unit_price)).join("، ");
  const margin = (q: Quote) => formatMoney(q.items.reduce((n, i) => n + i.profit * i.qty, 0));
  const aa = publicSummary(a),
    bb = publicSummary(b);
  change("البنود", items(a), items(b));
  change("ربحك", margin(a), margin(b));
  change("الأجرة", formatMoney(aa.fee), formatMoney(bb.fee));
  change("التحصيل", formatMoney(aa.collection), formatMoney(bb.collection));
  change("الدفع", aa.payment, bb.payment);
  change("الحسم", formatMoney(aa.discount), formatMoney(bb.discount));
  change("الهدية", giftNames(a), giftNames(b));
  change("الإجمالي", formatMoney(a.total), formatMoney(b.total));
  if (!result.length) result.push("تغيّرت نسخة العرض أو شروطه. راجعي التفاصيل مرة تانية.");
  return result;
}
