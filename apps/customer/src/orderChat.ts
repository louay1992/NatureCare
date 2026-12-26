import { arDigits } from "./format.ts";
import type { OrderDetail, Stage } from "./orders.ts";
import type { ChatProduct } from "@naturecare/ui/src/chat/thread";

/** Ephemeral hand-off. A private order URL, contact, products and delivery details never enter a chat. */
export type OrderQuestion = { number: string; stage: Stage };
type Handoff = { code: string; user: string; until: number; question: OrderQuestion };
let pending: Handoff | null = null;

export function rememberOrder(code: string, user: string, order: Pick<OrderDetail, "order_no" | "stage">) {
  pending = { code, user, until: Date.now() + 30_000, question: { number: String(order.order_no), stage: order.stage } };
}

export function peekOrder(code: string, user: string) {
  return pending && pending.code === code && pending.user === user && pending.until > Date.now() ? pending.question : null;
}

/** Commit-time acknowledgement, separate from the pure read so a repeated initial render cannot lose the card. */
export function takeOrder(code: string, user: string) {
  const question = peekOrder(code, user);
  pending = null;
  return question;
}

export const orderLabel = (order: OrderQuestion) => "الطلب رقم " + arDigits(order.number);

export function orderPrompts(order: OrderQuestion) {
  switch (order.stage) {
    case "scheduled": return ["فيني غيّر الموعد؟", "كيف أتواصل مع الكابتن؟"];
    case "cancelled": return ["ما سبب إلغاء الطلب؟", "كيف أعيد طلب المنتجات المتوفّرة؟"];
    case "returned": case "returning": return ["أين وصلت عملية الإرجاع؟", "كيف أراجع قيمة الإرجاع؟"];
    case "delivered": return ["عندي سؤال عن منتج استلمته", "كيف أطلب إرجاع قطعة؟", "هل يمكنني طلب الكمية نفسها؟"];
    case "ship_branch": case "ship_waiting": case "ship_moving": case "ship_failed":
      return ["أين وصلت الشحنة؟", "من أين أستلم الطلب؟"];
    case "address_closed": case "phone_off": case "missed_call": case "postponed":
      return ["كيف أحدّد موعداً جديداً؟", "كيف أتواصل مع الكابتن؟"];
    default: return ["أين وصل طلبي؟", "متى موعد التوصيل؟", "هل يمكنني تعديل الطلب؟"];
  }
}

/** Ask about the chosen variant by its actual name. No assumption that every option is a colour. */
export function productPrompts(product: Pick<ChatProduct, "option"> | null, optionName?: string | null, withOptions = false) {
  if (!product) return ["كم أجرة التوصيل؟", "كيف بقدر أطلب؟", "ما العروض الموجودة الآن؟"];
  const variant = product.option?.trim();
  const field = optionName?.trim();
  const what = field && variant ? `${field} «${variant}»` : variant ? `خيار «${variant}»` : "هذا المنتج";
  const choices = field && /لون|ألوان|درج/.test(field) ? "ما الألوان المتوفّرة؟"
    : field && /حجم|سعة|وزن|قياس/.test(field) ? "ما الأحجام المتوفّرة؟" : "ما الخيارات المتوفّرة؟";
  return [`هل ${what} متوفّر؟`, variant ? `كم سعر ${what}؟` : withOptions ? choices : "كيف يُستخدم؟", "كم أجرة التوصيل؟"];
}
