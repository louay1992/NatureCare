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

// ---- The sheet's journey and step rules (pure, so they are tested without a screen) ----

/** The four points of the journey bar: with the company, on the road, the outcome, finished. */
export type JourneyPoint = 0 | 1 | 2 | 3;

/** Which of the four points a stage sits on (a failed attempt stays on «في الطريق»). */
export function journeyPoint(stage: ShippingStage): JourneyPoint {
  switch (stage) {
    case "awaiting_handoff":
    case "handed_to_carrier":
      return 0;
    case "in_transit":
    case "delivery_failed":
      return 1;
    case "delivered_by_carrier":
    case "return_started":
      return 2;
    default:
      return 3;
  }
}

/** The colour meaning of the journey for a stage: a failed attempt and the way back warn, delivery is success. */
export function journeyTone(stage: ShippingStage): "info" | "success" | "warning" | "neutral" {
  return stage === "delivery_failed" || stage === "return_started" ? "warning" : stage === "delivered_by_carrier" ? "success" : stage === "return_received" ? "neutral" : "info";
}

/** True on the way back (the bar bends into a curved return path from the road point). */
export const isReturnPath = (stage: ShippingStage) => stage === "return_started" || stage === "return_received";

export const journeyLabels = ["عند الشركة", "في الطريق", "النتيجة", "انتهى"] as const;

/** Digits typed on an Arabic or Persian keyboard become Latin ones; Arabic decimal and comma marks become a dot. */
export function latinDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
    .replace(/[٫٬،]/g, ".");
}

/** A waybill as stored: Latin digits, upper case, trimmed. */
export const normalizeWaybill = (value: string) => latinDigits(value).trim().toUpperCase();

export const waybillOk = (value: string) => {
  const n = normalizeWaybill(value).length;
  return n >= 3 && n <= 60;
};

/** The return-loss amount typed by the captain: empty means 0; Arabic digits are accepted; at most two decimals. */
export function parseLoss(input: string): number | null {
  const raw = latinDigits(input).replace(/\s/g, "");
  if (raw === "") return 0;
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(raw)) return null;
  return Number(raw);
}

/** Who bears a return loss when the captain has not chosen: the company's default, else NatureCare. */
export const defaultBearer = (company?: { return_loss_bearer?: "naturecare" | "captain" } | null): "naturecare" | "captain" =>
  company?.return_loss_bearer ?? "naturecare";

/** How each move behaves: its form, whether it ends the order's road (needs a confirm step), and what the card says. */
export const shippingOpRules: Record<ShippingOp, { form: "waybill" | "reason" | "return" | "note"; final: boolean; hint: string; glyph: "truck" | "parcel" | "check" | "return" | "fail"; tone: "info" | "success" | "warning" | "danger" }> = {
  handoff: { form: "waybill", final: false, hint: "اكتب رقم البوليصة من وصل الشركة", glyph: "parcel", tone: "info" },
  in_transit: { form: "note", final: false, hint: "الشحنة ما زالت عند الشركة في الطريق", glyph: "truck", tone: "info" },
  delivery_failed: { form: "reason", final: false, hint: "الشركة لم تسلّم الشحنة، اذكر السبب", glyph: "fail", tone: "warning" },
  deliver: { form: "note", final: true, hint: "الزبون استلم ودفع للشركة", glyph: "check", tone: "success" },
  start_return: { form: "note", final: false, hint: "الشركة بدأت إرجاع الشحنة", glyph: "return", tone: "warning" },
  receive_return: { form: "return", final: true, hint: "الشحنة وصلتك، حدّد من يتحمل الخسارة", glyph: "return", tone: "danger" },
};

export const failureReasons = ["لا رد", "العنوان غير صحيح", "رفض الاستلام", "طلب التأجيل"] as const;

export type StepFields = { waybill: string; note: string; loss: string };
export type StepIssue = { field: "waybill" | "reason" | "loss"; message: string };

/** The first thing wrong with what the captain typed for a move, or null. */
export function stepIssue(op: ShippingOp, f: StepFields): StepIssue | null {
  if (op === "handoff" && !waybillOk(f.waybill)) return { field: "waybill", message: "اكتب رقم البوليصة (3 خانات على الأقل)." };
  if (op === "delivery_failed" && !f.note.trim()) return { field: "reason", message: "اكتب سبب فشل المحاولة." };
  if (op === "receive_return" && parseLoss(f.loss) === null) return { field: "loss", message: "مبلغ الخسارة غير صالح." };
  return null;
}

/** Why no move is offered, in a short Arabic line. */
export function noOpsReason(o: Pick<Order, "fulfillment_type" | "shipping_stage" | "status">): string {
  if (!o.shipping_stage || o.fulfillment_type !== "shipping") return "هذا الطلب ليس طلب شحن.";
  if (o.shipping_stage === "delivered_by_carrier" || o.shipping_stage === "return_received") return "الشحنة وصلت مرحلتها الأخيرة ولا خطوات بعدها.";
  if (o.shipping_stage === "awaiting_handoff") return "حالة الطلب الآن لا تسمح بتسليم الشحنة للشركة.";
  return "الطلب ليس قيد التوصيل الآن، فلا تُسجَّل خطوات الشحن عليه.";
}
