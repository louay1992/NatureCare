// Monthly delivery incentives (owner, 8 December 2026; reference 2.62, «حوافز التوصيل الشهرية»).
// The administration sets, per captain, the ceiling of the incentive per order (the platinum amount). The month's final
// tier is the highest one the actual delivery ratio reached: bronze 80%, silver 85%, gold 90%, platinum 95%, paying 40%,
// 60%, 80% and 100% of the ceiling for every delivered order of the month. Shipping orders are outside every number.
// The ratio is delivered ÷ (delivered + counted cancellations + late open orders), in the Damascus calendar month.
// Reaching a first tier or a higher one raises one notification and one celebration per captain, month and tier.
// After the month closes and the administration reviews it, approving the statement writes one separate incentive entry
// in the captain's balance; «مدفوع» appears only once the documented payouts cover all of it.
// Runs on the real migration chain (PGlite).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');
const {installPeerStorageFixture}=require('./captain-peer-storage-fixture.cjs');

const emails={admin:'inc-admin@test',viewer:'inc-viewer@test',writer:'inc-writer@test',cashier:'inc-cashier@test',
 sami:'inc-sami@test',nour:'inc-nour@test',rami:'inc-rami@test',hadi:'inc-hadi@test'};
const C={sami:id(2),nour:id(6),rami:id(7),hadi:id(8)};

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
   ('${C.rami}','Rami','0944000003','${emails.rami}','${id(3)}','${userId(emails.rami)}',0),
   ('${C.hadi}','Hadi','0944000004','${emails.hadi}','${id(3)}','${userId(emails.hadi)}',0);
  update naturecare_private.incentive_config set sla_hours=0;`);
 const as=async role=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[role])]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const month=(await raw("select naturecare_private.incentive_month(now())::text m"))[0].m;
 // Orders of the current month: delivered a minute ago, or open and already past their (zero-hour) delivery time.
 const orders=async(captain,n,kind,extra='')=>raw(`insert into orders(customer_name,customer_phone,captain_id,status,items_total,list_total,total,
   created_at,delivered_at,status_at,cancelled_by${extra?',fulfillment':''})
   select 'Fixture '||gen_random_uuid(),'0933000000','${captain}','${kind==='late'?'in_delivery':kind}',1000,1000,1000,now()-interval '2 minutes',
    ${kind==='delivered'?"now()-interval '1 minute'":'null'},now()-interval '1 minute',${kind==='cancelled'?"'captain'":'null'}${extra?`,'${extra}'`:''}
   from generate_series(1,${n})`);
 const deliver=async(captain,n)=>raw(`update orders set status='delivered',delivered_at=now() where id in (
   select id from orders where captain_id='${captain}' and status='in_delivery' order by created_at,id limit ${n})`);
 const configure=async(captain,cap,monthStart=month)=>raw(`insert into naturecare_private.captain_incentive_settings
   (captain_id,effective_month,enabled,cap_amount,currency) values('${captain}','${monthStart}',true,${cap},'ل.س')`);
 const summary=async(captain,m=month)=>(await raw('select naturecare_private.incentive_summary($1,$2::date,now()) s',[captain,m]))[0].s;
 return {db,as,one,raw,month,orders,deliver,configure,summary};
}

test('tiers follow the actual ratio before rounding, with a zero below 80%',async()=>{
 const {db,raw}=await setup();
 try{
  const tier=async r=>(await raw('select naturecare_private.incentive_tier($1::numeric) t',[r]))[0].t;
  for(const [ratio,key,factor] of [[0.7999,null],[0.80,'bronze',0.4],[0.8499,'bronze',0.4],[0.85,'silver',0.6],[0.8999,'silver',0.6],
   [0.90,'gold',0.8],[0.94999,'gold',0.8],[0.95,'platinum',1],[1,'platinum',1]]){
   const t=await tier(ratio);
   assert.equal(t?.key??null,key,`ratio ${ratio}`);
   if(key)assert.equal(Number(t.factor),factor);
  }
 }finally{await db.close();}
});

test('88 of 100 is silver at 1,500 per order; two late orders delivered make it gold at 2,000, for 180,000',async()=>{
 const {db,orders,deliver,configure,summary}=await setup();
 try{
  await configure(C.sami,2500);
  await orders(C.sami,88,'delivered');
  await orders(C.sami,12,'late');
  let s=await summary(C.sami);
  assert.deepEqual([s.delivered,s.late,s.denominator,s.tier.key,Number(s.per_order),Number(s.expected)],[88,12,100,'silver',1500,132000]);
  assert.equal(Number(s.ratio_display),88);
  assert.equal(s.next_tier.key,'gold');
  assert.equal(s.needed_next,2,'ceil(0.90 × 100) − 88');
  assert.equal(s.next_reachable,true);
  await deliver(C.sami,2);
  s=await summary(C.sami);
  assert.deepEqual([s.delivered,s.late,s.denominator,s.tier.key,Number(s.per_order),Number(s.expected)],[90,10,100,'gold',2000,180000]);
  // A second captain with another ceiling: 19 of 20 is platinum, the whole ceiling per order.
  await configure(C.nour,3000);
  await orders(C.nour,19,'delivered');
  await orders(C.nour,1,'late');
  s=await summary(C.nour);
  assert.deepEqual([s.tier.key,Number(s.per_order),Number(s.expected)],['platinum',3000,57000]);
 }finally{await db.close();}
});

test('the display never rounds a ratio into the next tier, and an empty month shows no ratio and no incentive',async()=>{
 const {db,orders,configure,summary}=await setup();
 try{
  await configure(C.sami,1000);
  let s=await summary(C.sami);
  assert.equal(s.state_reason,'no_orders');
  assert.equal(s.ratio,null);
  assert.equal(s.ratio_display,null);
  assert.equal(Number(s.expected),0);
  await orders(C.sami,1798,'delivered');
  await orders(C.sami,202,'late');
  s=await summary(C.sami);
  assert.equal(s.tier.key,'silver','1798 / 2000 = 89.9%');
  assert.equal(Number(s.ratio_display),89.9);
  await orders(C.nour,1,'delivered');
  s=await summary(C.nour);
  assert.equal(s.configured,false,'no ceiling set for Nour');
  assert.equal(Number(s.expected),0);
 }finally{await db.close();}
});

test('shipping orders are outside every number and list, even for a captain who also ships',async()=>{
 const {db,as,one,raw,orders,configure,summary}=await setup();
 try{
  await configure(C.sami,1000);
  await orders(C.sami,4,'delivered');
  await raw(`insert into shipping_companies(id,name) values('${id(90)}','Carrier')`);
  await raw(`insert into orders(id,customer_name,customer_phone,captain_id,status,items_total,list_total,total,delivered_at,fulfillment_type,shipping_company_id,shipping_stage)
   values('${id(91)}','Ship','0933000001','${C.sami}','delivered',1000,1000,1000,now(),'shipping','${id(90)}','delivered_by_carrier'),
         ('${id(92)}','Ship','0933000002','${C.sami}','cancelled',1000,1000,1000,null,'shipping','${id(90)}','return_received')`);
  const s=await summary(C.sami);
  assert.deepEqual([s.delivered,s.denominator,s.excluded,s.needs_review],[4,4,0,0]);
  await as('sami');
  for(const group of ['affecting','delivered','cancel_counted','late','on_time','excluded','needs_review']){
   const list=await one('select captain_incentive_orders(null,$1,100,0)',[group]);
   assert.ok(!list.items.some(i=>[id(91),id(92)].includes(i.order_id)),`shipping is absent from ${group}`);
  }
  await assert.rejects(raw(`update orders set fulfillment_type='delivery',shipping_company_id=null,shipping_stage=null where id='${id(91)}'`),/نوع تنفيذ/,
   'the recorded fulfilment type of an order does not change');
  // An old order whose legacy fulfilment says shipping while its type says delivery is not decided automatically.
  await orders(C.sami,1,'delivered','shipping');
  const after=await summary(C.sami);
  assert.deepEqual([after.delivered,after.needs_review],[4,1]);
 }finally{await db.close();}
});

test('the month is the Damascus calendar month, from its first instant to just before the next',async()=>{
 const {db,raw,configure,summary}=await setup();
 try{
  await configure(C.sami,1000,'2026-10-01');
  await raw(`insert into orders(customer_name,customer_phone,captain_id,status,items_total,list_total,total,created_at,delivered_at) values
   ('Last','0933','${C.sami}','delivered',1,1,1,'2026-11-30 20:00+00','2026-11-30 20:59:59+00'),
   ('First','0933','${C.sami}','delivered',1,1,1,'2026-11-30 20:00+00','2026-11-30 21:00:00+00'),
   ('Early','0933','${C.sami}','delivered',1,1,1,'2026-10-31 20:00+00','2026-10-31 21:00:00+00'),
   ('Before','0933','${C.sami}','delivered',1,1,1,'2026-10-31 20:00+00','2026-10-31 20:59:59+00')`);
  // Damascus keeps UTC+3: 31 Oct 21:00 UTC is 1 Nov 00:00 there, and 30 Nov 21:00 UTC is 1 Dec 00:00.
  assert.equal((await summary(C.sami,'2026-10-01')).delivered,1,'Before');
  assert.equal((await summary(C.sami,'2026-11-01')).delivered,2,'Early and Last');
  assert.equal((await raw(`select naturecare_private.incentive_month('2026-11-30 21:00:00+00')::text m`))[0].m,'2026-12-01');
  assert.equal((await raw(`select naturecare_private.incentive_month('2026-11-30 20:59:59+00')::text m`))[0].m,'2026-11-01');
 }finally{await db.close();}
});

test('appointments, follow-ups, management decisions and carried orders are classified with their reasons',async()=>{
 const {db,raw,configure,summary,month}=await setup();
 try{
  await configure(C.hadi,1000);
  await raw(`insert into orders(id,customer_name,customer_phone,captain_id,status,items_total,list_total,total,created_at) values
   ('${id(201)}','Agreed','0933','${C.hadi}','in_delivery',1,1,1,now()-interval '1 minute'),
   ('${id(202)}','Alone','0933','${C.hadi}','no_answer',1,1,1,now()-interval '1 minute'),
   ('${id(203)}','Admin','0933','${C.hadi}','in_delivery',1,1,1,now()-interval '1 minute'),
   ('${id(204)}','Carried','0933','${C.hadi}','in_delivery',1,1,1,naturecare_private.day_start('${month}'::date)-interval '2 days'),
   ('${id(205)}','Missed','0933','${C.hadi}','no_answer',1,1,1,naturecare_private.day_start('${month}'::date)-interval '2 days')`);
  // Recorded a second before the measurement: a fast runner's clock can give two statements the same instant, and the
  // classification counts only what existed before the moment it measures.
  await raw(`insert into naturecare_private.order_followups(order_id,captain_id,kind,due_at,deliver_from,deliver_to,confirmed,reason,created_at) values
    ('${id(201)}','${C.hadi}','postpone',now()+interval '1 hour',now()+interval '1 hour',now()+interval '3 hours',true,'customer_request',now()-interval '1 second'),
    ('${id(202)}','${C.hadi}','postpone',now()+interval '1 hour',now()+interval '1 hour',now()+interval '3 hours',false,'no_answer',now()-interval '1 second')`);
  await raw(`insert into naturecare_private.order_followups(order_id,captain_id,kind,due_at,created_at) values
    ('${id(205)}','${C.hadi}','call',greatest(naturecare_private.day_start('${month}'::date),now()-interval '30 seconds'),now()-interval '1 second')`);
  await raw(`insert into naturecare_private.order_decisions(order_id,captain_id,reason,created_at) values('${id(203)}','${C.hadi}','address',now()-interval '1 second')`);
  const rows=await raw(`select order_id,class,reason,section from naturecare_private.incentive_classify('${C.hadi}','${month}'::date,now())`);
  const by=Object.fromEntries(rows.map(r=>[r.order_id,r]));
  assert.equal(by[id(201)].class,'on_time','a confirmed customer appointment that has not come');
  assert.equal(by[id(202)].class,'late','a postponement the captain set alone keeps the missed delivery time');
  assert.equal(by[id(203)].class,'excluded');
  assert.match(by[id(203)].reason,/الإدارة/);
  assert.equal(by[id(203)].section,'waiting');
  assert.equal(by[id(204)].class,'needs_review','carried from an earlier month with no valid next step');
  assert.equal(by[id(204)].section,'act');
  assert.equal(by[id(205)].class,'late','carried, and a follow-up due this month was missed');
  const s=await summary(C.hadi);
  assert.deepEqual([s.late,s.on_time,s.excluded,s.needs_review,s.denominator],[2,1,1,1,2]);
 }finally{await db.close();}
});

test('a captain cancellation waits for a decision; an objection keeps the count until the decision changes it',async()=>{
 const {db,as,one,raw,orders,configure,summary,month}=await setup();
 try{
  await configure(C.sami,1000);
  await orders(C.sami,9,'delivered');
  await orders(C.sami,1,'cancelled');
  let s=await summary(C.sami);
  assert.deepEqual([s.cancelled,s.needs_review,s.denominator,s.tier.key],[0,1,9,'platinum']);
  const cancelled=(await raw(`select id from orders where captain_id='${C.sami}' and status='cancelled'`))[0].id;
  await as('admin');
  await one('select admin_incentive_review($1,$2::date,$3,$4,$5)',[C.sami,month,cancelled,'cancel_counted','لم يتصل بالزبون قبل الإلغاء']);
  s=await summary(C.sami);
  assert.deepEqual([s.cancelled,s.denominator,s.tier.key,Number(s.cancel_ratio_display)],[1,10,'gold',10]);
  await as('sami');
  const objection=await one('select captain_incentive_objection(null,$1,$2,$3)',[cancelled,'الزبون ألغى بنفسه وأرسل رسالة',id(300)]);
  assert.equal(objection.status,'open');
  assert.deepEqual(await one('select captain_incentive_objection(null,$1,$2,$3)',[cancelled,'الزبون ألغى بنفسه وأرسل رسالة',id(300)]),objection,'a retry is one objection');
  s=await summary(C.sami);
  assert.deepEqual([s.cancelled,s.objections],[1,1],'opening an objection keeps the classification');
  await as('admin');
  await one('select admin_incentive_review($1,$2::date,$3,$4,$5)',[C.sami,month,cancelled,'excluded','ثبت إلغاء الزبون برسالته']);
  s=await summary(C.sami);
  assert.deepEqual([s.cancelled,s.objections,s.excluded,s.tier.key],[0,0,1,'platinum']);
 }finally{await db.close();}
});

test('the ceiling is set per captain, a change applies from the next month, and access follows the console grants',async()=>{
 const {db,as,one,raw,month}=await setup();
 try{
  await as('viewer');
  await assert.rejects(one('select admin_incentive_set($1,true,2500,$2,$3::date,null)',[C.sami,'ل.س',month]),/صلاحية/);
  await as('writer');
  const first=await one('select admin_incentive_set($1,true,2500,$2,$3::date,$4)',[C.sami,'ل.س',month,'بداية الكابتن']);
  assert.equal(Number(first.current.cap_amount),2500,'a captain\'s first ceiling starts with the month he is activated');
  assert.deepEqual(first.preview.map(t=>Number(t.per_order)),[1000,1500,2000,2500]);
  await assert.rejects(one('select admin_incentive_set($1,true,3000,$2,$3::date,null)',[C.sami,'ل.س',month]),/الشهر التالي/);
  const next=(await raw(`select (date '${month}' + interval '1 month')::date::text m`))[0].m;
  await as('writer');
  const changed=await one('select admin_incentive_set($1,true,3000,$2,$3::date,null)',[C.sami,'ل.س',next]);
  assert.equal(Number(changed.current.cap_amount),2500);
  assert.equal(Number(changed.next.cap_amount),3000);
  assert.equal(changed.next.effective_month,next);
  assert.equal(changed.history.length,2,'old and new values, actor and date are kept');
  assert.equal(changed.history[0].before.cap_amount,2500);
  await assert.rejects(one('select admin_incentive_set($1,true,-1,$2,$3::date,null)',[C.nour,'ل.س',month]),/المبلغ/);
  await as('viewer');
  assert.equal((await one('select admin_incentive_board($1::date,null,null,null,50,0)',[month])).rows.length>=1,true);
  await as('sami');
  await assert.rejects(one('select admin_incentive_board($1::date,null,null,null,50,0)',[month]),/صلاحية/);
  const mine=await one('select captain_incentives(null)');
  assert.equal(Number(mine.summary.cap),2500);
  assert.equal(mine.summary.setting_id,undefined);
 }finally{await db.close();}
});

test('crossing 80% and each higher tier raises one notification; the celebration shows once, for the highest tier still deserved',async()=>{
 const {db,as,one,raw,orders,deliver,configure,month}=await setup();
 try{
  await configure(C.rami,1000);
  await orders(C.rami,15,'delivered');
  await orders(C.rami,5,'late');
  const notices=async()=>Number((await raw(`select count(*) n from notifications where captain_id='${C.rami}' and kind='incentive_tier'`))[0].n);
  await as('rami');
  assert.equal(await one('select captain_incentive_celebration($1)',['phone-a']),null,'75% is no tier yet');
  await deliver(C.rami,1);
  assert.equal(await notices(),1,'16 of 20 crosses 80%');
  await raw(`select naturecare_private.incentive_evaluate('${C.rami}')`);
  assert.equal(await notices(),1,'evaluating again is not a second notification');
  const [notice]=await raw(`select title,body from notifications where captain_id='${C.rami}' and kind='incentive_tier'`);
  assert.match(notice.title,/البرونزية/);
  assert.doesNotMatch(notice.title+notice.body,/\d/,'the lock screen sees the tier, not the amount');
  await as('rami');
  const bronze=await one('select captain_incentive_celebration($1)',['phone-a']);
  assert.deepEqual([bronze.tier.key,bronze.first,Number(bronze.per_order)],['bronze',true,400]);
  assert.equal(await one('select captain_incentive_celebration($1)',['phone-b']),null,'another device waits while the first one shows it');
  await one('select captain_incentive_celebration_seen($1::date,$2,$3)',[month,'bronze','phone-a']);
  assert.equal(await one('select captain_incentive_celebration($1)',['phone-a']),null,'shown once, even on reopening');
  assert.equal(await one('select captain_incentive_celebration($1)',['phone-b']),null,'and not on the other device');
  // Two tiers climbed while the app was closed: one celebration, for gold; silver counts as handled.
  await deliver(C.rami,1);
  await deliver(C.rami,1);
  assert.equal(await notices(),3);
  await as('rami');
  const gold=await one('select captain_incentive_celebration($1)',['phone-a']);
  assert.deepEqual([gold.tier.key,gold.first,Number(gold.per_order),Number(gold.previous_per_order)],['gold',false,800,600]);
  await one('select captain_incentive_celebration_seen($1::date,$2,$3)',[month,'gold','phone-a']);
  assert.equal(await one('select captain_incentive_celebration($1)',['phone-a']),null,'silver was handled with gold');
  // Falling back and returning to a celebrated tier is neither a notification nor a celebration again.
  await orders(C.rami,2,'late');
  await raw(`select naturecare_private.incentive_evaluate('${C.rami}')`);
  await deliver(C.rami,2);
  assert.equal(await notices(),3);
  await as('rami');
  assert.equal(await one('select captain_incentive_celebration($1)',['phone-a']),null);
  // A tier reached and then lost before the app opened is not celebrated while the ratio is below it.
  await raw(`insert into naturecare_private.captain_incentive_celebrations(captain_id,month,tier,rank,ratio,delivered,denominator,per_order,currency)
   values('${C.rami}','${month}','platinum',4,0.95,19,20,1000,'ل.س')`);
  await as('rami');
  assert.equal(await one('select captain_incentive_celebration($1)',['phone-a']),null,'the ratio is 20 of 22, under 95%');
 }finally{await db.close();}
});

test('approval writes one incentive entry; «مدفوع» needs documented payouts of the whole amount; custody stays the same',async()=>{
 const {db,as,one,raw,configure}=await setup();
 try{
  const nov='2026-11-01';
  await configure(C.sami,2500,nov);
  await raw(`insert into orders(customer_name,customer_phone,captain_id,status,items_total,list_total,total,created_at,delivered_at,status_at)
   select 'Nov '||g,'0933','${C.sami}','delivered',1000,1000,1000,'2026-11-10 08:00+00','2026-11-10 09:00+00','2026-11-10 09:00+00' from generate_series(1,88) g`);
  await raw(`insert into orders(customer_name,customer_phone,captain_id,status,items_total,list_total,total,created_at,status_at,cancelled_by)
   select 'Nov cancel '||g,'0933','${C.sami}','cancelled',1000,1000,1000,'2026-11-10 08:00+00','2026-11-11 09:00+00','captain' from generate_series(1,12) g`);
  const custody=async()=>(await raw(`select balance,fees_total from captain_balances where captain_id='${C.sami}'`))[0];
  const before=await custody();
  await as('writer');
  let st=await one('select admin_incentive_prepare($1,$2::date)',[C.sami,nov]);
  assert.equal(st.status,'review');
  assert.equal(st.blocking,true,'twelve captain cancellations still decide the tier');
  await assert.rejects(one('select admin_incentive_approve($1,$2)',[st.id,st.fingerprint]),/احسمها/);
  const cancelled=(await raw(`select id from orders where captain_id='${C.sami}' and status='cancelled'`)).map(r=>r.id);
  await as('writer');
  for(const order of cancelled)await one('select admin_incentive_review($1,$2::date,$3,$4,$5)',[C.sami,nov,order,'cancel_counted','تأخر الكابتن عن موعد الزبون']);
  await assert.rejects(one('select admin_incentive_approve($1,$2)',[st.id,st.fingerprint]),/أعد المعاينة/,'the reviewed statement differs from the one prepared');
  st=await one('select admin_incentive_prepare($1,$2::date)',[C.sami,nov]);
  assert.deepEqual([st.summary.delivered,st.summary.denominator,st.summary.tier.key,Number(st.amount),st.blocking],[88,100,'silver',132000,false]);
  await as('viewer');
  await assert.rejects(one('select admin_incentive_approve($1,$2)',[st.id,st.fingerprint]),/صلاحية/,'a read-only account cannot approve');
  await as('writer');
  const approved=await one('select admin_incentive_approve($1,$2)',[st.id,st.fingerprint]);
  assert.deepEqual([approved.status,Number(approved.entitled),Number(approved.paid),Number(approved.remaining)],['approved',132000,0,132000]);
  assert.equal((await one('select admin_incentive_approve($1,$2)',[st.id,st.fingerprint])).status,'approved','a retry approves once');
  const entries=async kind=>raw(`select * from naturecare_private.captain_incentive_ledger where captain_id='${C.sami}' and kind='${kind}'`);
  assert.equal((await entries('accrual')).length,1,'one separate incentive entry for the captain and the month');
  await as('writer');
  await assert.rejects(one('select admin_incentive_pay($1,$2,$3,$4::date,$5,null)',[id(400),st.id,100000,'2026-12-05','SHAM-1001']),/الصرف/,
   'paying needs the finance grant too');
  await as('cashier');
  const partial=await one('select admin_incentive_pay($1,$2,$3,$4::date,$5,null)',[id(400),st.id,100000,'2026-12-05','SHAM-1001']);
  assert.deepEqual([partial.status,Number(partial.paid),Number(partial.remaining)],['approved',100000,32000],'a partial payout is not «مدفوع»');
  assert.equal(Number((await one('select admin_incentive_pay($1,$2,$3,$4::date,$5,null)',[id(400),st.id,100000,'2026-12-05','SHAM-1001'])).paid),100000,
   'retrying the same payout records it once');
  await assert.rejects(one('select admin_incentive_pay($1,$2,$3,$4::date,$5,null)',[id(400),st.id,5000,'2026-12-05','SHAM-1001']),/مرجع/);
  await assert.rejects(one('select admin_incentive_pay($1,$2,$3,$4::date,$5,null)',[id(401),st.id,40000,'2026-12-06','SHAM-1002']),/المتبقي/);
  await assert.rejects(one('select admin_incentive_pay($1,$2,$3,$4::date,$5,null)',[id(401),st.id,32000,'2026-12-06','']),/مرجع/);
  const paid=await one('select admin_incentive_pay($1,$2,$3,$4::date,$5,null)',[id(401),st.id,32000,'2026-12-06','SHAM-1002']);
  assert.deepEqual([paid.status,Number(paid.paid),Number(paid.remaining)],['paid',132000,0]);
  assert.equal((await entries('payout')).length,2);
  assert.deepEqual(await custody(),before,'the incentive is outside custody and the basic delivery wage');
  await as('sami');
  const mine=await one('select captain_incentives($1::date)',[nov]);
  assert.deepEqual([mine.state,Number(mine.ledger.entitled),Number(mine.ledger.paid)],['paid',132000,132000]);
  assert.equal(mine.history.some(h=>h.month===nov&&h.state==='paid'),true);
  await assert.rejects(raw(`update naturecare_private.captain_incentive_ledger set amount=1`),/لا يُعدّل/,'entries are never edited');
 }finally{await db.close();}
});
