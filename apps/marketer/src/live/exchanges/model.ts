// A candidate is an estimate. Only the RPC preview may be accepted or submitted.
// Values in the catalogue and profit editor are per unit. The receipt compares totals.
export const reasons = {
  defect: "عيب مصنعي", shipping_damage: "تلف أثناء الشحن", delivery_damage: "المنتج وصل تالف",
  wrong: "وصول منتج خاطئ", entry: "خطأ في تسجيل المنتج", preference: "تغيير رغبة الزبون",
} as const;
export type Reason = keyof typeof reasons;
export const needsProof = (reason: Reason) => !["entry", "preference"].includes(reason);
export const reasonsFor = (shipping: boolean): Reason[] => ["defect", shipping ? "shipping_damage" : "delivery_damage", "wrong", "entry", "preference"];
export const states = {
  review: "قيد المراجعة", info: "بانتظار معلومات منكِ", offered: "راجعي العرض", ready: "بانتظار الإسناد",
  assigned: "قيد التنفيذ", failed: "تعذّر التنفيذ", completed: "اكتمل التنفيذ", closed: "مغلق", rejected: "مرفوض",
  cancelled: "ملغى", returning: "إعادة القطعة للزبون",
} as const;
export const actions: Record<string, string> = {
  submit: "تقديم الطلب", reply: "استكمال المعلومات", accept: "الموافقة على التسوية", cancel: "إلغاء الطلب",
  contact: "تواصلت الإدارة مع الزبون", info: "طلب معلومات إضافية", reject: "رفض الطلب", offer: "عرض الإدارة",
  inspect: "استلام للفحص", assign: "إسناد المهمة", retry: "إعادة الإسناد", pickup: "استلام القطعة",
  complete: "إتمام التنفيذ", fail: "تعذّر التنفيذ", close: "مراجعة المستودع",
};
export const solutions = { same: "نفس المنتج", other: "منتج مختلف", wait: "تحديد الحل مع الإدارة", refund: "استرجاع مالي" };
export type Candidate = { id: string; name: string; price: number; cap: number; available: number };
export type Item = {
  item_id: string; product_id: string; name: string; qty: number; remaining: number; returned: number; held: number; paid: number; profit: number;
};
export type Quote = {
  paid: number; old_profit: number; price: number; cap: number; profit: number; total: number;
  customer_delta: number; profit_delta: number; available: number;
};
export type Exchange = {
  id: string; order_id: string; request_id: string; request_no: number; revision: number; status: keyof typeof states;
  leg: "inspection" | "exchange" | "giveback"; order_no: number; customer_name: string; shipping: boolean; qty: number;
  item_id: string; product_id: string; product_name: string; actual_name?: string; replacement_id?: string; replacement_name?: string;
  solution: keyof typeof solutions; picked: boolean; customer_delta: number; fee: number; created_at: string; due_at: string;
  updated_at: string; tracking?: string; parent_id?: string; reason: Reason; note: string; lot?: string;
  agreed?: number; photos: string[]; quote: Quote; marketer_fee: number;
  history: { at: string; action: string; note: string; role: string }[];
};
export type Context = {
  order_id: string; order_no: number; shipping: boolean; customer_name: string; items: Item[]; cases: Exchange[];
};
export type Draft = {
  request_id: string; item_id: string; qty: number; reason?: Reason; note: string; photos: string[]; lot: string;
  solution: "same" | "other" | "wait"; receivedAsRecorded?: boolean; actual?: Candidate | null; product?: Candidate; profit: string; agreed: string;
};
export const newDraft = (request_id: string, item_id = ""): Draft => ({
  request_id, item_id, qty: 1, receivedAsRecorded: false, reason: undefined, actual: undefined, product: undefined, note: "", photos: [], lot: "", solution: "same", profit: "", agreed: "",
});

