import type { Order, ShippingStage } from "./types";

/** A shipping order is delivered and paid for by a shipping company; the captain only hands it over and follows it. */
export const isShipping = (o: Pick<Order, "fulfillment_type">) => o.fulfillment_type === "shipping";

export const shippingStages: Record<ShippingStage, { label: string; tone: "info" | "success" | "warning" | "danger" | "neutral" }> = {
  awaiting_handoff: { label: "بانتظار التسليم للشركة", tone: "info" },
  handed_to_carrier: { label: "عند شركة الشحن", tone: "info" },
  in_transit: { label: "في الطريق", tone: "info" },
  delivery_failed: { label: "محاولة فاشلة", tone: "warning" },
  delivered_by_carrier: { label: "سُلّم للزبون", tone: "success" },
  return_started: { label: "قيد الرجوع", tone: "warning" },
  return_received: { label: "رجعت الشحنة", tone: "neutral" },
};

export type ShippingOp = "handoff" | "in_transit" | "delivery_failed" | "deliver" | "start_return" | "receive_return";

/** The moves a stage allows (the server enforces the same rules); the first one is the main action. */
export function shippingOps(o: Pick<Order, "shipping_stage" | "status">): ShippingOp[] {
  switch (o.shipping_stage) {
    case "awaiting_handoff":
      return ["assigned", "no_answer", "closed", "other"].includes(o.status) ? ["handoff"] : [];
    case "handed_to_carrier":
    case "in_transit":
    case "delivery_failed":
      return o.status === "in_delivery" ? ["deliver", "in_transit", "delivery_failed", "start_return", "receive_return"] : [];
    case "return_started":
      return o.status === "in_delivery" ? ["receive_return"] : [];
    default:
      return [];
  }
}

export const shippingOpLabels: Record<ShippingOp, string> = {
  handoff: "سلّمت الشحنة للشركة",
  in_transit: "الشحنة في الطريق",
  delivery_failed: "محاولة تسليم فاشلة",
  deliver: "استلمها الزبون ودفع للشركة",
  start_return: "بدأ رجوع الشحنة",
  receive_return: "رجعت الشحنة إليّ",
};

/** The label of the card's main button for a shipping order. */
export function shippingActionLabel(o: Pick<Order, "shipping_stage" | "status">): string | null {
  const first = shippingOps(o)[0];
  return first === "handoff" ? "تسليم الشحنة للشركة" : first ? "إجراءات الشحنة" : null;
}

export function trackingLink(template: string | null | undefined, waybill: string | null | undefined) {
  return template && waybill ? template.replace("{waybill}", encodeURIComponent(waybill)) : null;
}
