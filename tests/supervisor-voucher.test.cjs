// «مشرفة NatureCare», the supervisor's voucher (owner's brief, section 7.2) on the real migration chain (PGlite).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

async function team(prefix){
 const c=await company(prefix);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.sell('m1',id(5001),2);
 return c;
}

test('sending a voucher reserves its amount from her available balance', async()=>{
 const c=await team('sva');
 const before=await c.balance('sup');
 await c.call('sup','select supervisor_voucher_send($1,$2,12,7,null,null)',[id(901),c.members.m1]);
 assert.equal(await c.balance('sup'),before-12);
});

test('the voucher takes its amount off her customer order', async()=>{
 const c=await team('svb');
 await c.call('sup','select supervisor_voucher_send($1,$2,12,7,null,null)',[id(901),c.members.m1]);
 const items=JSON.stringify([{product_id:id(1),qty:2,profit:2},{supervisor_voucher:id(901)}]);
 const q=await c.call('m1','select commerce_quote_order($1,$2,$3)',[c.province,c.area,items]);
 assert.equal(Number(q.discount),12);
});

// Pending the owner's decision (brief, line 122): a voucher larger than the products is refused until he chooses.
test('a voucher larger than the products of the order is refused, and the voucher stays whole', async()=>{
 const c=await team('svi');
 const sup=(await c.raw('select supervisor_auth_id u from public.sales_teams where id=$1',[c.teams.A]))[0].u;
 await c.raw(`select naturecare_private.ledger_add($1,'supervisor','admin_reward',1000,null,null,'fixture',null,'svi-seed')`,[sup]);
 await c.call('sup','select supervisor_voucher_send($1,$2,300,7,null,null)',[id(901),c.members.m1]);
 const items=JSON.stringify([{product_id:id(1),qty:2,profit:2},{supervisor_voucher:id(901)}]);
 await assert.rejects(c.call('m1','select commerce_quote_order($1,$2,$3)',[c.province,c.area,items]),/أكبر من منتجات الطلب/);
 const [voucher]=await c.call('m1','select marketer_supervisor_vouchers()');
 assert.equal(Number(voucher.remaining),300);
});

test('a returned piece gives its part of the discount back to the valid voucher', async()=>{
 const c=await team('svc');
 await c.call('sup','select supervisor_voucher_send($1,$2,12,7,null,null)',[id(901),c.members.m1]);
 const items=JSON.stringify([{product_id:id(1),qty:2,profit:2},{supervisor_voucher:id(901)}]);
 const q=await c.call('m1','select commerce_quote_order($1,$2,$3)',[c.province,c.area,items]);
 const o=await c.call('m1','select commerce_submit_order($1,$2,$3,$4,$5,$6)',[id(902),q.revision,c.province,c.area,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),items]);
 await c.deliver(o);
 const ctx=await c.call('admin','select order_return_context($1)',[o]);
 await c.call('admin','select order_return_submit($1,$2,$3,$4,$5,$6)',[id(903),o,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:1}]),'رد قطعة',true]);
 const [voucher]=await c.call('m1','select marketer_supervisor_vouchers()');
 assert.equal(Number(voucher.remaining),6);
});

test('the voucher keeps the shares of before the discount and the captain collects the products less the discount', async()=>{
 const c=await team('svf');
 await c.call('sup','select supervisor_voucher_send($1,$2,12,7,null,null)',[id(901),c.members.m1]);
 const items=JSON.stringify([{product_id:id(1),qty:2,profit:2},{supervisor_voucher:id(901)}]);
 const q=await c.call('m1','select commerce_quote_order($1,$2,$3)',[c.province,c.area,items]);
 const o=await c.call('m1','select commerce_submit_order($1,$2,$3,$4,$5,$6)',[id(902),q.revision,c.province,c.area,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),items]);
 const [m,s]=[await c.balance('m1'),await c.balance('sup')];
 await c.deliver(o);
 // Two pieces at 112: the captain keeps his fee and owes the products less the voucher.
 assert.deepEqual({marketer:await c.balance('m1')-m,supervisor:await c.balance('sup')-s,owed:Number((await c.raw('select owed_amount from public.orders where id=$1',[o]))[0].owed_amount)},
  {marketer:4,supervisor:20,owed:2*112-12});
});

