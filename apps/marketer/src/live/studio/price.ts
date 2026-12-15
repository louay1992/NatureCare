import { cents, digits, type Item, type Quote as Checkout } from "../model.ts";
import type { Quote as Advertisement } from "./model.ts";

export function deliveryValue(raw?: string | null) {
  if (raw == null) return null;
  const text = digits(raw.trim()).replaceAll("٬", ",").replaceAll("،", ",");
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(text)) throw Error("أدخلي أجرة توصيل صحيحة أو اختاري الأجرة التلقائية.");
  const amount = Number(text.replaceAll(",", ""));
  if (!Number.isFinite(amount) || amount > 9999999999.99) throw Error("راجعي مبلغ أجرة التوصيل.");
  return amount;
}

type Row = { product_id?: string; qty: number; offer?: unknown };
function composition(rows: Row[]) {
  return JSON.stringify(
    rows
      .map((r) => {
        const offer = r.offer as { id?: string; role?: string } | undefined;
        return JSON.stringify([r.product_id, r.qty, offer?.id ?? "", offer?.role ?? ""]);
      })
      .sort(),
  );
}

// Local comparison only. Never pass an advertising allowance to the order API.
export type AdvertisedOrder = {
  title: string;
  total: number;
  delivery: number;
  items: Item[];
  composition: string;
  expires: string | null;
};
export function advertisedOrder(title: string, items: Item[], q: Advertisement): AdvertisedOrder {
  return {
    title,
    total: q.amount,
    delivery: q.included_delivery,
    items: items.map(({ product_id, qty, profit }) => ({ product_id, qty, profit })),
    composition: composition(q.items),
    expires: q.expires,
  };
}
export function promiseProblem(ad: AdvertisedOrder, q: Checkout, now = Date.now()) {
  if (ad.expires && !(Date.parse(ad.expires) > now)) return "انتهت صلاحية الإعلان. راجعي العرض قبل إنشاء طلب جديد.";
  if (composition(q.items) !== ad.composition) return "تغيّرت المنتجات أو الكميات أو الهدايا عن الإعلان. راجعي السلة.";
  if (!Number.isFinite(q.total) || !Number.isFinite(ad.total) || cents(ad.total) !== cents(q.total))
    return "الإجمالي مختلف عن الإعلان. لا يمكن تأكيد الطلب بهذا السعر.";
  return "";
}

// Offer a change only for the delivery difference and only if a paid line
// can absorb the precise amount within its cap. The server must reprice it.
export function matchDelivery(ad: AdvertisedOrder, q: Checkout, items: Item[], cap: (id: string) => number | undefined, now = Date.now()) {
  const change = Math.round((ad.total - q.total) * 100);
  if (
    !change ||
    q.reward_voucher ||
    q.fulfillment === "shipping" ||
    q.delivery_mode === "door" ||
    promiseProblem(ad, { ...q, total: ad.total }, now) ||
    change !== Math.round((ad.delivery - q.delivery_fee + (q.delivery_discount ?? 0)) * 100)
  )
    return null;
  for (const [i, row] of items.entries()) {
    const limit = cap(row.product_id);
    if (limit == null || !Number.isFinite(limit) || !(row.qty > 0) || change % row.qty) continue;
    const profit = cents(row.profit + change / row.qty / 100);
    if (!Number.isFinite(profit) || profit < 0 || profit > limit) continue;
    return {
      before: row.profit,
      after: profit,
      change: change / 100,
      id: row.product_id,
      items: items.map((x, j) => (i === j ? { ...x, profit } : x)),
    };
  }
  return null;
}
