const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {company,id}=require('./goals-fixture.cjs');

test('Company goal prizes on the shared supervisor and marketer fulfilment path',async t=>{
 const c=await company('sgprize',undefined,{availability:true});
 t.after(()=>c.db.close());
 const {call,raw,count,who}=c;
 await c.marketer('Mira',id(100),id(101),'Mira','0900000401',c.teams.A,'sup');
 const me=who('sup').uid;
 const recipient={name:'هدى المشرفة',phone:'٠٩٣٣١١١١١١',address:'المزة شارع المدارس',province_id:c.province,area_id:c.area,note:'الاتصال قبل الوصول'};
 const sale=async (actor='sup')=>{
  const items=JSON.stringify([{product_id:id(1),qty:1,profit:2}]);
  const q=await call(actor,'select supervisor_quote_sale($1,$2,$3)',[c.province,c.area,items]);
  const order=await call(actor,'select supervisor_submit_sale($1,$2,$3,$4,$5,$6)',
    [randomUUID(),q.revision,c.province,c.area,JSON.stringify({name:'Sam',phone:'0933111111',address:'Mazza test'}),items]);
  await c.deliver(order);return order;
 };
 const gift=id(201),product=id(202),cash=id(203);
 await raw(`insert into public.marketer_rewards(id,name,kind,points,quantity,product_id,cash,active)
   values ($1,'هدية','gift',99,10,null,0,true),($2,'زيت','product',99,10,$4,0,true),($3,'رصيد','cash',99,10,null,200,true)`,
   [gift,product,cash,id(4)]);
 const goal=async(reward,{cap=null,target=1,team=null,voucher=false}={})=>{
  const [g]=await raw(`insert into marketer_sales_goals(title,reward,target,starts_at,ends_at,active,metric,reward_id,team_id,max_winners,
   voucher_kind,voucher_value,voucher_days) values('مبيعات شهرية','جائزة الشهر',$1,now()-interval '1 day',now()+interval '1 day',
    true,'orders',$2,$3,$4,$5,$6,$7) returning id`,[target,reward,team,cap,voucher?'fixed':null,voucher?90:null,voucher?30:null]);
  return g.id;
 };
 const claim=(actor,key,g,r=recipient)=>call(actor,'select marketer_claim_goal($1,$2,$3)',[key,g,JSON.stringify(r)]);
 const act=(actor,key,rev,action,note='',captain=null)=>call(actor,'select club_reward_action($1,$2,$3,$4,$5)',[key,rev,action,captain,note]);
 const decide=(key,accept)=>call('admin','select admin_marketer_reward_decision($1,$2,$3)',[key,accept,'مراجعة الاستحقاق']);
 const remaining=r=>count('select quantity n from marketer_rewards where id=$1',[r]);
 const held=key=>count('select count(*) n from stock_reservations where club_claim_id=$1',[key]);
 const points=async()=>Number((await call('sup','select supervisor_points()')).available);
 const stock=()=>count('select qty n from stock where product_id=$1 and warehouse_id=$2',[id(4),id(3)]);
 const award=async g=>(await call('sup','select marketer_programme()')).goals.find(x=>x.id===g);
 const first=await goal(product,{cap:1});
 await c.sell('Mira',id(300));
 await sale('supB');

 await t.test('Only her own qualifying delivery counts and a bad recipient cannot consume stock or a winner slot',async()=>{
  for(const actor of ['admin','cap1','manager','deputy'])await assert.rejects(claim(actor,id(301),first),/يتطلب عضوية/);
  await assert.rejects(claim('sup',id(301),first),/لم تكتمل/);
  await sale();
  await assert.rejects(claim('sup',id(301),await goal(product,{team:c.teams.B})),/لم تكتمل/);
  await assert.rejects(claim('sup',id(301),await goal(cash)),/العينية غير متاحة/);
  await assert.rejects(claim('sup',id(301),first,{...recipient,area_id:id(999)}),/غير متاحة/);
  await assert.rejects(claim('sup',id(301),first,{...recipient,expected_revision:'stale'}),/تغيّرت/);
  await raw('update stock set qty=0 where product_id=$1 and warehouse_id=$2',[id(4),id(3)]);
  await assert.rejects(claim('sup',id(301),first),/غير متوفر/);
  await raw('update stock set qty=60 where product_id=$1 and warehouse_id=$2',[id(4),id(3)]);
  assert.equal(await remaining(product),10);
  assert.equal(await held(id(301)),0);
  assert.equal(await count('select count(*) n from naturecare_private.marketer_club_goal_awards'),0);
  assert.equal(await count('select count(*) n from public.marketer_memberships where auth_user_id=$1',[me]),0);
  const [grants]=await raw(`select has_function_privilege('authenticated','naturecare_private.claim_company_goal(uuid,uuid,jsonb,boolean)','execute') internal,
    has_function_privilege('anon','public.marketer_claim_goal(uuid,uuid,jsonb)','execute') guest`);
  assert.deepEqual(grants,{internal:false,guest:false});
 });

 await t.test('One zero-cost routed product, one winner, one stock movement and one company-funded fee',async()=>{
  const key=id(301),before=await points(),qty=await stock();
  const doc=await claim('sup',key,first);
  const item=doc.claims.find(x=>x.id===key);
  assert.deepEqual([item.cost,item.stage,item.phone,item.delivery_fee],[0,'with_captain','0933111111',7]);
  assert.equal(item.company_cost,undefined);
  assert.equal((await award(first)).claim_id,key);
  const [row]=await raw('select leader_auth_id,member_id from naturecare_private.marketer_reward_claims where id=$1',[key]);
  assert.deepEqual(row,{leader_auth_id:me,member_id:null});
  const admin=(await call('admin','select admin_marketer_programme()')).claims.find(x=>x.id===key);
  assert.equal(admin.leader,true);
  assert.match(admin.marketer,/هدى/);
  await assert.rejects(claim('sup',key,first,{...recipient,address:'لن تتغير الوجهة'}),{code:'22023'});
  await assert.rejects(claim('sup',id(302),first,{...recipient,phone:'0933333333'}),{code:'22023'});
  await claim('sup',key,first,{...recipient,phone:'0933111111'});
  await claim('sup',id(302),first);
  assert.equal(await held(key),1);
  assert.equal(await remaining(product),9);
  assert.equal(await points(),before);
  await assert.rejects(claim('supB',key,first),/مرجع استبدال/);
  await assert.rejects(claim('sup',key,await goal(product)),/مرجع استبدال/);
  await assert.rejects(claim('Mira',id(303),first),/اكتمل عدد الفائزات/);
  await assert.rejects(claim('supB',id(304),first),/اكتمل عدد الفائزات/);
  await assert.rejects(act('sup',key,item.revision,'deliver'),/غير مسموح/);
  await assert.rejects(decide(key,true),/تجهيز/);
  await act('cap1',key,item.revision,'deliver');
  await act('cap1',key,item.revision,'deliver');
  assert.equal(await held(key),0);
  assert.equal(await stock(),qty-1);
  assert.equal(await count('select count(*) n from naturecare_private.reward_delivery_payments where claim_id=$1',[key]),1);
  assert.equal((await call('sup','select supervisor_points()')).claims.find(x=>x.id===key).stage,'fulfilled');
  assert.equal(await count('select count(*) n from naturecare_private.supervisor_point_uses where claim_id=$1',[key]),0);
  assert.equal(await count("select count(*) n from naturecare_private.leader_notices where user_id=$1 and ref_id=$2 and body like '%تم الاستلام%'",[me,key]),1);
 });

 await t.test('A return blocks both delivery and direct approval, then a proven return releases stock exactly once',async()=>{
  const qualifying=await sale();
  const productGoal=await goal(product,{target:2}),giftGoal=await goal(gift,{target:2});
  const before=await remaining(product),beforeGift=await remaining(gift);
  await claim('sup',id(310),productGoal);await claim('sup',id(311),giftGoal);
  await c.giveBack(qualifying);
  await assert.rejects(act('cap1',id(310),1,'deliver'),/تغير استحقاق/);
  await assert.rejects(decide(id(311),true),/تغير استحقاق/);
  await assert.rejects(act('admin',id(311),0,'prepare','',id(2)),/تغير استحقاق/);
  await assert.rejects(act('admin',id(310),1,'returned',null),/إثبات/);
  assert.equal(await held(id(310)),1);
  await act('admin',id(310),1,'returned','أُعيدت القطعة');
  await act('admin',id(310),1,'returned','أُعيدت القطعة');
  await decide(id(311),false);await decide(id(311),false);
  assert.equal(await held(id(310)),0);
  assert.equal(await remaining(product),before);
  assert.equal(await remaining(gift),beforeGift);
  assert.equal((await award(productGoal)).claim_id,null);
  assert.equal(await count('select count(*) n from naturecare_private.reward_delivery_payments where claim_id=$1',[id(310)]),0);
  await sale();
  await assert.rejects(claim('sup',id(310),productGoal),/مرجع استبدال/);
  await claim('sup',id(312),giftGoal);
  await decide(id(312),true);await decide(id(312),true);
  assert.equal(await remaining(gift),beforeGift-1);
  assert.equal((await award(giftGoal)).claim_id,id(312));
 });

 await t.test('A refused prize frees its place, while one person receiving both a credit voucher and a gift occupies one place',async()=>{
  const g=await goal(gift,{cap:1});
  await claim('Mira',id(320),g);
  assert.equal((await award(g)).winner_available,false);
  await assert.rejects(claim('sup',id(321),g),/اكتمل عدد الفائزات/);
  await decide(id(320),false);
  assert.equal((await award(g)).winner_available,true);
  await claim('sup',id(321),g);
  const combined=await goal(gift,{cap:1,voucher:true});
  const refresh=actor=>call(actor,'select marketer_club_refresh()');
  assert.ok((await refresh('sup')).vouchers.some(v=>v.goal_id===combined));
  await claim('sup',id(322),combined);
  assert.equal((await award(combined)).winner_available,true);
  assert.equal((await refresh('Mira')).vouchers.some(v=>v.goal_id===combined),false);
  await assert.rejects(claim('Mira',id(323),combined),/اكتمل عدد الفائزات/);
  await decide(id(322),false);
  await assert.rejects(claim('Mira',id(323),combined),/اكتمل عدد الفائزات/);
  const reverse=await goal(gift,{cap:1,voucher:true});
  await claim('Mira',id(324),reverse);
  assert.equal((await refresh('sup')).vouchers.some(v=>v.goal_id===reverse),false);
  assert.ok((await refresh('Mira')).vouchers.some(v=>v.goal_id===reverse));
 });

 await t.test('A gift stays pending through preparation and dispatch, then delivery revalidates the assigned supervisor',async()=>{
  const g=await goal(gift,{team:c.teams.A});
  await claim('sup',id(330),g);
  assert.equal((await act('admin',id(330),0,'prepare','',id(2))).stage,'preparing');
  assert.equal((await act('admin',id(330),1,'dispatch')).stage,'with_captain');
  await raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[who('supB').uid,c.teams.A]);
  await assert.rejects(act('cap1',id(330),2,'deliver'),/تغير استحقاق/);
  await raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[me,c.teams.A]);
  assert.equal((await act('cap1',id(330),2,'deliver')).stage,'fulfilled');
 });

 await t.test('A store voucher configured as the non-cash prize retains its reviewed terms and owner',async()=>{
  const [r]=await raw(`insert into public.marketer_rewards(name,kind,points,quantity,active,voucher_kind,voucher_value,voucher_terms)
    values('قسيمة المتجر','voucher',100,2,true,'invoice_percent',10,$1) returning *`,
    [JSON.stringify({valid_days:30,channels:['customer','personal'],max_invoice:10000})]);
  const g=await goal(r.id);
  const expected={kind:r.voucher_kind,value:10,terms:r.voucher_terms};
  await assert.rejects(claim('sup',id(340),g,{expected_voucher:{...expected,value:11}}),/تغيّرت شروط/);
  await claim('sup',id(340),g,{expected_voucher:expected});
  await raw('update marketer_rewards set voucher_value=20 where id=$1',[r.id]);
  await decide(id(340),true);await decide(id(340),true);
  const vouchers=actor=>call(actor,'select marketer_reward_vouchers()');
  const mine=(await vouchers('sup')).filter(v=>v.id===id(340));
  assert.deepEqual(mine.map(v=>[v.value,v.kind]),[[10,'invoice_percent']]);
  assert.equal((await vouchers('supB')).some(v=>v.id===id(340)),false);
  assert.equal((await vouchers('Mira')).some(v=>v.id===id(340)),false);
 });
});
