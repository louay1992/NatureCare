// «الشحن والتسوية» on the captain's side (server: 20261205150000_shipping_captain_accounts, section 6).
// The owner's rule (5 December 2026): when the shipping company delivers a parcel, its price falls on the delivery
// captain who runs the shipping areas, as owed to NatureCare, like a delivery order. What the company owes him is
// between them: he records each payment he receives from a company and the orders it pays (with the fee it kept),
// follows the parcels not yet paid or not yet delivered, and searches any of his shipping orders to see whether it is
// paid. The administration does not settle with the companies. Nothing here decides money: these rules read what the
// server sent and check what the captain typed before it is sent (a courtesy; the server checks again).
import { ascii, money } from "./model.ts";
import { parseAmount } from "./invest-deposits.ts";

export type CarrierState = "due" | "in_flight" | "returning" | "received" | "prepaid" | "written_off" | "settled_by_admin" | "closed" | "awaiting"
  | "lost" | "disputed";
export type CarrierTab = "due" | "in_flight" | "flagged" | "received" | "payments";
/** A parcel he marked with the company (20261205210000_carrier_order_flags): lost, or disputed. */
export type FlagKind = "lost" | "disputed";
export interface CarrierFlagged { count: number; lost: number; disputed: number; total: number }
export interface CarrierFlag { id: string; kind: FlagKind; note: string; base_state: string; flagged_at: string; updated_at?: string }

export interface CarrierCount { count: number; total: number }
/** What the companies paid: `count` is the paid orders and `total` the amounts received; `payments` is how many
 *  payments carried them (a server from before that field sends none). */
export interface CarrierReceived extends CarrierCount { payments?: number }
export interface CarrierDue extends CarrierCount { fees: number; net: number; overdue: number; oldest?: string | null }
export interface CarrierCompany {
  id: string;
  name: string;
  active: boolean;
  tracking_url?: string | null;
  remit_days: number;
  due: CarrierDue;
  in_flight: CarrierCount;
  /** The parcels he marked lost or disputed (a server from before the marks sends none). */
  flagged?: CarrierFlagged;
  received: CarrierReceived & { last_on?: string | null };
}
export interface CarrierOverview {
  currency: string;
  as_of: string;
  /** His shipping balance: the price of the delivered shipping orders, owed to NatureCare. */
  owed_to_company: number;
  totals: { due: CarrierDue; in_flight: CarrierCount; flagged?: CarrierFlagged; received: CarrierReceived };
  companies: CarrierCompany[];
}
export interface CarrierOrder {
  id: string;
  order_no: number;
  customer_name: string;
  customer_phone?: string | null;
  status: string;
  stage?: string | null;
  state: CarrierState | string;
  waybill_no?: string | null;
  company_id: string;
  company_name: string;
  tracking_url?: string | null;
  province?: string | null;
  area?: string | null;
  total: number;
  items_total: number;
  owed_amount: number;
  /** What the company collects from the customer (zero for a prepaid order). */
  cod_amount: number;
  /** The company's usual fee for the order, from its tariff. */
  expected_fee: number | null;
  payment_method?: string | null;
  handed_at?: string | null;
  delivered_at?: string | null;
  created_at: string;
  overdue: boolean;
  payment?: { id: string; payment_no: number; received_on: string; fee: number } | null;
  /** His mark, while the parcel is lost or disputed. */
  flag?: CarrierFlag | null;
}
export interface CarrierOrderPage { total: number; offset: number; rows: CarrierOrder[] }
export interface CarrierPaymentItem { order_id: string; order_no: number; customer_name: string; waybill_no?: string | null; cod_amount: number; fee: number; net: number }
export interface CarrierPayment {
  id: string;
  payment_no: number;
  company_id: string;
  company_name: string;
  received_on: string;
  received_amount: number;
  gross_amount: number;
  fees_total: number;
  expected_net: number;
  difference: number;
  note?: string | null;
  created_at: string;
  voided_at?: string | null;
  void_reason?: string | null;
  /** The orders of a payment (its detail); a list row carries their count in `orders`. */
  items?: CarrierPaymentItem[];
  orders?: number;
}

