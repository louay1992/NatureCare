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

test('what is left when the voucher ends is released to her balance once', async()=>{
 const c=await team('sve');
 const before=await c.balance('sup');
 await c.call('sup','select supervisor_voucher_send($1,$2,12,7,null,null)',[id(901),c.members.m1]);
 await c.raw("update naturecare_private.supervisor_vouchers set created_at=now()-interval '8 days',expires_at=now()-interval '1 day' where id=$1",[id(901)]);
 await c.raw('select naturecare_private.supervisor_vouchers_release()');
 await c.raw('select naturecare_private.supervisor_vouchers_release()');
 assert.equal(await c.balance('sup'),before);
});
