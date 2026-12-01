// Goal vouchers on the marketer side: status, labels, the value a percent voucher gives on an order and which orders
// it can apply to. The server decides; these mirror its rules so the screen never offers what it would refuse.
import { formatMoney, formatQty } from "../../design/format.ts";
import type { Goal, GoalVoucher, Programme, VoucherOrder } from "../programme.ts";

export type VoucherStatus = "active" | "soon" | "used" | "expired";
export type VoucherMeaning = "done" | "attention" | "problem" | "info";
const DAY = 86400000;
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/** The server status, with expiry re-checked against the clock and "soon" for the last three days. */
export function voucherStatus(v: GoalVoucher, now = Date.now()): VoucherStatus {
  if (v.state === "used" || v.status === "used") return "used";
  const end = Date.parse(v.expires_at);
  if (v.status === "expired" || !Number.isFinite(end) || end <= now) return "expired";
  return end - now <= 3 * DAY ? "soon" : "active";
}
export const voucherBadges: Record<VoucherStatus, { label: string; meaning: VoucherMeaning }> = {
  active: { label: "فعّالة", meaning: "done" },
  soon: { label: "تنتهي قريباً", meaning: "attention" },
  used: { label: "مستخدمة", meaning: "info" },
  expired: { label: "منتهية", meaning: "problem" },
};
/** What a voucher gives, in one line: for the voucher itself or for a goal that will issue one. */
export function voucherValue(v: { kind?: string | null; value?: unknown; cap?: unknown } | null | undefined) {
  if (!v?.kind) return "";
  if (v.kind === "fixed") return `${formatMoney(num(v.value))} إلى رصيدك`;
  return `${formatQty(num(v.value))}% من سعر المسوّقة على طلب، حتى ${formatMoney(num(v.cap))}`;
}
/** The same value split for a card: the amount or share stands out, the condition reads under it. */
export function voucherHeadline(v: { kind?: string | null; value?: unknown; cap?: unknown }) {
  return v.kind === "fixed" ? formatMoney(num(v.value)) : `${formatQty(num(v.value))}% من سعر المسوّقة`;
}
export function voucherDetail(v: { kind?: string | null; value?: unknown; cap?: unknown }) {
  return v.kind === "fixed" ? "تُضاف إلى رصيدك" : `على طلب مسلَّم واحد، حتى ${formatMoney(num(v.cap))}`;
}
export function goalVoucher(goal: Goal) {
  return goal.voucher_kind ? { kind: goal.voucher_kind, value: goal.voucher_value, cap: goal.voucher_cap, days: num(goal.voucher_days) } : null;
}
/** The credit of a percent voucher on an order, as the server computes it: a share of the base, rounded, capped. */
export function voucherCredit(v: GoalVoucher, order?: VoucherOrder | null) {
  if (v.kind === "fixed") return num(v.value);
  if (!order) return 0;
  return Math.min(num(v.cap), Math.round(num(order.base) * num(v.value)) / 100);
}
/** Orders a percent voucher can apply to: delivered, placed after its issue and before its expiry, with a value. */
export function voucherOrders(v: GoalVoucher, orders: VoucherOrder[] = []) {
  if (v.kind !== "percent") return [];
  const from = Date.parse(v.issued_at), to = Date.parse(v.expires_at);
  return orders.filter((o) => { const at = Date.parse(o.created_at); return at >= from && at < to && num(o.base) > 0; })
    .sort((a, b) => voucherCredit(v, b) - voucherCredit(v, a) || b.order_no - a.order_no);
}
/** Usable vouchers first (nearest expiry first), then used, then expired (latest first). */
export function sortedVouchers(data: Pick<Programme, "vouchers"> | null | undefined, now = Date.now()) {
  const rank: Record<VoucherStatus, number> = { soon: 0, active: 1, used: 2, expired: 3 };
  return [...(data?.vouchers ?? [])].sort((a, b) => {
    const sa = voucherStatus(a, now), sb = voucherStatus(b, now);
    if (sa !== sb) return rank[sa] - rank[sb];
    return sa === "active" || sa === "soon" ? Date.parse(a.expires_at) - Date.parse(b.expires_at) : Date.parse(b.used_at ?? b.expires_at) - Date.parse(a.used_at ?? a.expires_at);
  });
}
export function daysLeft(v: GoalVoucher, now = Date.now()) {
  return Math.max(0, Math.ceil((Date.parse(v.expires_at) - now) / DAY));
}