export const carrierPageSize = 30;
/** captain_carrier_payments answers 50 payments a page. */
export const carrierPaymentPageSize = 50;
export const carrierTabs: { key: CarrierTab; label: string }[] = [
  { key: "due", label: "لم تُقبض" },
  { key: "in_flight", label: "لم تصل" },
  { key: "received", label: "مقبوضة" },
  { key: "payments", label: "الدفعات" },
];

type Tone = "info" | "success" | "warning" | "danger" | "neutral";
const looks: Record<CarrierState, { label: string; tone: Tone; icon: string }> = {
  due: { label: "غير مقبوض", tone: "warning", icon: "hourglass" },
  received: { label: "مقبوض", tone: "success", icon: "checkc" },
  in_flight: { label: "لم يصل بعد", tone: "info", icon: "truck" },
  // On its way back from the company (a return started): not counted with the parcels on their way to the customer.
  returning: { label: "في طريق الرجوع", tone: "neutral", icon: "undo" },
  awaiting: { label: "لم يُسلَّم للشركة", tone: "neutral", icon: "box" },
  prepaid: { label: "مدفوع مسبقاً", tone: "success", icon: "wallet" },
  settled_by_admin: { label: "سوّته الإدارة سابقاً", tone: "neutral", icon: "checkc" },
  written_off: { label: "مشطوب سابقاً", tone: "neutral", icon: "undo" },
  closed: { label: "مُعاد أو ملغى", tone: "neutral", icon: "undo" },
  // Marked by him: kept in view, apart from the ordinary unpaid parcels and the ones on their way.
  lost: { label: "ضائع", tone: "danger", icon: "search" },
  disputed: { label: "متنازع عليه", tone: "warning", icon: "info" },
};
/** The badge of an order's state; an unknown state from a later server reads as itself, never as a known one. */
export function carrierStateLook(state: string) {
  return looks[state as CarrierState] ?? { label: String(state || "—"), tone: "neutral" as Tone, icon: "info" };
}

const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const count = (v: any) => v && typeof v === "object" && num(v.count) && num(v.total);
/** Marks are optional (an older server sends none); when sent, they must be whole. */
const flaggedOk = (v: any) => v === undefined || (count(v) && num(v.lost) && num(v.disputed));
/** The overview only in the contract's shape: a missing total is unknown, never zero. */
export function validCarrierOverview(x: any): CarrierOverview | undefined {
  if (!x || typeof x !== "object" || Array.isArray(x) || !num(x.owed_to_company) || !Array.isArray(x.companies)) return undefined;
  const t = x.totals;
  if (!t || !count(t.due) || !num(t.due.fees) || !num(t.due.net) || !count(t.in_flight) || !count(t.received) || !flaggedOk(t.flagged)) return undefined;
  if (!x.companies.every((c: any) => c && typeof c.id === "string" && typeof c.name === "string" && count(c.due) && count(c.in_flight) && count(c.received)
    && flaggedOk(c.flagged))) return undefined;
  return x as CarrierOverview;
}
export function validCarrierOrders(x: any): CarrierOrderPage | undefined {
  return x && typeof x === "object" && num(x.total) && Array.isArray(x.rows) ? (x as CarrierOrderPage) : undefined;
}
/** A page of payments: `total` when the server counts them, otherwise unknown (never taken as the rows' length). */
export interface CarrierPaymentPage { total: number | null; rows: CarrierPayment[] }
export function validCarrierPayments(x: any): CarrierPaymentPage | undefined {
  if (!x || typeof x !== "object" || Array.isArray(x) || !Array.isArray(x.rows)) return undefined;
  return { total: num(x.total) ? x.total : null, rows: x.rows };
}
/** Whether «عرض المزيد» stays under the payments: by the server's count when it sends one, else while the last page
 *  came full (a full page may have more after it). */
export function morePayments(shown: number, last: CarrierPaymentPage) {
  return last.total != null ? shown < last.total : last.rows.length >= carrierPaymentPageSize;
}
/** The next page added under the list; a row already shown (the list moved between pages) is not shown twice. */
export function appendById<T extends { id: string }>(shown: T[], page: T[]) {
  const seen = new Set(shown.map((r) => r.id));
  return [...shown, ...page.filter((r) => !seen.has(r.id))];
}

