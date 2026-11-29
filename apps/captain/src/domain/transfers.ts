import { digits } from "./inventory";

type TransferStatus = "in_transit" | "partial" | "completed";
const maxQuantity = 2147483647;
export const transferLabels: Record<TransferStatus,string> = {
  in_transit: "في الطريق", partial: "استلام جزئي أو به فرق", completed: "مكتملة",
};
export const receiptFields = [
  ["received","سليم"],["damaged","تالف"],["missing","ناقص"],["excess","زائد"],
] as const;
type ReceiptField = typeof receiptFields[number][0];
type Transfer = {
  id: string; transfer_no: number; source_name: string; destination_name: string; captain_name: string;
  status: TransferStatus; shipping_reference: string;
};
export type TransferRow = Transfer & { remaining: number; differences: number };
export type TransferItem = Record<ReceiptField, number> & {
  product_id: string; name: string; shipped: number; remaining: number; returned: number; written_off: number;
};
export type TransferDetails = Transfer & {
  revision: number; note: string; dispatched_by: string; dispatched_at: string; items: TransferItem[];
  events: { revision: number; action: string; actor: string; date: string; payload: {note?: string} }[];
};
export type ReceiptDraft = Record<string, Partial<Record<ReceiptField,string>>>;

export function receiptPayload(items: TransferItem[], draft: ReceiptDraft, value: string) {
  const note = value.trim();
  const lines = items.filter(i=>i.shipped>0).map(item=>{
    const counts = {received:0,damaged:0,missing:0,excess:0};
    for(const [field] of receiptFields){
      const text=digits((draft[item.product_id]?.[field]||"").trim());
      const qty=Number(text);
      if((text&&!/^\d+$/.test(text))||!Number.isSafeInteger(qty)||qty>maxQuantity)
        throw Error("أدخل كمية صحيحة للمنتج " + item.name);
      counts[field]=qty;
    }
    const counted=counts.received+counts.missing+counts.damaged;
    if(counted>item.remaining)throw Error("الكميات تتجاوز المتبقي للمنتج " + item.name);
    if((counts.damaged||counts.missing||counts.excess)&&!note)throw Error("أدخل سبب فرق الاستلام.");
    return {product_id:item.product_id,...counts};
  }).filter(i=>receiptFields.some(([field])=>i[field]>0));
  if(!lines.length)throw Error("أدخل كمية واحدة على الأقل.");
  return {items:lines,note};
}
