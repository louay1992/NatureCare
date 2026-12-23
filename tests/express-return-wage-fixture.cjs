// Express orders whose extra the seller pays from her profit (express_contract payer 'profit'), on the goals company
// (two pieces at 120, her profit 2 x 10, the area fee 7, an express factor of 2, so the extra is 7). The owner's decision
// of 23 December 2026: on a full return the captain keeps his whole wage (14) and the company bears it.
const {company,id}=require('./goals-fixture.cjs');
async function expressCompany(t,prefix){
 const c=await company(prefix,null,{availability:true});
 t.after(()=>c.db.close());
 await c.marketer('Mira',id(20),id(120),'Mira','0900000201',c.teams.A,'sup');
 await c.raw("create or replace function naturecare_private.express_local_time() returns timestamp language sql stable as $$ select timestamp '2026-12-16 12:00' $$");
 await c.raw('update commerce_settings set availability_gate=true');
 await c.call('admin','select express_admin($1,$2)',['save',{area:c.area,enabled:true,starts:0,closes:1440,duration:3,travel:1,reply:1,depart:2,customer_wait:1,backups:[]}]);
 await c.call('cap1','select express_captain($1,$2)',['shift',{areas:[c.area],minutes:60}]);
 const policy=(await c.call('Mira','select express_areas()'))[c.area];
 let n=600;
 c.express=async()=>{
  n++;
  const items=[{product_id:id(1),qty:2,profit:10}];
  const q=await c.call('Mira','select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',[c.province,c.area,JSON.stringify(items),'{}']);
  const extra=Math.ceil(Number(q.delivery_fee??7)*(Number(policy.factor??2)-1));
  const service={payer:'profit',extra,method:'seller',updated:policy.updated,total:Number(q.total)};
  const o=await c.call('Mira','select express_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,false,$8::jsonb)',[id(n),q.revision,c.province,c.area,
   JSON.stringify({name:'Adel',phone:'0933'+String(n).padStart(6,'0'),address:'Mazza street 1',note:''}),JSON.stringify(items),JSON.stringify(service),'{}']);
  await c.call('cap1','select express_captain($1,$2)',['accept',{order:o}]);
  await c.call('cap1','select set_order_status($1,$2,null)',[o,'in_delivery']);
  await c.call('cap1','select captain_deliver_order($1,(select content_revision from orders where id=$1),null)',[o]);
  return o;
 };
 return c;
}
async function giveBack(c,o,ref,qty){
 const ctx=await c.call('admin','select order_return_context($1)',[o]);
 const items=qty?[{item_id:ctx.items[0].item_id,qty}]:ctx.items.map(i=>({item_id:i.item_id,qty:i.qty-(i.returned_qty||0)}));
 return c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,true)',[ref,o,ctx.revision,JSON.stringify(items),'أعاد الطلب']);
}
// The captain's custody for the order, and the seller's net from it (her profit less what returns reversed).
const custody=async(c,o)=>Number((await c.raw('select coalesce(sum(amount),0)::float8 n from naturecare_private.custody_entries where order_id=$1',[o]))[0].n);
const sellerNet=async(c,o)=>Number((await c.raw("select coalesce(sum(amount),0)::float8 n from naturecare_private.ledger_entries where order_id=$1 and role='marketer'",[o]))[0].n);
module.exports={expressCompany,giveBack,custody,sellerNet,id};
