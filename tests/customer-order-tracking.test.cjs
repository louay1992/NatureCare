// The order screen in words (docs/customer-app-plan.ar.md, section 4.4; phase 4): the stage, its public steps and the
// seller, and nothing internal.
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

test('customer orders | the order screen tells where it is in words and never shows the captain or an internal note',async t=>{
 const {c,order,view}=await ordered(t);
 await c.raw("update orders set captain_note='الزبون مزعج' where id=$1",[order.id]);
 const first=await view(order.id);
 assert.equal(first.order.stage,'preparing');
 assert.deepEqual(first.order.courier,{name:'Sami',phone:'0944000001'});
 await c.call('cap1',"select set_order_status($1,'in_delivery',null)",[order.id]);
 const moving=await view(order.id);
 assert.deepEqual([moving.order.stage,moving.order.stage_label],['on_the_way','طلبك قيد التوصيل']);
 assert.ok(Number(moving.order.revision)>Number(first.order.revision));
 await c.call('cap1',"select set_order_status($1,'other','ملاحظة داخلية للكابتن')",[order.id]);
 const noted=await view(order.id);
 assert.equal(noted.order.stage,'in_progress');
 const text=JSON.stringify(noted);
 for (const secret of ['مزعج','داخلية','profit','cost','captain','share','margin','points'])
  assert.ok(!text.includes(secret),'the order screen leaks '+secret);
 assert.deepEqual(noted.order.timeline.map(e=>e.stage),['placed','on_the_way','in_progress']);
 assert.ok(noted.order.timeline.every(e=>Object.keys(e).sort().join()==='at,label,stage'));
 assert.equal(noted.order.seller.name,'معرض سارة');
 assert.deepEqual(noted.order.courier,{name:'Sami',phone:'0944000001'});
});
