// «الشحن والتسوية» on the captain's side (server: 20261205150000_shipping_captain_accounts, section 6).
// The owner's rule (5 December 2026): when the shipping company delivers a parcel, its price falls on the delivery
// captain who runs the shipping areas, as owed to NatureCare, like a delivery order. What the company owes him is
// between them: he records each payment he receives from a company and the orders it pays (with the fee it kept),
// follows the parcels not yet paid or not yet delivered, and searches any of his shipping orders to see whether it is
// paid. The administration does not settle with the companies. Nothing here decides money: these rules read what the
// server sent and check what the captain typed before it is sent (a courtesy; the server checks again).
import { ascii, money } from "./model.ts";
import { parseAmount } from "./invest-deposits.ts";

export type CarrierState = "due" | "in_flight" | "received" | "prepaid" | "written_off" | "settled_by_admin" | "closed" | "awaiting";
export type CarrierTab = "due" | "in_flight" | "received" | "payments";

export interface CarrierCount { count: number; total: number }
export interface CarrierDue extends CarrierCount { fees: number; net: number; overdue: number; oldest?: string | null }
export interface CarrierCompany {
  id: string;
  name: string;
  active: boolean;
  tracking_url?: string | null;
  remit_days: number;
  due: CarrierDue;
  in_flight: CarrierCount;
  received: CarrierCount & { last_on?: string | null };
}
export interface CarrierOverview {
  currency: string;
  as_of: string;
  /** His shipping balance: the price of the delivered shipping orders, owed to NatureCare. */
  owed_to_company: number;
  totals: { due: CarrierDue; in_flight: CarrierCount; received: CarrierCount };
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
  awaiting: { label: "لم يُسلَّم للشركة", tone: "neutral", icon: "box" },
  prepaid: { label: "مدفوع مسبقاً", tone: "success", icon: "wallet" },
  settled_by_admin: { label: "سوّته الإدارة سابقاً", tone: "neutral", icon: "checkc" },
  written_off: { label: "مشطوب سابقاً", tone: "neutral", icon: "undo" },
  closed: { label: "مُعاد أو ملغى", tone: "neutral", icon: "undo" },
};
/** The badge of an order's state; an unknown state from a later server reads as itself, never as a known one. */
export function carrierStateLook(state: string) {
  return looks[state as CarrierState] ?? { label: String(state || "—"), tone: "neutral" as Tone, icon: "info" };
}

const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const count = (v: any) => v && typeof v === "object" && num(v.count) && num(v.total);
/** The overview only in the contract's shape: a missing total is unknown, never zero. */
export function validCarrierOverview(x: any): CarrierOverview | undefined {
  if (!x || typeof x !== "object" || Array.isArray(x) || !num(x.owed_to_company) || !Array.isArray(x.companies)) return undefined;
  const t = x.totals;
  if (!t || !count(t.due) || !num(t.due.fees) || !num(t.due.net) || !count(t.in_flight) || !count(t.received)) return undefined;
  if (!x.companies.every((c: any) => c && typeof c.id === "string" && typeof c.name === "string" && count(c.due) && count(c.in_flight) && count(c.received))) return undefined;
  return x as CarrierOverview;
}
export function validCarrierOrders(x: any): CarrierOrderPage | undefined {
  return x && typeof x === "object" && num(x.total) && Array.isArray(x.rows) ? (x as CarrierOrderPage) : undefined;
}

/** The two balances of «حسابي». Shown to a captain who runs shipping areas, or who still holds shipping money after
 *  his areas moved; everyone else keeps the single balance. */
export function balanceSplit(o: { balance: number; scopes?: { delivery: number; shipping: number; shipping_officer: boolean } | null } | null | undefined) {
  const sc = o?.scopes;
  if (!sc || !num(sc.delivery) || !num(sc.shipping)) return null;
  if (!sc.shipping_officer && sc.shipping === 0) return null;
  return { delivery: sc.delivery, shipping: sc.shipping, officer: !!sc.shipping_officer };
}

/** The search as the server reads it: digits in ASCII, the order's # kept, spaces trimmed. */
export function carrierSearch(text: string) {
  return ascii(String(text ?? "")).replace(/\s+/g, " ").trim().slice(0, 60);
}

/** Received minus expected, in words. */
export function differenceWords(diff: number, currency = "ل.س") {
  const d = Math.round(diff * 100) / 100;
  if (d === 0) return "مطابق لصافي الطلبات";
  return d < 0 ? `أقل من الصافي بـ ${money(-d, currency)}` : `أكثر من الصافي بـ ${money(d, currency)}`;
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
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.receivedOn) || d.receivedOn > today) errors.date = "تاريخ القبض لا يكون بعد اليوم";
  if (String(d.note ?? "").trim().length > 500) errors.note = "الملاحظة حتى 500 حرف";
  gross = round2(gross); fees = round2(fees);
  const net = round2(gross - fees);
  return {
    ok: !Object.keys(errors).length, gross, fees, net, received,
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
