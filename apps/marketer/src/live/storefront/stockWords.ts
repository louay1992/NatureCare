// Pure words and types for stock availability (no React, no network), shared by the screens and the unit tests.
export type StockState = "ok" | "tight" | "low" | "out";
export type StockItem = {
  product_id: string; name?: string; requested: number; available: number; pending: number; pending_orders: number; free: number;
  short: number; state: StockState; incoming: number; incoming_at?: string | null; eta?: string | null; eta_basis?: "transit" | "lead" | null;
};
export type StockCheck = { covered: boolean; items: StockItem[]; any_short: boolean; lead_days: number; transit_hours: number; checked_at?: string };
export type AlternativeItem = StockItem & { role: "requested" | "alternative"; name: string };
export type Alternatives = { covered: boolean; items: AlternativeItem[] };
export type HoldLine = { product_id: string; name: string; needed: number; short: number; state: "low" | "out"; eta: string; eta_basis: "transit" | "lead"; incoming: number };
export type OrderHold = { order_id: string; order_no: number; since: string; eta: string; lines: HoldLine[] };

export const waitingTag = "بانتظار توفر المخزون";

const day = 86_400_000;
/** «اليوم» / «غداً» / «خلال 3 أيام» / a date, in Damascus days. */
export function etaWords(eta: string | null | undefined, now = Date.now()) {
  const at = eta ? new Date(eta).getTime() : NaN;
  if (!Number.isFinite(at)) return "قريباً";
  if (at <= now) return "خلال ساعات";
  const d = (t: number) => Math.floor((t + 3 * 3_600_000) / day);
  const days = d(at) - d(now);
  if (days <= 0) return "اليوم";
  if (days === 1) return "غداً";
  if (days === 2) return "خلال يومين";
  if (days <= 10) return `خلال ${days} أيام`;
  const x = new Date(at + 3 * 3_600_000);
  return `في ${x.getUTCDate()}/${x.getUTCMonth() + 1}`;
}

/** Arabic count of pieces: «قطعة واحدة»، «قطعتان»، «3 قطع»، «11 قطعة». */
export function pieces(n: number) {
  return n === 1 ? "قطعة واحدة" : n === 2 ? "قطعتان" : n >= 3 && n <= 10 ? `${n} قطع` : `${n} قطعة`;
}

/** What she reads under a short line: out → when it is expected; low → what earlier orders already took. */
export function stockMessage(item: StockItem, now = Date.now()) {
  const when = etaWords(item.eta, now);
  const via = item.eta_basis === "transit" ? " (شحنة في الطريق)" : "";
  if (item.state === "out") return `نفد من مستودع كابتن المنطقة. متوقع توفره ${when}${via}.`;
  if (item.state === "low") {
    const held = item.pending > 0
      ? `المتوفر ${pieces(item.available)}، و${item.pending} منها لطلبات أسبق تنتظر التوصيل، فيبقى لطلبك ${item.free}.`
      : `المتوفر ${pieces(item.available)} فقط.`;
    return `${held} ينقص ${item.short} من ${item.requested}. متوقع اكتمال الكمية ${when}${via}.`;
  }
  if (item.state === "tight") return `متوفر الآن، والكمية المتبقية قليلة (${pieces(item.free)}).`;
  return "";
}

export function availabilityLabel(item: Pick<StockItem, "state" | "free">) {
  return item.state === "out" ? "نفد" : item.state === "low" ? "كمية غير كافية" : item.state === "tight" ? `متوفر · ${item.free} فقط` : `متوفر · ${item.free}`;
}

export const isShort = (item?: Pick<StockItem, "short"> | null) => !!item && item.short > 0;
