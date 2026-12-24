import { type Order } from "../model.ts";
import { deliveredProfit } from "./orderHistory.ts";
import type { ShippingStage } from "./shipping.ts";

export const trackingStatuses = ["new", "assigned", "in_delivery", "no_answer", "closed", "other", "delivered", "cancelled", "returned"] as const;
export type TrackingStatus = typeof trackingStatuses[number];
export type OrderTracking = {
  id: string; order_no: number; status: TrackingStatus; revision: number;
  updated_at: string; started: boolean; profit: number | null; profit_recorded: boolean;
  status_note?: string | null;
  /** What the captain's latest attempt came to (20261224032000): an address nobody opened is no_answer with this. */
  attempt_result?: "no_answer" | "phone_off" | "address_closed" | null;
  /** Set for a shipping order (server 20261202120000): the card follows the shipping stages instead of the delivery steps. */
  shipping_stage?: ShippingStage;
};
const shippingStages: ShippingStage[] = ["awaiting_confirmation", "awaiting_handoff", "handed_to_carrier", "in_transit", "arrived",
  "delivery_failed", "delivered_by_carrier", "return_started", "return_received", "reassigned"];
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const trackingLifetime = 24 * 60 * 60 * 1000;
export const trackingSteps = ["تم التسجيل", "مع الكابتن", "قيد التوصيل", "تم التسليم"];
export const trackingTerminal = (status: string) => ["delivered", "cancelled", "returned"].includes(status);
export function readOrderTracking(input: unknown): OrderTracking[] {
  if (!Array.isArray(input)) return [];
  const rows = new Map<string, OrderTracking>();
  for (const value of input.slice(0, 100)) {
    if (!value || typeof value !== "object") continue;
    const v = value as OrderTracking;
    if (!uuid.test(v.id) || !Number.isSafeInteger(v.order_no) || v.order_no < 1 ||
        !trackingStatuses.includes(v.status) || !Number.isSafeInteger(v.revision) || v.revision < 0 ||
        typeof v.updated_at !== "string" || !Number.isFinite(Date.parse(v.updated_at)) || typeof v.started !== "boolean" ||
        typeof v.profit_recorded !== "boolean" || (v.profit !== null && (typeof v.profit !== "number" || !Number.isFinite(v.profit)))) continue;
    if ((rows.get(v.id)?.revision ?? -1) >= v.revision) continue;
    rows.set(v.id, { id: v.id, order_no: v.order_no, status: v.status, revision: v.revision,
      updated_at: v.updated_at, started: v.started, profit: v.profit, profit_recorded: v.profit_recorded,
      ...(typeof v.status_note === "string" ? { status_note: v.status_note.trim().slice(0, 600) } : {}),
      ...(v.attempt_result === "no_answer" || v.attempt_result === "phone_off" || v.attempt_result === "address_closed" ? { attempt_result: v.attempt_result } : {}),
      ...(shippingStages.includes(v.shipping_stage as ShippingStage) ? { shipping_stage: v.shipping_stage } : {}) });
  }
  return [...rows.values()];
}
export function visibleTracking(rows: OrderTracking[], now = Date.now()) {
  // A shipping order shows from its creation: the confirmation with the customer is part of its journey.
  return rows.filter((row) => (row.started || !!row.shipping_stage) && (!trackingTerminal(row.status) ||
    (Date.parse(row.updated_at) <= now + 60_000 && now - Date.parse(row.updated_at) < trackingLifetime)))
    .sort((a, b) => Number(trackingTerminal(a.status)) - Number(trackingTerminal(b.status)) ||
      Date.parse(b.updated_at) - Date.parse(a.updated_at) || a.id.localeCompare(b.id));
}
// Older servers still support the in-app card. Only versioned server snapshots may update Android surfaces.
export function trackingFromOrders(orders: Order[]): OrderTracking[] {
  return orders.filter((o) => ["in_delivery", "delivered"].includes(o.status)).map((o) => ({
    id: o.id, order_no: o.order_no, status: o.status as TrackingStatus, revision: 0,
    updated_at: o.delivered_at ?? o.status_at ?? o.created_at,
    started: true, profit: deliveredProfit(o), profit_recorded: false,
  }));
}
const shippingTitles: Record<ShippingStage, string> = {
  awaiting_confirmation: "بانتظار تأكيد الزبون", awaiting_handoff: "جاهزة للتسليم لشركة الشحن", handed_to_carrier: "طلبك مع شركة الشحن",
  in_transit: "شحنتك في الطريق", arrived: "وصلت إلى فرع الشركة", delivery_failed: "تعذّر تسليم الشحنة", delivered_by_carrier: "تم توصيل طلبك",
  return_started: "الشحنة في طريق الرجوع", return_received: "تم إرجاعه · الزبون لم يستلم", reassigned: "حُوّلت الشحنة لطلب آخر",
};
const shippingDetails: Partial<Record<ShippingStage, string>> = {
  awaiting_confirmation: "مسؤول الشحن يتواصل مع الزبون ليؤكد المعلومات والمبلغ",
  awaiting_handoff: "أكّد الزبون؛ تُسلَّم الشحنة لشركة الشحن قريباً",
  arrived: "الشحنة في فرع الشركة بانتظار أن يستلمها الزبون",
  delivery_failed: "لم يستلم الزبون في المحاولة الأخيرة؛ تتابعها الشركة",
  return_started: "الشحنة عائدة من شركة الشحن",
  return_received: "عادت الشحنة دون أن يستلمها الزبون، ولا يُحتسب لها ربح",
  reassigned: "أُعطيت الشحنة لطلب آخر بالمنتجات نفسها",
};

