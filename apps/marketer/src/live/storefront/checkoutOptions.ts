// Door delivery and Sham Cash at checkout (owner batch, 2 December 2026; server 20261202150000). Pure logic only: the
// choices kept in the draft, what the server receives, the door address sentence, the order tags and the message the
// marketer sends the customer with the captain's payment code.
import type { Meaning } from "./meaning";

export type DeliveryMode = "street" | "door";
export type PaymentMethod = "cash" | "shamcash_cod" | "shamcash_prepaid";
export type PaymentStatus = "due" | "awaiting" | "paid";
export type DoorAddress = { street: string; building: string; floor: string; apartment: string; landmark: string };
/** What the administration allows now (commerce_checkout_options); null on a server without the feature. A shipping area
 * (20261202200000) answers with its company and no door: the company carries the order to its branch. `methods`
 * (20261202210000) are the payment methods the administration offers for this kind of order: a shipping order is paid in
 * cash to the company or by Sham Cash in advance, never by Sham Cash on delivery. */
export type CheckoutOptions = { door_enabled: boolean; door_fee: number; shamcash_enabled: boolean; prepaid_ready: boolean | null;
  methods?: PaymentMethod[]; fulfillment?: "shipping"; shipping_company?: string | null };
export type CheckoutChoice = { mode: DeliveryMode; door: DoorAddress; payment: PaymentMethod };
/** The payment and delivery facts of an order as the server returns them (absent on an older server). A shipping order
 * adds its collection fee: the company's fee on products and shipping together, paid by the customer with a cash order. */
export type OrderPayment = { delivery_mode: DeliveryMode; door_fee: number; area_fee?: number; door_address?: Partial<DoorAddress> | null;
  method: PaymentMethod; method_label?: string; status: PaymentStatus; paid_at?: string | null; changed_at?: string | null;
  tsa_managed?: boolean; tsa_review?: boolean; fulfillment?: "shipping"; collection_fee?: number | null };
/** `payee`: a shipping order is paid to the administration's code and confirmed by it; a delivery order to its captain's. */
export type PaymentCode = { order_id: string; order_no: number; total: number; customer_name: string; customer_phone: string;
  status: PaymentStatus; paid_at: string | null; order_status: string; available: boolean; code: string | null; account_name: string | null;
  tsa_managed?: boolean; tsa_review?: boolean; amount?: number; payee?: "administration" | "captain" };

export const blankDoor = (): DoorAddress => ({ street: "", building: "", floor: "", apartment: "", landmark: "" });
export const blankChoice = (): CheckoutChoice => ({ mode: "street", door: blankDoor(), payment: "cash" });

/** A shipping area: no street address, no door delivery, cash to the shipping company. */
export const isShipping = (o: { fulfillment?: string | null } | null | undefined) => o?.fulfillment === "shipping";
/** «شحن عبر زاجل», or «شحن» when the company is not named. */
export const shippingLine = (o: { shipping_company?: string | null } | null | undefined) =>
  o?.shipping_company?.trim() ? "شحن عبر " + o.shipping_company.trim() : "شحن";

const everyMethod: PaymentMethod[] = ["cash", "shamcash_cod", "shamcash_prepaid"];
/** The methods offered for this order, in a fixed order. An older server sends no list: cash, plus Sham Cash when it is on.
 * Sham Cash on delivery never applies to a shipping order. */
export function allowedMethods(o: CheckoutOptions | null | undefined): PaymentMethod[] {
  if (!o) return ["cash"];
  const kind = isShipping(o) ? everyMethod.filter((m) => m !== "shamcash_cod") : everyMethod;
  const list = Array.isArray(o.methods) ? kind.filter((m) => o.methods!.includes(m)) : o.shamcash_enabled ? kind : ["cash" as const];
  return list.length ? list : ["cash"];
}

/** The choices only matter when the administration offers a door or anything other than cash alone. */
export const hasChoices = (o: CheckoutOptions | null | undefined): o is CheckoutOptions => {
  if (!o) return false;
  const methods = allowedMethods(o);
  return o.door_enabled || methods.length > 1 || methods[0] !== "cash";
};

/** A choice the administration no longer allows falls back to one it allows: street, and the first method offered
 * (prepaid that is not ready falls back to Sham Cash on delivery, then cash, when those are offered). */
export function allowedChoice(choice: CheckoutChoice, o: CheckoutOptions | null | undefined): CheckoutChoice {
  if (!o) return { ...choice, mode: "street", payment: "cash" };
  const methods = allowedMethods(o);
  let payment = methods.includes(choice.payment) ? choice.payment : methods[0];
  if (payment === "shamcash_prepaid" && o.prepaid_ready === false)
    payment = methods.includes("shamcash_cod") ? "shamcash_cod" : methods.find((m) => m !== "shamcash_prepaid") ?? payment;
  return { ...choice, mode: choice.mode === "door" && o.door_enabled ? "door" : "street", payment };
}

