// Delivery incentive cycles and tier plans (owner, 13 December 2026).
// The console has one section to set everything and another to follow up. Every tier is set there: the delivered ratio
// it needs, the amount for every delivered order and a one-time bonus on reaching it. Below the first tier a captain is
// «غير مصنف». One plan serves every captain, and a captain may have his own. A cycle starts the moment the incentive is
// activated from the console and runs for one month from that moment; it then waits for review and payout, and a new
// cycle starts only when it is activated again.
// Runs on the real migration chain (PGlite).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');
const {installPeerStorageFixture}=require('./captain-peer-storage-fixture.cjs');

const emails={admin:'cyc-admin@test',viewer:'cyc-viewer@test',writer:'cyc-writer@test',cashier:'cyc-cashier@test',
 sami:'cyc-sami@test',nour:'cyc-nour@test',rami:'cyc-rami@test'};
const C={sami:id(2),nour:id(6),rami:id(7)};
const PLAN=[{key:'bronze',min:80,per_order:500,bonus:10000},{key:'silver',min:85,per_order:750,bonus:20000},
 {key:'gold',min:90,per_order:1000,bonus:40000},{key:'platinum',min:96.5,per_order:1500,bonus:80000}];

async function setup(){
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 await bootstrap(db,{beforeMigration:async name=>{if(name.endsWith('_captain_payment_requests.sql'))await installPeerStorageFixture(db);}});
 for(const e of Object.values(emails))await seedAccount(db,e);
 await db.exec(`insert into admins(email,auth_user_id,name) values('${emails.admin}','${userId(emails.admin)}','Lina');
  insert into admins(email,auth_user_id,perms) values('${emails.viewer}','${userId(emails.viewer)}','{console:incentives:read}'),
   ('${emails.writer}','${userId(emails.writer)}','{console:incentives:write}'),
   ('${emails.cashier}','${userId(emails.cashier)}','{console:incentives:write,console:finance:write}');
  insert into warehouses(id,name) values('${id(3)}','W1');
  insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
   ('${C.sami}','Sami','0944000001','${emails.sami}','${id(3)}','${userId(emails.sami)}',0),
   ('${C.nour}','Nour','0944000002','${emails.nour}','${id(3)}','${userId(emails.nour)}',0),
   ('${C.rami}','Rami','0944000003','${emails.rami}','${id(3)}','${userId(emails.rami)}',0);`);
 const as=async role=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[role])]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 return {db,as,one,raw};
}

test('the administration sets every tier: the delivered ratio it needs, the amount per order and the bonus on reaching it',async()=>{
 const {db,as,one}=await setup();
 try{
  await as('writer');
  const p=await one('select admin_incentive_plan_set($1::jsonb,72,$2)',[JSON.stringify(PLAN),'خطة الشتاء']);
  assert.deepEqual(p.tiers.map(t=>[t.key,t.name,Number(t.min_percent),Number(t.per_order),Number(t.bonus)]),
   [['bronze','البرونزية',80,500,10000],['silver','الفضية',85,750,20000],['gold','الذهبية',90,1000,40000],['platinum','البلاتينية',96.5,1500,80000]]);
  assert.equal(Number(p.tiers[3].min),0.965,'the threshold as a fraction, compared with the ratio before rounding');
  assert.equal(p.sla_hours,72);
  assert.equal(p.history[0].note,'خطة الشتاء');
  const set=(tiers,sla=48)=>one('select admin_incentive_plan_set($1::jsonb,$2,null)',[JSON.stringify(tiers),sla]);
  const swap=(i,patch)=>PLAN.map((t,j)=>j===i?{...t,...patch}:t);
  for(const [tiers,message] of [
   [PLAN.slice(0,3),'جدول الباقات يضم البرونزية والفضية والذهبية والبلاتينية بالترتيب'],
   [[PLAN[1],PLAN[0],PLAN[2],PLAN[3]],'جدول الباقات يضم البرونزية والفضية والذهبية والبلاتينية بالترتيب'],
   [swap(0,{min:0}),'نسبة الباقة تكون بين 1% و100%'],
   [swap(3,{min:100.5}),'نسبة الباقة تكون بين 1% و100%'],
   [swap(2,{min:85}),'نسبة كل باقة أعلى من التي قبلها'],
   [swap(1,{per_order:-1}),'المبالغ أرقام موجبة'],
   [swap(1,{bonus:1.005}),'المبالغ أرقام موجبة'],
   [swap(2,{per_order:700}),'الباقة الأعلى لا تدفع أقل من التي قبلها'],
   [swap(2,{bonus:15000}),'الباقة الأعلى لا تدفع أقل من التي قبلها']])
   await assert.rejects(set(tiers),new RegExp(message),JSON.stringify(tiers));
  await assert.rejects(set(PLAN,0),/مهلة التوصيل تكون بين ساعة واحدة و720 ساعة/);
  await as('viewer');
  assert.equal(Number((await one('select admin_incentive_plan()')).tiers[0].per_order),500,'reading staff read the plan');
  await assert.rejects(set(PLAN),/لا صلاحية لتعديل حوافز التوصيل/);
 }finally{await db.close();}
});

