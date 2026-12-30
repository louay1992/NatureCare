// «حساب شركات الشحن» in words: what a company owes him in one line, how one parcel stands in its account and which figure counts there, how a
// payment stood against what was due, and what is left before one can be recorded. Amounts come from the server's answers; the checks are
// those of carrier-accounts.ts, and the server checks again.
import { carrierStateLook, lineFee, type CarrierDue, type CarrierFlagged, type CarrierOrder, type CarrierOverview, type CarrierPayment, type CarrierStatementDoc, type DraftCheck, type DraftLine } from "./carrier-accounts.ts";
import { countAr, ORDERS, type CountForms } from "./arabic.ts";
import { damascusDay } from "./operations34.ts";
import { DAYS, PARCELS, dayWords, stageWord, type Dues } from "./shipping-desk.ts";
import type { Order } from "./types";

export const PAYMENTS: CountForms = { one: "دفعة واحدة", two: "دفعتان", few: "دفعات", many: "دفعة" };
/** «الأمل للشحن» → «الأمل»: how he calls it. */
export const shortCompany = (name: string) => name.trim().split(/\s+/)[0];

export function companyOwes(due: Pick<CarrierDue, "count" | "overdue">): { say: string; late: string | null } {
  const n = due.count, l = due.overdue;
  return {
    say: !n ? "قبضت كل ما عليها" : `${countAr(n, ORDERS)} لم تقبض ${n === 1 ? "ثمنه" : n === 2 ? "ثمنهما" : "ثمنها"}`,
    late: !n || !l ? null : l === 1 ? "واحد\u00A0متأخر" : l === 2 ? "اثنان\u00A0متأخران" : l + "\u00A0متأخرة",
  };
}
export function flaggedSays(f: CarrierFlagged): { title: string; say: string } {
  const n = f.count, some = (k: number, one: string, two: string, many: string) => (k === 1 ? "واحد " + one : k === 2 ? "اثنان " + two : `${k} ${many}`);
  const alone = (one: string, two: string, many: string) => (n === 1 ? one : n === 2 ? two : many);
  return {
    title: `${countAr(n, PARCELS)} ${alone("عليه", "عليهما", "عليها")} مشكلة`,
    say: !f.disputed ? alone("ضائع", "ضائعان", "ضائعة") : !f.lost ? alone("متنازع عليه", "متنازع عليهما", "متنازع عليها")
      : `${some(f.lost, "ضائع", "ضائعان", "ضائعة")}، و${some(f.disputed, "متنازع عليه", "متنازع عليهما", "متنازع عليها")}`,
  };
}

const daysAgo = (at: string, now: number) => Math.max(0, Math.round((Date.parse(damascusDay(now)) - Date.parse(damascusDay(at))) / 864e5));
/** «منذ 9 أيام», or «اليوم». A number stays on the line of what it counts. */
export const agoWords = (at: string, now: number) => { const n = daysAgo(at, now); return n ? "منذ " + countAr(n, DAYS).replace(" ", "\u00A0") : "اليوم"; };
/** Whole days past the time the company has to pay; 0: not a whole day yet. */
export const daysLate = (r: Pick<CarrierOrder, "overdue" | "delivered_at">, now: number, remitDays: number) => (r.overdue && r.delivered_at && remitDays > 0 ? Math.max(0, daysAgo(r.delivered_at, now) - remitDays) : 0);
/** What the company keeps for one parcel: what it kept, or its usual fee; null: not known. */
export const feeOf = (r: CarrierOrder) => (r.payment ? Number(r.payment.fee) : r.expected_fee == null ? null : Number(r.expected_fee));
export const netOf = (r: CarrierOrder) => Math.max(0, Math.round((Number(r.cod_amount) - (feeOf(r) ?? 0)) * 100) / 100);

