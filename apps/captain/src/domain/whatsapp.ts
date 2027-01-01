// WhatsApp messages after «لم يتم الرد» and «الهاتف مغلق»: two templates per captain account, variables replaced
// before preview, never a blank or an unresolved variable, and the stored international number without guessing.
export type MessageKind = "no_answer" | "phone_off";

export const defaultTemplates: Record<MessageKind, string> = {
  no_answer:
    "مرحباً {اسم_الزبون} 🌿\n\nمعك {اسم_الكابتن}، كابتن توصيل NatureCare.\n\nحاولت الاتصال بك لتحديد موعد مناسب لاستلام طلبك رقم {رقم_الطلب}، ولم أتلقَّ رداً.\n\nيرجى الرد على هذه الرسالة بالوقت المناسب للتواصل وتنسيق استلام الطلب. شكراً لك.",
  phone_off:
    "مرحباً {اسم_الزبون} 🌿\n\nمعك {اسم_الكابتن}، كابتن توصيل NatureCare.\n\nحاولت الاتصال بك لتحديد موعد مناسب لاستلام طلبك رقم {رقم_الطلب}، لكن ظهر أن هاتفك مغلق أو غير متاح.\n\nيرجى الرد على هذه الرسالة بالوقت المناسب للتواصل وتنسيق استلام الطلب. شكراً لك.",
};
export const variables = [
  ["{اسم_الزبون}", "اسم الزبون"],
  ["{اسم_الكابتن}", "اسم الكابتن"],
  ["{رقم_الطلب}", "رقم الطلب"],
] as const;

/** Which message an order status calls for (the project's keys: no_answer, closed = phone off). */
export function messageFor(status: string): MessageKind | null {
  return status === "no_answer" ? "no_answer" : status === "closed" ? "phone_off" : null;
}

export function fill(template: string, v: { customer?: string | null; captain?: string | null; orderNo: number | string }) {
  const customer = (v.customer || "").trim(), captain = (v.captain || "").trim();
  let text = template;
  // A missing customer name: «مرحباً» without a dangling space or variable.
  text = customer ? text.split("{اسم_الزبون}").join(customer) : text.replace(/\s*\{اسم_الزبون\}/g, "");
  // A missing captain name: the delivery team instead of a person.
  text = captain ? text.split("{اسم_الكابتن}").join(captain)
    : text.replace("معك {اسم_الكابتن}، كابتن توصيل NatureCare.", "معك فريق توصيل NatureCare.").split("{اسم_الكابتن}").join("فريق توصيل NatureCare");
  text = text.split("{رقم_الطلب}").join(String(v.orderNo));
  return text.replace(/[ \t]+\n/g, "\n").trim();
}
export function unresolved(text: string) {
  return /\{[^}\s]+\}/.test(text);
}

/** Digits of the stored number in international form, using the configured country code; no guessing beyond that. */
export function waNumber(phone: string | null | undefined, country = "963") {
  const raw = String(phone || "").replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632)).replace(/[^\d+]/g, "");
  if (!raw) return null;
  let digits = raw.startsWith("+") ? raw.slice(1) : raw.startsWith("00") ? raw.slice(2) : raw;
  if (!raw.startsWith("+") && !raw.startsWith("00")) {
    if (digits.startsWith("0")) digits = country + digits.slice(1);
    else if (!digits.startsWith(country)) return null;
  }
  return /^\d{9,15}$/.test(digits) ? digits : null;
}
export function waLink(number: string, text: string) {
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
export function messageProblem(text: string, number: string | null) {
  return !text.trim() ? "الرسالة فارغة" : unresolved(text) ? "في الرسالة متغير لم يُستبدل" : !number ? "رقم الزبون غير صالح لواتساب" : "";
}
/** The message a result calls for, in his own template, with the number it goes to and what stops it from going. */
export function readyMessage(order: { customer_name?: string | null; customer_phone?: string | null; order_no: number | string }, kind: MessageKind,
  from: { captain?: string | null; country?: string; settings?: { wa_no_answer?: string | null; wa_phone_off?: string | null } }) {
  const template = (kind === "no_answer" ? from.settings?.wa_no_answer : from.settings?.wa_phone_off) || defaultTemplates[kind];
  const text = fill(template, { customer: order.customer_name, captain: from.captain, orderNo: order.order_no }), number = waNumber(order.customer_phone, from.country || "963");
  return { text, number, problem: messageProblem(text, number) };
}
