// «أنا متاح الآن» after the order moves to another captain (phase 4.2, A16): the request is the current holder's. The
// existing transfer moves it to the new captain, and the previous one no longer reads it in his follow-ups.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer orders | her request follows the order to its new captain and leaves the previous one',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300107','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[id(9969),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300107'},address:'المزة'})])).order;
 await c.call('cap1','select set_order_status($1,$2,null)',[o.id,'no_answer']);
 const request=id(9971);
 const remind=(order=o.id)=>c.call('cap1',"select captain_set_call_reminder($1,now()+interval '1 hour',$2)",[order,request]);
 const original=await remind();
 const time=(await c.raw("select ((date_trunc('day',now() at time zone 'Asia/Damascus')+interval '1 day 10 hours') at time zone 'Asia/Damascus') as starts"))[0].starts;
 const suits={from:new Date(time).toISOString(),to:new Date(new Date(time).getTime()+3600000).toISOString()};
 assert.equal((await call(ahmad,'select customer_available_now($1,$2::jsonb)',[o.id,JSON.stringify(suits)])).status,'ok');
 const retry=await remind();
 assert.equal(retry.id,original.id);
 assert.equal(new Date(retry.suits_from).toISOString(),suits.from);
 const [{captain}]=await c.raw('select captain_id::text captain from orders where id=$1',[o.id]);
 await c.raw("insert into captains(id,name,phone,warehouse_id,active) select $1,'كابتن آخر','0999111224',warehouse_id,true from captains where id=$2",[id(9970),captain]);
 await c.raw('update delivery_areas set captain_id=$1 where id=(select area_id from orders where id=$2)',[id(9970),o.id]);
 await c.call('admin','select admin_order_reassign($1,$2,$3)',[o.id,id(9970),'تغيير الكابتن']);
 const [f]=await c.raw("select captain_id::text captain,requested_by,status from naturecare_private.order_followups where order_id=$1 and kind='call' order by created_at desc limit 1",[o.id]);
 assert.deepEqual(f,{captain:id(9970),requested_by:'customer',status:'open'});
 const ops=await c.call('cap1','select captain_operations()');
 assert.equal(ops.followups.some(x=>x.order_id===o.id),false);
 await assert.rejects(remind(),/غير مسموح/);
});

test('captain follow-up receipts stay with the same order and action',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const buyer=await customer('0944300107','أحمد');
 await call(buyer,'select customer_link($1,false)',[codes.sara]);
 const q=await call(buyer,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(buyer,'select customer_submit_order($1,$2,$3::jsonb)',[id(9980),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300107'},address:'المزة'})])).order;
 await c.call('cap1','select set_order_status($1,$2,null)',[o.id,'no_answer']);
 const remind=(order,request)=>c.call('cap1',"select captain_set_call_reminder($1,now()+interval '1 hour',$2)",[order,request]);
 const postpone=(order,request)=>c.call('cap1',"select captain_postpone_order($1,'customer_request',null,null,now()+interval '1 day',now()+interval '26 hours',now()+interval '22 hours',true,$2)",[order,request]);
 const callKey=id(9981),postponeKey=id(9982);
 await remind(o.id,callKey);
 await assert.rejects(remind(id(9983),callKey),/غير مسموح/);
 await assert.rejects(postpone(o.id,callKey),/غير مسموح/);
 const saved=await postpone(o.id,postponeKey);
 assert.equal((await postpone(o.id,postponeKey)).id,saved.id);
 await assert.rejects(postpone(id(9983),postponeKey),/غير مسموح/);
 await assert.rejects(remind(o.id,postponeKey),/غير مسموح/);
 const [{captain}]=await c.raw('select captain_id::text captain from orders where id=$1',[o.id]);
 await c.raw("insert into captains(id,name,phone,warehouse_id,active) select $1,'كابتن آخر','0999111224',warehouse_id,true from captains where id=$2",[id(9984),captain]);
 await c.raw('update delivery_areas set captain_id=$1 where id=(select area_id from orders where id=$2)',[id(9984),o.id]);
 await c.call('admin','select admin_order_reassign($1,$2,$3)',[o.id,id(9984),'تغيير الكابتن']);
 await assert.rejects(postpone(o.id,postponeKey),/غير مسموح/);
 await assert.rejects(remind(o.id,callKey),/غير مسموح/);
});
