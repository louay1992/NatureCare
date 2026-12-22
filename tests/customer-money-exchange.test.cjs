// A same-product exchange of a customer order (docs/customer-app-plan.ar.md, phase 4; study A13): the order and its
// lines do not change, the captain's exchange wage and cash stay out of what he owes for the order, and the
// console's reconciliation shows them apart and stays balanced.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {shop,id}=require('./customer-fixture.cjs');
const {installPeerStorageFixture}=require('./captain-peer-storage-fixture.cjs');

test('customer money | a same-product exchange stays balanced and the console shows it apart',async t=>{
 const {c,codes,customer,call}=await shop(t);
 await c.db.exec('reset role');
 await installPeerStorageFixture(c.db);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000c501',q.quote.id,
  JSON.stringify({recipient:{name:'أحمد',phone:'0944300001'},address:'المزة'})])).order;
 await c.deliver(o.id);
 const rpc=(actor,action,data={})=>c.call(actor,'select public.exchange_api($1,$2::jsonb)',
  [action,JSON.stringify({role:actor==='admin'?'admin':actor==='cap1'?'captain':'marketer',...data})]);
 const step=(actor,action,x,data={})=>rpc(actor,action,{id:x.id,revision:x.revision,request_id:randomUUID(),note:'test action',...data});
 const item=(await rpc('Sara','context',{order_id:o.id})).items[0];
 const request_id=randomUUID(), photo=c.who('Sara').uid+'/'+request_id+'/'+randomUUID()+'.jpg';
 await c.raw("insert into storage.objects values ('exchange-evidence',$1,$2)",[photo,{size:3400,mimetype:'image/jpeg'}]);
 const input={order_id:o.id,item_id:item.item_id,reason:'defect',solution:'same',replacement_id:id(1),qty:1,agreed:null,
  note:'the cream leaked',request_id,photos:[photo]};
 const preview=await rpc('Sara','preview',input);
 let x=await rpc('Sara','submit',{...input,customer_delta:preview.customer_delta,profit_delta:preview.profit_delta});
 x=await step('admin','offer',x,{solution:'same',replacement_id:id(1),agreed:null,customer_delta:x.customer_delta,
  profit_delta:x.quote.profit_delta,customer_confirmed:true,marketer_confirmed:true,marketer_evidence:'confirmed by phone',fee:3,marketer_fee:0});
 x=await step('admin','assign',x,{captain_id:id(2),funded:true});
 await step('cap1','complete',await step('cap1','pickup',x),{delivered:true,amount:x.customer_delta});
 const r=await c.call('admin','select admin_order_reconciliation($1)',[o.id]);
 assert.deepEqual(r.exchange,{count:1,cash:0,fee:3,seller_fee:0,points:0});
 assert.deepEqual(r.customer,{paid:237,returned:0,net:237});
 assert.deepEqual(r.captain,{collected:230,returned:0,owes:230});
 assert.deepEqual(r.shares.map(s=>[s.role,s.earned,s.fees,s.net,s.due]),[['marketer',10,0,10,10],['supervisor',20,0,20,20]]);
 assert.equal(r.balanced,true);
});
