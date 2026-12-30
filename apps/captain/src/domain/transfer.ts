// The words of a Sham Cash transfer to the administration: who has it now, what stands under the amount, and what his custody was and became.
// Pure: the server decides every state, and nothing here says that an amount arrived before the server says so.
import { creditedAmount, transferDifference, type TsaIntent } from "../../../../packages/naturecare-ui/src/shamCash.ts";
import { clock, dayLabel } from "./operations34.ts";
import type { MethodQuote } from "./shipping.ts";
import type { Order, PaymentMethod } from "./types.ts";

export type TransferStage = "reading" | "unread" | "start" | "code" | "paused" | "checking" | "delayed" | "offline" | "claimed" | "review" | "refused" | "expired" | "cancelled" | "paid";
export type TransferAs = { /** The captain pays from his custody; otherwise the customer pays. */ own: boolean; /** The order is a parcel. */ ship: boolean; /** The customer. */ name: string };
export type TransferFace = { tone: "" | "wait" | "stop"; /** Whose hands it is in. */ at: "payer" | "admin"; payer: string; payerDoes: string; adminDoes: string; say: string; why: string };

export function transferFace(stage: TransferStage, as: TransferAs): TransferFace {
  const { own, ship } = as, payer = own ? "أنت" : as.name.trim().split(/\s+/)[0] || "الزبون";
  const before = (say: string, why: string, tone: TransferFace["tone"] = own ? "" : "wait"): TransferFace => ({ tone, at: "payer", payer, payerDoes: own ? "تدفع" : "يحوّل", adminDoes: own ? "تستلم" : "محفظتها", say, why });
  const after = (say: string, why: string, tone: TransferFace["tone"] = "wait"): TransferFace => ({ tone, at: "admin", payer, payerDoes: own ? "دفعت" : "حوّل", adminDoes: own ? "لم تؤكد بعد" : "لم تؤكد", say, why });
  const parcel = "إلى محفظة الإدارة. لا تستلمه أنت، ولا تسلّم الطرد قبله.";
  switch (stage) {
    // Before the server has answered nothing is said about who sent and what arrived.
    case "reading": return { tone: "wait", at: "payer", payer, payerDoes: own ? "دفعتك" : "حوالته", adminDoes: "محفظتها", say: "نراجع حالة الحوالة", why: "" };
    case "unread": return { tone: "wait", at: "payer", payer, payerDoes: own ? "دفعتك" : "حوالته", adminDoes: "محفظتها", say: "لم نقرأ حالة الحوالة", why: own ? "لا تُعد التحويل حتى تظهر حالتها." : "لا يُعد الزبون التحويل، ولا تحصّل شيئاً، حتى تظهر حالتها." };
    case "start": return ship ? before("يحوّل الزبون قبل الشحن", parcel) : before("يحوّل الزبون إلى محفظة الإدارة", "لا يستلم حسابك ولا يدك شيئاً.");
    case "code": return own ? before("حوّل إلى الإدارة", "تسديد عهدتك، دفعتك أنت وليست دفعة زبون.")
      : ship ? before("ينتظر تحويل الزبون", parcel) : before("يحوّل الزبون إلى محفظة الإدارة", "يمسح المحفظة من شاشتك ويكتب الرمز، أو أرسلهما إليه.");
    case "paused": return before("التحقق متوقف مؤقتاً", own ? "لا تحوّل شيئاً الآن. يعود الرمز هنا حين يعود التحقق." : "لا يحوّل الزبون شيئاً الآن. يعود الرمز هنا حين يعود التحقق.", "wait");
    case "checking": return after("نتحقق من وصول الحوالة", own ? "لا تُعد التحويل. نتابع وحدنا، حتى بعد خروجك." : "لا يُعد الزبون التحويل. نتابع وحدنا، حتى بعد خروجك.");
    case "delayed": return after("تأخّر تأكيد الحوالة", "التأخير لا يعني إعادة التحويل. ما زلنا نتحقق، ونبلّغك فور وصولها.");
    case "offline": return after("تعذّر تحديث حالة الحوالة", "لم تتأكد النتيجة بعد، ولا يعني هذا إعادة التحويل. نكمل التحقق عند عودة الاتصال.");
    case "claimed": return after("نبحث عن الحوالة برقمها", own ? "حُفظ رقم العملية، فلا تُعد التحويل. نتابع وحدنا، حتى بعد خروجك." : "حُفظ رقم العملية، فلا يُعد الزبون التحويل. نتابع وحدنا، حتى بعد خروجك.");
    case "review": return after("الحوالة قيد مراجعة الإدارة", own ? "لا حاجة إلى تحويل آخر. تنتظر دفعتك قرارها." : "لا حاجة إلى تحويل آخر. ينتظر الطلب قرارها.");
    case "refused": return after("لم تُعتمد الحوالة", own ? "إذا خرج المبلغ من حسابك فراجع الإدارة برقم العملية. لا تحوّل مرة ثانية قبل ردها." : "إذا خرج المبلغ من حساب الزبون فراجع الإدارة برقم العملية. لا تطلب تحويلاً ثانياً قبل ردها.", "stop");
    case "expired": return before("انتهت صلاحية رمز الدفع", own ? "إن حوّلت فراجع الإدارة برقم العملية. سجّل دفعة جديدة فقط إن لم تحوّل شيئاً." : "إن حوّل الزبون فراجع الإدارة برقم العملية. جهّز رمزاً جديداً فقط إن لم يحوّل شيئاً.", "wait");
    case "cancelled": return own ? before("أُلغيت الدفعة", "توقّف التحقق منها. لا تستعمل رمزها السابق.") : before("توقّف التحقق من الرمز السابق", "لا يستعمله الزبون بعد الآن. جهّز رمزاً جديداً، أو غيّر طريقة الدفع.");
    case "paid": return { tone: "", at: "admin", payer, payerDoes: own ? "دفعت" : "حوّل", adminDoes: "استلمت", say: "وصلت إلى الإدارة", why: "" };
  }
}

