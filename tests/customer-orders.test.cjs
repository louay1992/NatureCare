// «طلباتي» and the order screen (docs/customer-app-plan.ar.md, sections 4.4 and 5.1; phase 4): the customer reads her own
// orders as a public projection of the real order.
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

test('customer orders | each tab holds its orders, with the stage in words, the total and a summary of the lines',async t=>{
 const {order,mine}=await ordered(t);
 const [row]=(await mine('all')).orders;
 assert.deepEqual([row.order_no,row.stage,row.stage_label,Number(row.total),Number(row.net)],
  [order.order_no,'preparing','جاري التحضير. انتظر مكالمة من كابتن التوصيل لتحديد الموعد',237,237]);
 assert.deepEqual(row.summary,{pieces:2,lines:1,names:['Rose']});
 assert.equal(row.appointment,null);
 assert.deepEqual([(await mine('active')).orders.length,(await mine('completed')).orders.length,(await mine('cancelled')).orders.length],[1,0,0]);
 await assert.rejects(mine('later'),/TAB/);
});