test('her purchase from her balance pays the products less the voucher, and a returned piece refunds its net and gives its part back', async()=>{
 const c=await team('svg');
 await c.raw('update public.commerce_settings set personal_orders_enabled=true where id');
 await c.raw(`select naturecare_private.ledger_add($1,'marketer','admin_reward',1000,null,null,'fixture',null,'svg-seed')`,[id(71)]);
 await c.call('sup','select supervisor_voucher_send($1,$2,12,7,null,null)',[id(901),c.members.m1]);
 const items=JSON.stringify([{product_id:id(1),qty:2},{supervisor_voucher:id(901)}]);
 const q=await c.call('m1','select personal_order_quote($1,$2,$3)',[c.teams.A,c.area,items]);
 const b=await c.balance('m1');
 const o=await c.call('m1','select personal_order_submit($1,$2,$3,$4,$5,$6)',[id(902),q.revision,c.teams.A,c.area,JSON.stringify({name:'Lina',phone:'0933000071',address:'Mazza street 1'}),items]);
 const paid=b-await c.balance('m1');
 await c.deliver(o);
 const ctx=await c.call('admin','select personal_return_context($1)',[o]);
 const r=await c.call('admin','select personal_return_submit($1,$2,$3,$4,$5,$6)',[id(903),o,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:1}]),'رد قطعة',true]);
 const [voucher]=await c.call('m1','select marketer_supervisor_vouchers()');
 assert.deepEqual({discount:Number(q.discount),paid,refund:Number(r.amount),remaining:Number(voucher.remaining)},
  {discount:12,paid:Number(q.total),refund:Number(q.items[0].unit_price)-6,remaining:6});
});

test('an order cancelled before delivery gives the whole discount back to the voucher', async()=>{
 const c=await team('svd');
 await c.call('sup','select supervisor_voucher_send($1,$2,12,7,null,null)',[id(901),c.members.m1]);
 const items=JSON.stringify([{product_id:id(1),qty:2,profit:2},{supervisor_voucher:id(901)}]);
 const q=await c.call('m1','select commerce_quote_order($1,$2,$3)',[c.province,c.area,items]);
 const o=await c.call('m1','select commerce_submit_order($1,$2,$3,$4,$5,$6)',[id(902),q.revision,c.province,c.area,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),items]);
 await c.call('m1',"select marketer_cancel_order($1,$2,'assigned','إلغاء قبل التوصيل')",[id(903),o]);
 const [voucher]=await c.call('m1','select marketer_supervisor_vouchers()');
 assert.equal(Number(voucher.remaining),12);
});

test('after the voucher ends, a returned piece gives its part to the supervisor once, never to the ended voucher', async()=>{
 const c=await team('svh');
 await c.call('sup','select supervisor_voucher_send($1,$2,12,7,null,null)',[id(901),c.members.m1]);
 const items=JSON.stringify([{product_id:id(1),qty:2,profit:2},{supervisor_voucher:id(901)}]);
 const q=await c.call('m1','select commerce_quote_order($1,$2,$3)',[c.province,c.area,items]);
 const o=await c.call('m1','select commerce_submit_order($1,$2,$3,$4,$5,$6)',[id(902),q.revision,c.province,c.area,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),items]);
 await c.deliver(o);
 await c.raw("update naturecare_private.supervisor_vouchers set created_at=now()-interval '8 days',expires_at=now()-interval '1 day' where id=$1",[id(901)]);
 await c.raw('select naturecare_private.supervisor_vouchers_release()');
 const ctx=await c.call('admin','select order_return_context($1)',[o]);
 await c.call('admin','select order_return_submit($1,$2,$3,$4,$5,$6)',[id(903),o,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:1}]),'رد قطعة',true]);
 // The same return sent again after a lost answer gives nothing more.
 await c.call('admin','select order_return_submit($1,$2,$3,$4,$5,$6)',[id(903),o,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:1}]),'رد قطعة',true]).catch(()=>{});
 const [voucher]=await c.call('m1','select marketer_supervisor_vouchers()');
 const [back]=await c.raw("select coalesce(sum(amount),0) n, count(*) k from naturecare_private.ledger_entries where kind='supervisor_voucher_release' and order_id=$1",[o]);
 assert.deepEqual({remaining:Number(voucher.remaining),toSupervisor:Number(back.n),entries:Number(back.k)},{remaining:0,toSupervisor:6,entries:1});
});

