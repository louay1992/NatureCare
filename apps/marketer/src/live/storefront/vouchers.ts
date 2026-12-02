// Goal vouchers on the marketer side: status, labels, the value a percent voucher gives on an order and which orders
// it can apply to. The server decides; these mirror its rules so the screen never offers what it would refuse.
import { formatMoney, formatQty } from "../../design/format.ts";
import type { Goal, GoalVoucher, Programme, VoucherOrder } from "../programme.ts";

export type VoucherStatus = "active" | "soon" | "used" | "expired" | "cancelled";
export type VoucherMeaning = "done" | "attention" | "problem" | "info";
const DAY = 86400000;
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/** The server status, with expiry re-checked against the clock and "soon" for the last three days. */
export function voucherStatus(v: GoalVoucher, now = Date.now()): VoucherStatus {
  if (v.state === "used" || v.status === "used") return "used";
  if (v.state === "cancelled" || v.status === "cancelled") return "cancelled";
  const end = Date.parse(v.expires_at);
  if (v.status === "expired" || !Number.isFinite(end) || end <= now) return "expired";
  return end - now <= 3 * DAY ? "soon" : "active";
}
export const voucherBadges: Record<VoucherStatus, { label: string; meaning: VoucherMeaning }> = {
  active: { label: "فعّالة", meaning: "done" },
  soon: { label: "تنتهي قريباً", meaning: "attention" },
  used: { label: "مستخدمة", meaning: "info" },
  expired: { label: "منتهية", meaning: "problem" },
  cancelled: { label: "ملغاة", meaning: "problem" },
};
/** A percent voucher may have no cap (admin vouchers) and a minimum order value. */
const capped = (v: { cap?: unknown }) => v.cap !== null && v.cap !== undefined && v.cap !== "";
const percentLimits = (v: { cap?: unknown; min_order?: unknown }) =>
  [capped(v) ? `حتى ${formatMoney(num(v.cap))}` : "", v.min_order ? `لطلب من ${formatMoney(num(v.min_order))}` : ""].filter(Boolean).join("، ");
/** What a voucher gives, in one line: for the voucher itself or for a goal that will issue one. */
export function voucherValue(v: { kind?: string | null; value?: unknown; cap?: unknown; min_order?: unknown } | null | undefined) {
  if (!v?.kind) return "";
  if (v.kind === "fixed") return `${formatMoney(num(v.value))} إلى رصيدك`;
  const limits = percentLimits(v);
  return `${formatQty(num(v.value))}% من سعر المسوّقة على طلب${limits ? `، ${limits}` : ""}`;
}
/** The same value split for a card: the amount or share stands out, the condition reads under it. */
export function voucherHeadline(v: { kind?: string | null; value?: unknown; cap?: unknown }) {
  return v.kind === "fixed" ? formatMoney(num(v.value)) : `${formatQty(num(v.value))}% من سعر المسوّقة`;
}
export function voucherDetail(v: { kind?: string | null; value?: unknown; cap?: unknown; min_order?: unknown }) {
  if (v.kind === "fixed") return "تُضاف إلى رصيدك";
  const limits = percentLimits(v);
  return `على طلب مسلَّم واحد${limits ? `، ${limits}` : ""}`;
}
export function goalVoucher(goal: Goal) {
  return goal.voucher_kind ? { kind: goal.voucher_kind, value: goal.voucher_value, cap: goal.voucher_cap, days: num(goal.voucher_days) } : null;
}
/** The credit of a percent voucher on an order, as the server computes it: a share of the base, rounded, capped. */
export function voucherCredit(v: GoalVoucher, order?: VoucherOrder | null) {
  if (v.kind === "fixed") return num(v.value);
  if (!order) return 0;
  const share = Math.round(num(order.base) * num(v.value)) / 100;
  return capped(v) ? Math.min(num(v.cap), share) : share;
}
/** Orders a percent voucher can apply to: delivered, placed after its issue and before its expiry, with a value of at
 * least its minimum order. */
export function voucherOrders(v: GoalVoucher, orders: VoucherOrder[] = []) {
  if (v.kind !== "percent") return [];
  const from = Date.parse(v.issued_at), to = Date.parse(v.expires_at), least = num(v.min_order);
  return orders.filter((o) => { const at = Date.parse(o.created_at); return at >= from && at < to && num(o.base) > 0 && num(o.base) >= least; })
    .sort((a, b) => voucherCredit(v, b) - voucherCredit(v, a) || b.order_no - a.order_no);
}
/** Usable vouchers first (nearest expiry first), then used, then expired and cancelled (latest first). */
export function sortedVouchers(data: Pick<Programme, "vouchers"> | null | undefined, now = Date.now()) {
  const rank: Record<VoucherStatus, number> = { soon: 0, active: 1, used: 2, expired: 3, cancelled: 4 };
  return [...(data?.vouchers ?? [])].sort((a, b) => {
    const sa = voucherStatus(a, now), sb = voucherStatus(b, now);
    if (sa !== sb) return rank[sa] - rank[sb];
    return sa === "active" || sa === "soon" ? Date.parse(a.expires_at) - Date.parse(b.expires_at) : Date.parse(b.used_at ?? b.cancelled_at ?? b.expires_at) - Date.parse(a.used_at ?? a.cancelled_at ?? a.expires_at);
  });
}
export function daysLeft(v: GoalVoucher, now = Date.now()) {
  return Math.max(0, Math.ceil((Date.parse(v.expires_at) - now) / DAY));
}
