// «عروضي» without the screen: where each offer of hers stands for her customers, what it costs them and leaves her, and
// what to do when her profit does not cover it. Amounts come from the server's lines; the server checks every offer again
// when it is saved, published and bought.
import {
  newOfferId, previewOffer, visibleInDraft, SHOWCASE_LIMITS,
  type ShowcaseLine, type ShowcaseOffer, type ShowcaseOfferCheck, type ShowcaseOfferReason, type ShowcaseOfferStatus,
} from "../../../../../packages/naturecare-ui/src/showcase.ts";
import type { Meaning } from "../../../../../packages/naturecare-ui/src/theme";

export type StandingKey = "draft" | "ready" | "live" | "stopped" | "ended";
export type Standing = {
  key: StandingKey; label: string; meaning: Meaning;
  /** Why it is not sold now, and the way back. */
  note?: string;
  /** Her customers still see what was published; her later edit waits for «نشر التغييرات». */
  edited?: boolean;
};

const terms = (o: ShowcaseOffer) => JSON.stringify([o.kind, o.product_id, o.kind === "discount" ? [o.discount_type, Number(o.discount_value)]
  : [o.buy_qty ?? 1, o.kind === "gift" ? o.gift_product_id : null], o.ends_at ? Date.parse(o.ends_at) : null]);
export const sameTerms = (a: ShowcaseOffer, b: ShowcaseOffer) => terms(a) === terms(b);

/** Why an offer does not hold, with the way to fix it. Never a price change: her prices live in the products gallery. */
export function whyNot(status: ShowcaseOfferStatus, reason?: ShowcaseOfferReason): string {
  switch (reason) {
    case "gift_not_visible": return "الهدية لا تظهر في متجركِ. سعّريها من معرض المنتجات أو اختاري هدية أخرى.";
    case "gift_out": return "نفدت الهدية. يعود العرض حين تتوفّر، أو اختاري هدية أخرى.";
    case "paused": return "أوقفتِه أنتِ. فعّليه متى شئتِ.";
    case "draft": return "نسخة لم تكتمل بعد. احفظيها كعرض لتصبح جاهزة للنشر.";
  }
  switch (status) {
    case "too_deep": return "الخصم أكبر من ربحكِ الحالي في القطعة. خفّفي الخصم.";
    case "gift_over_profit": return "ثمن الهدية أكبر من ربحكِ على القطع المدفوعة. اختاري هدية أرخص أو قطعاً مدفوعة أكثر.";
    case "free_over_profit": return "ثمن القطعة المجانية أكبر من ربحكِ على القطع المدفوعة. اختاري قطعاً مدفوعة أكثر أو هدية أرخص.";
    case "not_visible": return "المنتج لا يظهر في متجركِ. سعّريه من معرض المنتجات أو أظهريه.";
    case "ended": return "انتهى موعده. اختاري موعداً جديداً ليعود.";
    default: return "";
  }
}

/** Where an offer stands, from what her customers get now (`published`) and what she is preparing (`offer`). */
export function offerStanding(offer: ShowcaseOffer, at: {
  check?: ShowcaseOfferCheck; published?: ShowcaseOffer | null; publishedCheck?: ShowcaseOfferCheck; storePaused?: boolean; now: number;
}): Standing {
  const { check, published, publishedCheck, storePaused, now } = at;
  if (offer.ends_at && Date.parse(offer.ends_at) <= now) return { key: "ended", label: "منتهٍ", meaning: "info", note: whyNot("ended") };
  if (offer.draft) return { key: "draft", label: "مسوّدة", meaning: "info", note: whyNot("ok", "draft") };
  if (offer.paused) return { key: "stopped", label: "متوقف", meaning: "attention", note: whyNot("ok", "paused") };
  const holds = (c?: ShowcaseOfferCheck) => !c || c.status === "ok" || c.status === "needs_order_profit";
  const why = (c?: ShowcaseOfferCheck) => (c ? whyNot(c.status, c.reason) : "");
  if (published && !published.paused) {
    const edited = !sameTerms(published, offer);
    if (!holds(publishedCheck)) return { key: "stopped", label: "متوقف", meaning: "problem", edited, note: edited && holds(check)
      ? "العرض المنشور متوقف، وتعديلكِ يصلحه بعد «نشر التغييرات»." : why(publishedCheck) };
    return { key: "live", label: "منشور", meaning: "done", edited,
      ...(edited && !holds(check) ? { note: "تعديلكِ لن يُنشر: " + why(check) } : storePaused ? { note: "متجركِ متوقف مؤقتاً، فلا يُباع منه الآن." } : {}) };
  }
  if (!holds(check)) return { key: "draft", label: "مسوّدة", meaning: "attention", note: why(check) };
  return { key: "ready", label: "جاهز للنشر", meaning: "info" };
}

