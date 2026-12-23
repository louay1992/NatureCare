// What the captain's attempt came to (phase 4.2, docs/customer-app-plan.ar.md line 58): an attempt is recorded with its
// result, and the captain apps already built keep working through the same three named arguments. Their «لم يتم الرد»
// reads no_answer and their «الهاتف مغلق» (status closed) reads phone_off; any other status clears the result.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('order attempts | the old three-argument call records the attempt result and a later status clears it',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300101','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[id(9961),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300101'},address:'المزة'})])).order;
 const seen=async()=>(await c.raw('select status,attempt_result,attempt_at is not null attempted from orders where id=$1',[o.id]))[0];
 await c.call('cap1','select set_order_status(p_order=>$1,p_status=>$2,p_note=>$3)',[o.id,'no_answer',null]);
 assert.deepEqual(await seen(),{status:'no_answer',attempt_result:'no_answer',attempted:true});
 await c.call('cap1','select set_order_status(p_order=>$1,p_status=>$2,p_note=>$3)',[o.id,'closed',null]);
 assert.deepEqual(await seen(),{status:'closed',attempt_result:'phone_off',attempted:true});
 await c.call('cap1','select set_order_status(p_order=>$1,p_status=>$2,p_note=>$3)',[o.id,'in_delivery',null]);
 assert.deepEqual(await seen(),{status:'in_delivery',attempt_result:null,attempted:false});
});