export type AccountSay = {
  /** What matters about it, said first and strongly. */ strong?: string; rest: string;
  /** The colour of its number, as in every list of orders. */ tone: "" | "wait" | "stop" | "free" | "off";
  /** The figure at its end: what the company pays him for it once delivered, else what it collects. null: it pays him nothing for it. */ amount: number | null;
};
export function accountSay(r: CarrierOrder, now: number, remitDays: number): AccountSay {
  const collects = Number(r.cod_amount) > 0 ? Number(r.cod_amount) : null;
  if (r.flag) return { strong: carrierStateLook(r.flag.kind).label, rest: r.flag.note, tone: "stop", amount: collects };
  if (r.payment) return { rest: "قبضته ضمن الدفعة " + r.payment.payment_no, tone: "", amount: netOf(r) };
  if (r.state === "due") {
    const took = r.delivered_at ? "استلمه " + agoWords(r.delivered_at, now) : "استلمه الزبون", late = daysLate(r, now, remitDays);
    return { ...(r.overdue ? { strong: "متأخرة" + (late ? " " + countAr(late, DAYS) : "") } : null), rest: took, tone: r.overdue ? "wait" : "", amount: netOf(r) };
  }
  if (r.state === "in_flight") {
    const stands = r.stage ? stageWord({ shipping_stage: r.stage, status: r.status } as Order) : carrierStateLook(r.state).label, since = r.handed_at ? agoWords(r.handed_at, now) : "";
    return { rest: !since ? stands : r.stage === "handed_to_carrier" ? `${stands} ${since}` : `${stands}، سلّمته لها ${since}`, tone: "free", amount: collects };
  }
  if (r.state === "prepaid") return { rest: "دفع الزبون للإدارة مسبقاً", tone: "", amount: null };
  if (r.state === "returning") return { rest: "في طريق الرجوع إليك", tone: "off", amount: null };
  if (r.state === "awaiting") return { rest: "لم تسلّمه للشركة بعد", tone: "off", amount: null };
  return { rest: carrierStateLook(r.state).label, tone: "off", amount: null };
}

/** What his accounts say of the parcels on his desk: `rows` are the orders read so far, in any state. */
export function duesOf(overview: CarrierOverview | null, rows: CarrierOrder[], now: number): Dues {
  const companies = Object.fromEntries((overview?.companies ?? []).map((x) => [x.id, { count: x.due.count, net: x.due.net, late: x.due.overdue }]));
  const remit = Object.fromEntries((overview?.companies ?? []).map((x) => [x.id, x.remit_days]));
  return {
    companies,
    unpaid: new Map(rows.filter((r) => r.state === "due").map((r) => [r.id, { net: netOf(r), late: daysLate(r, now, remit[r.company_id] ?? 0) }])),
    paid: new Map(rows.flatMap((r) => (r.payment ? [[r.id, { id: r.payment.id, no: r.payment.payment_no }] as const] : []))),
    marked: new Map(rows.flatMap((r) => (r.flag ? [[r.id, r.flag.kind] as const] : []))),
  };
}

export { dayWords };
export function paymentSays(p: CarrierPayment, amount: (n: number) => string) {
  const d = Number(p.difference), stood = p.voided_at ? "" : d === 0 ? "مطابقة" : `${d < 0 ? "أقل" : "أكثر"} بـ ${amount(Math.abs(d))}`;
  return [dayWords(p.received_on), countAr(Number(p.orders ?? p.items?.length ?? 0), ORDERS), stood].filter(Boolean).join("، ");
}

/** Why he may have received less or more than was due. */
export const differenceReasons = (diff: number) => (diff < 0 ? ["خصمت الشركة رسوماً أعلى", UNPAID, "ستدفع الباقي لاحقاً"] : diff > 0 ? ["ردّت الشركة رسوماً سابقة", "دفعت عن طلب آخر", "سبب آخر"] : []);
export const UNPAID = "لم تدفع عن أحد الطلبات";
/** The reason stands first in the payment's own note: the server keeps one text for both. */
export const noteWith = (reason: string, note: string) => [reason.trim(), note.trim()].filter(Boolean).join("، ");

export type DraftLeft = { at: "orders" | "fee" | "amount" | "date" | "reason" | "note"; say: string };
/** The first thing still missing before the payment can be recorded; null: nothing. */
export function draftLeft(check: DraftCheck, lines: DraftLine[], reason: string, note: string): DraftLeft | null {
  const e = check.errors;
  if (e.orders || e.company) return { at: "orders", say: "اختر الطلبات التي دفعت عنها" };
  if (e.too_many) return { at: "orders", say: e.too_many };
  const bad = lines.find((l) => check.feeErrors[l.order.id]);
  if (bad) { const fee = lineFee(bad); return { at: "fee", say: fee === null || fee < 0 ? `اكتب رسوم الطلب ${bad.order.order_no} بالأرقام` : `رسوم الطلب ${bad.order.order_no} أكبر من مبلغه` }; }
  if (e.amount) return { at: "amount", say: e.amount };
  if (e.date) return { at: "date", say: e.date };
  if (check.difference && !noteWith(reason, note)) return { at: "reason", say: `قل لماذا قبضت ${check.difference < 0 ? "أقل" : "أكثر"}` };
  if (e.note) return { at: "note", say: e.note };
  if (noteWith(check.difference ? reason : "", note).length > 500) return { at: "note", say: "الملاحظة مع السبب حتى 500 حرف" };
  return null;
}

/** The same statement with dots where every amount stands. */
export const maskedStatement = (doc: CarrierStatementDoc): CarrierStatementDoc => ({ ...doc, masked: true });
