// A seller's purchase from her balance (personal_wallet) on the console's reconciliation (docs/customer-app-plan.ar.md,
// phase 4): she paid from her wallet, the captain collected nothing, and each share is the one its lines fixed.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer money | a purchase from the seller\'s balance reconciles with no cash and its own shares',async t=>{
 const {c}=await shop(t);
 await c.call('admin','select earnings_save_settings($1)',[JSON.stringify({personal_orders_enabled:true})]);
 await c.call('admin',"select earnings_admin_adjust($1,$2,'reward',1000,'رصيد قبول')",[id(700),c.who('Sara').uid]);
 const list=JSON.stringify([{product_id:id(1),qty:2}]);
 const q=await c.call('Sara','select personal_order_quote($1,$2,$3)',[c.teams.A,c.area,list]);
 const o=await c.call('Sara','select personal_order_submit($1,$2,$3,$4,$5,$6)',[id(701),q.revision,c.teams.A,c.area,
  JSON.stringify({name:'سارة',phone:'0933000777',address:'المزة، شارع الجلاء',note:''}),list]);
 await c.deliver(o);
 const r=await c.call('admin','select admin_order_reconciliation($1)',[o]);
 assert.deepEqual(r.customer,{paid:227,returned:0,net:227});
 assert.deepEqual(r.captain,{collected:0,returned:0,owes:0});
 assert.deepEqual(r.shares.map(s=>[s.role,s.earned,s.net,s.due]),[['supervisor',20,20,20]]);
 assert.equal(r.balanced,true);
});
