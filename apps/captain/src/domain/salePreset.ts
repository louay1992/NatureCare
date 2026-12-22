import type { CatalogProduct, Order } from "./types.ts";
import type { Preferences } from "./preferences.ts";
import { cartProblem, isPrivate, privateMaxProfit, type CartLine } from "./operations.ts";
import { isFreeItem } from "./offers.ts";

type Rule = Pick<Preferences, "privateProfit"|"saleMargin">;
export function suggestion(p: Pick<CatalogProduct,"profit_cap"|"admin_price">, rule: Rule) {
  if (!rule.privateProfit || rule.saleMargin==="manual") return 0;
  const amount=Math.floor(Number(p.admin_price)*Number(rule.saleMargin)/100);
  const ceiling=Math.floor(privateMaxProfit(p));
  return Number.isFinite(amount+ceiling) ? Math.max(0, Math.min(ceiling,amount)) : 0;
}

// A saved preference may seed new lines. A manually edited price always wins.
export function previewCart(lines: CartLine[], before: Rule, after: Rule) {
  if(before.privateProfit===after.privateProfit && before.saleMargin===after.saleMargin) return lines;
  return lines.map(l=>l.manual || after.saleMargin==="manual" ? l : {...l,profit:suggestion(l.product,after)});
}

export function recentSales(orders:Order[]) {
  return orders.filter(o=>isPrivate(o)&&o.status!=="cancelled"&&o.order_items.some(i=>!isFreeItem(i)))
    .sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
}

export function repeatCart(order:Order, products:CatalogProduct[], rule:Rule):{problem:string|null;lines:CartLine[]} {
  const available=new Map(products.map(p=>[p.id,p]));
  const lines=new Map<string,CartLine>();
  for (const i of order.order_items) {
    if(isFreeItem(i))continue;
    const product=i.product_id && available.get(i.product_id);
    if(!product)return {problem:"لم يعد الصنف متاحاً · "+(i.products?.name||"راجع المنتجات"),lines:[]};
    const qty=(lines.get(product.id)?.qty||0)+Number(i.qty);
    lines.set(product.id,{product,qty,profit:suggestion(product,rule)});
  }
  const cart=[...lines.values()];
  const problem=cartProblem(cart,rule.privateProfit);
  return {problem,lines:problem?[]:cart};
}

export function refreshCart(lines:CartLine[], products:CatalogProduct[]) {
  const current=new Map(products.map(p=>[p.id,p]));
  return lines.map(line=>({...line,product:current.get(line.product.id)??{...line.product,available:0}}));
}