test('activating starts a cycle at that moment for a month, with the plan fixed in it; a running cycle is not restarted',async()=>{
 const {db,as,one,raw}=await setup();
 try{
  await as('writer');
  const empty=await one('select admin_incentive_activate($1::uuid[],null)',[[C.sami]]);
  assert.deepEqual(empty.skipped.map(s=>s.reason),['no_amounts'],'a plan that pays nothing is not activated');
  await one('select admin_incentive_plan_set($1::jsonb,72,null)',[JSON.stringify(PLAN)]);
  const r=await one('select admin_incentive_activate($1::uuid[],$2)',[[C.sami,C.nour],'بداية الشتاء']);
  assert.deepEqual(r.started.map(s=>s.captain_id).sort(),[C.sami,C.nour].sort());
  const [cy]=await raw(`select sla_hours,plan_source,tiers->3->>'min' platinum,
    ends_at=naturecare_private.incentive_cycle_end(starts_at) month_long, now()-starts_at<interval '1 minute' started_now
    from naturecare_private.captain_incentive_cycles where captain_id=$1`,[C.sami]);
  assert.deepEqual([cy.sla_hours,cy.plan_source,Number(cy.platinum),cy.month_long,cy.started_now],[72,'global',96.5,true,true]);
  await as('writer');
  await one('select admin_incentive_plan_set($1::jsonb,24,null)',[JSON.stringify(PLAN.map(t=>({...t,per_order:t.per_order*2})))]);
  const again=await one('select admin_incentive_activate($1::uuid[],null)',[[C.sami,C.rami]]);
  assert.deepEqual(again.skipped.map(s=>[s.captain_id,s.reason]),[[C.sami,'running']],'his cycle has not ended yet');
  assert.deepEqual(again.started.map(s=>s.captain_id),[C.rami]);
  const [kept]=await raw(`select sla_hours,tiers->0->>'per_order' per_order from naturecare_private.captain_incentive_cycles where captain_id=$1`,[C.sami]);
  assert.deepEqual([kept.sla_hours,Number(kept.per_order)],[72,500],'a plan change never touches a running cycle');
  const [notice]=await raw(`select title from notifications where captain_id=$1 and kind='incentive_cycle'`,[C.nour]);
  assert.match(notice.title,/بدأت دورة حوافز التوصيل/);
  await as('sami');
  const mine=await one('select captain_incentives()');
  assert.deepEqual([mine.state,mine.tiers.length,Number(mine.tiers[3].bonus)],['open',4,80000]);
  for(const c of [mine.cycle,...mine.history])
   assert.deepEqual(['activated_by','note'].filter(k=>k in c),[],'the captain never reads who activated his cycle or the administration note');
  await assert.rejects(one('select admin_incentive_activate($1::uuid[],null)',[[C.sami]]),/صلاحية/);
 }finally{await db.close();}
});

test('a captain may have his own plan or his own delivery time; removing them returns him to the shared plan',async()=>{
 const {db,as,one,raw}=await setup();
 try{
  await as('writer');
  await one('select admin_incentive_plan_set($1::jsonb,48,null)',[JSON.stringify(PLAN)]);
  const own=PLAN.map(t=>({...t,per_order:t.per_order+250}));
  let p=await one('select admin_incentive_captain_plan_set($1,$2::jsonb,null,$3)',[C.sami,JSON.stringify(own),'منطقة بعيدة']);
  let sami=p.captains.find(c=>c.captain_id===C.sami);
  assert.deepEqual([sami.custom,Number(sami.tiers[0].per_order),sami.sla_hours],[true,750,null]);
  p=await one('select admin_incentive_captain_plan_set($1,null,$2,null)',[C.nour,24]);
  const nour=p.captains.find(c=>c.captain_id===C.nour);
  assert.deepEqual([nour.custom,nour.tiers,nour.sla_hours],[true,null,24],'only the delivery time is his own');
  await assert.rejects(one('select admin_incentive_captain_plan_set($1,$2::jsonb,null,null)',[C.rami,JSON.stringify(PLAN.slice(1))]),/بالترتيب/);
  await assert.rejects(one('select admin_incentive_captain_plan_set($1,null,$2,null)',[C.rami,0]),/ساعة/);
  await one('select admin_incentive_activate($1::uuid[],null)',[[C.sami,C.nour]]);
  const cycles=await raw(`select captain_id,plan_source,sla_hours,tiers->0->>'per_order' per_order from naturecare_private.captain_incentive_cycles`);
  const by=Object.fromEntries(cycles.map(c=>[c.captain_id,[c.plan_source,c.sla_hours,Number(c.per_order)]]));
  assert.deepEqual(by[C.sami],['captain',48,750]);
  assert.deepEqual(by[C.nour],['global',24,500]);
  await as('writer');
  p=await one('select admin_incentive_captain_plan_set($1,null,null,null)',[C.sami]);
  sami=p.captains.find(c=>c.captain_id===C.sami);
  assert.equal(sami.custom,false,'both left out: he follows the shared plan again');
  assert.equal(p.history.filter(h=>h.captain_id===C.sami).length,2,'each change keeps the old and new values, the actor and the date');
 }finally{await db.close();}
});

