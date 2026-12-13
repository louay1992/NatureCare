// «نقاطي ومستواي» in «مشرفة NatureCare» (review NC355-13, decision 13: «تُحسب نقاطها ومستواها»). A leader account never
// has a marketer membership, so the club's lots never hold her points. Her points are read from her own sales: the
// product points of each delivered piece, less the pieces returned, plus what an exchange changed, by the same rules
// and the same tiers as the club; each credit keeps the end fixed when it was earned. On the real migration chain (PGlite).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const customer=JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'});
async function shop(prefix){
 const c=await company(prefix);
 c.sale=async(key,qty)=>{
  const items=JSON.stringify([{product_id:id(1),qty,profit:10}]);
  const q=await c.call('sup','select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,c.area,items]);
  return c.call('sup','select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,c.province,c.area,customer,items]);
 };
 c.points=()=>c.call('sup','select supervisor_points()');
 c.view=async()=>{const p=await c.points();
  return {available:Number(p.available),expected:Number(p.expected),level:Number(p.level_points),rows:p.rows.map(r=>[r.order_id,Number(r.points),r.state])};};
 return c;
}

test('her own sale earns its points on delivery; a partial return takes back its pieces, a full return the rest, and her level follows (NC355-13)', async()=>{
 const c=await shop('spt');
 try{
  await c.raw('update products set marketer_points=200 where id=$1',[id(1)]);
  await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
  const o=await c.sale(id(5001),3);
  const first=await c.points();
  assert.deepEqual(first.tiers.map(t=>[t.title,Number(t.threshold)]),[['بداية',0],['متألقة',500],['محترفة',1500],['سفيرة NatureCare',3000]],'the club tiers');
  assert.deepEqual([first.redeem,Number(first.level_days)],[true,30],'her account may redeem (owner, 13 December 2026); the club level window');
  assert.deepEqual(await c.view(),{available:0,expected:600,level:0,rows:[[o,600,'waiting']]},'on its way: expected, not yet hers');
  await c.deliver(o);
  assert.deepEqual(await c.view(),{available:600,expected:0,level:600,rows:[[o,600,'active']]},'delivered: three pieces of 200');
  const ctx=await c.call('admin','select order_return_context($1)',[o]);
  await c.call('admin','select order_return_submit($1,$2,$3,$4,$5,$6)',[id(902),o,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:1}]),'رد قطعة',true]);
  assert.deepEqual(await c.view(),{available:400,expected:0,level:400,rows:[[o,400,'partly_returned']]},'one piece back: its points leave');
  await c.giveBack(o);
  assert.deepEqual(await c.view(),{available:0,expected:0,level:0,rows:[[o,0,'returned']]},'all back: none left, and the line stays');
  await c.sell('m1',id(5002),1);
  assert.deepEqual(await c.view(),{available:0,expected:0,level:0,rows:[[o,0,'returned']]},'a sale of her team earns the marketer, not her');
  assert.equal(await c.count('select earned n from naturecare_private.marketer_point_lots where member_id=$1',[c.members.m1]),200,'and the marketer keeps hers');
  assert.equal(await c.count('select count(*) n from naturecare_private.marketer_point_lots where order_id=$1',[o]),0,'her points never enter the club lots');
  await assert.rejects(c.call('m1','select supervisor_points()'),/غير مسموح/,'for a supervisor only');
 }finally{await c.db.close()}
});

