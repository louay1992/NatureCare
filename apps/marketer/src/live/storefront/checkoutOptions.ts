// Door delivery and Sham Cash at checkout (owner batch, 2 December 2026; server 20261202150000). Pure logic only: the
// choices kept in the draft, what the server receives, the door address sentence, the order tags and the message the
// marketer sends the customer with the captain's payment code.
import type { Meaning } from "./meaning";

export type DeliveryMode = "street" | "door";
export type PaymentMethod = "cash" | "shamcash_cod" | "shamcash_prepaid";
export type PaymentStatus = "due" | "awaiting" | "paid";
export type DoorAddress = { street: string; building: string; floor: string; apartment: string; landmark: string };
/** What the administration allows now (commerce_checkout_options); null on a server without the feature. A shipping area
 * (20261202200000) answers with its company and no door or Sham Cash: the company carries the order to its branch and the
 * customer pays it in cash there. */
export type CheckoutOptions = { door_enabled: boolean; door_fee: number; shamcash_enabled: boolean; prepaid_ready: boolean | null;
  fulfillment?: "shipping"; shipping_company?: string | null };
export type CheckoutChoice = { mode: DeliveryMode; door: DoorAddress; payment: PaymentMethod };
/** The payment and delivery facts of an order as the server returns them (absent on an older server). */
export type OrderPayment = { delivery_mode: DeliveryMode; door_fee: number; area_fee?: number; door_address?: Partial<DoorAddress> | null;
  method: PaymentMethod; method_label?: string; status: PaymentStatus; paid_at?: string | null; changed_at?: string | null };
export type PaymentCode = { order_id: string; order_no: number; total: number; customer_name: string; customer_phone: string;
  status: PaymentStatus; paid_at: string | null; order_status: string; available: boolean; code: string | null; account_name: string | null };

export const blankDoor = (): DoorAddress => ({ street: "", building: "", floor: "", apartment: "", landmark: "" });
export const blankChoice = (): CheckoutChoice => ({ mode: "street", door: blankDoor(), payment: "cash" });

/** A shipping area: no street address, no door delivery, cash to the shipping company. */
export const isShipping = (o: { fulfillment?: string | null } | null | undefined) => o?.fulfillment === "shipping";
/** «شحن عبر زاجل», or «شحن» when the company is not named. */
export const shippingLine = (o: { shipping_company?: string | null } | null | undefined) =>
  o?.shipping_company?.trim() ? "شحن عبر " + o.shipping_company.trim() : "شحن";

/** The choices only matter when the administration turned at least one option on. */
export const hasChoices = (o: CheckoutOptions | null | undefined): o is CheckoutOptions => !!o && (o.door_enabled || o.shamcash_enabled);

/** A choice the administration no longer allows falls back to the plain one (street, cash). */
export function allowedChoice(choice: CheckoutChoice, o: CheckoutOptions | null | undefined): CheckoutChoice {
  if (!o) return { ...choice, mode: "street", payment: "cash" };
  return {
    ...choice,
    mode: choice.mode === "door" && o.door_enabled ? "door" : "street",
    payment: !o.shamcash_enabled ? "cash" : choice.payment === "shamcash_prepaid" && o.prepaid_ready === false ? "shamcash_cod" : choice.payment,
  };
}

export const paymentLabels: Record<PaymentMethod, string> = {
  cash: "نقداً عند الاستلام",
  shamcash_cod: "شام كاش عند الاستلام",
  shamcash_prepaid: "شام كاش مسبقاً",
};

export function doorProblems(d: DoorAddress): Partial<Record<keyof DoorAddress, string>> {
  const out: Partial<Record<keyof DoorAddress, string>> = {};
  if (d.street.trim().length < 3) out.street = "اكتبي الحي والشارع";
  if (!d.building.trim()) out.building = "اكتبي رقم البناء أو اسمه";
  if (!d.floor.trim()) out.floor = "اكتبي الطابق";
  return out;
}

/** The home address as one sentence for the captain («المزة، شارع الفيلات، بناء 12، الطابق 3، شقة 5 — قرب الفرن»). */
export function doorSentence(d: Partial<DoorAddress> | null | undefined): string {
  if (!d) return "";
  const parts = [d.street?.trim(), d.building?.trim() && "بناء " + d.building.trim(), d.floor?.trim() && "الطابق " + d.floor.trim(),
    d.apartment?.trim() && "شقة " + d.apartment.trim()].filter(Boolean);
  return parts.join("، ") + (d.landmark?.trim() ? " — " + d.landmark.trim() : "");
}

/** What commerce_quote_order_v2 / commerce_submit_order_v2 receive. */
export function optionsPacket(choice: CheckoutChoice) {
  const door = choice.mode === "door" ? Object.fromEntries(Object.entries(choice.door).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v)) : undefined;
  return { delivery_mode: choice.mode, payment_method: choice.payment, ...(door ? { door_address: door } : {}) };
}
export type OptionsPacket = ReturnType<typeof optionsPacket>;

export type PaymentTag = { label: string; meaning: Meaning; key: string };
/** Tags on an order card: door delivery, and the payment method with its state when it is not plain cash. */
export function paymentTags(p: OrderPayment | null | undefined, closed = false): PaymentTag[] {
  if (!p) return [];
  const tags: PaymentTag[] = [];
  if (p.delivery_mode === "door") tags.push({ key: "door", label: "لباب المنزل", meaning: "info" });
  if (p.method === "shamcash_prepaid") tags.push(p.status === "paid"
    ? { key: "paid", label: "تم الدفع · شام كاش", meaning: "done" }
    : { key: "awaiting", label: "بانتظار الدفع · شام كاش", meaning: closed ? "info" : "attention" });
  else if (p.method === "shamcash_cod") tags.push({ key: "cod", label: "شام كاش عند الاستلام", meaning: "info" });
  return tags;
}

/** The message to the customer: the amount, the order number and the captain's Sham Cash code. */
export function prepaidMessage(code: Pick<PaymentCode, "order_no" | "customer_name" | "code" | "account_name">, amount: string) {
  return [`مرحباً ${code.customer_name}،`, `لإتمام طلبك رقم ${code.order_no} من NatureCare، يرجى تحويل ${amount} عبر شام كاش إلى الرمز:`, code.code ?? "",
    code.account_name ? `باسم: ${code.account_name}` : "", "بعد التحويل يؤكد الكابتن الدفع ويصلك الطلب دون أي مبلغ عند الباب. شكراً لك."].filter(Boolean).join("\n");
}

/** wa.me link to the customer with the prepared message (Syrian numbers start with 09 locally). */
export function whatsappLink(phone: string, message: string) {
  let d = phone.replace(/[^\d]/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0")) d = "963" + d.slice(1);
  return "https://wa.me/" + d + "?text=" + encodeURIComponent(message);
}
