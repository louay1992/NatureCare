export type RewardVoucherKind = "delivery_min" | "gift_min" | "product_delivery" | "invoice_percent" | "product_amount" | "product_credit";
export type RewardTerms = { version: number; channels: ("customer" | "personal")[]; valid_days: number; min_products?: number; max_invoice?: number; min_unit?: number; product_id?: string; units?: number; provinces?: string[]; products?: string[] };
export type RewardVoucher = { source?:"wheel"|"monthly"|"store"; id: string; kind: RewardVoucherKind; title: string; value: number; terms: RewardTerms; product_name?: string | null; expires_at: string; issued_at: string; state: "active" | "used" | "expired"; order_id?: string | null; claim_id?: string | null; claim_turn?: string };
export type RewardVoucherReceipt = { id: string; title: string; kind: RewardVoucherKind | "supervisor"; discount: number; delivery_discount: number; basis: number; terms: RewardTerms;
 /** «supervisor» for a voucher her supervisor funded from her own balance (owner's brief, section 7.2). */
 source?: string; supervisor?: string | null; message?: string | null };
export const rewardVoucherLabels: Record<RewardVoucherKind, string> = {
 delivery_min: "توصيل مجاني مشروط", gift_min: "هدية مع مشتريات", product_delivery: "منتج وتوصيل مجانيان", invoice_percent: "خصم نسبة من الفاتورة", product_amount: "خصم مبلغ لمنتج", product_credit: "قيمة لمنتج واحد من الرصيد",
};
/** A supervisor's voucher is chosen as `sv:<id>` and travels as its own marker; a Plus prize voucher keeps its id. */
export const SUPERVISOR_VOUCHER = "sv:";
export const isSupervisorVoucher = (ref?: string | null) => !!ref && ref.startsWith(SUPERVISOR_VOUCHER);
export const receiptRef = (r: { id: string; source?: string }) => (r.source === "supervisor" ? SUPERVISOR_VOUCHER + r.id : r.id);
export const withRewardVoucher = <T>(items: T[], id?: string | null): (T | { reward_voucher: string } | { supervisor_voucher: string })[] =>
 !id ? items : isSupervisorVoucher(id) ? [...items, { supervisor_voucher: id.slice(SUPERVISOR_VOUCHER.length) }] : [...items, { reward_voucher: id }];
// The empty line under the prize voucher list. At checkout it names prize vouchers only, because her supervisor's voucher
// can be selectable just above it (NC355-22).
export function prizeVouchersEmptyText(channel?: "customer" | "personal") {
  return channel ? "لا توجد قسيمة جائزة فعالة لهذه القناة حالياً." : "تظهر قسائم القرص والنشاط الشهري ومتجر النقاط هنا.";
}
export function usableReward(v: RewardVoucher, channel: "personal" | "customer", now = Date.now()) {
 return v.state === "active" && Date.parse(v.expires_at) > now && v.kind !== "product_delivery" && v.terms.channels.includes(channel);
}
export function rewardTermsText(v: RewardVoucher, money: (n: number) => string) {
 const t = v.terms;
 if (v.kind === "delivery_min") return `منتجات مدفوعة بقيمة ${money(t.min_products ?? 0)} على الأقل، ضمن تغطية التوصيل المحددة.`;
 if (v.kind === "gift_min") return `${v.product_name ?? "المنتج المحدد"} × ${t.units ?? 1} هدية، مع منتجات أخرى بقيمة ${money(t.min_products ?? 0)} على الأقل.`;
 if (v.kind === "product_delivery") return `${v.product_name ?? "المنتج المحدد"} × ${t.units ?? 1} مع توصيله مجاناً، دون مشتريات إضافية. التحصيل صفر.`;
 if (v.kind === "invoice_percent") return `خصم ${v.value}٪ على فاتورة منتجات لا تتجاوز ${money(t.max_invoice ?? 0)}. المساواة بالحد مقبولة.`;
 if (v.kind === "product_amount") return `خصم ${money(v.value)} لوحدة واحدة من منتج سعره ${money(t.min_unit ?? 0)} أو أكثر؛ لا تجمع أسعار المنتجات لبلوغ الحد.`;
 return `تغطية حتى ${money(v.value)} لسعر وحدة واحدة من المنتجات المؤهلة، بطلب من الرصيد حصراً. الفرق من رصيدك، والمتبقي لا يصرف نقداً.`;
}