/** The shipping journey: what the card says, mirroring trackingPresentation for a shipping stage. */
function shippingPresentation(row: OrderTracking, stage: ShippingStage) {
  const success = stage === "delivered_by_carrier";
  const detail = success ? (row.profit_recorded ? "ربحك المُسجّل لهذا الطلب" : "يُقيَّد ربحك عند وصول مال شركة الشحن")
    : shippingDetails[stage] ?? "تتحدّث المراحل مع حالة الشحنة الفعلية";
  const route = trackingRoute(row.status, stage, row.attempt_result);
  return { title: shippingTitles[stage], detail, step: route.current, exception: ["delivery_failed", "return_started"].includes(stage),
    terminal: trackingTerminal(row.status), success };
}

export function trackingPresentation(row: OrderTracking) {
  if (row.shipping_stage) return shippingPresentation(row, row.shipping_stage);
  const exception = ["no_answer", "closed", "other"].includes(row.status);
  const closedAddress = row.status === "no_answer" && row.attempt_result === "address_closed";
  const title = row.status === "delivered" ? "تم توصيل طلبك" : row.status === "cancelled" ? "أُلغي الطلب" :
    row.status === "returned" ? "أُعيد الطلب" : closedAddress ? "العنوان مغلق" : row.status === "no_answer" ? "بانتظار ردّ الزبون" :
      row.status === "closed" ? "هاتف الزبون مغلق" : row.status === "other" ? "ملاحظة من الكابتن" :
        row.status === "assigned" ? "طلبك مع الكابتن" : row.status === "new" ? "تم تسجيل طلبك" : "طلبك في طريقه";
  const detail = row.status === "delivered" ? (row.profit_recorded ? "ربحك المُسجّل لهذا الطلب" : "ربح الطلب · راجعي كشف الحركات") :
    row.status === "returned" ? "راجعي تفاصيل المرتجع وكشف الحركات" : row.status === "cancelled" ? "توقفت متابعة التوصيل" :
      row.status === "other" ? row.status_note || "لا توجد ملاحظة مرفقة بهذا التحديث" :
        closedAddress ? "وصل الكابتن ولم يجد من يستلم الطلب · تابعي مع الزبون" :
        row.status === "no_answer" ? "بانتظار ردّ الزبون لاستكمال التوصيل" : row.status === "closed" ? "التوصيل متوقف مؤقتاً · هاتف الزبون مغلق" :
          "تتحدّث المراحل مع حالة الطلب الفعلية";
  const step = row.status === "delivered" ? 3 : row.status === "new" ? 0 : row.status === "assigned" ? 1 : 2;
  return { title, detail, step, exception, terminal: trackingTerminal(row.status), success: row.status === "delivered" };
}