const count = (n: number, one: string, two: string, few: string, many: string) => n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`;
/** The time an offer has left, in the words she would use; "" without an end or once it passed. */
export function timeLeft(ends: string | null | undefined, now: number): string {
  if (!ends) return "";
  const minutes = Math.floor((Date.parse(ends) - now) / 60000);
  if (!(minutes >= 0)) return "";
  if (minutes < 60) return "ينتهي خلال ساعة";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return "ينتهي بعد " + count(hours, "ساعة", "ساعتين", "ساعات", "ساعة");
  return "ينتهي بعد " + count(Math.floor(hours / 24), "يوم", "يومين", "أيام", "يوماً");
}

const units = (line: ShowcaseLine) => (line.skus.length ? line.skus : [line]).filter((u) => u.customer_price != null && u.profit != null);
/** The deepest discount her saved profit covers on every option she sells; null before it has a price. */
export function discountRoom(line: ShowcaseLine): { percent: number; amount: number } | null {
  const all = units(line);
  if (!all.length) return null;
  const covers = (p: number) => all.every((u) => Math.round(u.customer_price! * p) / 100 <= u.profit!);
  let percent = Math.min(SHOWCASE_LIMITS.percent, Math.ceil(Math.min(...all.map((u) => (100 * u.profit!) / u.customer_price!))));
  while (percent > 0 && !covers(percent)) percent--;
  return { percent, amount: Math.floor(Math.min(...all.map((u) => u.profit!)) * 100) / 100 };
}

/** How many paid pieces make her saved profit cover a piece that costs `cost`, within what the server allows. */
export const buysCovering = (line: ShowcaseLine, cost: number): number[] =>
  Array.from({ length: SHOWCASE_LIMITS.buy }, (_, i) => i + 1).filter((n) => (line.profit ?? 0) * n >= cost);

/** Products that can be a gift at all: another one, on her store, a single piece without options, in stock. */
export const canGift = (gift: ShowcaseLine, product: string, inStock: (id: string) => boolean) =>
  gift.id !== product && gift.skus.length <= 1 && visibleInDraft(gift) && inStock(gift.id);

/** The gifts her profit on the paid pieces covers, the most generous first. */
export function giftIdeas(lines: ShowcaseLine[], line: ShowcaseLine, buy: number, inStock: (id: string) => boolean): ShowcaseLine[] {
  const room = (line.profit ?? 0) * buy;
  return lines.filter((l) => l.price <= room && canGift(l, line.id, inStock)).sort((a, b) => b.price - a.price);
}

/** A copy to work on: a draft of its own, whatever the original does. A passed end is not carried over. */
export function copyOffer(offer: ShowcaseOffer, ids: string[], now: number, random?: number): ShowcaseOffer {
  const { paused: _, ...rest } = offer;
  return { ...rest, id: newOfferId(ids, now, random), draft: true, ends_at: offer.ends_at && Date.parse(offer.ends_at) > now ? offer.ends_at : null };
}

/** What the editor holds while she writes. Every kind keeps its own fields, so going back to one finds them. */
export type OfferForm = {
  kind: "discount" | "b1" | "b2" | "b3" | "gift"; product: string; gift: string; giftBuy: number; type: "percent" | "amount"; percent: string; amount: string; ends: string | null;
};
export const emptyForm = (ends: string | null): OfferForm =>
  ({ kind: "discount", product: "", gift: "", giftBuy: 1, type: "percent", percent: "", amount: "", ends });
export const formOf = (o: ShowcaseOffer): OfferForm => ({
  kind: o.kind === "bundle" ? (("b" + (o.buy_qty ?? 1)) as OfferForm["kind"]) : o.kind, product: o.product_id, gift: o.gift_product_id ?? "",
  giftBuy: o.kind === "gift" ? o.buy_qty ?? 1 : 1, type: o.discount_type ?? "percent",
  percent: o.discount_type === "percent" ? String(o.discount_value) : "", amount: o.discount_type === "amount" ? String(o.discount_value) : "", ends: o.ends_at,
});
/** The offer she wrote, with the chosen kind's fields and nothing of the others; null while something is missing. */
export function offerOf(form: OfferForm, id: string): ShowcaseOffer | null {
  if (!form.product || formProblem(form)) return null;
  const base = { id, product_id: form.product, ends_at: form.ends };
  if (form.kind === "discount") return { ...base, kind: "discount", discount_type: form.type, discount_value: Number(form[form.type]) };
  if (form.kind === "gift") return { ...base, kind: "gift", buy_qty: form.giftBuy, gift_product_id: form.gift };
  return { ...base, kind: "bundle", buy_qty: Number(form.kind[1]) };
}
/** What is still missing or wrong in it, in her words, with the field it belongs to. */
export function formProblem(form: OfferForm): { field: "product" | "value" | "gift"; text: string } | null {
  if (!form.product) return { field: "product", text: "اختاري المنتج" };
  if (form.kind === "discount") {
    const typed = form[form.type].trim(), n = Number(typed);
    if (!typed) return { field: "value", text: "اكتبي الخصم" };
    if (form.type === "percent" && (!Number.isInteger(n) || n < 1 || n > SHOWCASE_LIMITS.percent)) return { field: "value", text: `الخصم بين 1 و${SHOWCASE_LIMITS.percent}%` };
    if (form.type === "amount" && !(n > 0)) return { field: "value", text: "الخصم أكبر من صفر" };
  }
  if (form.kind === "gift" && !form.gift) return { field: "gift", text: "اختاري الهدية" };
  if (form.kind === "gift" && form.gift === form.product) return { field: "gift", text: "الهدية منتج آخر. للمنتج نفسه اختاري 1+1" };
  return null;
}

/** «كم سيدفع الزبون؟» and «كم سيبقى لي؟», for one piece of a discount or the whole deal of a free piece. */
export function offerFigures(offer: ShowcaseOffer, line: ShowcaseLine | undefined, gift: ShowcaseLine | undefined, now: number) {
  const check = previewOffer(offer, line, gift, now);
  return { check, per: offer.kind === "discount" ? "piece" as const : "deal" as const, paid: offer.kind === "discount" ? 1 : offer.buy_qty ?? 1,
    pays: check.offer_price ?? null, was: offer.kind === "discount" ? check.customer_price : null, left: check.profit_after ?? null, free: check.free_cost ?? null };
}
