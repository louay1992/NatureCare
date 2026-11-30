import type { WalletStatement } from "./walletRecords.ts";
import type { Programme } from "../programme.ts";
export type Attention = { id: string; kind: "pickup" | "points"; title: string; body: string; receipt?: string };
export function accountAttention(wallet?: WalletStatement | null, programme?: Programme | null): Attention[] {
  const tasks: Attention[] = (wallet?.withdrawals ?? []).filter((item) => item.status === "pending" && !item.cancelled_by_owner).map((item) => ({
    id: "pickup:" + item.id, kind: "pickup", title: item.request_no ? `متابعة طلب قبض ${item.request_no}` : "متابعة طلب القبض",
    body: !item.captain ? "بانتظار الإسناد إلى كابتن" : item.stage === "no_answer" ? "لم يتم الرد · راجعي بيانات التواصل" : item.stage === "closed" ? "تعذّر الوصول · تابعي ملاحظة الكابتن" : "افتحي الحالة والملاحظات والإيصال", receipt: item.id,
  }));
  if (programme && programme.expiring > 0) tasks.push({ id: "points:expiring", kind: "points", title: "نقاطك ستنتهي قريباً", body: "راجعي تواريخ النقاط والمكافآت المتاحة قبل انتهائها" });
  return tasks;
}
