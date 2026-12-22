// The delivery window on the order screen (docs/customer-app-plan.ar.md, section 4.4; phase 4): a missed call, a phone
// that was off and a postponement, the window told apart as proposed or confirmed.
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

test('customer orders | a missed call and a postponement are told apart, the window shown as proposed or confirmed',async t=>{
 const {c,order,view}=await ordered(t);
 const from=new Date(Date.now()+2*86400000), to=new Date(from.getTime()+3*3600000), remind=new Date(Date.now()+86400000);
 await c.call('cap1',"select set_order_status($1,'no_answer',null)",[order.id]);
 const missed=await view(order.id);
 assert.deepEqual([missed.order.stage,missed.order.stage_label,missed.order.appointment],['missed_call','تعذّر على الكابتن التواصل معك لتحديد موعد',null]);
 await c.call('cap1','select captain_postpone_order($1,$2,$3,$4,$5,$6,$7,false,$8)',
  [order.id,'customer_request','ملاحظة داخلية','نتصل قبل الوصول',from.toISOString(),to.toISOString(),remind.toISOString(),id(90)]);
 const proposed=(await view(order.id)).order.appointment;
 assert.deepEqual([proposed.kind,new Date(proposed.from).getTime(),new Date(proposed.to).getTime()],['proposed',from.getTime(),to.getTime()]);
 await c.call('cap1','select captain_postpone_order($1,$2,$3,$4,$5,$6,$7,true,$8)',
  [order.id,'customer_request',null,null,from.toISOString(),to.toISOString(),remind.toISOString(),id(91)]);
 const confirmed=await view(order.id);
 assert.equal(confirmed.order.appointment.kind,'confirmed');
 assert.ok(!JSON.stringify(confirmed).includes('نتصل قبل الوصول'));
 await c.call('cap1',"select set_order_status($1,'closed',null)",[order.id]);
 assert.equal((await view(order.id)).order.stage,'phone_off');
});
