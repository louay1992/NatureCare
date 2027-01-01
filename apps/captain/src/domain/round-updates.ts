import type { ReplyList } from "@naturecare/ui/src/orderConfirmation";
import type { Snapshot, Stock } from "./types.ts";
import { openStatuses, statuses } from "./model.ts";

export type RoundUpdate = {key:string;label:string;at:number;order?:string;amounts?:[number,number]};
type Frame=Pick<Snapshot,"owner"|"orders"|"payments"|"stock"|"notifications"> & Partial<Pick<Snapshot,"captain">> & { replies?:ReplyList };
export function sameRound(a: Frame | null | undefined, b: Frame | null | undefined) {
  return !!a && !!b && a.owner === b.owner && a.captain?.id === b.captain?.id &&
    a.captain?.warehouse_id === b.captain?.warehouse_id;
}

type Items = Snapshot["orders"][number]["order_items"];
function productsChanged(a: Items, b: Items) {
  if (a === b) return false;
  if (a.length !== b.length) return true;
  // Joined order_items may arrive in a different order on a later read.
  const current = new Map(b.map(item => [item.id, item]));
  return a.some(item => {
    const next = current.get(item.id);
    return !next || item.product_id !== next.product_id || item.qty !== next.qty || item.unit_price !== next.unit_price;
  });
}
const free=(row:Stock)=>Math.max(0,Number(row.qty)-Number(row.reserved||0));
const approval={confirmed:"أكّد الزبون",pending:"التأكيد اختياري",resolved:"تم حل الاعتراض",unknown:"يحتاج مراجعة",dispute:"اعتراض الزبون"};
// Derive a small session-only view from authorized changes. No stored addresses or numbers.
export function roundUpdates(a:Frame,b:Frame,at:number):RoundUpdate[] {
  if(!sameRound(a,b))return [];
  const result:RoundUpdate[]=[];
  if(a.orders!==b.orders||a.replies!==b.replies){
    const current=new Map(b.orders.map(o=>[o.id,o]));
    for(const o of a.orders){
      if(!openStatuses.includes(o.status) || (a.captain && a.captain.id !== o.captain_id))continue;
      const n=current.get(o.id), key="order:"+o.id;
      if(!n||n.captain_id!==o.captain_id){
        result.push({key,at,label:"طلب #"+o.order_no+" خرج من الجولة"});continue;
      }
      const changes:string[]=[];
      const old=a.replies?.[o.id], next=b.replies?.[o.id];
      if(old&&next){
        if(next.approval!==old.approval||next.review!==old.review)
          changes.push(next.review?"مراجعة معلّقة":approval[next.approval]);
        else if(!old.first_opened&&next.first_opened)changes.push("فتح الزبون الصفحة");
        if(old.readiness!==next.readiness||old.eta!==next.eta)changes.push("تغيّر موعد أو جاهزية الزبون");
      }
      if(o.status!==n.status)changes.push(statuses[o.status].label+" ← "+statuses[n.status].label);
      if(o.payment_method!==n.payment_method||o.payment_status!==n.payment_status||!!o.tsa_managed!==!!n.tsa_managed||!!o.tsa_review!==!!n.tsa_review)changes.push("تغيّر الدفع");
      if(o.customer_address!==n.customer_address||o.map_url!==n.map_url||o.area_id!==n.area_id)changes.push("تغيّر العنوان");
      if(productsChanged(o.order_items,n.order_items))
        changes.push("تغيّرت المنتجات");
      const amount=Number(o.total)!==Number(n.total);
      if(amount)changes.push("تغيّر الإجمالي");
      if(changes.length)result.push({at,key,order:o.id,label:"#"+o.order_no+" · "+changes.join(" · "),
        amounts:amount?[Number(o.total),Number(n.total)]:undefined});
    }
    if(a.orders!==b.orders && b.captain){
      const ids=new Set(a.orders.filter(o=>o.captain_id===a.captain?.id).map(o=>o.id));
      for(const o of b.orders){
        if(!ids.has(o.id) && o.captain_id===b.captain.id && openStatuses.includes(o.status))
          result.push({at,key:"order:"+o.id,order:o.id,label:"أُضيف الطلب #"+o.order_no+" إلى الجولة"});
      }
    }
  }
  if(a.stock!==b.stock&&a.stock.length&&b.stock.length){
    const was=new Map(a.stock.filter(x=>x.product_id).map(x=>[x.product_id,free(x)]));
    let ready=0,empty=0;
    for(const x of b.stock){
      const before=was.get(x.product_id);
      if(before===undefined)continue;
      if(before===0&&free(x)>0)ready++;
      if(before>0&&free(x)===0)empty++;
    }
    if(ready||empty)result.push({at,key:"availability",label:"المخزون · عاد للتوفّر "+ready+" · نفد "+empty});
  }
  if(a.payments!==b.payments){
    const ids=new Set(a.payments.map(p=>p.id));
    if(b.payments.some(p=>!ids.has(p.id)))result.push({at,key:"money",label:"حركة جديدة في العهدة"});
  }
  if(a.notifications!==b.notifications){
    const ids=new Set(a.notifications.map(p=>p.id));
    for(const n of b.notifications.slice(0,12)){
      if(ids.has(n.id))continue;
      const label=n.inventory_invoice_id?"تحديث فاتورة مخزون":n.stock_transfer_id||n.peer_stock_request_id?"تحديث مناقلة":
        /payment|expense|custody/.test(n.kind)?"تحديث طلب مالي":/express/.test(n.kind)?"تحديث توصيل سريع":null;
      if(label)result.push({at,key:"notice:"+n.id,label});
    }
  }
  return result.slice(0,12);
}
export function mergeUpdates(previous:RoundUpdate[],incoming:RoundUpdate[]){
  const byKey=new Map<string,RoundUpdate>();
  for(const entry of [...incoming,...previous]){
    if(!byKey.has(entry.key))byKey.set(entry.key,entry);
  }
  return [...byKey.values()].slice(0,12);
}