test('the final tier pays its amount for every delivered order plus its own bonus, once; below the first tier the captain is unclassified',async()=>{
 const {db,as,one,raw}=await setup();
 try{
  await as('writer');
  await one('select admin_incentive_plan_set($1::jsonb,48,null)',[JSON.stringify(PLAN)]);
  await one('select admin_incentive_activate($1::uuid[],null)',[[C.sami]]);
  // Orders of the last minutes count once the cycle began a day earlier.
  const cycle=(await raw(`update naturecare_private.captain_incentive_cycles set starts_at=now()-interval '1 day' where captain_id=$1 returning id`,[C.sami]))[0].id;
  const add=(n,status)=>raw(`insert into orders(customer_name,customer_phone,captain_id,status,items_total,list_total,total,created_at,delivered_at,status_at,cancelled_by)
   select 'Fixture '||gen_random_uuid(),'0933','${C.sami}','${status}',1,1,1,now()-interval '2 minutes',${status==='delivered'?"now()-interval '1 minute'":'null'},now()-interval '1 minute',
    ${status==='cancelled'?"'captain'":'null'} from generate_series(1,${n}) g`);
  const summary=async()=>(await raw('select naturecare_private.incentive_summary($1,now()) s',[cycle]))[0].s;
  await add(7,'delivered');await add(3,'cancelled');
  let s=await summary();
  assert.deepEqual([s.state_reason,s.tier,Number(s.expected),Number(s.target_first)],['below_first',null,0,0.8],'70%: unclassified, nothing yet');
  await add(83,'delivered');await add(7,'cancelled');
  s=await summary();
  assert.deepEqual([s.tier.key,Number(s.per_order),Number(s.orders_amount),Number(s.bonus),Number(s.expected)],['gold',1000,90000,40000,130000],
   '90 of 100: gold, 1,000 for each of the 90 orders and the gold bonus once, not the bronze and silver bonuses too');
  await add(110,'delivered');
  s=await summary();
  assert.equal(s.tier.key,'gold','200 of 210 is 95.2%, under the 96.5% the platinum tier needs');
  assert.deepEqual([s.next_tier.key,s.needed_next],['platinum',3]);
  await as('sami');
  const celebration=await one('select captain_incentive_celebration($1)',['phone-a']);
  assert.deepEqual([celebration.tier.key,Number(celebration.bonus),Number(celebration.per_order),celebration.cycle_id],['gold',40000,1000,cycle]);
 }finally{await db.close();}
});

