// The public stage texts of the study (§7) on the order screen (docs/customer-app-plan.ar.md, section 4.4; phase 4):
// a postponement, a scheduled window, a phone that was off, the delivery and a partial return, each in its own words.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const contact={recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء، بناء 4'};

test('customer order stages | postponed, scheduled, phone off, delivered and partly returned read as the study says',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 const order=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',
  ['00000000-0000-4000-8000-00000000e201',q.quote.id,JSON.stringify(contact)])).order;
 const view=async()=>(await call(ahmad,'select customer_order_view($1)',[order.id])).order;
 const said=o=>[o.stage,o.stage_label];
 const from=new Date(Date.now()+2*86400000), to=new Date(from.getTime()+3*3600000), remind=new Date(Date.now()+86400000);
 await c.call('cap1',"select set_order_status($1,'no_answer',null)",[order.id]);
 await c.call('cap1','select captain_postpone_order($1,$2,$3,$4,$5,$6,$7,false,$8)',
  [order.id,'customer_request',null,null,from.toISOString(),to.toISOString(),remind.toISOString(),id(93)]);
 assert.deepEqual(said(await view()),['postponed','تأجّل التوصيل']);
 await c.call('cap1','select captain_postpone_order($1,$2,$3,$4,$5,$6,$7,true,$8)',
  [order.id,'customer_request',null,null,from.toISOString(),to.toISOString(),remind.toISOString(),id(94)]);
 assert.deepEqual(said(await view()),['scheduled','تمت جدولة طلبك']);
 await c.call('cap1',"select set_order_status($1,'closed',null)",[order.id]);
 assert.deepEqual(said(await view()),['phone_off','كان هاتفك مغلقاً حين حاول الكابتن الاتصال بك']);
 await c.deliver(order.id);
 const done=await view();
 assert.deepEqual([...said(done),done.returns,done.courier,done.appointment],['delivered','تم التوصيل','none',null,null]);
 const ctx=await c.call('admin','select order_return_context($1)',[order.id]);
 await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,true)',
  [id(95),order.id,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:1}]),'أعاد قطعة']);
 const back=await view();
 assert.deepEqual([...said(back),back.returns],['delivered','تم التوصيل','partial']);
 assert.deepEqual(back.timeline.map(e=>e.stage),['placed','missed_call','phone_off','on_the_way','delivered']);
});
