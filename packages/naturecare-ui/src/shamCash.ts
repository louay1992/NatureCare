// The server owns the funds, destination, payment note, receipt and every status transition.
export type TsaIntent = {
  id: string;
  // Set on authorized lookups by an alternate creation key. All actions use the canonical id.
  request_id?: string;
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
  verification?: { stage: "waiting" | "lookup" | "reading" | "delayed"; next_seconds: number | null } | null;
  receipt: object | null;
};

export function matchesDeposit(row: TsaIntent, id: string, amount?: number) {
  if (!id || !row.id || row.kind !== "deposit" || (amount !== undefined && row.amount !== amount)) return false;
  return row.id === id || (row.request_id === id && amount !== undefined);
}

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

export type PaymentWatch = (invalidate: () => void) => () => void;

// A signal is only an invitation to refetch the current authorized intent.
// Collapse bursts, including a trailing signal during a read or a write.
export function followPayment(read: () => Promise<void>, busy: () => boolean, interval: () => number, watch?: PaymentWatch) {
  let stopped = false, running = false, dirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function schedule(ms: number) {
    clearTimeout(timer);
    timer = setTimeout(refresh, ms);
  }
  async function refresh() {
    if (stopped || running) return;
    if (busy()) { schedule(300); return; }
    running = true;
    dirty = false;
    try { await read(); }
    finally {
      running = false;
      if (!stopped) schedule(dirty ? 150 : interval());
    }
  }
  function invalidate() {
    if (stopped || dirty) return;
    dirty = true;
    if (!running) schedule(150);
  }
  const leave = watch?.(invalidate);
  clearTimeout(timer);
  void refresh();
  return () => { stopped = true; clearTimeout(timer); leave?.(); };
}
