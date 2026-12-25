// The server owns the funds, destination, payment note, receipt and every status transition.
export type TsaIntent = {
  id: string;
  kind: "deposit" | "captain" | "sale";
  order_id: string | null;
  scope: "delivery" | "shipping" | null;
  amount: number;
  currency: "SYP";
  source?: "personal" | "other" | null;
  code: string;
  wallet: string;
  status: "pending" | "review" | "paid" | "expired" | "cancelled";
  created_at: string;
  expires_at: string;
  paid_at: string | null;
  tx: string | null;
  forgot: boolean;
  reported_at?: string | null;
  reported_elsewhere?: boolean;
  rejected?: boolean;
  delayed?: boolean;
  receipt: object | null;
};

export const noticeDuration = 10_000;
export const canProceed = (elapsed: number, copied: boolean) => copied && elapsed >= noticeDuration;

export function transactionDigits(value: string) {
  // Retain every other character. Stripping invalid input could silently submit a different number.
  return value.trim().replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16));
}

// Only a posted server receipt changes the displayed amount. The intent stays
// immutable, including on retries and when an older receipt has no breakdown.
export function creditedAmount(intent: TsaIntent) {
  const value = (intent.receipt as { amount?: number } | null)?.amount;
  return intent.status === "paid" && intent.kind !== "sale" && typeof value === "number" &&
    Number.isFinite(value) && value > 0 ? value : intent.amount;
}

export function transferDifference(intent: TsaIntent) {
  return Math.abs(Math.round(intent.amount * 100) - Math.round(creditedAmount(intent) * 100)) / 100;
}

export function paymentTitle(item: TsaIntent, delayed = false) {
  switch (item.status) {
    case "pending": return item.reported_at || item.forgot || item.delayed || delayed ? "قيد التحقّق، لا تُعد التحويل" : "بانتظار الحوالة";
    case "review": return "قيد مراجعة الإدارة";
    case "cancelled": return item.rejected ? "لم تُعتمد الحوالة" : "أُلغي الطلب";
    case "expired": return "انتهت صلاحية رمز الدفع";
    case "paid": return item.kind === "sale" ? "مدفوع للإدارة · المطلوب تحصيله صفر"
      : item.kind === "captain" ? "اعتُمدت الدفعة وخُصمت من العهدة" : "أُضيف الإيداع إلى رصيدك";
  }
}
