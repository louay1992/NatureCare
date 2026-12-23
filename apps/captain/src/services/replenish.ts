import { client } from "./api";
import { config } from "./config";
import { observationDays,type Consumption,type OpenOrder } from "../domain/replenish";
import { damascusDay,shiftDay } from "../domain/operations34";

// Existing captain-scoped SELECT grants, no new RPC, subscriptions or access to other warehouses.
// No partial estimates when PostgREST caps rows or a query fails.
export async function readConsumption(captain:string, warehouse:string|undefined, at:string) {
  if(config.quickPreview||!captain||!warehouse||!Number.isFinite(Date.parse(at)))
    throw Error("يلزم مستودع مرتبط وتقرير حديث للاقتراح");
  const until=damascusDay(at), from=shiftDay(until,-observationDays);
  const open=await client.from("supply_requests").select("items",{count:"exact"})
    .eq("captain_id",captain).eq("warehouse_id",warehouse).in("status",["open","seen"]).limit(250);
  if(open.error||!open.data||open.count!==open.data.length)
    throw Error("تعذّرت مراجعة كل الطلبات المفتوحة. لم تُعدّل الكميات.");
  const moves:Consumption[]=[];
  let total=0;
  do{
    const page=await client.from("stock_movements").select("product_id,kind,qty",{count:"exact"})
      .eq("warehouse_id",warehouse).in("kind",["sale","return"])
      .gte("created_at",from+"T00:00:00+03:00").lt("created_at",until+"T00:00:00+03:00")
      .order("created_at").order("id").range(moves.length,moves.length+499);
    if(page.error||!page.data||page.count==null||page.count>5000||
      (moves.length>0&&page.count!==total)||(!page.data.length&&page.count>0)) throw Error("تعذّرت مراجعة الاستهلاك كاملاً. لم تُعدّل الكميات.");
    total=page.count;
    moves.push(...page.data);
  }while(moves.length<total);
  if(moves.length!==total)throw Error("تغيّر سجل الاستهلاك. أعد الاقتراح.");
  return {moves,requests:open.data as OpenOrder[]};
}
