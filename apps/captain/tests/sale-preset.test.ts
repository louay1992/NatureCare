import {test} from "node:test";
import assert from "node:assert/strict";
import { defaults,normalizePreferences } from "../src/domain/preferences.ts";
import { cartTotals } from "../src/domain/operations.ts";
import { recentSales,previewCart,repeatCart,refreshCart,suggestion } from "../src/domain/salePreset.ts";
import { validPeriod } from "../src/domain/stock.ts";
import type {CatalogProduct,Order} from "../src/domain/types.ts";

const oil:CatalogProduct={id:"oil",name:"زيت",available:4,admin_price:80000,profit_cap:15};
const sale={privateProfit:true,saleMargin:"10"} as const;
const order={order_source:"captain_sale",status:"delivered",order_items:[
  {product_id:"oil",qty:1},{product_id:"oil",qty:2},
  {product_id:"gift",qty:1,offer:{id:"f",kind:"gift",title:"هدية",buy_qty:2,get_qty:1,gift_product_id:"gift",gift_name:"هدية",
    ends_at:null,role:"free",regular_unit_price:0,for_product:"oil"}},
]} as Order;
test("old devices have no automatic profit and malformed choices cannot silently enable a new mode",()=>{
  const next=normalizePreferences({saleMargin:"100",saleAvailable:1,swipeFast:false,privateProfit:"true"});
  assert.equal(next.saleMargin,"manual");
  assert.equal(next.saleAvailable,false);
  assert.equal(next.swipeFast,false);
  assert.equal(next.swipeOrder,true);
  assert.equal(suggestion(oil,next),0);
});
test("profit suggestions respect disabled mode, current ceiling, no-profit and manually edited lines",()=>{
  assert.equal(suggestion(oil,sale),8000);
  assert.equal(suggestion({...oil,profit_cap:null},sale),0);
  assert.equal(suggestion({...oil,admin_price:35000,profit_cap:1500/350},sale),1500);
  const a=[{product:oil,qty:2,profit:0},{product:{...oil,id:"b"},qty:1,profit:32,manual:true}];
  const b=previewCart(a,defaults,sale);
  assert.equal(cartTotals(b,true).profit,16032);
  assert.equal(a[0].profit,0);
  assert.equal(cartTotals(b,false).profit,0);
});
test("repeat uses live prices, consolidates paid lines, drops gifts and fails atomically on shortage",()=>{
  assert.deepEqual(recentSales([order,{...order,status:"cancelled"},{...order,order_source:"marketer_app"}]),[order]);
  const {problem,lines}=repeatCart(order,[oil],sale);
  assert.equal(problem,null);
  assert.deepEqual(lines,[{product:oil,qty:3,profit:8000}]);
  assert.ok(repeatCart(order,[{...oil,available:2}],sale).problem);
  assert.deepEqual(repeatCart(order,[],sale).lines,[]);
  assert.equal(refreshCart(lines,[])[0].product.available,0);
});
test("product history includes both ends of a valid period and refuses impossible or backwards dates",()=>{
  assert.ok(validPeriod("2026-12-22","2026-12-22"));
  assert.ok(!validPeriod("2026-02-29","2026-03-01"));
  assert.ok(!validPeriod("2026-12-21","2026-12-20"));
})
