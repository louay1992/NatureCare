// Pure helpers of the officer's shipping sheet (no react-native import, so node tests load them): the Arabic titles of each
// move, how the list of moves is grouped, the due chip, the receipt photo naming and the upload waiting thresholds.
import type { Order, ShippingStage } from "./types";
import { journeyLabels, type ShippingDue, type ShippingOp } from "./shipping.ts";
import type { ShippingReceipt, ShippingReceiptKind } from "./shipping-stock";

/** The title of each move on the sheet. `receive_return` reads «تم إرجاعه، الزبون لم يستلم» (the owner's wording). */
export const opTitles: Record<ShippingOp, string> = {
  contact_no_answer: "لم يرد",
  contact_closed: "مغلق",
  contact_other: "ملاحظة أخرى",
  confirm: "أكّد الزبون",
  cancel_by_customer: "ألغى الزبون",
  reopen: "إعادة التواصل مع الزبون",
  handoff: "تم التسليم للشركة",
  in_transit: "في الطريق",
  arrived: "تم الوصول",
  delivery_failed: "تعذّر التسليم",
  deliver: "تم التسليم",
  start_return: "بدء الإرجاع",
  receive_return: "تم إرجاعه، الزبون لم يستلم",
  reassign: "تحويل الشحنة لطلب آخر",
};

/** The label of the pinned footer button of a move's form. */
export const opFooterLabels: Record<ShippingOp, string> = {
  contact_no_answer: "سجّل: لم يرد",
  contact_closed: "سجّل: مغلق",
  contact_other: "سجّل الملاحظة",
  confirm: "أكّد الزبون",
  cancel_by_customer: "متابعة",
  reopen: "إعادة فتح التواصل",
  handoff: "تأكيد التسليم للشركة",
  in_transit: "حفظ: في الطريق",
  arrived: "حفظ: تم الوصول",
  delivery_failed: "سجّل المحاولة الفاشلة",
  deliver: "متابعة",
  start_return: "حفظ: بدء الإرجاع",
  receive_return: "متابعة",
  reassign: "متابعة",
};

export const contactQuickOps: ShippingOp[] = ["contact_no_answer", "contact_closed", "contact_other"];
export const cancelReasons = ["غيّر رأيه", "لا يريد الطلب", "السعر", "طلب بالخطأ"] as const;

/** The move offered as the main one for a stage (the first card, filled). */
export function primaryOp(stage: ShippingStage | null | undefined, ops: ShippingOp[]): ShippingOp | null {
  const want: Partial<Record<ShippingStage, ShippingOp>> = {
    awaiting_confirmation: "confirm", awaiting_handoff: "handoff", handed_to_carrier: "in_transit", in_transit: "arrived",
    arrived: "deliver", delivery_failed: "deliver", return_started: "receive_return",
  };
  const w = stage ? want[stage] : undefined;
  if (w && ops.includes(w)) return w;
  return ops.find((o) => o !== "reassign") ?? null;
}

const otherOrder: ShippingOp[] = ["in_transit", "arrived", "delivery_failed", "deliver", "start_return", "receive_return", "reopen"];
export type OpGroups = { primary: ShippingOp | null; quick: ShippingOp[]; others: ShippingOp[]; cancel: boolean; reassign: boolean };
/** How the list of moves is laid out: one main move, quick contact outcomes (as chips), other moves, the cancel card and the
 *  reassign entry (only when the caller says candidates exist, and the server allows it). */
export function groupOps(stage: ShippingStage | null | undefined, ops: ShippingOp[], reassignAvailable = false): OpGroups {
  const primary = primaryOp(stage, ops);
  const quick = contactQuickOps.filter((o) => ops.includes(o) && o !== primary);
  const others = otherOrder.filter((o) => ops.includes(o) && o !== primary);
  return { primary, quick, others, cancel: ops.includes("cancel_by_customer"), reassign: reassignAvailable && ops.includes("reassign") };
}

/** True when the moves list, not a form, is what the officer needs first (nothing in progress). */
export const needsReceiptUpdate = (o: Pick<Order, "receipt_update_pending">) => o.receipt_update_pending === true;

/** The chip of a parcel that is due: «حان وقت الاستلام» (pickup) or «حان موعد استردادها» (return) with the whole days. */
export function dueChip(due: { state: ShippingDue["state"]; days: number } | null | undefined): { label: string; tone: "warning" | "danger" } | null {
  if (!due) return null;
  const days = Math.max(0, Math.floor(Number(due.days) || 0));
  const since = days === 0 ? "اليوم" : days === 1 ? "منذ يوم" : days === 2 ? "منذ يومين" : `منذ ${days} أيام`;
  return due.state === "return" ? { label: `حان موعد استردادها · ${since}`, tone: "danger" } : { label: `حان وقت الاستلام · ${since}`, tone: "warning" };
}

/** The receipt to share: the newest confirmed one (an updated notice replaces the handoff one). */
export function latestReceipt(list: ShippingReceipt[] | null | undefined): ShippingReceipt | null {
  if (!list?.length) return null;
  const sorted = [...list].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  return sorted[sorted.length - 1] ?? null;
}

export const receiptExtension = (mime: string | null | undefined) => (mime === "image/png" ? "png" : "jpg");

/** The stored file name of a notice photo (1..120 characters, no control characters). */
export function receiptFileName(orderNo: number, kind: ShippingReceiptKind, mime: string = "image/jpeg", now: number = Date.now()) {
  return `shipping-notice-${orderNo}-${kind}-${now}.${receiptExtension(mime)}`;
}

/** The cache file a notice is downloaded to before sharing it. */
export const sharedNoticeName = (orderNo: number, mime?: string | null) => `naturecare-notice-${orderNo}.${receiptExtension(mime)}`;

export const uploadTiming = { slowHint: 8000, giveUp: 45000, doneShow: 480 } as const;
/** What the waiting state of a photo upload says after `elapsed` ms: nothing special, the slow-connection hint, or give up. */
export function uploadNotice(elapsed: number): "none" | "slow" | "stalled" {
  return elapsed >= uploadTiming.giveUp ? "stalled" : elapsed >= uploadTiming.slowHint ? "slow" : "none";
}

export const uploadFailureMessage = (e: unknown) => {
  const m = e instanceof Error ? e.message : "";
  if (m === "STALLED") return "الاتصال بطيء ولم يكتمل الرفع. أعد المحاولة بالصورة نفسها، لن تتكرر.";
  if (/^[\x00-\x7F]+$/.test(m)) return "انقطع الاتصال قبل أن تصل. محفوظة هنا، ولن تتكرر إن أعدت رفعها.";
  return m || "تعذّر رفع الصورة. أعد المحاولة بالصورة نفسها.";
};

/** How much of the way-back curve of the journey bar is drawn: nothing off the return path, half while returning, all once received. */
export const curveProgress = (stage: ShippingStage) => (stage === "return_received" ? 1 : stage === "return_started" ? 0.5 : 0);
/** The label under the last point of the journey bar: it says what the end was (delivered, returned, handed to another order). */
export const endLabel = (stage: ShippingStage) => (stage === "return_received" ? "رجعت" : stage === "reassigned" ? "حُوّلت" : journeyLabels[4]);
