const assert=require('node:assert/strict');
const {test}=require('node:test');
const {randomUUID}=require('node:crypto');
const {company,id}=require('./goals-fixture.cjs');
test('a new admin cannot silently save a cash prize as points on an old backend',async()=>{
 const {clubApi}=await import('../console-club-api.js');let calls=0,writes=0;
 const api=clubApi({async rpc(name,args){assert.equal(name,'admin_monthly_activity_save');calls++;
  if(args.p_prize_contract===1)throw Error('PGRST202 Could not find the function in the schema cache');
  writes++;return 'legacy-points-draft';}});
 await assert.rejects(api.saveMonthlyActivity({reward_kind:'cash',reward_value:500}),/حدّثي خادم الجوائز/);
 assert.equal(calls,1);assert.equal(writes,0);
 assert.equal(await api.saveMonthlyActivity({reward_kind:'points',reward_points:36}),'legacy-points-draft');
 assert.equal(calls,2);assert.equal(writes,1);
});
test('monthly/store prizes share actual wallet, voucher and fulfilment contracts',async t=>{
 const c=await company('prizeexpansion');const {call,raw,who}=c;
 try{
 await c.marketer('Mira',id(8800),id(8801),'Mira','0900000801',c.teams.A,'sup');
 await raw('insert into public.subscription_owners(user_id) values($1)',[who('admin').uid]);
 const member=who('Mira').uid;
 const [m]=await raw('select id from public.marketer_memberships where auth_user_id=$1',[member]);
 const terms={valid_days:30,channels:['customer','personal']};
 const recipient={name:'Award recipient',phone:'0933111111',address:'Mazza acceptance address',province_id:c.province,area_id:c.area};
 const use=async(kind,v)=>{
  if(kind==='product_delivery'){
   const f=await call('Mira','select marketer_reward_product_claim($1,$2)',[v,JSON.stringify(recipient)]);
   assert.equal(f.stage,'with_captain');
   const retry=await call('Mira','select marketer_reward_product_claim($1,$2)',[v,JSON.stringify(recipient)]);assert.equal(retry.claim_id,f.claim_id);
   await call('cap1',"select club_reward_action($1,$2,'deliver',null,'')",[f.claim_id,f.revision]);
   assert.equal((await raw('select count(*)::int n from naturecare_private.reward_delivery_payments where claim_id=$1',[f.claim_id]))[0].n,1);return;
  }
  const items=[{product_id:id(1),qty:1,profit:2},{reward_voucher:v}];
  if(kind==='product_credit'){
   await raw('update public.commerce_settings set personal_orders_enabled=true where id');
   const q=await call('Mira','select personal_order_quote($1,$2,$3)',[c.teams.A,c.area,JSON.stringify(items)]);
   assert.ok(Number(q.discount)>0);
   await call('Mira','select personal_order_submit($1,$2,$3,$4,$5,$6)',[randomUUID(),q.revision,c.teams.A,c.area,JSON.stringify(recipient),JSON.stringify(items)]);
  }else{
   const q=await call('Mira','select commerce_quote_order($1,$2,$3)',[c.province,c.area,JSON.stringify(items)]);
   assert.ok(q.reward_voucher);
   await call('Mira','select commerce_submit_order($1,$2,$3,$4,$5,$6)',[randomUUID(),q.revision,c.province,c.area,JSON.stringify(recipient),JSON.stringify(items)]);
  }
  assert.equal((await call('Mira','select marketer_reward_vouchers()')).find(x=>x.id===v).state,'used');
 };
 const variants=[['cash',500,{}],['delivery_min',1,{...terms,min_products:5,provinces:[c.province]}],['gift_min',1,{...terms,min_products:5,product_id:id(1),units:1}],['product_delivery',1,{...terms,channels:['personal'],product_id:id(1),units:1,provinces:[c.province]}],['invoice_percent',10,{...terms,max_invoice:10000}],['product_amount',5,{...terms,min_unit:10}],['product_credit',5,{...terms,channels:['personal']}]];
 for(const [kind,value,rt] of variants)await t.test('monthly '+kind+' issues once and keeps its source',async()=>{
 const config={operation:randomUUID(),title:'حملة '+kind,description:'',starts_at:new Date(Date.now()-3600000).toISOString(),ends_at:new Date(Date.now()+86400000).toISOString(),claim_until:new Date(Date.now()+172800000).toISOString(),reward_kind:kind,reward_value:value,reward_terms:rt,reward_label:'جائزتك',reward_days:30,capacity:10,steps:[{title:'طلب واحد',metric:'orders',target:1}]};
 await assert.rejects(call('admin','select public.admin_monthly_activity_save($1,0)',[JSON.stringify(config)]),/عقد جائزة/);
 const a=await call('admin','select public.admin_monthly_activity_save($1,1)',[JSON.stringify(config)]);
 await call('admin','select public.admin_monthly_activity_set_state($1,$2)',[a,'active']);
 assert.equal((await call('Mira','select public.marketer_monthly_activity()')).status,'none','old tabs must not label a non-points prize as points');
 await assert.rejects(call('Mira',"select public.marketer_monthly_activity('claim',$1)",[a]),/حدّثي/);
 await call('Mira','select public.marketer_monthly_activity_prizes($1,$2)', ['start',a]);
 await c.sell('Mira',randomUUID());
 const first=await call('Mira','select public.marketer_monthly_activity_prizes($1,$2)', ['claim',a]);
 const again=await call('Mira','select public.marketer_monthly_activity_prizes($1,$2)', ['claim',a]);
 assert.equal(first.status,'claimed');assert.deepEqual(first.reward,again.reward);assert.equal(first.reward.kind,kind);
 if(kind==='cash'){const [row]=await raw('select count(*)::int n,sum(amount)::numeric v from naturecare_private.ledger_entries where ref_id=$1',[first.reward.id]);assert.equal(row.n,1);assert.equal(Number(row.v),500);}
 else{const rows=await call('Mira','select public.marketer_reward_vouchers()');const v=rows.find(x=>x.id===first.reward.id);assert.equal(v.source,'monthly');assert.equal(v.kind,kind);assert.equal(v.state,'active');await use(kind,v.id);}
 await call('admin','select public.admin_monthly_activity_set_state($1,$2)',[a,'closed']);
 });
 await t.test('store coupon is snapshotted, reviewed, issued once and rejected points return',async()=>{
 await call('admin','select public.admin_club_adjust_points($1,1000,$2,null,$3)',[m.id,'اختبار معزول',randomUUID()]);

 const [r]=await raw("insert into public.marketer_rewards(name,kind,points,quantity,active,voucher_kind,voucher_value,voucher_terms) values('قسيمة المتجر','voucher',100,2,true,'invoice_percent',10,$1) returning *",[JSON.stringify({...terms,max_invoice:10000})]);
 const recipient={expected_voucher:{kind:r.voucher_kind,value:Number(r.voucher_value),terms:r.voucher_terms}};
 const [before]=await raw('select sum(remaining)::int n from naturecare_private.marketer_point_lots where member_id=$1',[m.id]);
 const claim=randomUUID();
 await assert.rejects(call('Mira','select public.marketer_club_redeem($1,$2,100,$3)',[claim,r.id,JSON.stringify({expected_voucher:{}})]),/تغيّرت/);
 await call('Mira','select public.marketer_club_redeem($1,$2,100,$3)',[claim,r.id,JSON.stringify(recipient)]);
 assert.equal((await call('Mira','select public.marketer_reward_vouchers()')).some(x=>x.id===claim),false);
 await raw('update public.marketer_rewards set voucher_value=20 where id=$1',[r.id]);
 await call('admin','select public.admin_marketer_reward_decision($1,true,$2)',[claim,'اعتماد القسيمة']);
 await call('admin','select public.admin_marketer_reward_decision($1,true,$2)',[claim,'إعادة المحاولة']);
 const voucher=(await call('Mira','select public.marketer_reward_vouchers()')).find(x=>x.id===claim);
 assert.equal(voucher.source,'store');assert.equal(Number(voucher.value),10);
 const reject=randomUUID();const [fresh]=await raw('select * from public.marketer_rewards where id=$1',[r.id]);
 await call('Mira','select public.marketer_club_redeem($1,$2,100,$3)',[reject,r.id,JSON.stringify({expected_voucher:{kind:fresh.voucher_kind,value:Number(fresh.voucher_value),terms:fresh.voucher_terms}})]);
 await call('admin','select public.admin_marketer_reward_decision($1,false,$2)',[reject,'رفض الاختبار']);
 const [balance]=await raw('select sum(remaining)::int n from naturecare_private.marketer_point_lots where member_id=$1',[m.id]);assert.equal(balance.n,before.n-100);
 assert.equal((await call('Mira','select public.marketer_reward_vouchers()')).some(x=>x.id===reject),false);
 });
 for(const [kind,value,vt] of variants.filter(([k])=>k!=='cash'))await t.test('store '+kind+' can be approved and used',async()=>{
 const [r]=await raw("insert into public.marketer_rewards(name,kind,points,quantity,active,voucher_kind,voucher_value,voucher_terms) values($1,'voucher',10,1,true,$2,$3,$4) returning *",['قسيمة '+kind,kind,value,JSON.stringify(vt)]);
 const claim=randomUUID();await call('Mira','select marketer_club_redeem($1,$2,10,$3)',[claim,r.id,JSON.stringify({expected_voucher:{kind,value,terms:r.voucher_terms}})]);
 await call('admin','select admin_marketer_reward_decision($1,true,$2)',[claim,'قبول معزول']);
 await use(kind,claim);
 });

 }finally{await c.db.close();}
});
