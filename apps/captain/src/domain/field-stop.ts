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