test('the company report keeps its full revenue: the supervisor paid the voucher from her balance', async()=>{
 const c=await team('svj');
 const items=[{product_id:id(1),qty:2,profit:2}];
 const plain=await c.call('m1','select commerce_quote_order($1,$2,$3)',[c.province,c.area,JSON.stringify(items)]);
 const o1=await c.call('m1','select commerce_submit_order($1,$2,$3,$4,$5,$6)',[id(904),plain.revision,c.province,c.area,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),JSON.stringify(items)]);
 await c.deliver(o1);
 await c.call('sup','select supervisor_voucher_send($1,$2,12,7,null,null)',[id(901),c.members.m1]);
 const withVoucher=JSON.stringify([...items,{supervisor_voucher:id(901)}]);
 const q=await c.call('m1','select commerce_quote_order($1,$2,$3)',[c.province,c.area,withVoucher]);
 const o2=await c.call('m1','select commerce_submit_order($1,$2,$3,$4,$5,$6)',[id(902),q.revision,c.province,c.area,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),withVoucher]);
 await c.deliver(o2);
 const report=async o=>{const [{order_no}]=await c.raw('select order_no from public.orders where id=$1',[o]);return (await c.call('admin','select admin_profitability_report($1)',[JSON.stringify({search:String(order_no)})])).totals;};
 const [a,b]=[await report(o1),await report(o2)];
 assert.deepEqual({revenue:Number(b.revenue),order_discount:Number(b.order_discount)},{revenue:Number(a.revenue),order_discount:0});
});

test('the order details in the console keep the company net and name the supervisor as the payer', async()=>{
 const c=await team('svk');
 const items=[{product_id:id(1),qty:2,profit:2}];
 const plain=await c.call('m1','select commerce_quote_order($1,$2,$3)',[c.province,c.area,JSON.stringify(items)]);
 const o1=await c.call('m1','select commerce_submit_order($1,$2,$3,$4,$5,$6)',[id(904),plain.revision,c.province,c.area,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),JSON.stringify(items)]);
 await c.deliver(o1);
 await c.call('sup','select supervisor_voucher_send($1,$2,12,7,null,null)',[id(901),c.members.m1]);
 const withVoucher=JSON.stringify([...items,{supervisor_voucher:id(901)}]);
 const q=await c.call('m1','select commerce_quote_order($1,$2,$3)',[c.province,c.area,withVoucher]);
 const o2=await c.call('m1','select commerce_submit_order($1,$2,$3,$4,$5,$6)',[id(902),q.revision,c.province,c.area,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),withVoucher]);
 await c.deliver(o2);
 const details=o=>c.call('admin','select admin_order_details($1)',[o]);
 const [a,b]=[await details(o1),await details(o2)];
 assert.deepEqual({net:Number(b.breakdown.company_net),company_discount:Number(b.breakdown.offer_discount??0),supervisor:Number(b.supervisor_voucher?.discount)},
  {net:Number(a.breakdown.company_net),company_discount:0,supervisor:12});
});

test('what is left when the voucher ends is released to her balance once', async()=>{
 const c=await team('sve');
 const before=await c.balance('sup');
 await c.call('sup','select supervisor_voucher_send($1,$2,12,7,null,null)',[id(901),c.members.m1]);
 await c.raw("update naturecare_private.supervisor_vouchers set created_at=now()-interval '8 days',expires_at=now()-interval '1 day' where id=$1",[id(901)]);
 await c.raw('select naturecare_private.supervisor_vouchers_release()');
 await c.raw('select naturecare_private.supervisor_vouchers_release()');
 assert.equal(await c.balance('sup'),before);
});
