// A time that suits the customer (phase 4.2, A16): with «أنا متاح الآن» she may add when she can answer. The captain
// reads it on the follow-up as hers («يناسبها»); it never becomes the order's window. A time at odd hours is refused.
// A call reminder the captain already had is moved to now, and its earlier time is kept in the follow-up's history.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer orders | a time that suits her reaches the captain as hers, and his earlier reminder is logged',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300106','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[id(9967),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300106'},address:'المزة'})])).order;
 await c.call('cap1','select set_order_status($1,$2,null)',[o.id,'closed']);
 const later=new Date(Date.now()+7200000).toISOString();
 await c.call('cap1','select captain_set_call_reminder($1,$2,$3)',[o.id,later,id(9968)]);
 const at=async h=>(await c.raw("select ((date_trunc('day',now() at time zone 'Asia/Damascus')+interval '1 day'+make_interval(hours=>$1)) at time zone 'Asia/Damascus')::text t",[h]))[0].t;
 await assert.rejects(call(ahmad,'select customer_available_now($1,$2::jsonb)',[o.id,JSON.stringify({from:await at(3),to:await at(4)})]),/SUITS/);
 const suits={from:await at(10),to:await at(12)};
 const r=await call(ahmad,'select customer_available_now($1,$2::jsonb)',[o.id,JSON.stringify(suits)]);
 assert.equal(r.status,'ok');
 assert.ok(r.suits&&r.suits.from&&r.suits.to);
 const ops=await c.call('cap1','select captain_operations()');
 const f=ops.followups.find(x=>x.order_id===o.id);
 assert.deepEqual([f.kind,f.requested_by,f.due,!!f.suits_from,!!f.suits_to],['call','customer',true,true,true]);
 const [ev]=await c.raw("select data from naturecare_private.order_followup_events where order_id=$1 and kind='changed' order by at desc limit 1",[o.id]);
 assert.equal(ev.data.by,'customer');
 assert.equal(new Date(ev.data.earlier_due_at).toISOString(),later);
 const v=(await call(ahmad,'select customer_order_view($1)',[o.id])).order;
 assert.equal(v.stage,'phone_off');
});
