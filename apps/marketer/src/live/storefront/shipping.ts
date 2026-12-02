// Shipping orders of the marketer (a shipping company delivers and collects the cash). Pure model: no React, no network,
// so the stage words, the merge into her orders and the share message are unit-tested. Server contract:
// marketer_shipping_orders(), marketer_shipping_notice(order) and the private bucket 'shipping-receipts'.
import { isolateLtr } from "../../design/format.ts";
import type { Meaning } from "./meaning.ts";

export type ShippingStage =
  | "awaiting_confirmation" | "awaiting_handoff" | "handed_to_carrier" | "in_transit" | "arrived"
  | "delivery_failed" | "delivered_by_carrier" | "return_started" | "return_received" | "reassigned";

export type ShippingOrder = {
  order_id: string;
  stage: ShippingStage | null;
  company: string | null;
  waybill_no: string | null;
  has_notice: boolean;
  update_pending: boolean;
  returned_unclaimed: boolean;
  reassigned: boolean;
};
export type ShippingReceipt = { id: string; kind: string; bucket: string; path: string; created_at: string };
export type ShippingNotice = {
  order_id: string; stage: ShippingStage | null; company: string | null; waybill_no: string | null; tracking_url: string | null;
  update_pending: boolean; reassigned: boolean; receipts: ShippingReceipt[];
};

export const shippingBucket = "shipping-receipts";
export const returnedUnclaimedText = "تم إرجاع الطلب — الزبون لم يستلم الشحنة";
export const reassignedText = "حُوّلت الشحنة إلى طلب آخر";
export const noticeUpdatingText = "جارٍ تحديث إشعار الشحن";

export const stageLabels: Record<ShippingStage, string> = {
  awaiting_confirmation: "بانتظار التأكيد مع الزبون",
  awaiting_handoff: "جاهز للتسليم للشركة",
  handed_to_carrier: "تم التسليم للشركة",
  in_transit: "في الطريق",
  arrived: "تم الوصول",
  delivery_failed: "تعذّر التسليم",
  delivered_by_carrier: "تم التسليم",
  return_started: "قيد الرجوع",
  return_received: returnedUnclaimedText,
  reassigned: reassignedText,
};
const stages = Object.keys(stageLabels);
const isStage = (value: unknown): value is ShippingStage => typeof value === "string" && stages.includes(value);

/** The plain Arabic stage. A stage this app does not know reads as a neutral word, never as raw server text. */
export function shippingStageLabel(order: Pick<ShippingOrder, "stage" | "returned_unclaimed" | "reassigned">): string {
  if (order.returned_unclaimed) return returnedUnclaimedText;
  if (order.reassigned) return reassignedText;
  return order.stage && isStage(order.stage) ? stageLabels[order.stage] : "قيد المعالجة";
}

/** The short word on a badge: the full outcome sentence is in the outcome box, so a long badge never squeezes the title. */
export function shippingBadgeLabel(order: Pick<ShippingOrder, "stage" | "returned_unclaimed" | "reassigned">): string {
  if (order.returned_unclaimed) return "تم الإرجاع · لم يُستلم";
  if (order.reassigned) return "حُوّلت لطلب آخر";
  return shippingStageLabel(order);
}

/** Same four badge meanings as the rest of the app. A returned parcel is calm information, not a problem. */
export function shippingMeaning(order: Pick<ShippingOrder, "stage" | "returned_unclaimed" | "reassigned">): Meaning {
  if (order.returned_unclaimed || order.reassigned) return "info";
  switch (order.stage) {
    case "delivered_by_carrier": return "done";
    case "awaiting_confirmation": case "awaiting_handoff": case "delivery_failed": return "attention";
    default: return "info";
  }
}

/** An outcome that replaces the status and hides every amount (no loss is ever shown to the marketer). */
export const isShippingOutcome = (order?: Pick<ShippingOrder, "returned_unclaimed" | "reassigned">) =>
  !!order && (order.returned_unclaimed || order.reassigned);
export const shippingOutcomeText = (order?: Pick<ShippingOrder, "returned_unclaimed" | "reassigned">) =>
  order?.returned_unclaimed ? returnedUnclaimedText : order?.reassigned ? reassignedText : null;

const object = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown): string | null => typeof value === "string" && value.trim() ? value.trim() : null;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readShippingOrders(value: unknown): ShippingOrder[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((item) => {
    const row = object(item), id = text(row?.order_id);
    if (!row || !id || !uuid.test(id) || seen.has(id)) return [];
    seen.add(id);
    const stage = isStage(row.stage) ? row.stage : null;
    return [{ order_id: id, stage, company: text(row.company), waybill_no: text(row.waybill_no),
      has_notice: row.has_notice === true, update_pending: row.update_pending === true,
      returned_unclaimed: row.returned_unclaimed === true || stage === "return_received",
      reassigned: row.reassigned === true || stage === "reassigned" }];
  });
}
/** Merged into her orders by order id. */
export const shippingById = (rows: ShippingOrder[]) => new Map(rows.map((row) => [row.order_id, row] as const));

/** Only https links are ever opened or shared. */
export const safeTrackingUrl = (value: unknown): string | null => {
  const url = text(value);
  if (!url) return null;
  try { return new URL(url).protocol === "https:" ? url : null; } catch { return null; }
};