export function moneyInput(text: string) {
  const digits = text.trim().replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) % 16)).replace("٫", ".");
  if (!/^(?:[0-9]{1,12}|[0-9]{1,3}(?:[,٬][0-9]{3}){1,3})(?:\.[0-9]{1,2})?$/.test(digits)) return null;
  return Number(digits.replace(/[,٬]/g, ""));
}

export function estimate(item: Item, qty: number, c: Candidate) {
  const profit = Math.min(item.profit, c.cap);
  const even = Math.round((item.paid - c.price) * 100) / 100;
  return {
    profit, even: even >= 0 && even <= profit ? even : null,
    difference: Math.round((c.price + profit - item.paid) * qty * 100) / 100,
    deduction: Math.round((item.profit - profit) * qty * 100) / 100,
  };
}

export function proofProblem(d: Draft, shipping: boolean) {
  if (!d.reason || !reasonsFor(shipping).includes(d.reason)) return "اختاري سبب التبديل.";
  if (d.reason === "entry" && !d.receivedAsRecorded) return "أكّدي أن المستلم يطابق الصنف المسجّل.";
  if (d.reason === "wrong" && d.actual === undefined) return "حدّدي المنتج المستلم أو اختاري «غير معروف».";
  if (needsProof(d.reason) && !d.photos.length) return "أرفقي صورة المنتج لإتمام طلب التبديل.";
  if (!d.note.trim()) return "اكتبي ملاحظة توضّح سبب التبديل.";
  return "";
}

export function solutionProblem(d: Draft, item: Item) {
  if (d.solution === "wait") return "";
  if (d.solution !== "other") return d.reason === "entry" ? "اختاري المنتج المتفق عليه." : "";
  if (!d.product || d.product.id === item.product_id) return "اختاري منتجاً مختلفاً.";
  if (d.reason === "entry") return moneyInput(d.agreed) == null ? "أدخلي المبلغ المتفق عليه مع الزبون." : "";
  const p = moneyInput(d.profit);
  return p == null || p > Math.min(d.product.cap, item.profit) ? "أدخلي ربحاً من صفر حتى الحد المسموح." : "";
}

export function previewData(order_id: string, parent_id: string | undefined, d: Draft) {
  return {
    order_id, parent_id, item_id: d.item_id, qty: d.qty, reason: d.reason, solution: d.solution,
    ...(d.solution === "other" && { replacement_id: d.product?.id, ...(d.reason === "entry"
      ? { agreed: moneyInput(d.agreed) } : { profit: moneyInput(d.profit) }) }),
  };
}

export function submission(order_id: string, parent_id: string | undefined, d: Draft, q: Quote) {
  return {
    ...previewData(order_id, parent_id, d), request_id: d.request_id, note: d.note.trim(),
    photos: d.reason && needsProof(d.reason) ? d.photos : [], actual_id: d.reason === "wrong" ? d.actual?.id ?? null : undefined,
    lot: d.reason === "defect" ? d.lot.trim() : undefined, customer_delta: q.customer_delta, profit_delta: q.profit_delta,
  };
}

export function settlement(q: Quote, fee: number) {
  const after = Math.round((q.old_profit + q.profit_delta - fee) * 100) / 100;
  return { after, delta: Math.round((q.profit_delta - fee) * 100) / 100 };
}

export function childItem(parent: Exchange, cases: Exchange[]): Item | undefined {
  if (!["completed", "closed"].includes(parent.status) || !parent.replacement_id || parent.solution === "refund" || !parent.quote) return;
  const held = cases.filter(c => c.parent_id === parent.id && !["rejected", "cancelled"].includes(c.status))
    .reduce((sum, c) => sum + c.qty, 0);
  return {
    item_id: parent.item_id, product_id: parent.replacement_id, name: parent.replacement_name || parent.product_name,
    qty: parent.qty, remaining: Math.max(0, parent.qty - held), returned: 0, held,
    paid: parent.quote.total / parent.qty, profit: (parent.quote.old_profit + parent.quote.profit_delta) / parent.qty,
  };
}