/** The two balances of «حسابي». Shown to a captain who runs shipping areas, or who still holds shipping money after
 *  his areas moved; everyone else keeps the single balance. */
export function balanceSplit(o: { balance: number; scopes?: { delivery: number; shipping: number; shipping_officer: boolean } | null } | null | undefined) {
  const sc = o?.scopes;
  if (!sc || !num(sc.delivery) || !num(sc.shipping)) return null;
  if (!sc.shipping_officer && sc.shipping === 0) return null;
  return { delivery: sc.delivery, shipping: sc.shipping, officer: !!sc.shipping_officer };
}

/** The search as typed: digits in ASCII, the order's # kept, spaces collapsed and trimmed. A waybill keeps its dashes
 *  and spaces («ZJ-0031», «100-2345», «123 456 789»): the server finds it inside the stored waybill as it is. The
 *  invisible direction marks a pasted number carries are dropped. */
export function carrierSearch(text: string) {
  return ascii(String(text ?? "")).replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .replace(/\s+/g, " ").trim().slice(0, 60);
}
/** Received minus expected, in words; the amount goes through the screen's formatter, so a hidden balance stays hidden. */
export function differenceWords(diff: number, amount: (n: number) => string) {
  const d = Math.round(diff * 100) / 100;
  if (d === 0) return "مطابق لصافي الطلبات";
  return d < 0 ? `أقل من الصافي بـ ${amount(-d)}` : `أكثر من الصافي بـ ${amount(d)}`;
}
/** Every amount of «الشحن والتسوية» goes through this: masked while the captain hides his balance. */
export function carrierAmount(hidden: boolean, currency: string) {
  return (n: number) => (hidden ? "••••" : money(n, currency));
}
/** An older server refuses a second void of the same payment with this message; a newer one returns the payment.
 *  Either way the payment is voided (a retry after a reply that never arrived). Read without the short vowels. */
export function alreadyVoided(message: string) {
  return String(message ?? "").replace(/[\u064B-\u0652]/g, "").replace(/[أإآ]/g, "ا").includes("الغيت من قبل");
}

/** A real calendar day written YYYY-MM-DD (Arabic digits read): 2026-02-30 and 2026-1-5 are not. The day, or null. */
export function calendarDay(text: string) {
  const t = ascii(String(text ?? "")).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const at = new Date(Date.UTC(y, mo - 1, d));
  return at.getUTCFullYear() === y && at.getUTCMonth() === mo - 1 && at.getUTCDate() === d ? t : null;
}

