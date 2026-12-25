import type { Place } from "../model.ts";

export const walletFilters = {
  all: "الكل", sales: "أرباح المبيعات", rewards: "المكافآت", deductions: "الخصومات",
  returns: "المرتجعات", purchases: "مشترياتي الشخصية", withdrawals: "طلبات القبض", deposits: "الإيداعات", ads: "الإعلانات", telecom: "خدمات الاتصالات",
} as const;
export type WalletFilter = keyof typeof walletFilters;
type LedgerKind = Exclude<WalletFilter, "all"> | "other";

const entries: Record<string, [LedgerKind, string]> = {
  personal_order_purchase: ["purchases", "شراء منتجات وتوصيل"],
  personal_order_hold: ["purchases", "حجز شراء منتجات وتوصيل"],
  personal_order_release: ["purchases", "فك حجز طلب شخصي"],
  personal_order_refund: ["purchases", "استرداد ثمن منتجات"],
  telecom_hold: ["telecom", "خدمات الاتصالات"],
  telecom_release: ["telecom", "فك حجز اتصالات"],
  telecom_refund: ["telecom", "استرداد اتصالات"],
  ad_campaign_hold: ["ads", "حجز ميزانية إعلان"],
  ad_campaign_capture: ["ads", "مصروف إعلان"],
  ad_campaign_release: ["ads", "فك حجز إعلان"],
  order_profit: ["sales", "ربح طلب مسلّم"],
  exchange_profit: ["sales", "تسوية ربح التبديل"], exchange_fee: ["deductions", "أجرة التبديل"],
  order_return: ["returns", "عكس ربح طلب مرتجع"],
  admin_reward: ["rewards", "مكافأة من الإدارة"],
  team_reward_in: ["rewards", "مكافأة من المشرفة"],
  team_reward_out: ["rewards", "مكافأة فريق"],
  admin_deduction: ["deductions", "حسم من الإدارة"],
  withdrawal_release: ["withdrawals", "إعادة مبلغ طلب قبض"],
  deposit: ["deposits", "إيداع"],
  courier_deposit: ["deposits", "إيداع عبر مندوب توصيل"],
  courier_reversal: ["deposits", "تصحيح إيداع نقدي"],
  shamcash_deposit: ["deposits", "إيداع عبر شام كاش"],
  admin_deposit: ["deposits", "إيداع من الإدارة"],
  // Transfers between the financial balance and the investment wallet (docs/investment/server-contract.md, section 2).
  // They sit under «الكل» only: no new filter appears in the statement while the section is off.
  invest_transfer_out: ["other", "تحويل إلى محفظة استثماراتي"],
  invest_transfer_in: ["other", "تحويل من محفظة استثماراتي"],
  // «تحدّي الفريق»: the supervisor's prize is held when she announces, comes back if the challenge ends without a
  // payout, and reaches each marketer as her share.
  challenge_hold: ["rewards", "حجز جائزة تحدّي الفريق"],
  challenge_release: ["rewards", "عودة جائزة تحدّي الفريق"],
  challenge_share: ["rewards", "حصتكِ من جائزة تحدّي الفريق"],
};
const paymentStates: Record<string, string> = { pending: "قيد المراجعة", paid: "تم الصرف", rejected: "مرفوض" };


export type Withdrawal = {
  id: string; amount: number; status: string; requested_at: string;
  request_no?: number | null; fee?: number; net?: number; stage?: string | null;
  area_id?: string | null; area?: string | null; captain?: string | null;
  decided_at?: string | null; note?: string | null;
  recipient_name?: string | null; recipient_phone?: string | null; recipient_note?: string | null;
  events?: { kind: string; note?: string | null; at: string }[];
  revision?: number; cancelled_by_owner?: boolean; stage_note?: string | null; stage_at?: string | null;
};
const pickupStages: Record<string, string> = { in_progress: "قيد التنفيذ", no_answer: "لم يتم الرد", closed: "مغلق", other: "ملاحظة من الكابتن" };
function pickupState(request: Withdrawal) {
  if (request.cancelled_by_owner) return "ملغى بطلبك";
  if (request.status === "paid" && request.area_id) return "تم التسليم";
  if (request.status !== "pending" || request.fee == null) return paymentStates[request.status] ?? "الحالة غير متاحة";
  if (request.stage) return pickupStages[request.stage] ?? "قيد التنفيذ";
  return request.captain ? "قيد الانتظار" : "قيد الانتظار · بانتظار الإسناد";
}

