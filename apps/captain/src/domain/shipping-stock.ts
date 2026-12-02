// Types and pure helpers for the shipping receipts (photo of the shipping notice), the officer's stock at the companies and
// the reassign candidates. Server contract: supabase/migrations/20261202090000_shipping_confirmation_receipts_reassign.sql.
import type { ShippingStage } from "./types";

// ---- receipts (private bucket "shipping-receipts"; same intent -> upload -> confirm contract as the peer proofs) ----
export type ShippingReceiptKind = "handoff" | "updated";
export type ShippingReceiptIntent = { id: string; bucket: string; path: string; confirmed: boolean };
/** A confirmed receipt photo. `shippingReceiptConfirm` omits mime_type; `shippingReceiptList` includes it. */
export type ShippingReceipt = { id: string; kind: ShippingReceiptKind; bucket: string; path: string; mime_type?: string; created_at: string };
export const shippingReceiptMaxBytes = 10 * 1024 * 1024;
export const shippingReceiptTypes = ["image/jpeg", "image/png"];
/** The server accepts only JPEG/PNG up to 10MB with a name of 1..120 characters; this fails early with the Arabic reason. */
export function validateShippingReceipt(file: { name: string; mimeType?: string | null; size?: number }) {
  if (!file.name.trim() || file.name.trim().length > 120 || /[\u0000-\u001f\u007f]/.test(file.name)) throw Error("اسم الصورة غير صالح.");
  if (!file.mimeType || !shippingReceiptTypes.includes(file.mimeType)) throw Error("صوّر الإشعار بصيغة JPEG أو PNG.");
  if (!Number.isInteger(file.size) || !file.size || file.size < 1 || file.size > shippingReceiptMaxBytes) throw Error("حجم الصورة يجب أن يكون حتى 10MB.");
  return { name: file.name.trim(), mimeType: file.mimeType, size: file.size as number };
}

// ---- the officer's stock at the shipping companies (captain_shipping_stock) ----
export type ShippingStockProduct = { product_id: string; name: string; qty: number; orders: number };
export type ShippingStockCompany = { id: string; name: string; pieces: number; orders: number; products: ShippingStockProduct[] };
export type ShippingStockByProduct = { product_id: string; name: string; qty: number; orders?: number; companies: { id: string; name: string; qty: number }[] };
export type ShippingStockOrder = {
  order_id: string; order_no: number; customer_name: string; company_id: string; stage: ShippingStage; waybill_no: string | null;
  /** Whole days since the hand-over to the company. */
  days: number; items: { product_id: string; name: string; qty: number }[];
};
export type ShippingStock = { companies: ShippingStockCompany[]; by_product: ShippingStockByProduct[]; orders: ShippingStockOrder[] };

/** Total pieces across the companies of a stock answer. */
export const stockPieces = (s: Pick<ShippingStock, "companies">) => s.companies.reduce((n, c) => n + c.pieces, 0);

// ---- reassigning a parcel nobody collected to a new confirmed order (shipping_reassign_candidates) ----
/** Rows seen from the parcel's order (role "source"): confirmed orders that could take its parcel. */
export type ReassignTargetRow = { id: string; order_no: number; customer_name: string; area: string | null; same_area: boolean; total: number; confirmed_at: string | null };
/** Rows seen from the new order (role "target"): parcels at the company that could be given to it. */
export type ReassignSourceRow = { id: string; order_no: number; customer_name: string; area: string | null; same_area: boolean; stage: ShippingStage; waybill_no: string | null; days: number; total: number };
export type ReassignCandidates =
  | { role: "source"; rows: ReassignTargetRow[] }
  | { role: "target"; rows: ReassignSourceRow[] }
  | { role: "none"; rows: [] };

// ---- shipping settings (captain_shipping_settings): when a parcel is due for pickup / return, per delivery area ----
export type ShippingSettingsArea = {
  area_id: string; name: string; province: string | null; pickup_days: number; return_days: number; is_default: boolean;
  /** The area's terms set by the administration (server 20261202140000): its company, the customer's shipping fee, the officer's wage. */
  company_id?: string | null; company?: string | null; delivery_fee?: number | string | null; officer_fee?: number | string | null;
};
export type ShippingSettings = { defaults: { pickup_days: number; return_days: number }; areas: ShippingSettingsArea[] };
/** What is saved: 1 <= pickup_days < return_days <= 120 per area. */
export type ShippingSettingsSave = { areas: { area_id: string; pickup_days: number; return_days: number }[] };
export const shippingDaysValid = (pickup: number, ret: number) => Number.isInteger(pickup) && Number.isInteger(ret) && pickup >= 1 && pickup < ret && ret <= 120;
