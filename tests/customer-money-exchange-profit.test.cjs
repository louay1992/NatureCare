// An exchange for another product on a customer order (docs/customer-app-plan.ar.md, phase 4; study A13): the shares
// move by the exchange's profit, the seller's part of the exchange wage is charged apart from her share, the points
// follow the new product, and the console's reconciliation stays balanced.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {shop,id}=require('./customer-fixture.cjs');

test('customer money | an exchange for another product moves the shares and points and stays balanced',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000c601',q.quote.id,
  JSON.stringify({recipient:{name:'أحمد',phone:'0944300001'},address:'المزة'})])).order;
 await c.deliver(o.id);
 const rpc=(actor,action,data={})=>c.call(actor,'select public.exchange_api($1,$2::jsonb)',
  [action,JSON.stringify({role:actor==='admin'?'admin':actor==='cap1'?'captain':'marketer',...data})]);
 const step=(actor,action,x,data={})=>rpc(actor,action,{id:x.id,revision:x.revision,request_id:randomUUID(),note:'test action',...data});
 const item=(await rpc('Sara','context',{order_id:o.id})).items[0];
 // One rose (115) was entered by mistake: the customer had agreed on one oil for 60, so the captain gives back 55.
 const input={order_id:o.id,item_id:item.item_id,reason:'entry',solution:'other',replacement_id:id(4),qty:1,agreed:60,
  note:'originally ordered oil',request_id:randomUUID(),photos:[]};
 const preview=await rpc('Sara','preview',input);
 let x=await rpc('Sara','submit',{...input,customer_delta:preview.customer_delta,profit_delta:preview.profit_delta});
 x=await step('admin','offer',x,{solution:'other',replacement_id:id(4),agreed:60,customer_delta:x.customer_delta,
  profit_delta:x.quote.profit_delta,customer_confirmed:true,marketer_confirmed:true,marketer_evidence:'confirmed by phone',fee:3,marketer_fee:2});
 x=await step('admin','assign',x,{captain_id:id(2),funded:true});
 await step('cap1','complete',await step('cap1','pickup',x),{delivered:true,amount:x.customer_delta});
 const r=await c.call('admin','select admin_order_reconciliation($1)',[o.id]);
 assert.deepEqual(r.exchange,{count:1,cash:-55,fee:3,seller_fee:2,points:5});
 assert.deepEqual(r.captain,{collected:230,returned:0,owes:230});
 assert.deepEqual(r.shares.map(s=>[s.role,s.earned,s.fees,s.net,s.due]),[['marketer',10,2,10,10],['supervisor',15,0,15,15]]);
 assert.deepEqual(r.points,{earned:10,reversed:0,kept:15,due:15});
 assert.equal(r.balanced,true);
});