export type ReceiptStand = { before: number | null; after: number | null; received: number; asked: number; short: number; over: number };
/** What his custody was and became. The server gives the balance after the payment; what it was is that balance with the payment back in it. */
export function receiptStand(intent: TsaIntent): ReceiptStand {
  const slip = (intent.receipt ?? {}) as { balance?: number; scope_balance?: number }, received = creditedAmount(intent), left = slip.scope_balance ?? slip.balance;
  const after = typeof left === "number" && Number.isFinite(left) ? left : null, gap = transferDifference(intent), less = received < intent.amount;
  return { before: after === null ? null : (Math.round(after * 100) + Math.round(received * 100)) / 100, after, received, asked: intent.amount, short: less ? gap : 0, over: less ? 0 : gap };
}

/** A wallet's address as he can compare it at a glance. It is copied, drawn and read out whole. */
export const shortWallet = (wallet: string) => (wallet.length > 14 ? `${wallet.slice(0, 4)}…${wallet.slice(-4)}` : wallet);
/** «غداً 4:10 م». */
export const validUntil = (at: string, now: number = Date.now()) => `${dayLabel(at, now)} ${clock(at)}`;

export type MethodRow = { key: PaymentMethod; icon: string; title: string; note: string };
/** The ways this order can be paid, as the server knows them. Whose account Sham Cash reaches is the server's to decide when it is saved. */
export function methodRows(order: Pick<Order, "fulfillment_type">, amount: string): MethodRow[] {
  return order.fulfillment_type === "shipping" ? [
    { key: "cash", icon: "cash", title: "نقداً لشركة الشحن", note: "يدفع للشركة عند الاستلام من فرعها" },
    { key: "shamcash_prepaid", icon: "shield", title: "شام كاش مسبقاً للإدارة", note: "يحوّل قبل أن تسلّم الطرد للشركة" },
  ] : [
    { key: "cash", icon: "handcash", title: "نقداً عند الاستلام", note: `تحصّل ${amount} نقداً` },
    { key: "shamcash_cod", icon: "walletin", title: "شام كاش عند الاستلام", note: `يحوّل ${amount} وأنت عنده، ولا تأخذ نقداً` },
    { key: "shamcash_prepaid", icon: "hourglass", title: "شام كاش قبل التوصيل", note: `يحوّل ${amount}، وتنتظر تأكيد وصوله قبل التسليم` },
  ];
}
/** What the customer needs to transfer from where he is. The code comes last and alone on its line, so that he copies it whole. */
export function transferMessage(o: Pick<Order, "customer_name" | "order_no">, intent: Pick<TsaIntent, "wallet" | "code" | "expires_at">, amount: string, now: number = Date.now()) {
  return `السلام عليكم ${o.customer_name}، المبلغ المطلوب لطلبك رقم ${o.order_no} هو ${amount} بشام كاش إلى محفظة الإدارة:\n${intent.wallet}\n\nويُكتب هذا الرمز وحده في خانة الملاحظات، وهو صالح حتى ${validUntil(intent.expires_at, now)}:\n${intent.code}`;
}
/** What a parcel's new method does to its amount, before it is saved. */
export function methodSays(q: Pick<MethodQuote, "collection_before" | "collection_after" | "total_before" | "total_after" | "reconfirm">, show: (amount: number) => string): { moved: boolean; fee: string; agree: string | null } {
  const before = Number(q.collection_before) || 0, after = Number(q.collection_after) || 0;
  return {
    moved: before !== after || Number(q.total_before) !== Number(q.total_after),
    fee: before === after ? "لا تتغيّر رسوم التحصيل ولا المبلغ" : !before ? `تُضاف رسوم تحصيل ${show(after)}، لأن الشركة تحصّل المبلغ` : !after ? `تُلغى رسوم التحصيل ${show(before)}، لأن الشركة لا تحصّل شيئاً` : `تتغيّر رسوم التحصيل من ${show(before)} إلى ${show(after)}`,
    agree: q.reconfirm ? `وافق الزبون على ${show(Number(q.total_before))}، فأكّد معه ${show(Number(q.total_after))} قبل تسليم الشركة.` : null,
  };
}
