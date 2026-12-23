// What the customer reads of an attempt (phase 4.2, plan line 58): an attempt at a closed address is its own stage,
// «تعذّر الوصول إلى العنوان», in the order and in its steps, and the newest event rules: a later attempt, even with the
// same status, comes after a postponement window set before it.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer orders | an attempt at a closed address reads as its own stage, and the newest attempt rules',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300103','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[id(9963),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300103'},address:'المزة'})])).order;
 const view=async()=>(await call(ahmad,'select customer_order_view($1)',[o.id])).order;
 await c.call('cap1','select captain_record_attempt($1,$2,null,$3)',[o.id,'no_answer','address_closed']);
 let v=await view();
 assert.deepEqual([v.stage,v.stage_label],['address_closed','تعذّر الوصول إلى العنوان']);
 assert.equal(v.timeline.at(-1).stage,'address_closed');
 // A postponement, then a new attempt with the same status: the attempt is newer and rules.
 const from=new Date(Date.now()+86400000).toISOString(),to=new Date(Date.now()+90000000).toISOString();
 const remind=new Date(Date.now()+3600000).toISOString();
 await c.call('cap1','select captain_postpone_order($1,$2,null,null,$3,$4,$5,true,$6,null)',[o.id,'customer_request',from,to,remind,id(9964)]);
 assert.equal((await view()).stage,'scheduled');
 await c.call('cap1','select captain_record_attempt($1,$2,null,$3)',[o.id,'no_answer','no_answer']);
 v=await view();
 assert.equal(v.stage,'missed_call');
});
