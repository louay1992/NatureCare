// A reward-voucher order on the goals company: two pieces at 120, her profit 2 x 10, the area fee 7. A free-delivery
// voucher (delivery_min) waives the 7; a percent voucher (invoice_percent) takes off the products and waives nothing.
const {company,id}=require('./goals-fixture.cjs');
async function voucherOrder(t,prefix,kind='delivery_min'){
 const c=await company(prefix,null,{availability:true});t.after(()=>c.db.close());
 let seq=2000;const key=()=>id(seq++);
 await c.marketer('Mira',key(),key(),'Mira','0900000301',c.teams.A,'sup');
 await c.raw('insert into subscription_owners(user_id) values($1)',[c.who('admin').uid]);
 const prize=kind==='delivery_min'?{kind,label:'توصيل مجاني',value:1,terms:{min_products:100,provinces:[c.province]}}
  :{kind,label:'خصم',value:10,terms:{max_invoice:1000}};
 const campaign=await c.call('admin','select admin_reward_wheel_create($1)',[JSON.stringify({operation:key(),title:kind,
  starts_at:new Date(Date.now()-3600000).toISOString(),ends_at:new Date(Date.now()+86400000).toISOString(),condition:'orders',threshold:1,spins_per_member:1,
  prizes:[{kind:prize.kind,label:prize.label,value:prize.value,quantity:10,terms:{valid_days:30,channels:['personal','customer'],...prize.terms}}]})]);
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
async function giveBack(c,o,ref,qty){
 const ctx=await c.call('admin','select order_return_context($1)',[o]);
 const items=qty?[{item_id:ctx.items[0].item_id,qty}]:ctx.items.map(i=>({item_id:i.item_id,qty:i.qty-(i.returned_qty||0)}));
 return c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,true)',[ref,o,ctx.revision,JSON.stringify(items),'أعاد الطلب']);
}
const custody=async(c,o)=>Number((await c.raw('select coalesce(sum(amount),0)::float8 n from naturecare_private.custody_entries where order_id=$1',[o]))[0].n);
const roleNet=async(c,o,role)=>Number((await c.raw('select coalesce(sum(amount),0)::float8 n from naturecare_private.ledger_entries where order_id=$1 and role=$2',[o,role]))[0].n);
module.exports={voucherOrder,giveBack,custody,roleNet,id};