export const trackingStatusLabels: Record<TrackingStatus, string> = {
  new: "تم التسجيل", assigned: "مع الكابتن", in_delivery: "قيد التوصيل", no_answer: "لم يردّ",
  closed: "الهاتف مغلق", other: "ملاحظة أخرى", delivered: "تم التسليم", cancelled: "أُلغي الطلب", returned: "أُعيد الطلب",
};
/** The kinds of stop a route can show: the delivery statuses, and the shipping stops. */
export type ShippingStop = "confirm" | "carrier" | "transit" | "arrived" | "failed" | "back" | "moved";
export type RouteStop = { kind: TrackingStatus | ShippingStop; label: string; complete: boolean; active: boolean };
const shippingStopLabels: Record<ShippingStop | "delivered", string> = {
  confirm: "تأكيد الزبون", carrier: "مع شركة الشحن", transit: "في الطريق", arrived: "وصلت للفرع", failed: "تعذّر التسليم",
  delivered: "تم التسليم", back: "تم الإرجاع", moved: "حُوّلت لطلب آخر",
};
/** The shipping route: confirm → with the company → on the road → arrived → delivered; a failed attempt is a stop before the
 *  end, and a way back replaces the road. Each stage has exactly one active stop, never a false completion. */
function shippingRoute(stage: ShippingStage): { current: number; stops: RouteStop[] } {
  const back = ["return_started", "return_received", "reassigned"].includes(stage);
  const kinds: (ShippingStop | "delivered")[] = back ? ["confirm", "carrier", stage === "reassigned" ? "moved" : "back"]
    : stage === "delivery_failed" ? ["confirm", "carrier", "transit", "failed", "delivered"] : ["confirm", "carrier", "transit", "arrived", "delivered"];
  const current = { awaiting_confirmation: 0, awaiting_handoff: 1, handed_to_carrier: 1, in_transit: 2, arrived: 3, delivery_failed: 3,
    delivered_by_carrier: 4, return_started: 2, return_received: 2, reassigned: 2 }[stage];
  const labels = { ...shippingStopLabels, back: stage === "return_started" ? "قيد الرجوع" : "تم الإرجاع" };
  return { current, stops: kinds.map((kind, index) => ({ kind, label: labels[kind], complete: index < current, active: index === current })) };
}

/** A stop or return is a real stop on the route, never a completed delivery. */
export function trackingRoute(status: TrackingStatus, shippingStage?: ShippingStage, attempt?: OrderTracking["attempt_result"]): { current: number; stops: RouteStop[] } {
  if (shippingStage) return shippingRoute(shippingStage);
  const stops: TrackingStatus[] = ["new", "assigned", "in_delivery", "delivered"];
  if (["no_answer", "closed", "other"].includes(status)) stops.splice(3, 0, status);
  else if (status === "cancelled") stops[3] = "cancelled";
  else if (status === "returned") stops.push("returned");
  const current = stops.indexOf(status);
  // The stop says what the attempt came to, as the card's title does: an address nobody opened is not «لم يردّ».
  const label = (kind: TrackingStatus) => (kind === "no_answer" && attempt === "address_closed" ? "العنوان مغلق" : trackingStatusLabels[kind]);
  return { current, stops: stops.map((kind, index) => ({ kind, label: label(kind), complete: index < current, active: index === current })) };
}
