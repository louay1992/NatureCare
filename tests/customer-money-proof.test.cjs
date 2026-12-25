// One order, five roles (docs/customer-app-plan.ar.md, phase 4; study A13 and A17): the figures the customer, the captain,
// the seller, her supervisor and the console read for the same order agree before and after a partial return, and a
// replayed return changes nothing. The console's reconciliation puts them side by side.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

// The study's example: a product of 185,000 after the team's margin and Sara's profit, a 12,000 area fee, an 8,000 door fee.
async function example(t){
 const s=await shop(t);
 const {c,codes,customer,call}=s;
 await c.raw('update products set price=168000 where id=$1',[id(1)]);
 await c.raw('update delivery_areas set delivery_fee=12000 where id=$1',[c.area]);
 await c.raw('update commerce_settings set door_delivery_enabled=true, door_delivery_fee=8000');
 // Since 20261225230000 her published store follows a saved profit at once (published-price-follow.test.cjs), so
 // nothing is left to publish here. The quote below still proves the price her customer pays.
 await c.call('Sara','select marketer_save_profit($1,$2)',[id(1),200]);
 assert.equal((await c.call('Sara','select showcase_open()')).changes.count,0);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const quote=(qty,options)=>call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty}]),JSON.stringify(options)]);
 const door={delivery_mode:'door',door_address:{street:'شارع بغداد',building:'12',floor:'3'}};
 const view=async o=>(await call(ahmad,'select customer_order_view($1)',[o])).order;
 const reconcile=o=>c.call('admin','select admin_order_reconciliation($1)',[o]);
 return {...s,ahmad,quote,door,view,reconcile};
}

test('customer money | 197,000 street and 205,000 door; two pieces for 390,000, one returned: 205,000 everywhere, once',async t=>{
 const {c,ahmad,call,quote,door,view,reconcile}=await example(t);
 assert.deepEqual([(await quote(1,{delivery_mode:'street'})).total,(await quote(1,door)).total],[197000,205000]);
 const q=await quote(2,door);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000f101',q.quote.id,
  JSON.stringify({recipient:{name:'أحمد',phone:'0944300001'},address:'المزة'})])).order;
 assert.equal(o.total,390000);
 const held=(await c.call('cap1','select working_orders(10,$1)',[id(2)])).find(x=>x.id===o.id);
 assert.equal(Number(held.total),390000);
 await c.deliver(o.id);
 const sold=await reconcile(o.id);
 assert.deepEqual(sold.customer,{paid:390000,returned:0,net:390000});
 assert.deepEqual(sold.fees,{area:12000,door:8000,total:20000});
 assert.deepEqual(sold.captain,{collected:370000,returned:0,owes:370000});
 assert.deepEqual(sold.pieces,{sold:2,returned:0,kept:2});
 assert.deepEqual(sold.shares.map(s=>[s.role,s.earned,s.reversed,s.net]),[['marketer',400,0,400],['supervisor',33600,0,33600]]);
 assert.equal(sold.balanced,true);
 const ctx=await c.call('admin','select order_return_context($1)',[o.id]);
 const back=()=>c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,true)',
  [id(96),o.id,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:1}]),'أعاد قطعة']);
 assert.deepEqual([(await back()).refund,(await back()).replayed],[185000,true]);
 const after=await reconcile(o.id);
 assert.deepEqual(after.customer,{paid:390000,returned:185000,net:205000});
 assert.deepEqual(after.captain,{collected:370000,returned:185000,owes:185000});
 assert.deepEqual(after.pieces,{sold:2,returned:1,kept:1});
 assert.deepEqual(after.shares.map(s=>[s.role,s.earned,s.reversed,s.net]),[['marketer',400,200,200],['supervisor',33600,16800,16800]]);
 assert.equal(after.balanced,true);
 // Each role reads the same figure in its own screen.
 assert.equal(Number((await view(o.id)).money.net),after.customer.net);
 const sara=(await c.call('Sara','select marketer_live_orders()')).orders.find(x=>x.id===o.id);
 assert.equal(Number(sara.profit),after.shares[0].net);
 assert.equal(after.customer.net,after.captain.owes+after.fees.total);
});
