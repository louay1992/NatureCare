import type { Order, Stock } from "./types.ts";
import type { Prepared } from "./picking.ts";
import { normalizeBarcode } from "./stock.ts";

export type BagLine = { id:string; bag:number; order:string; number:number; product:string; name:string; qty:number; checked:number };
// Keep numbers once assigned, including after live inserts/removals. Held only for this basket.
export function numberBags(orders:Order[], assigned:Map<string,number>) {
  const next = new Map(assigned);
  for (const o of orders) if (o.status==="in_delivery" && !next.has(o.id)) next.set(o.id,next.size+1);
  return next;
}
export function packingLines(orders:Order[], assigned:Map<string,number>, prepared:Prepared) {
  const bags = new Map<string,BagLine[]>(), products = new Map<string,BagLine[]>();
  for (const o of orders) {
    const bag=assigned.get(o.id);
    if(o.status!=="in_delivery" || !bag)continue;
    for(const item of o.order_items){
      const product=item.product_id||"name:"+item.products.name;
      const old=prepared[item.id];
      const qty=Number(item.qty);
      if(!Number.isSafeInteger(qty)||qty<1)continue;
      const checked=old?.product===product?Math.min(qty,Math.max(0,old.quantity)):0;
      const line={id:item.id,bag,order:o.id,number:o.order_no,product,name:item.products.name,qty,checked};
      if(!bags.has(o.id))bags.set(o.id,[]);
      if(!products.has(product))products.set(product,[]);
      bags.get(o.id)!.push(line);products.get(product)!.push(line);
    }
  }
  return { bags,products };
}

export function assignScan(stock:Stock[],code:string, products:Map<string,BagLine[]>, target?:string) {
  const match=stock.filter(s=>s.product_id && s.barcode && normalizeBarcode(s.barcode)===code);
  if(match.length!==1)throw Error(match.length?"الباركود مشترك بين عدة أصناف":"الباركود غير موجود في الجرد الحالي");
  const lines=products.get(match[0].product_id!)?.filter(l=>!target||l.order===target);
  if(!lines?.length) throw Error(target?"الصنف ليس في هذا الكيس":"الصنف ليس ضمن هذه الجولة");
  const line=lines.find(l=>l.checked<l.qty);
  if(!line) throw Error("اكتملت مطابقة الصنف");
  return line;
}

export function setPacked(current:Prepared,line:BagLine,count:number):Prepared {
  const before=current[line.id];
  if ((before&&before.product!==line.product)||(before?.quantity??0)!==line.checked)
    throw Error("تغيّر التجهيز. راجع الكمية ثم أعد المحاولة.");
  if(!Number.isSafeInteger(count)||count<0||count>line.qty) throw Error("راجع عدد القطع");
  const next={...current};
  if(count===0) delete next[line.id];
  else next[line.id]={product:line.product,quantity:count};
  return next;
}

// Separate from saved preparation. Reconcile against current quantities, order revision and the
// existing packed quantity on an explicit review. Never replay a tap when connectivity returns.
export type PackingDraft = Record<string,{line:BagLine;quantity:number;revision?:number}>;
export function reviewPackingDraft(draft:PackingDraft,orders:Order[],prepared:Prepared) {
  const {bags}=packingLines(orders,numberBags(orders,new Map()),prepared);
  const versions=new Map(orders.map(o=>[o.id,o.content_revision]));
  const lines=new Map([...bags.values()].flat().map(i=>[i.id,i]));
  let result=prepared;
  for(const {line,quantity,revision} of Object.values(draft)){
    const row=lines.get(line.id);
    if(!row||row.product!==line.product||row.order!==line.order||row.qty!==line.qty||
      versions.get(line.order)!==revision||row.checked!==line.checked)
      throw Error("تغيّر الطلب أو التجهيز. تجاهل المسودة وطابق القطع من جديد.");
    result=setPacked(result,row,quantity);
  }
  return result;
}
