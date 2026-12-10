/** A confirmed prize leads to its existing account screen. Unknown kinds stay in the reward history. */
export type WheelAwardDestination = "wallet" | "points" | "vouchers" | "claims" | "history";
export function wheelAwardDestination(kind: string): { destination: WheelAwardDestination; title: string; receipt: string } {
  if (kind === "cash") return { destination: "wallet", title: "معاينة الرصيد المالي", receipt: "أُضيفت الجائزة إلى رصيدكِ المالي." };
  if (kind === "points") return { destination: "points", title: "معاينة رصيد النقاط", receipt: "أُضيفت الجائزة إلى رصيد نقاطكِ." };
  if (kind === "product") return { destination: "claims", title: "متابعة استلام الجائزة", receipt: "سُجّلت جائزتكِ؛ تابعي تفاصيل استلامها." };
  if (["delivery_min", "gift_min", "product_delivery", "invoice_percent", "product_amount", "product_credit", "voucher", "delivery", "discount", "free_product", "free_delivery", "personal_discount", "customer_discount"].includes(kind)) {
    return { destination: "vouchers", title: "عرض قسيمة الجائزة", receipt: "سُجّلت قسيمة جائزتكِ في قسائمكِ." };
  }
  return { destination: "history", title: "عرض سجل الجوائز", receipt: "سُجّلت الجائزة بنجاح." };
}