test('each credit keeps the end fixed when it was earned: a later change of validity applies to new credits only, and her level reads the last level days (NC355-13, NC355-117)', async()=>{
 const c=await shop('spx');
 try{
  await c.raw('update products set marketer_points=100 where id=$1',[id(1)]);
  await c.raw('update public.marketer_programme_settings set validity_days=90,level_days=30 where id');
  const old=await c.sale(id(5001),1),recent=await c.sale(id(5002),2);
  for(const o of [old,recent])await c.deliver(o);
  // Earned 100 and 70 days ago under 90 days: the first ended 10 days ago, the second ends in 20.
  const age=(o,days)=>c.raw(`update naturecare_private.supervisor_point_terms set earned_at=now()-make_interval(days=>$2),
   expires_at=now()-make_interval(days=>$2)+interval '90 days' where order_id=$1`,[o,days]);
  await age(old,100);await age(recent,70);
  const view=async()=>{const p=await c.points();return [Number(p.available),Number(p.expiring),Number(p.level_points)];};
  assert.deepEqual(await view(),[200,200,0]);
  await c.raw('update public.marketer_programme_settings set validity_days=30 where id');
  assert.deepEqual(await view(),[200,200,0],'a shorter validity does not reach points already earned');
  await c.raw('update public.marketer_programme_settings set validity_days=null where id');
  assert.deepEqual(await view(),[200,200,0],'nor does turning it off bring back the points that ended');
  const fresh=await c.sale(id(5003),3);await c.deliver(fresh);
  await c.raw('update public.marketer_programme_settings set validity_days=60 where id');
  const newer=await c.sale(id(5004),1);await c.deliver(newer);
  const ctx=await c.call('admin','select order_return_context($1)',[recent]);
  await c.call('admin','select order_return_submit($1,$2,$3,$4,$5,$6)',[id(903),recent,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:1}]),'رد قطعة',true]);
  const p=await c.points();
  assert.deepEqual(p.rows.map(r=>[r.order_id,Number(r.points),r.state,r.expires_at===null]),
   [[newer,100,'active',false],[fresh,300,'active',true],[recent,100,'partly_returned',false],[old,100,'expired',false]],
   'earned without a validity it never ends; earned under 60 days it ends in 60; a partial return keeps the end');
  assert.deepEqual([Number(p.available),Number(p.expiring),Number(p.level_points),Number(p.validity_days)],[500,100,400,60],
   'the ended credit is no longer hers; the 70-day credit ends within 30 days; her level counts the last 30 days only');
  const ends=new Date(p.next_expiry)-Date.now();
  assert.ok(ends>19.9*86400e3&&ends<20.1*86400e3,'the nearest end is 20 days away');
  const end=new Date(p.rows[0].expires_at)-Date.now();
  assert.ok(end>59.9*86400e3&&end<60.1*86400e3,'the newest ends 60 days after it was earned');
 }finally{await c.db.close()}
});

test('her list pages on (time, id) to her first sale, each once, with the totals of all of them (NC355-13)', async()=>{
 const c=await shop('spg');
 try{
  const sent=[];
  for(let k=0;k<7;k++)sent.push(await c.sale(id(5100+k),1));
  for(const o of sent.slice(0,4))await c.deliver(o);
  await c.raw("update orders set created_at=now()-interval '1 hour' where id = any($1::uuid[])",[sent.slice(0,3)]);
  const page=(after)=>c.call('sup','select supervisor_points($1,$2,3)',[after?.created_at??null,after?.order_id??null]);
  const seen=[];let p=await page(),pages=0;
  for(;;){
   pages++;
   assert.deepEqual([Number(p.count),Number(p.available),Number(p.expected)],[7,20,15],'every page carries the totals of all her sales');
   seen.push(...p.rows);
   if(p.rows.length<3)break;
   p=await page(p.rows[p.rows.length-1]);
  }
  assert.equal(pages,3);
  assert.deepEqual(new Set(seen.map(r=>r.order_id)),new Set(sent),'each sale once');
  assert.equal(seen.length,7);
  const keys=seen.map(r=>[Date.parse(r.created_at),r.order_id]);
  for(let k=1;k<keys.length;k++)assert.ok(keys[k-1][0]>keys[k][0]||(keys[k-1][0]===keys[k][0]&&keys[k-1][1]>keys[k][1]),'newest first, ties by id');
 }finally{await c.db.close()}
});