export type TelecomStatementDetail = {
  ref: string; phone: string; title: string; state: string; movement: string;
  service: "syriatel" | "syriatel_bill" | "mtn_bill" | "syriatel_cash" | "mtn" | "mtn_cash";
  status: "wait" | "accept" | "reject" | "refunded"; face: number; price: number;
};
export type WalletStatement = {
  balance: number;
  held: number;
  ads_held?: number;
  telecom_available?: boolean;
  telecom_cursor?: { at: string; id: string } | null;
  telecom_held?: number;
  settings: { enabled: boolean; min: number; note: string; fee?: number; pickup_version?: number };
  recipient?: { name: string; phone: string };
  last_area?: Place | null;
  entries: { id: number; kind: string; amount: number; order_no?: number | null; reason?: string | null; at: string;
    /** On `invest_transfer_out` / `invest_transfer_in`: the transfer whose receipt `invest_transfer_receipt` returns. */
    telecom?: TelecomStatementDetail; balance_before?: number; balance_after?: number;
    invest_transfer_id?: string | null; ad_campaign_id?: string | null }[];
  withdrawals: Withdrawal[];
};
export function walletFilterKeys(statement: WalletStatement): WalletFilter[] {
  return (Object.keys(walletFilters) as WalletFilter[]).filter((key) =>
    (key !== "ads" && key !== "telecom") || (key === "telecom" && !!statement.telecom_cursor) || statement.entries.some((entry) => entries[entry.kind]?.[0] === key));
}

export type WalletRecord = { id: string; family: LedgerKind; kind?: string; label: string; reference?: string; amount: number; at: string; detail?: string | null; state?: string; status?: string; requested?: string; withdrawal?: Withdrawal;
  /** The internal transfer behind this row, when it is one: its receipt opens from the row's sheet. */
  telecom?: TelecomStatementDetail; before?: number; after?: number; investTransfer?: string };

export function pickupMoment(withdrawal: Withdrawal): string {
  return [withdrawal.requested_at, withdrawal.stage_at, withdrawal.decided_at, ...(withdrawal.events ?? []).map((event) => event.at)]
    .filter((value): value is string => !!value && Number.isFinite(Date.parse(value)))
    .reduce((latest, value) => !latest || Date.parse(value) > Date.parse(latest) ? value : latest, "") || withdrawal.requested_at;
}

export function pickupRecords(withdrawals: Withdrawal[]): WalletRecord[] {
  return withdrawals.map((w) => ({
    id: w.id, family: "withdrawals", label: "طلب قبض", state: pickupState(w),
    reference: w.request_no ? `طلب قبض ${w.request_no}` : undefined,
    amount: w.amount, at: pickupMoment(w), requested: w.requested_at, status: w.status, detail: w.note, withdrawal: w,
  }));
}

export function walletRecords(statement: WalletStatement, filter: WalletFilter): WalletRecord[] {
  const ledger = statement.entries.filter((e) => e.kind !== "withdrawal").map((e): WalletRecord => {
    const [family, label] = entries[e.kind] ?? ["other", "حركة رصيد"];
    if (family === "telecom" && e.telecom) {
      const t = e.telecom;
      return { id: String(e.id), family, kind: e.kind, label: t.title, reference: t.ref, state: t.state, status: t.status,
        amount: e.amount, at: e.at, telecom: t, before: e.balance_before, after: e.balance_after };
    }
    // The order number is its own line: inside the title it wrapped mid-reference on narrow phones.
    return { id: String(e.id), family, kind: e.kind, label, reference: e.order_no ? `طلب ${e.order_no}` : e.ad_campaign_id ? `حملة ${e.ad_campaign_id.slice(0, 8).toUpperCase()}` : undefined,
      amount: e.amount, at: e.at, detail: e.reason, ...(e.invest_transfer_id ? { investTransfer: e.invest_transfer_id } : {}) };
  });
  return [...ledger, ...pickupRecords(statement.withdrawals)].filter((row) => filter === "all" || row.family === filter)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