test('after a cycle ends it waits for review and payout; the statement carries the bonus; a new activation starts a new cycle',async()=>{
 const {db,as,one,raw}=await setup();
 try{
  await as('rami');
  const none=await one('select captain_incentives()');
  assert.deepEqual([none.state,none.cycle],['inactive',null],'no cycle yet: the screen says the incentive is not active');
  await as('writer');
  await one('select admin_incentive_plan_set($1::jsonb,48,null)',[JSON.stringify(PLAN)]);
  await one('select admin_incentive_activate($1::uuid[],null)',[[C.sami,C.nour]]);
  const cycle=(await raw(`select id from naturecare_private.captain_incentive_cycles where captain_id=$1`,[C.sami]))[0].id;
  await as('writer');
  await assert.rejects(one('select admin_incentive_prepare($1)',[cycle]),/بعد نهاية الدورة/);
  // The cycle ran from 40 days ago to 10 days ago: 17 deliveries and 3 captain cancellations make 85%, silver.
  await raw(`update naturecare_private.captain_incentive_cycles set starts_at=now()-interval '40 days',
    ends_at=now()-interval '10 days' where id=$1`,[cycle]);
  await raw(`insert into orders(customer_name,customer_phone,captain_id,status,items_total,list_total,total,created_at,delivered_at,status_at)
   select 'Fixture '||gen_random_uuid(),'0933','${C.sami}','delivered',1,1,1,now()-interval '20 days',now()-interval '20 days',now()-interval '20 days'
   from generate_series(1,17)`);
  await raw(`insert into orders(customer_name,customer_phone,captain_id,status,items_total,list_total,total,created_at,status_at,cancelled_by)
   select 'Fixture '||gen_random_uuid(),'0933','${C.sami}','cancelled',1,1,1,now()-interval '20 days',now()-interval '20 days','captain'
   from generate_series(1,3)`);
  await as('viewer');
  let board=await one('select admin_incentive_board(null,null,null,50,0)');
  const row=board.rows.find(r=>r.captain_id===C.sami);
  assert.deepEqual([row.state,row.cycle.id,row.tier.key,Number(row.expected)],['ready',cycle,'silver',17*750+20000]);
  assert.equal(board.totals.states.ready,1);
  assert.equal(board.rows.find(r=>r.captain_id===C.nour).state,'open');
  await as('writer');
  const st=await one('select admin_incentive_prepare($1)',[cycle]);
  assert.deepEqual([st.tier,Number(st.per_order),Number(st.bonus),Number(st.amount),st.cycle_id],['silver',750,20000,32750,cycle]);
  board=await one('select admin_incentive_board($1,null,null,50,0)',['review']);
  assert.deepEqual(board.rows.map(r=>r.captain_id),[C.sami]);
  const next=await one('select admin_incentive_activate($1::uuid[],null)',[[C.sami]]);
  assert.equal(next.started.length,1,'an ended cycle may wait for its payout while the next one runs');
  const detail=await one('select admin_incentive_detail($1,$2)',[C.sami,cycle]);
  assert.deepEqual([detail.cycle.id,detail.statement.status,detail.cycles.length],[cycle,'review',2]);
  assert.deepEqual(detail.cycles.map(c=>Number(c.cycle_no)).sort(),[1,2],'each captain counts his own cycles, from one');
  assert.equal(Number(next.started[0].cycle_no),2);
  await as('viewer');
  board=await one('select admin_incentive_board(null,null,null,50,0)');
  assert.deepEqual(board.rows.filter(r=>r.captain_id===C.sami).map(r=>[r.cycle.id===cycle,r.state]),[[false,'open'],[true,'review']],
   'the ended cycle stays on the board, beside the new one, until it is paid');
  assert.equal(board.totals.states.review,1);
  await as('sami');
  const mine=await one('select captain_incentives()');
  assert.deepEqual([mine.state,mine.history.length],['open',2],'he sees the new cycle and keeps the ended one in his history');
  assert.equal(mine.history.find(h=>h.id===cycle).state,'review');
 }finally{await db.close();}
});

test('the captain switched on under the monthly settings keeps his terms: his own plan and a cycle from when he was switched on',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  await bootstrap(db,{beforeMigration:async name=>{
   if(name.endsWith('_captain_payment_requests.sql'))await installPeerStorageFixture(db);
   if(name.endsWith('_incentive_cycles.sql'))await db.exec(`insert into warehouses(id,name) values('${id(3)}','W1');
    insert into captains(id,name,phone,warehouse_id,delivery_fee) values('${C.sami}','Sami','0944000001','${id(3)}',0),('${C.nour}','Nour','0944000002','${id(3)}',0);
    insert into naturecare_private.captain_incentive_settings(captain_id,effective_month,enabled,cap_amount,currency,sla_hours) values
     ('${C.sami}',naturecare_private.incentive_month(now()),true,100,'ل.س',36),
     ('${C.sami}',(naturecare_private.incentive_month(now())+interval '1 month')::date,true,300,'ل.س',null),
     ('${C.nour}',naturecare_private.incentive_month(now()),false,0,'ل.س',null);
    insert into naturecare_private.captain_incentive_setting_log(captain_id,effective_month,after_data,at)
     values('${C.sami}',naturecare_private.incentive_month(now()),'{}',now()-interval '2 days');`);
  }});
  const plans=(await db.query(`select captain_id,tiers->3->>'per_order' platinum,tiers->0->>'per_order' bronze,sla_hours from naturecare_private.captain_incentive_plans`)).rows;
  assert.deepEqual(plans.map(p=>[p.captain_id,Number(p.platinum),Number(p.bronze),p.sla_hours]),[[C.sami,100,40,36]],
   'the ceiling of the month in force becomes his own plan; a captain switched off gets none');
  const cycles=(await db.query(`select captain_id,now()-starts_at between interval '47 hours' and interval '49 hours' from_log,sla_hours,plan_source,
    ends_at=naturecare_private.incentive_cycle_end(starts_at) month_long from naturecare_private.captain_incentive_cycles`)).rows;
  assert.deepEqual(cycles.map(c=>[c.captain_id,c.from_log,c.sla_hours,c.plan_source,c.month_long]),[[C.sami,true,36,'captain',true]]);
 }finally{await db.close();}
});