export const paymentLabels: Record<PaymentMethod, string> = {
  cash: "نقداً عند الاستلام",
  shamcash_cod: "شام كاش عند الاستلام",
  shamcash_prepaid: "شام كاش مسبقاً",
};
/** The method's words for this kind of order: a shipping order's cash goes to the company. */
export const methodLabel = (method: PaymentMethod, shipping = false) =>
  shipping && method === "cash" ? "نقداً لشركة الشحن عند الاستلام" : paymentLabels[method];
/** The lit, glowing note inside each shipping payment card, in the method's own colour (owner, 2 December 2026: «دفع كاش
 *  عند الاستلام يضاف رسوم تحصيل للطلب، وعند الدفع مسبق شام كاش يكتب لا يحسب رسوم تحصيل للطلب»). */
export function paymentGlow(method: PaymentMethod): { text: string; tone: "gold" | "success" } | undefined {
  if (method === "cash") return { text: "تُضاف رسوم تحصيل للطلب", tone: "gold" };
  if (method === "shamcash_prepaid") return { text: "لا تُحسب رسوم تحصيل للطلب", tone: "success" };
  return undefined;
}
/** The collection-fee line of a shipping order: its amount for cash to the company, 0 with the reason for Sham Cash
 *  prepaid (and that a later change to cash adds it), none for a company without bands. */
export function shippingCollection(method: PaymentMethod | null | undefined, fee: number | null | undefined): { value: number; note: string } | null {
  if (method === "shamcash_prepaid") return { value: 0,
    note: "لا تُحسب رسوم التحصيل مع الدفع المسبق بشام كاش. إذا تغيّرت طريقة الدفع لاحقاً إلى نقداً لشركة الشحن تُضاف رسوم التحصيل على الطلب." };
  if (fee == null || !(Number(fee) > 0)) return null;
  return { value: Number(fee), note: "تحسبها شركة الشحن على قيمة المنتجات وأجرة الشحن معاً" };
}
/** Who receives the amount at the end: the label of the order's total line. */
export function totalLabel(method: PaymentMethod | null | undefined, shipping: boolean, paid = false) {
  if (method === "shamcash_cod" && paid) return "دفعه الزبون بشام كاش";
  if (method === "shamcash_prepaid") return paid ? "دفعه الزبون مسبقاً بشام كاش" : "يحوّله الزبون مسبقاً بشام كاش";
  return shipping ? "يدفعه الزبون لشركة الشحن" : "المطلوب من الزبون";
}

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
  if (p.tsa_managed && p.status === "paid") tags.push({ key: "paid", label: "مدفوع للإدارة · المطلوب تحصيله صفر", meaning: "done" });
  else if (p.tsa_managed && p.tsa_review) tags.push({ key: "awaiting", label: "قيد المراجعة · لا تُعد التحصيل", meaning: "attention" });
  else if (p.method === "shamcash_prepaid") tags.push(p.status === "paid"
    ? { key: "paid", label: "تم الدفع · شام كاش", meaning: "done" }
    : { key: "awaiting", label: "بانتظار الدفع · شام كاش", meaning: closed ? "info" : "attention" });
  else if (p.method === "shamcash_cod") tags.push({ key: "cod", label: "شام كاش عند الاستلام", meaning: "info" });
  return tags;
}

/** The message to the customer: the amount, the order number and the Sham Cash code (the captain's, or the
 * administration's for a shipping order, which ships once the administration confirms the payment). */
export function prepaidMessage(code: Pick<PaymentCode, "order_no" | "customer_name" | "code" | "account_name" | "payee">, amount: string) {
  const after = code.payee === "administration"
    ? "بعد التحويل تؤكد الإدارة الدفع وتُشحن طلبيتك، فتستلمها من فرع شركة الشحن دون أي مبلغ. شكراً لك."
    : "بعد التحويل يؤكد الكابتن الدفع ويصلك الطلب دون أي مبلغ عند الباب. شكراً لك.";
  return [`مرحباً ${code.customer_name}،`, `لإتمام طلبك رقم ${code.order_no} من NatureCare، يرجى تحويل ${amount} عبر شام كاش إلى الرمز:`, code.code ?? "",
    code.account_name ? `باسم: ${code.account_name}` : "", after].filter(Boolean).join("\n");
}

/** wa.me link to the customer with the prepared message (Syrian numbers start with 09 locally). */
export function whatsappLink(phone: string, message: string) {
  let d = phone.replace(/[^\d]/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0")) d = "963" + d.slice(1);
  return "https://wa.me/" + d + "?text=" + encodeURIComponent(message);
}

/** The QR, screen and customer message always use the server's frozen destination. */
export function orderPaymentMessage(order: number, amount: string, wallet: string, note: string) {
  return [
    `لدفع الطلب رقم ${order} من NatureCare، حوّل ${amount} عبر شام كاش إلى محفظة الإدارة`,
    wallet, "انسخ رمز الدفع التالي وحده وضعه في خانة ملاحظات الحوالة", note,
    "نتحقّق من وصول الحوالة تلقائياً. لا تُعد التحويل إذا تأخّر التحقّق.",
  ].join("\n");
}