export function readShippingNotice(value: unknown): ShippingNotice | null {
  const row = object(value), id = text(row?.order_id);
  if (!row || !id) return null;
  const receipts = (Array.isArray(row.receipts) ? row.receipts : []).flatMap((item) => {
    const r = object(item), rid = text(r?.id), path = text(r?.path);
    if (!r || !rid || !path || path.startsWith("/") || path.includes("..")) return [];
    return [{ id: rid, kind: text(r.kind) ?? "handoff", bucket: text(r.bucket) ?? shippingBucket, path, created_at: text(r.created_at) ?? "" }];
  });
  return { order_id: id, stage: isStage(row.stage) ? row.stage : null, company: text(row.company), waybill_no: text(row.waybill_no),
    tracking_url: safeTrackingUrl(row.tracking_url), update_pending: row.update_pending === true, reassigned: row.reassigned === true, receipts };
}

/** The photo to show: the newest confirmed one (an update replaces the hand-over photo). None while it is being updated. */
export function currentReceipt(notice: Pick<ShippingNotice, "receipts" | "update_pending">): ShippingReceipt | null {
  if (notice.update_pending || !notice.receipts.length) return null;
  return [...notice.receipts].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || 0).at(-1) ?? null;
}

/** The ready Arabic message that goes to the customer with the photo. The waybill stays left-to-right. */
export function shippingMessage(input: { name?: string; orderNo?: number; company: string | null; waybill: string | null; trackingUrl?: string | null }): string {
  const lines = [input.name ? `مرحباً ${input.name}،` : "مرحباً،",
    `تم شحن طلبك${input.orderNo ? ` رقم ${input.orderNo}` : ""}${input.company ? ` عبر شركة ${input.company}` : ""}.`];
  if (input.waybill) lines.push(`رقم البوليصة: ${isolateLtr(input.waybill)}`);
  const link = safeTrackingUrl(input.trackingUrl);
  if (link) lines.push(`رابط تتبّع الشحنة: ${link}`);
  lines.push("إشعار الشحن مرفق بالصورة. شكراً لثقتك بـ NatureCare.");
  return lines.join("\n");
}

// ---- the private photo ----------------------------------------------------------------------------------------
export type StorageLike = { from(bucket: string): { createSignedUrl(path: string, seconds: number): PromiseLike<{ data: { signedUrl: string } | null; error: { message?: string } | null }> } };
export type ReceiptProblem = "expired" | "forbidden" | "network" | "missing";
export class ReceiptError extends Error {
  problem: ReceiptProblem;
  constructor(problem: ReceiptProblem) { super(receiptProblemText[problem]); this.problem = problem; }
}
export const receiptProblemText: Record<ReceiptProblem, string> = {
  expired: "انتهت صلاحية رابط الصورة. أعيدي تحميلها.",
  forbidden: "هذه الصورة غير متاحة لحسابك.",
  network: "تعذّر تحميل صورة الإشعار. تحققي من الاتصال وأعيدي المحاولة.",
  missing: "صورة الإشعار غير موجودة.",
};
export const receiptTtlSeconds = 300;
export type SignedReceipt = { url: string; expiresAt: number };

/** A short-lived link to the receipt in the private bucket. Errors are mapped to a problem the screen can word. */
export async function signedReceiptUrl(storage: StorageLike, receipt: Pick<ShippingReceipt, "bucket" | "path">, now = Date.now(), ttl = receiptTtlSeconds): Promise<SignedReceipt> {
  if (receipt.bucket !== shippingBucket) throw new ReceiptError("forbidden");
  let result;
  try { result = await storage.from(shippingBucket).createSignedUrl(receipt.path, ttl); } catch { throw new ReceiptError("network"); }
  const { data, error } = result;
  if (error || !data?.signedUrl) {
    const message = (error?.message ?? "").toLowerCase();
    throw new ReceiptError(/not found|object not found/.test(message) ? "missing" : /denied|unauthor|policy|forbidden|permission/.test(message) ? "forbidden" : "network");
  }
  if (!safeTrackingUrl(data.signedUrl)) throw new ReceiptError("network");
  return { url: data.signedUrl, expiresAt: now + ttl * 1000 };
}
/** A link is renewed a little before it dies, so the share download never races its expiry. */
export const receiptExpired = (signed: SignedReceipt, now = Date.now(), margin = 20_000) => now >= signed.expiresAt - margin;
export const receiptFileName = (order: { order_no?: number }) => `naturecare-shipping-notice${order.order_no ? `-${order.order_no}` : ""}.jpg`;

/** A status event in the timeline of a shipping order, worded for shipping (the delivery wording speaks of a captain
 *  delivering to the door, which never happens here). Unknown statuses fall back to the delivery label. */
export function shippingEventLabel(status: string, order?: Pick<ShippingOrder, "returned_unclaimed" | "reassigned">): string | null {
  switch (status) {
    case "new": return "بانتظار مسؤول الشحن";
    case "assigned": return "عند مسؤول الشحن";
    case "no_answer": return "لم يردّ الزبون على مسؤول الشحن";
    case "closed": return "هاتف الزبون مغلق";
    case "other": return "ملاحظة من مسؤول الشحن";
    case "in_delivery": return "سُلّمت لشركة الشحن";
    case "delivered": return "استلمها الزبون من الشركة";
    case "returned": return order?.returned_unclaimed ? returnedUnclaimedText : "رجعت الشحنة";
    case "cancelled": return order?.reassigned ? reassignedText : null;
    default: return null;
  }
}
