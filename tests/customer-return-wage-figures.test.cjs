// The four figures of a captain's custody agree for every kind of order the owner's decision of 23 December 2026 touches:
// the ledger's entries, the captain_balances view, the custody audit and a rebuild after a restore. An ordinary delivery
// (230), a free-delivery order returned whole through the receipts (-7), one returned in two steps (-7), and one returned
// whole through the console's older path (-7).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer money | ledger, balance, audit and rebuild agree on the waived wage of returned orders',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300071','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 let n=0;
 const order=async()=>{n++;
  const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
  const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[id(9870+n),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300071'},address:'المزة'})])).order;
  await c.deliver(o.id); return o.id;};
 const back=async(o,qty,ref)=>{const ctx=await c.call('admin','select order_return_context($1)',[o]);
  return c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,true)',[ref,o,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty}]),'أعاد']);};
 const ordinary=await order();
 await c.call('admin','select admin_save_customer_threshold($1,$2::jsonb)',[null,JSON.stringify({active:true,title:'توصيل مجاني',min_total:100,free_delivery:true})]);
 const whole=await order(); await back(whole,2,id(9881));
 const steps=await order(); await back(steps,1,id(9882)); await back(steps,1,id(9883));
 const older=await order(); await c.giveBack(older);
 const orders=[ordinary,whole,steps,older];
 const perOrder=async()=>{const rows=await c.raw('select order_id::text o,sum(amount)::float8 n from naturecare_private.custody_entries where order_id=any($1::uuid[]) group by 1',[orders]);
  return orders.map(o=>(rows.find(r=>r.o===o)||{n:0}).n);};
 assert.deepEqual(await perOrder(),[230,-7,-7,-7]);
 const [{captain}]=await c.raw('select captain_id::text captain from orders where id=$1',[ordinary]);
 const [{balance}]=await c.raw('select balance::float8 balance from captain_balances where captain_id=$1',[captain]);
 const [{ledger}]=await c.raw('select coalesce(sum(amount),0)::float8 ledger from naturecare_private.custody_entries where captain_id=$1',[captain]);
 assert.equal(balance,ledger);
 const [{s}]=await c.raw('select naturecare_private.custody_audit_snapshot()::text s');
 for(const o of orders)assert.equal(s.includes(o),false,'the audit finds nothing to explain on '+o);
 await c.raw('select naturecare_private.rebuild_custody()');
 assert.deepEqual(await perOrder(),[230,-7,-7,-7]);
});
