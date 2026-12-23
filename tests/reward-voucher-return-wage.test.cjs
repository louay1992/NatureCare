// A reward-voucher order whose voucher waives the delivery stays as it is on a full return (owner's decision, 23 December
// 2026: their return is computed differently). Pinned figures: the customer gets all 240 back, the captain's custody for
// the order ends at 0 (he keeps nothing of his wage of 7), and the order reads unbalanced, on both return paths.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

async function voucherOrder(t,prefix){
 const c=await company(prefix,null,{availability:true});t.after(()=>c.db.close());
 let seq=2000;const key=()=>id(seq++);
 await c.marketer('Mira',key(),key(),'Mira','0900000301',c.teams.A,'sup');
 await c.raw('insert into subscription_owners(user_id) values($1)',[c.who('admin').uid]);
 const campaign=await c.call('admin','select admin_reward_wheel_create($1)',[JSON.stringify({operation:key(),title:'delivery_min',
  starts_at:new Date(Date.now()-3600000).toISOString(),ends_at:new Date(Date.now()+86400000).toISOString(),condition:'orders',threshold:1,spins_per_member:1,
  prizes:[{kind:'delivery_min',label:'توصيل مجاني',value:1,quantity:10,terms:{valid_days:30,channels:['personal','customer'],min_products:100,provinces:[c.province]}}]})]);
 await c.call('admin','select admin_reward_wheel_set_state($1,$2)',[campaign,'active']);
 await c.deliver(await c.place('Mira',key(),[{product_id:id(4),qty:1,profit:0}]));
 const state=await c.call('Mira','select marketer_reward_wheel()');
 const v=(await c.call('Mira','select marketer_spin_reward_wheel($1,$2)',[campaign,state.next_request])).draw.id;
 await c.call('admin','select admin_reward_wheel_set_state($1,$2)',[campaign,'closed']);
 const list=JSON.stringify([{product_id:id(1),qty:2,profit:10},{reward_voucher:v}]);
 const q=await c.call('Mira','select commerce_quote_order($1,$2,$3)',[c.province,c.area,list]);
 const o=await c.call('Mira','select commerce_submit_order($1,$2,$3,$4,$5,$6)',[key(),q.revision,c.province,c.area,
  JSON.stringify({name:'مستلمة الجائزة',phone:'0933111111',address:'المزة شارع الاختبار'}),list]);
 await c.deliver(o);
 return {c,o};
}
const custody=async(c,o)=>Number((await c.raw('select coalesce(sum(amount),0)::float8 n from naturecare_private.custody_entries where order_id=$1',[o]))[0].n);

test('reward vouchers | a full return of a free-delivery voucher order keeps today\'s figures on both paths',async t=>{
 for(const path of ['receipts','older']){
  const {c,o}=await voucherOrder(t,path==='receipts'?'vr':'vo');
  assert.equal(await custody(c,o),233);
  if(path==='receipts'){const ctx=await c.call('admin','select order_return_context($1)',[o]);
   await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,true)',[id(9931),o,ctx.revision,JSON.stringify(ctx.items.map(i=>({item_id:i.item_id,qty:i.qty})) ),'أعاد الطلب']);}
  else await c.giveBack(o);
  assert.equal(await custody(c,o),0,path);
  const r=await c.call('admin','select admin_order_reconciliation($1)',[o]);
  assert.deepEqual(r.customer,{paid:240,returned:240,net:0},path);
  assert.equal(r.balanced,false,path);
 }
});
