// «طلباتي» tabs and pages (docs/customer-app-plan.ar.md, section 5.1; phase 4).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const contact={recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء، بناء 4'};
const key=n=>'00000000-0000-4000-8000-00000000d'+String(n).padStart(3,'0');

// Ahmad, linked to Sara's store, with one confirmed order of two roses.
async function ordered(t){
 const s=await shop(t);
 const ahmad=await s.customer('0944300001','أحمد');
 await s.call(ahmad,'select customer_link($1,false)',[s.codes.sara]);
 const place=async(n,items=[{product_id:id(1),qty:2}])=>{
  const q=await s.call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
   [s.codes.sara,s.c.province,s.c.area,JSON.stringify(items),'{}']);
  return (await s.call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[key(n),q.quote.id,JSON.stringify(contact)])).order;
 };
 const order=await place(1);
 const mine=(tab='all',before=null,limit=20)=>s.call(ahmad,'select customer_my_orders($1,$2,$3)',[tab,before,limit]);
 const view=o=>s.call(ahmad,'select customer_order_view($1)',[o]);
 return {...s,ahmad,place,order,mine,view};
}

test('customer orders | a cancelled order is in «الملغاة», and the list pages newest first',async t=>{
 const {c,order,place,mine}=await ordered(t);
 await c.call('admin','select cancel_order($1,$2)',[order.id,'طلب الزبون']);
 assert.deepEqual((await mine('cancelled')).orders.map(o=>[o.id,o.stage,o.stage_label]),[[order.id,'cancelled','أُلغي الطلب']]);
 const second=await place(2), third=await place(3,[{product_id:id(1),qty:1}]);
 const one=await mine('all',null,2);
 assert.deepEqual(one.orders.map(o=>o.id),[third.id,second.id]);
 const two=await mine('all',one.next,2);
 assert.deepEqual([two.orders.map(o=>o.id),two.next],[[order.id],null]);
});
