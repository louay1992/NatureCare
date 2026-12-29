import assert from "node:assert/strict";
import test from "node:test";
import type { Order } from "../src/live/model.ts";
import type { ShippingOrder } from "../src/live/storefront/shipping.ts";
import type { OrderReply } from "../../../packages/naturecare-ui/src/orderConfirmation.ts";
import { defaultOrderFilters, filteredOrders, orderMatcher } from "../src/live/storefront/orderHistory.ts";
import { splitDeliveries, canGroupDeliveries, customerReceipt, destination, itemCount, orderBatchSize } from "../src/live/storefront/ordersJasmine.ts";

const make = (n:number, status = "in_delivery"): Order => ({
  id: "ord"+n,order_no:1000+n,status,customer_name:"زبونة " + n, customer_address:"شارع 7",customer_phone:"0933000099",customer_note:"ملاحظة خاصة",
  total:12500,delivery_fee:500,assignment_reason:null,created_at:new Date(Date.UTC(2026,11,28,9,n)).toISOString(),
  items:[{ name:"غسول",qty:2,unit_price:6000,profit:912 }],
});
const shipping: ShippingOrder = {order_id:"ord3",stage:"in_transit",company:"الياسمين",has_notice:true,waybill_no:null,
  update_pending:false,returned_unclaimed:false,reassigned:false};
const reply:OrderReply = {approval:"confirmed",first_opened:null,last_opened:null,decision_at:null,issue:null,
  review:false,can_share:false,consent:false,required:false,revision:1};

test("delivery projection is exhaustive, stable, and excludes shipments, holds for review and merely assigned orders", () => {
  const rows = [make(1),make(2),make(3),make(4),make(5),make(6),make(7,"assigned"), make(8,"returned"),make(9)];
  const result = splitDeliveries(rows,new Map([[shipping.order_id,shipping]]),{
    ord1:{...reply,readiness:"call"},ord2:{...reply,approval:"dispute"},ord4:{...reply,approval:"unknown"},
    ord5:{...reply,review:true},ord6:{...reply,readiness:"now"},
  });
  assert.deepEqual(result.group.map(o=>o.order_no),[1001,1006,1009]);
  assert.deepEqual(result.flat.map(o=>o.order_no),[1002,1003,1004,1005,1007,1008]);
  assert.equal(result.profit,5472);
  assert.equal(new Set([...result.flat,...result.group]).size,rows.length);
  assert.deepEqual(rows.map(o=>o.order_no),[1001,1002,1003,1004,1005,1006,1007,1008,1009]);
});

test("single delivery leaves its card on completion and remains in the history", () => {
  const order = make(1);
  assert.deepEqual(splitDeliveries([order]).flat,[]);
  const delivered = {...order,status:"delivered"};
  assert.deepEqual(splitDeliveries([delivered]),{flat:[delivered],group:[],profit:0});
  assert.deepEqual(splitDeliveries([]),{flat:[],group:[],profit:0});
});

test("search, status, customer reply, sort and region each restore a flat, searchable history", () => {
  assert.equal(canGroupDeliveries(defaultOrderFilters,"","all"),true);
  assert.equal(canGroupDeliveries(defaultOrderFilters," ١٠٠١ ","all"),false);
  assert.equal(canGroupDeliveries(defaultOrderFilters,"","follow"),false);
  assert.equal(canGroupDeliveries(defaultOrderFilters,"","all","ready"),false);
  assert.equal(canGroupDeliveries({...defaultOrderFilters,sort:"oldest"},"","all"),false);
  assert.equal(canGroupDeliveries({...defaultOrderFilters,area:"a"},"","all"),false);
  const data = Array.from({length:151},(_,n)=>make(n,n%3 ? "delivered" : "in_delivery"));
  const { flat,group,profit } = splitDeliveries(filteredOrders(data,defaultOrderFilters));
  const seen = new Set(group.map(o=>o.id));
  for (let i=0;i<flat.length;i+=orderBatchSize) for(const o of flat.slice(i,i+orderBatchSize)) seen.add(o.id);
  assert.equal(seen.size,151);
  assert.equal(profit,51*1824);
  assert.equal(data.filter(orderMatcher("١٠٠١")).length,1);
});

test("the customer copy leaves out private data and reports a partial return. A hidden bill has no copy", () => {
  const o = make(9,"delivered");
  o.items[0].returned_qty=1; o.refunded_total=6000;
  const text = customerReceipt(o,false);
  for(const value of [o.customer_name,o.customer_phone,o.customer_address,o.customer_note!,"912","1,824","ربح"]) assert.ok(!text.includes(value));
  assert.match(text,/غسول × 2/);
  assert.match(text,/12,500/);
  assert.match(text,/قيمة المنتجات المعادة 6,000/);
  assert.equal(customerReceipt(o,true),"");
  assert.equal(itemCount(o),"قطعتان");
  assert.equal(destination(o),o.customer_address);
  assert.equal(destination({...o,customer_address:"",area:"دمشق"},shipping),"دمشق · استلام من فرع الياسمين");
});
