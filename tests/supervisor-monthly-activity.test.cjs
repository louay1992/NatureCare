const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {company,id}=require('./goals-fixture.cjs');

test('Monthly activity uses personal sales evidence for supervisors and the existing shared campaign capacity',async t=>{
 const c=await company('supmonth',undefined,{availability:true});
 t.after(()=>c.db.close());
 const {call,raw,count,who}=c;
 await c.marketer('Mira',id(100),id(101),'Mira','0900000401',c.teams.A,'sup');
 await raw('insert into public.subscription_owners(user_id) values($1)',[who('admin').uid]);
 const me=who('sup').uid;
 const steps=[{title:'طلب واحد',metric:'orders',target:1}];
 const state=(campaign,s)=>call('admin','select admin_monthly_activity_set_state($1,$2)',[campaign,s]);
 const publish=async(config)=>{
  const campaign=await call('admin','select admin_monthly_activity_save($1,2)',[JSON.stringify({
    operation:randomUUID(),title:'نشاط الشهر',description:'',starts_at:new Date(Date.now()-3600000).toISOString(),
    ends_at:new Date(Date.now()+86400000).toISOString(),claim_until:new Date(Date.now()+172800000).toISOString(),
    reward_label:'جائزة الشهر',reward_days:17,capacity:2,steps,...config})]);
  await state(campaign,'active');
  return campaign;
 };
 const act=(action='view',campaign=null,step=null,actor='sup')=>call(actor,'select marketer_monthly_activity_prizes($1,$2,$3)',[action,campaign,step]);
 const sell=async(actor='sup',delivered=true)=>{
  const items=JSON.stringify([{product_id:id(1),qty:1,profit:2}]);
  const q=await call(actor,'select supervisor_quote_sale($1,$2,$3)',[c.province,c.area,items]);
  const order=await call(actor,'select supervisor_submit_sale($1,$2,$3,$4,$5,$6)',
    [randomUUID(),q.revision,c.province,c.area,JSON.stringify({name:'Sam',phone:'0933111111',address:'Mazza test'}),items]);
  if(delivered)await c.deliver(order);
  return order;
 };
 const verify=async campaign=>{
  const first=await act('claim',campaign);
  assert.equal(first.status,'claimed');
  assert.deepEqual((await act('claim',campaign)).reward,first.reward);
  const ref=first.reward.id;
  assert.equal(await count('select count(*) n from naturecare_private.monthly_activity_members where member_id is null and supervisor_auth_id=$1 and id=$2 and claimed_at is not null',[me,ref]),1);
  assert.equal(await count("select count(*) n from naturecare_private.leader_notices where user_id=$1 and kind='points' and ref_id=$2",[me,ref]),1);
  assert.notEqual((await act('view',campaign,null,'supB')).reward?.id,ref);
  assert.notEqual((await act('view',campaign,null,'Mira')).reward?.id,ref);
  return ref;
 };

 await t.test('Shared slots, separate proof, sold-out alternatives, returns and one wallet receipt',async()=>{
  const campaign=await publish({reward_kind:'cash',reward_value:500,steps:[...steps,
   {title:'بيع الزيت',metric:'product',product_id:id(4),target:1,
    alternative:{title:'بيع الورد',metric:'product',product_id:id(1),target:1}}]});
  try{
   assert.equal((await act()).status,'ready');
   await assert.rejects(act('start',campaign,null,'manager'),{code:'42501'});
   assert.equal((await call('sup','select marketer_monthly_activity()')).status,'none');
   await assert.rejects(call('sup',"select marketer_monthly_activity('start',$1)",[campaign]),{code:'PT409'});
   await sell(); // Prior to activation, this order cannot count.
   assert.equal((await act('start',campaign)).task.confirmed,0);
   assert.equal((await act('start',campaign)).task.confirmed,0);
   assert.equal((await act('start',campaign,null,'Mira')).status,'active');
   assert.equal((await act('start',campaign,null,'supB')).status,'full');
   assert.equal((await call('admin','select admin_monthly_activities()'))[0].enrolled,2);
   await c.sell('Mira',id(894));
   await sell('supB');
   assert.equal((await act()).task.confirmed,0);
   assert.equal((await act('view',campaign,null,'Mira')).status,'scratch');
   const pending=await sell('sup',false);
   assert.equal((await act()).task.pending,1);
   await c.deliver(pending);
   assert.equal((await act()).status,'scratch');
   assert.equal((await act('choose_primary',campaign,2)).task.choice,'primary');
   await raw('update stock set qty=0 where product_id=$1 and warehouse_id=$2',[id(4),id(3)]);
   assert.equal((await act()).task.rescue.title,'بيع الورد');
   const rescued=await act('rescue',campaign,2);
   assert.equal(rescued.task.choice,'alternative');
   assert.deepEqual((await act('rescue',campaign,2)).task,rescued.task);
   const returned=await sell();
   assert.equal((await act()).status,'reward');
   await c.giveBack(returned);
   assert.equal((await act('claim',campaign)).status,'active');
   const retained=await sell();
   const before=await c.balance('sup');
   const ref=await verify(campaign);
   assert.equal(await c.balance('sup'),before+500);
   assert.equal(await count("select count(*) n from naturecare_private.ledger_entries where user_id=$1 and role='supervisor' and kind='admin_reward' and amount=500 and ref_id=$2",[me,ref]),1);
   const [{claim_proof}]=await raw('select claim_proof from naturecare_private.monthly_activity_members where id=$1',[ref]);
   assert.deepEqual(claim_proof.map(s=>s.orders),[[pending],[retained]]);
   assert.equal((await call('admin','select admin_monthly_activities()'))[0].claimed,1);
  }finally{await state(campaign,'closed');}
 });

 const terms={valid_days:30,channels:['customer','personal']};
 const variants=[
  ['delivery_min',1,{...terms,min_products:5,provinces:[c.province]}],
  ['gift_min',1,{...terms,min_products:5,product_id:id(1),units:1}],
  ['product_delivery',1,{...terms,channels:['personal'],product_id:id(1),units:1,provinces:[c.province]}],
  ['invoice_percent',10,{...terms,max_invoice:10000}],
  ['product_amount',5,{...terms,min_unit:10}],
  ['product_credit',5,{...terms,channels:['personal']}],
 ];
 for(const [kind,value,conditions] of variants)await t.test('Monthly entitlement · '+kind,async()=>{
  const campaign=await publish({reward_kind:kind,reward_value:value,reward_terms:conditions});
  try{
   assert.equal((await act('start',campaign)).status,'active');
   await sell();
   const ref=await verify(campaign);
   const [voucher]=await raw(`select id,kind,value,supervisor_auth_id,member_id,terms from naturecare_private.reward_vouchers
    where monthly_entry_id=$1`,[ref]);
   assert.equal(voucher.supervisor_auth_id,me);
   assert.equal(voucher.member_id,null);
   assert.equal(voucher.id,ref);
   assert.equal(voucher.kind,kind);
   assert.equal(Number(voucher.value),value);
   assert.equal(voucher.terms.valid_days,30);
   const receipt=async actor=>(await call(actor,'select marketer_reward_vouchers()')).find(v=>v.id===ref);
   assert.equal(await receipt('Mira'),undefined);
   assert.equal(await receipt('supB'),undefined);
   assert.equal((await receipt('sup')).source,'monthly');
   assert.equal((await receipt('sup')).state,'active');
   const customer=JSON.stringify({name:'Sam',phone:'0933111111',address:'Mazza test',province_id:c.province,area_id:c.area});
   const items=JSON.stringify([{product_id:id(1),qty:1,profit:2},{reward_voucher:ref}]);
   if(kind==='product_delivery'){
    const claim=actor=>call(actor,'select marketer_reward_product_claim($1,$2)',[ref,customer]);
    await assert.rejects(claim('supB'));
    const result=await claim('sup');
    assert.equal(result.stage,'with_captain');
    assert.equal((await claim('sup')).claim_id,result.claim_id);
    await call('cap1',"select club_reward_action($1,$2,'deliver',null,'')",[result.claim_id,result.revision]);
   }else if(kind==='product_credit'){
    await raw('update commerce_settings set personal_orders_enabled=true where id');
    const q=await call('sup','select personal_order_quote($1,$2,$3)',[c.teams.A,c.area,items]);
    assert.ok(q.discount>0);
    await call('sup','select personal_order_submit($1,$2,$3,$4,$5,$6)',[randomUUID(),q.revision,c.teams.A,c.area,customer,items]);
   }else{
    const preview=actor=>call(actor,'select supervisor_quote_sale($1,$2,$3)',[c.province,c.area,items]);
    await assert.rejects(preview('supB'));
    const q=await preview('sup');
    assert.ok(q.reward_voucher);
    await call('sup','select supervisor_submit_sale($1,$2,$3,$4,$5,$6)',[randomUUID(),q.revision,c.province,c.area,customer,items]);
    await assert.rejects(preview('sup'));
   }
   assert.equal((await receipt('sup')).state,'used');
  }finally{await state(campaign,'closed');}
 });

 await t.test('An earned points prize stays reachable when a new campaign opens and uses the configured expiry',async()=>{
  const prior=await publish({reward_kind:'points',reward_points:36});
  assert.equal((await call('sup',"select marketer_monthly_activity('start',$1)",[prior])).status,'active');
  await sell();
  await state(prior,'closed');
  const current=await publish({reward_kind:'points',reward_points:100});
  const old=await act();
  assert.equal(old.campaign.id,prior);
  assert.equal(old.current_campaign_id,current);
  const before=await call('sup','select supervisor_points()');
  const ref=await verify(prior);
  assert.equal((await call('sup','select supervisor_points()')).available,before.available+36);
  assert.equal(await count(`select count(*) n from naturecare_private.supervisor_bonus_lots b
    join naturecare_private.monthly_activity_members e on e.id::text=b.ref_id
    where b.user_id=$1 and b.kind='monthly' and e.id=$2 and b.points=36 and b.expires_at=e.claimed_at+interval '17 days'`,[me,ref]),1);
  assert.equal(await count('select count(*) n from naturecare_private.marketer_point_adjustments where operation_id=$1',[ref]),0);
  assert.equal(await count('select count(*) n from public.marketer_memberships where auth_user_id=$1',[me]),0);
  assert.equal((await act()).campaign.id,current);
 });
});
