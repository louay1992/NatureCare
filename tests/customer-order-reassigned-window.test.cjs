// An agreed window survives a change of captain (docs/customer-app-plan.ar.md, section 4.4; study A16): after a missed
// call the captain agrees a window, the console reassigns the order, the open postponement moves to the new captain,
// and the customer still reads her scheduled window, now with the new captain.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer orders | a reassigned order keeps its agreed window and shows the new captain',async t=>{
 const {c,codes,customer,call}=await shop(t);
 await c.raw("insert into captains(id,name,phone,warehouse_id,delivery_fee,active) values($1,'Nour','0944000002',$2,0,true)",[id(6),id(3)]);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000c901',q.quote.id,
  JSON.stringify({recipient:{name:'أحمد',phone:'0944300001'},address:'المزة'})])).order;
 const from=new Date(Date.now()+2*86400000), to=new Date(from.getTime()+3*3600000), remind=new Date(Date.now()+86400000);
 await c.call('cap1',"select set_order_status($1,'no_answer',null)",[o.id]);
 await c.call('cap1','select captain_postpone_order($1,$2,$3,$4,$5,$6,$7,true,$8)',
  [o.id,'customer_request',null,null,from.toISOString(),to.toISOString(),remind.toISOString(),id(92)]);
 await c.call('admin','select admin_order_reassign($1,$2,$3)',[o.id,id(6),'تغيير الكابتن']);
 const seen=(await call(ahmad,'select customer_order_view($1)',[o.id])).order;
 assert.deepEqual([seen.stage,seen.appointment?.kind,new Date(seen.appointment?.from).getTime(),new Date(seen.appointment?.to).getTime()],
  ['scheduled','confirmed',from.getTime(),to.getTime()]);
 assert.deepEqual(seen.courier,{name:'Nour',phone:'0944000002'});
});
