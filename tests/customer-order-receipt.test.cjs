// The receipt of a delivered order (docs/customer-app-plan.ar.md, sections 4.4 and 5.1; phase 4): returned pieces on
// their own, and paid − returned = net.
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

test('customer orders | a delivered order with a returned piece shows paid, returned and net, and is in «المكتملة»',async t=>{
 const {c,order,mine,view}=await ordered(t);
 await c.deliver(order.id);
 assert.deepEqual([(await view(order.id)).order.stage,(await view(order.id)).order.stage_label],['delivered','تم التوصيل']);
 const ctx=await c.call('admin','select order_return_context($1)',[order.id]);
 await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,true)',
  [id(92),order.id,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:1}]),'أعاد قطعة']);
 const back=(await view(order.id)).order;
 assert.deepEqual(back.lines.map(l=>[l.name,l.qty,l.returned_qty,Number(l.unit_price)]),[['Rose',2,1,115]]);
 assert.deepEqual([Number(back.money.total),Number(back.money.returned),Number(back.money.net)],[237,115,122]);
 assert.deepEqual([back.stage,back.partly_returned],['delivered',true]);
 assert.deepEqual((await mine('completed')).orders.map(o=>[o.id,Number(o.net)]),[[order.id,122]]);
 assert.equal((await mine('active')).orders.length,0);
});
