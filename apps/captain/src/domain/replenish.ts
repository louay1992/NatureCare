import type { SupplyReport } from "./supply.ts";

export interface Consumption { product_id:string; kind:string; qty:number }
export interface OpenOrder { items:{product_id:string;qty:number}[] }
export const observationDays=14;
function quantity(value:number){
  if(!Number.isSafeInteger(value)||value<0) throw Error("كميات التوريد غير مكتملة");
  return value;
}

// Only report rows have a server calculation of reservations, demand and inbound stock.
// A transfer is never booked on hand until receipt. Open requests are tentative coverage.
export function forecast(report:SupplyReport, moves:Consumption[], requests:OpenOrder[], days:3|7) {
  const net=new Map<string,number>(),open=new Map<string,number>();
  for(const m of moves){
    if(m.kind!=="sale"&&m.kind!=="return")continue;
    if(!m.product_id||!Number.isSafeInteger(m.qty))throw Error("سجل الاستهلاك غير مكتمل");
    net.set(m.product_id,(net.get(m.product_id)||0)-m.qty);
  }
  for(const request of requests){
    if(!Array.isArray(request.items))throw Error("تفاصيل الطلبات المفتوحة غير متاحة");
    for(const i of request.items){
      if(!i.product_id)throw Error("بيانات الصنف ناقصة");
      open.set(i.product_id,(open.get(i.product_id)||0)+quantity(i.qty));
    }
  }
  return report.rows.map(row=>{
    const id=row.product_id, sold=Math.max(0,net.get(id)||0);
    const target=Math.max(quantity(report.low)+1,Math.ceil(sold*days/observationDays));
    const requested=open.get(id)||0;
    const free=Math.max(0,quantity(row.on_hand)-quantity(row.reserved));
    if(free!==row.available)throw Error("تغيّر الرصيد. حدّث التقرير.");
    const needed=target+quantity(row.pending_qty)-free-quantity(row.incoming)-requested;
    return {row,sold,target,requested,qty:Math.max(0,needed)};
  });
}
