import { orderProfit, type Order } from "../model.ts";

export const trackingStatuses = ["new", "assigned", "in_delivery", "no_answer", "closed", "other", "delivered", "cancelled", "returned"] as const;
export type TrackingStatus = typeof trackingStatuses[number];
export type OrderTracking = {
  id: string; order_no: number; status: TrackingStatus; revision: number;
  updated_at: string; started: boolean; profit: number | null; profit_recorded: boolean;
  status_note?: string | null;
};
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
      ...(typeof v.status_note === "string" ? { status_note: v.status_note.trim().slice(0, 600) } : {}) });
  }
  return [...rows.values()];
}
export function visibleTracking(rows: OrderTracking[], now = Date.now()) {
  return rows.filter((row) => row.started && (!trackingTerminal(row.status) ||
    (Date.parse(row.updated_at) <= now + 60_000 && now - Date.parse(row.updated_at) < trackingLifetime)))
    .sort((a, b) => Number(trackingTerminal(a.status)) - Number(trackingTerminal(b.status)) ||
      Date.parse(b.updated_at) - Date.parse(a.updated_at) || a.id.localeCompare(b.id));
}
// Older servers still support the in-app card. Only versioned server snapshots may update Android surfaces.
export function trackingFromOrders(orders: Order[]): OrderTracking[] {
  return orders.filter((o) => ["in_delivery", "delivered"].includes(o.status)).map((o) => ({
    id: o.id, order_no: o.order_no, status: o.status as TrackingStatus, revision: 0,
    updated_at: o.delivered_at ?? o.status_at ?? o.created_at,
    started: true, profit: orderProfit(o).profit, profit_recorded: false,
  }));
}
export function trackingPresentation(row: OrderTracking) {
  const exception = ["no_answer", "closed", "other"].includes(row.status);
  const title = row.status === "delivered" ? "تم توصيل طلبك" : row.status === "cancelled" ? "أُلغي الطلب" :
    row.status === "returned" ? "أُعيد الطلب" : row.status === "no_answer" ? "بانتظار ردّ الزبون" :
      row.status === "closed" ? "العنوان مغلق" : row.status === "other" ? "ملاحظة من الكابتن" :
        row.status === "assigned" ? "طلبك مع الكابتن" : row.status === "new" ? "تم تسجيل طلبك" : "طلبك في طريقه";
  const detail = row.status === "delivered" ? (row.profit_recorded ? "ربحك المُسجّل لهذا الطلب" : "ربح الطلب · راجعي كشف الحركات") :
    row.status === "returned" ? "راجعي تفاصيل المرتجع وكشف الحركات" : row.status === "cancelled" ? "توقفت متابعة التوصيل" :
      row.status === "other" ? row.status_note || "لا توجد ملاحظة مرفقة بهذا التحديث" :
        row.status === "no_answer" ? "بانتظار ردّ الزبون لاستكمال التوصيل" : row.status === "closed" ? "التوصيل متوقف مؤقتاً · العنوان مغلق" :
          "تتحدّث المراحل مع حالة الطلب الفعلية";
  const step = row.status === "delivered" ? 3 : row.status === "new" ? 0 : row.status === "assigned" ? 1 : 2;
  return { title, detail, step, exception, terminal: trackingTerminal(row.status), success: row.status === "delivered" };
}

export const trackingStatusLabels: Record<TrackingStatus, string> = {
  new: "تم التسجيل", assigned: "مع الكابتن", in_delivery: "قيد التوصيل", no_answer: "لم يردّ",
  closed: "العنوان مغلق", other: "ملاحظة أخرى", delivered: "تم التسليم", cancelled: "أُلغي الطلب", returned: "أُعيد الطلب",
};
/** A stop or return is a real stop on the route, never a completed delivery. */
export function trackingRoute(status: TrackingStatus) {
  const stops: TrackingStatus[] = ["new", "assigned", "in_delivery", "delivered"];
  if (["no_answer", "closed", "other"].includes(status)) stops.splice(3, 0, status);
  else if (status === "cancelled") stops[3] = "cancelled";
  else if (status === "returned") stops.push("returned");
  const current = stops.indexOf(status);
  return { current, stops: stops.map((kind, index) => ({ kind, label: trackingStatusLabels[kind], complete: index < current, active: index === current })) };
}
