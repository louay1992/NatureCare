// A full return through the console's older path (return_order), which marks no piece and refunds nothing on the order
// (docs/customer-app-plan.ar.md, phase 4; study A17): the customer never reads «returned in full» with nothing returned.
// Every piece counts as returned, what was paid for them comes back, and the console's reconciliation agrees.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer money | a full return through the older console path reads as returned in full, and reconciles',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000c401',q.quote.id,
  JSON.stringify({recipient:{name:'أحمد',phone:'0944300001'},address:'المزة'})])).order;
 await c.deliver(o.id);
 await c.giveBack(o.id);
 const seen=(await call(ahmad,'select customer_order_view($1)',[o.id])).order;
 assert.deepEqual([seen.stage,seen.returns,seen.net,seen.money.total,seen.money.returned,seen.money.net],['returned','full',7,237,230,7]);
 assert.deepEqual(seen.lines.map(l=>[l.qty,l.returned_qty]),[[2,2]]);
 assert.equal((await call(ahmad,"select customer_my_orders('completed')")).orders[0].net,7);
 const r=await c.call('admin','select admin_order_reconciliation($1)',[o.id]);
 assert.deepEqual(r.customer,{paid:237,returned:230,net:7});
 assert.deepEqual(r.captain,{collected:230,returned:230,owes:0});
 assert.deepEqual(r.pieces,{sold:2,returned:2,kept:0});
 assert.deepEqual(r.shares.map(s=>[s.role,s.earned,s.reversed,s.due]),[['marketer',10,10,0],['supervisor',20,20,0]]);
 assert.equal(r.balanced,true);
});
