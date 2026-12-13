// The supervisor's voucher, as pure rules the card and its tests share (owner's brief, section 7.2).
import { latinDigits } from "./register.ts";
import { formatMoney, keepUnit } from "../../design/format.ts";
import { daysCount } from "../goals/model.ts";
import type { RewardQuote, VoucherReceipt, VoucherState } from "./data";

export const VOUCHER_NOTE_MAX = 150;
/** Validity she picks in one tap; the server accepts 1 to 365 days. */
export const VOUCHER_DAYS = [7, 14, 30] as const;

/** A validity as Arabic counts it: «يوم واحد», «يومان», «7 أيام», «14 يوماً». */
export const voucherDaysLabel = (days: number) => daysCount(days);

/** The receipt's line once a voucher is sent: its value, its validity, and her balance before and after. Each figure stays
 * on one line with «ل.س». */
export function voucherReceiptLine(r: { amount: number; valid_days: number; before: number; after: number }): string {
  const m = (n: number) => formatMoney(Number(n) || 0);
  return keepUnit(`${m(r.amount)} صالحة ${daysCount(r.valid_days)} — رصيدكِ ${m(r.before)} ← ${m(r.after)}`);
}

/** An optional code: Latin capitals and digits, 4 to 12, typed in any digits. */
export const voucherCode = (raw: string) => latinDigits(raw).replace(/\s+/g, "").toUpperCase();

/** What stops the slide, in her words; empty when the voucher can be sent. */
export function voucherProblem(amount: number, days: number, code: string, note: string, quote?: Pick<RewardQuote, "enough">): string {
  if (!(amount > 0)) return "اكتبي قيمة القسيمة.";
  // The cash reward's check: exact for any amount typed with two decimals, since the nearest double to `cents / 100` is the
  // one the text parses to. `amount * 100` is not exact (19.99 * 100 = 1998.9999…), so comparing it refused valid amounts.
  if (Math.round(amount * 100) / 100 !== amount) return "القيمة بخانتين عشريتين على الأكثر.";
  if (!Number.isInteger(days) || days < 1 || days > 365) return "الصلاحية من يوم إلى 365 يوماً.";
  if (code && !/^[A-Z0-9]{4,12}$/.test(code)) return "الكود من 4 إلى 12 حرفاً لاتينياً أو رقماً.";
  if (note.trim().length > VOUCHER_NOTE_MAX) return `الرسالة ${VOUCHER_NOTE_MAX} حرفاً على الأكثر.`;
  if (quote && !quote.enough) return "القسيمة أكبر من رصيدكِ المتاح.";
  return "";
}

export const voucherStateLabel: Record<VoucherState, string> = {
  active: "سارية", used: "مستعملة", expired: "انتهت، بانتظار التحرير", ended: "انتهت",
};

/**
 * The receipt's figures (NC355-20). They add up to the voucher: what was used net of every return, what is left in it,
 * what came back to her when it ended, and what came back to her after that, when a piece was returned once it had ended.
 */
export function voucherAccount(v: Pick<VoucherReceipt, "amount" | "used" | "remaining" | "released_amount" | "returned_after_end">) {
  const n = (x: unknown) => Number(x) || 0;
  const [used, remaining, released, later] = [n(v.used), n(v.remaining), n(v.released_amount), n(v.returned_after_end)];
  const cents = (x: number) => Math.round(x * 100);
  return { used, remaining, released, later, toHer: (cents(released) + cents(later)) / 100,
    addsUp: cents(used) + cents(remaining) + cents(released) + cents(later) === cents(n(v.amount)) };
}
