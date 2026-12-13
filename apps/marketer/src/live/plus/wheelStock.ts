import { receiptRef, type RewardVoucher, type RewardVoucherReceipt } from "./rewardVoucherModel.ts";

export type WheelStock = RewardVoucher & {
  terms: { wheel_stock: true; product_id: string; sale_profit: number; units: number };
};
type StockReceipt = RewardVoucherReceipt & { wheel_use?: "sale" | "gift" };

export function isWheelStock(v: RewardVoucher): v is WheelStock {
  const t = v.terms as Partial<WheelStock["terms"]>;
  return v.kind === "product_delivery" && t.wheel_stock === true && !!t.product_id &&
    Number.isInteger(t.units) && Number(t.units) > 0 && Number(t.sale_profit) > 0;
}

export function wheelStockRows(vouchers: RewardVoucher[], channel: "personal" | "customer" | undefined, now: number) {
  if (channel === "personal") return [];
  return vouchers.filter(isWheelStock)
    .filter(v => !channel || (v.state === "active" && Date.parse(v.expires_at) > now))
    .sort((a, b) => Number(!available(a, now)) - Number(!available(b, now)) || Date.parse(a.expires_at) - Date.parse(b.expires_at));
}

export function available(v: WheelStock, now: number) {
  return v.state === "active" && Date.parse(v.expires_at) > now;
}

export function wheelSaleBonus(v?: StockReceipt | null) {
  if (v?.wheel_use !== "sale" || v.kind !== "product_delivery") return 0;
  const t = v.terms as Partial<WheelStock["terms"]>;
  return t.wheel_stock === true ? Math.round(Number(t.sale_profit ?? 0) * 100) * (t.units ?? 0) / 100 : 0;
}

// Keep the signed purpose on retries. No product, quantity, price or bonus is supplied by the client here.
export function voucherSelection(v: StockReceipt) {
  if (v.source === "supervisor") return receiptRef(v);
  return v.wheel_use === "sale" || v.wheel_use === "gift" ? v.id + ":" + v.wheel_use : v.id;
}
