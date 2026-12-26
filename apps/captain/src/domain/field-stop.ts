import type { OrderReply } from "@naturecare/ui/src/orderConfirmation";
import type { Item, Order, Stock } from "./types.ts";
import { ascii, openStatuses } from "./model.ts";

export function phoneTarget(raw?: string) {
  const phone=ascii(raw||"").replace(/[\s()-]/g,"");
  return /^\+?\d{3,15}$/.test(phone)?phone:null;
}
export function canReviewCall(o: Order, captain: string, elapsed: number) {
  return o.captain_id===captain && openStatuses.includes(o.status) && o.fulfillment_type!=="shipping"
    && elapsed>=0 && elapsed<30*60_000;
}
export function pausedOrder(r?:OrderReply) {
  return !!(r?.review || r?.approval==="dispute" || r?.approval==="unknown");
}
// Do not compare tracking_revision alone. A push or a note can bump it without changing collection.
export function deliveryChanged(a:Order,b:Order,r?:OrderReply) {
  return pausedOrder(r)||a.id!==b.id||a.captain_id!==b.captain_id||a.status!==b.status||
    a.content_revision!==b.content_revision||a.fulfillment_warehouse_id!==b.fulfillment_warehouse_id||
    a.customer_address!==b.customer_address||a.customer_name!==b.customer_name||
    a.fulfillment_type!==b.fulfillment_type||a.order_source!==b.order_source||
    a.payment_status!==b.payment_status||!!a.tsa_managed!==!!b.tsa_managed||!!a.tsa_review!==!!b.tsa_review||a.payment_method!==b.payment_method||
    Number(a.total)!==Number(b.total)||a.order_items.length!==b.order_items.length||
    a.order_items.some((i,index)=>{
      const j=b.order_items[index];
      return i.id!==j.id||i.product_id!==j.product_id||i.qty!==j.qty||i.unit_price!==j.unit_price;
    });
}
export function tenderOptions(due:number) {
  return [...new Set([due,...[5000,10000,50000,100000].map(unit=>Math.ceil((due+1)/unit)*unit)])]
    .filter(x=>Number.isSafeInteger(x)&&x>0).slice(0,3);
}

// A label conflict is a review signal only. Never identify an item by the photo,
// similar spelling, or its parent pack. Keep the original URL for captain review.
export function orderPhoto(item:Item, stock?:Stock) {
  if (!item.product_id || item.product_id!==stock?.product_id || !stock.image) return null;
  const label=(s:string)=>s.trim().replace(/\s+/g," ");
  return {uri:stock.image, mismatch:label(item.products.name)!==label(stock.products.name)};
}