export interface DraftLine { order: CarrierOrder; feeText: string }
export type DraftError = "company" | "orders" | "too_many" | "amount" | "date" | "fee" | "note";
export interface DraftCheck {
  ok: boolean;
  gross: number;
  fees: number;
  net: number;
  received: number | null;
  difference: number | null;
  /** The day of receipt as it is sent (digits in ASCII), or null when it is not a real day. */
  receivedOn: string | null;
  errors: Partial<Record<DraftError, string>>;
  /** The fee error, by order id. */
  feeErrors: Record<string, string>;
}
const round2 = (n: number) => Math.round(n * 100) / 100;
/** The fee of a line: its typed text, or the company's usual fee when left empty. */
export function lineFee(line: DraftLine): number | null {
  const t = String(line.feeText ?? "").trim();
  if (!t) return line.order.expected_fee ?? 0;
  return parseAmount(t);
}
/** A payment the captain is about to record: totals as he types, and every error in his words. */
export function checkDraft(d: { company: string | null; receivedText: string; receivedOn: string; lines: DraftLine[]; note: string; today?: string }): DraftCheck {
  const errors: DraftCheck["errors"] = {}, feeErrors: Record<string, string> = {};
  let gross = 0, fees = 0;
  if (!d.company) errors.company = "اختر شركة الشحن";
  if (!d.lines.length) errors.orders = "اختر الطلبات التي تشملها الدفعة";
  if (d.lines.length > 500) errors.too_many = "الدفعة الواحدة حتى 500 طلب";
  for (const l of d.lines) {
    const fee = lineFee(l);
    gross += Number(l.order.cod_amount) || 0;
    if (fee === null || fee < 0) feeErrors[l.order.id] = "رسوم غير صالحة";
    else if (fee > l.order.cod_amount) feeErrors[l.order.id] = "الرسوم أكبر من مبلغ الطلب";
    else fees += fee;
  }
  if (Object.keys(feeErrors).length) errors.fee = "صحّح رسوم الطلبات المعلّمة";
  const received = String(d.receivedText ?? "").trim() ? parseAmount(d.receivedText) : null;
  if (received === null) errors.amount = String(d.receivedText ?? "").trim() ? "اكتب المبلغ بالأرقام" : "اكتب المبلغ الذي قبضته";
  const today = d.today ?? new Date().toISOString().slice(0, 10);
  const receivedOn = calendarDay(d.receivedOn);
  if (!receivedOn) errors.date = "اكتب تاريخاً صحيحاً";
  else if (receivedOn > today) errors.date = "تاريخ القبض لا يكون بعد اليوم";
  if (String(d.note ?? "").trim().length > 500) errors.note = "الملاحظة حتى 500 حرف";
  gross = round2(gross); fees = round2(fees);
  const net = round2(gross - fees);
  return {
    ok: !Object.keys(errors).length, gross, fees, net, received, receivedOn,
    difference: received === null ? null : round2(received - net), errors, feeErrors,
  };
}
/** What is sent: a fee left empty is sent empty, so the server applies the company's tariff itself. */
export function draftItems(lines: DraftLine[]) {
  return lines.map((l) => {
    const t = String(l.feeText ?? "").trim();
    return t ? { order_id: l.order.id, fee: parseAmount(t) } : { order_id: l.order.id };
  });
}
/** Orders a payment can include: delivered by the company, not paid yet, for the chosen company. */
export function payable(rows: CarrierOrder[], company: string | null) {
  return rows.filter((r) => r.state === "due" && (!company || r.company_id === company));
}
/** The overview's first company with money to collect, else the only company. */
export function defaultCompany(o: CarrierOverview | undefined | null) {
  if (!o) return null;
  return o.companies.find((c) => c.due.count > 0)?.id ?? (o.companies.length === 1 ? o.companies[0].id : null);
}
/** A count of orders in Arabic. */
export function ordersWord(n: number) {
  return n === 0 ? "لا طلبات" : n === 1 ? "طلب واحد" : n === 2 ? "طلبان" : n <= 10 ? `${n} طلبات` : `${n} طلباً`;
}
/** A count of payments in Arabic. */
export function paymentsWord(n: number) {
  return n === 0 ? "لا دفعات" : n === 1 ? "دفعة واحدة" : n === 2 ? "دفعتان" : n <= 10 ? `${n} دفعات` : `${n} دفعة`;
}

// ───────── Lost and disputed parcels ─────────
export const flagKinds: { key: FlagKind; label: string; hint: string }[] = [
  { key: "lost", label: "ضائع", hint: "الشركة لا تجد الطرد" },
  { key: "disputed", label: "متنازع عليه", hint: "خلاف مع الشركة على الطرد أو مبلغه أو رسومه" },
];
/** A parcel the company holds or has not paid him yet; a marked one is changed or cleared instead. */
export function flaggable(r: Pick<CarrierOrder, "state">) {
  return r.state === "due" || r.state === "in_flight" || r.state === "returning";
}
/** What he typed for a mark, checked before it is sent (the server checks again); the error in his words, or null. */
export function checkFlag(d: { kind: FlagKind | null; note: string }) {
  if (!d.kind) return "اختر: ضائع أو متنازع عليه";
  const n = String(d.note ?? "").trim();
  if (!n) return "اكتب ما حدث مع الطرد";
  if (n.length > 300) return "الملاحظة حتى 300 حرف";
  return null;
}
/** The tabs: «معلّمة» while some parcel is marked, or while he is on it. */
export function carrierTabsFor(flagged: CarrierFlagged | null | undefined, current: CarrierTab) {
  const show = (flagged?.count ?? 0) > 0 || current === "flagged";
  const tabs = [...carrierTabs];
  if (show) tabs.splice(2, 0, { key: "flagged", label: "معلّمة" });
  return tabs;
}

