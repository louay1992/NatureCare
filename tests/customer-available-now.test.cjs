// «أنا متاح الآن» (phase 4.2; study §7, A16): after a missed attempt the customer tells the captain she can answer now.
// It opens one follow-up call for the order's current captain, due now, marked as hers, and tells him once; a repeated
// tap or a retry returns the same request with no second notice; before any attempt (an order being prepared) it is
// not offered. It never changes the status, and her answer carries no internal note, actor or address.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer orders | «أنا متاح الآن» after a missed attempt asks the current captain to call, once',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300105','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[id(9966),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300105'},address:'المزة، شارع بغداد'})])).order;
 assert.equal((await call(ahmad,'select customer_available_now($1)',[o.id])).status,'not_now');
 await c.call('cap1','select set_order_status($1,$2,$3)',[o.id,'no_answer','ملاحظة داخلية']);
 const notices=async()=>Number((await c.raw("select count(*)::int n from notifications where order_id=$1 and audience='captain'",[o.id]))[0].n);
 const before=await notices();
 const r=await call(ahmad,'select customer_available_now($1)',[o.id]);
 assert.equal(r.status,'ok');
 assert.equal(await notices(),before+1);
 const [f]=await c.raw("select id::text id,kind,status,requested_by,due_at<=now() due,captain_id::text captain from naturecare_private.order_followups where order_id=$1 and status='open'",[o.id]);
 assert.deepEqual([f.kind,f.status,f.requested_by,f.due],['call','open','customer',true]);
 const [{cap}]=await c.raw('select captain_id::text cap from orders where id=$1',[o.id]);
 assert.equal(f.captain,cap);
 const again=await call(ahmad,'select customer_available_now($1)',[o.id]);
 assert.deepEqual(again,r);
 assert.equal(await notices(),before+1);
 const [{status}]=await c.raw('select status from orders where id=$1',[o.id]);
 assert.equal(status,'no_answer');
 const text=JSON.stringify(r);
 for(const hidden of ['ملاحظة داخلية','شارع بغداد','actor','captain_note'])assert.equal(text.includes(hidden),false,hidden);
});