// ───────── The statement of a company ─────────
export interface CarrierStatementRow {
  order_no: number; customer: string; waybill: string; state: string; handed: string; delivered: string;
  amount: number; fee: number | null; net: number | null; payment: string; note: string;
}
export interface CarrierStatementPayment {
  payment_no: number; received_on: string; orders: number; gross: number; fees: number; expected: number; received: number; difference: number;
  state: string; note: string;
}
export interface CarrierStatementDoc {
  reference: string; title: string; captain: string; currency: string; issued_at: string;
  totals: { label: string; amount: number; count?: number }[];
  orders: CarrierStatementRow[]; payments: CarrierStatementPayment[];
}
/** A moment as its Damascus day (the statement's dates). */
function damascus(at: string | null | undefined) {
  if (!at) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(at)) return at;
  const d = new Date(new Date(at).getTime() + 3 * 3600_000);
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}
/** Every parcel of a company that reached it (any state), each with its fee and net where known, its payments, and the
 *  same totals as the screen. `company` null: every company. */
export function carrierStatement(a: { overview: CarrierOverview; company: string | null; captain: string; orders: CarrierOrder[]; payments: CarrierPayment[]; issuedAt: string }): CarrierStatementDoc {
  const c = a.company ? a.overview.companies.find((x) => x.id === a.company) : null;
  const sc = c ?? a.overview.totals;
  const at = new Date(new Date(a.issuedAt).getTime() + 3 * 3600_000).toISOString();
  const reference = `NC-SH-${at.slice(0, 10).replace(/-/g, "")}-${at.slice(11, 13)}${at.slice(14, 16)}`;
  const reached = a.orders.filter((r) => (!a.company || r.company_id === a.company) && r.state !== "awaiting" && !(r.state === "closed" && !r.handed_at));
  const orders = reached.map((r): CarrierStatementRow => {
    const fee = r.state === "received" && r.payment ? Number(r.payment.fee) : r.state === "due" && r.expected_fee != null ? Number(r.expected_fee) : null;
    const amount = Number(r.cod_amount) || 0;
    return {
      order_no: r.order_no, customer: r.customer_name, waybill: r.waybill_no ?? "", state: carrierStateLook(r.state).label,
      handed: damascus(r.handed_at), delivered: damascus(r.delivered_at), amount, fee, net: fee === null ? null : Math.round((amount - fee) * 100) / 100,
      payment: r.payment ? `#${r.payment.payment_no} · ${r.payment.received_on}` : "",
      note: r.flag?.note ?? (r.overdue ? "متأخر عن مدة التحويل" : ""),
    };
  });
  const payments = a.payments.filter((p) => !a.company || p.company_id === a.company).map((p): CarrierStatementPayment => ({
    payment_no: p.payment_no, received_on: p.received_on, orders: Number(p.orders ?? p.items?.length ?? 0), gross: Number(p.gross_amount),
    fees: Number(p.fees_total), expected: Number(p.expected_net), received: Number(p.received_amount), difference: Number(p.difference),
    state: p.voided_at ? "ملغاة: " + (p.void_reason ?? "") : "سارية", note: p.note ?? "",
  }));
  return {
    reference, title: c ? c.name : "كل شركات الشحن", captain: a.captain, currency: a.overview.currency, issued_at: a.issuedAt,
    totals: [
      { label: "لم تُقبض", amount: Number(sc.due.total), count: sc.due.count },
      { label: "صافي متوقع", amount: Number(sc.due.net) },
      { label: "لم تصل", amount: Number(sc.in_flight.total), count: sc.in_flight.count },
      { label: "ضائعة أو متنازع عليها", amount: Number(sc.flagged?.total ?? 0), count: sc.flagged?.count ?? 0 },
      { label: "مقبوض من الشركة", amount: Number(sc.received.total), count: sc.received.count },
    ],
    orders, payments,
  };
}
