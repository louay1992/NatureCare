// The owner's decisions on the monthly delivery incentives (12 December 2026), after the first preview:
// each captain has his own delivery time, set in the console; a captain's cancellation counts unless the administration
// excludes it; an order returned after delivery is not a delivery; the incentive starts with the month it is switched
// on; and at the month's end a console order pays it by deducting it from the captain's custody.
// Runs on the real migration chain (PGlite).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');
const {installPeerStorageFixture}=require('./captain-peer-storage-fixture.cjs');

const emails={writer:'dec-writer@test',cashier:'dec-cashier@test',admin:'dec-admin@test',sami:'dec-sami@test',nour:'dec-nour@test'};
const C={sami:id(2),nour:id(6)};

async function setup(){
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 await bootstrap(db,{beforeMigration:async name=>{if(name.endsWith('_captain_payment_requests.sql'))await installPeerStorageFixture(db);}});
 for(const e of Object.values(emails))await seedAccount(db,e);
 await db.exec(`insert into admins(email,auth_user_id,name) values('${emails.admin}','${userId(emails.admin)}','Lina');
  insert into admins(email,auth_user_id,perms) values('${emails.writer}','${userId(emails.writer)}','{console:incentives:write}'),
   ('${emails.cashier}','${userId(emails.cashier)}','{console:incentives:write,console:finance:write}');
  insert into warehouses(id,name) values('${id(3)}','W1');
  insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
   ('${C.sami}','Sami','0944000001','${emails.sami}','${id(3)}','${userId(emails.sami)}',0),
   ('${C.nour}','Nour','0944000002','${emails.nour}','${id(3)}','${userId(emails.nour)}',0);
  update naturecare_private.incentive_config set sla_hours=0;`);
 const as=async role=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[role])]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const month=(await raw("select naturecare_private.incentive_month(now())::text m"))[0].m;
 const orders=async(captain,n,status)=>raw(`insert into orders(customer_name,customer_phone,captain_id,status,items_total,list_total,total,
   created_at,delivered_at,status_at,cancelled_by)
   select 'Fixture '||gen_random_uuid(),'0933000000','${captain}','${status}',1000,1000,1000,now()-interval '2 minutes',
    ${status==='delivered'?"now()-interval '1 minute'":'null'},now()-interval '1 minute',${status==='cancelled'?"'captain'":'null'}
   from generate_series(1,${n})`);
 const configure=async(captain,cap,monthStart=month)=>raw(`insert into naturecare_private.captain_incentive_settings
   (captain_id,effective_month,enabled,cap_amount,currency) values('${captain}','${monthStart}',true,${cap},naturecare_private.currency_label())`);
 const summary=async(captain,m=month)=>(await raw('select naturecare_private.incentive_summary($1,$2::date,now()) s',[captain,m]))[0].s;
 return {db,as,one,raw,month,orders,configure,summary};
}

test('an order returned after delivery is not a delivery and leaves the ratio',async()=>{
 const {db,raw,orders,configure,summary}=await setup();
 try{
  await configure(C.sami,1000);
  await orders(C.sami,10,'delivered');
  await raw(`update orders set status='returned' where id=(select id from orders where captain_id='${C.sami}' order by created_at,id limit 1)`);
  const s=await summary(C.sami);
  assert.deepEqual([s.delivered,s.excluded,s.denominator,Number(s.expected)],[9,1,9,9000]);
 }finally{await db.close();}
});

test('a captain cancellation counts at once, unless the administration excludes it with a reason',async()=>{
 const {db,as,one,raw,month,orders,configure,summary}=await setup();
 try{
  await configure(C.sami,1000);
  await orders(C.sami,9,'delivered');
  await orders(C.sami,1,'cancelled');
  let s=await summary(C.sami);
  assert.deepEqual([s.cancelled,s.needs_review,s.denominator,s.tier.key],[1,0,10,'gold'],'it does not wait for a review');
  const [item]=await raw(`select order_id,class,reason from naturecare_private.incentive_classify('${C.sami}','${month}',now()) where status='cancelled'`);
  assert.equal(item.class,'cancel_counted');
  assert.match(item.reason,/الإدارة/,'the reason says the administration can still exclude it');
  await as('admin');
  await one('select admin_incentive_review($1,$2::date,$3,$4,$5)',[C.sami,month,item.order_id,'excluded','ثبت إلغاء الزبون برسالته']);
  s=await summary(C.sami);
  assert.deepEqual([s.cancelled,s.excluded,s.denominator,s.tier.key],[0,1,9,'platinum']);
 }finally{await db.close();}
});

test('each captain has his own delivery time, set in the console with the ceiling',async()=>{
 const {db,as,one,raw,month,orders,configure,summary}=await setup();
 try{
  // The shared default is zero hours here: an open order is already late for a captain without his own time.
  await configure(C.sami,1000);
  await raw(`insert into naturecare_private.captain_incentive_settings(captain_id,effective_month,enabled,cap_amount,currency,sla_hours)
   values('${C.nour}','${month}',true,1000,'ل.س',48)`);
  for(const c of [C.sami,C.nour]){await orders(c,1,'delivered');await orders(c,1,'in_delivery');}
  assert.deepEqual([(await summary(C.sami)).late,(await summary(C.sami)).on_time],[1,0]);
  assert.deepEqual([(await summary(C.nour)).late,(await summary(C.nour)).on_time],[0,1],'48 hours have not passed for Nour');
  await raw(`delete from naturecare_private.captain_incentive_settings where captain_id='${C.sami}'`);
  await as('writer');
  await assert.rejects(one('select admin_incentive_set($1,true,2500,$2,$3::date,null,$4)',[C.sami,'ل.س',month,0]),/ساعة/);
  await assert.rejects(one('select admin_incentive_set($1,true,2500,$2,$3::date,null,$4)',[C.sami,'ل.س',month,721]),/ساعة/);
  const set=await one('select admin_incentive_set($1,true,2500,$2,$3::date,null,$4)',[C.sami,'ل.س',month,24]);
  assert.equal(set.current.sla_hours,24);
  await assert.rejects(one('select admin_incentive_set($1,true,2500,$2,$3::date,null,$4)',[C.sami,'ل.س',month,36]),/الشهر التالي/,
   'a change after the first setting waits for the next month, as the ceiling does');
 }finally{await db.close();}
});

test('switching the incentive on starts it in that month; later changes wait for the next month',async()=>{
 const {db,as,one,month}=await setup();
 try{
  await as('writer');
  const off=await one('select admin_incentive_set($1,false,0,$2,$3::date,null)',[C.nour,'ل.س',month]);
  assert.equal(off.current.enabled,false);
  const on=await one('select admin_incentive_set($1,true,2000,$2,$3::date,null)',[C.nour,'ل.س',month]);
  assert.deepEqual([on.current.enabled,Number(on.current.cap_amount),on.current.effective_month],[true,2000,month],
   'the incentive starts with the month it is switched on');
  await assert.rejects(one('select admin_incentive_set($1,true,2500,$2,$3::date,null)',[C.nour,'ل.س',month]),/الشهر التالي/);
 }finally{await db.close();}
});

// November: 88 delivered and 12 captain cancellations → silver at 1,500 per order, 132,000; approved, ready to pay.
async function approvedNovember(t){
 const nov='2026-11-01';
 await t.configure(C.sami,2500,nov);
 await t.raw(`insert into orders(customer_name,customer_phone,captain_id,status,items_total,list_total,total,created_at,delivered_at,status_at)
  select 'Nov '||g,'0933','${C.sami}','delivered',1000,1000,1000,'2026-11-10 08:00+00','2026-11-10 09:00+00','2026-11-10 09:00+00' from generate_series(1,88) g`);
 await t.raw(`insert into orders(customer_name,customer_phone,captain_id,status,items_total,list_total,total,created_at,status_at,cancelled_by)
  select 'Nov cancel '||g,'0933','${C.sami}','cancelled',1000,1000,1000,'2026-11-10 08:00+00','2026-11-11 09:00+00','captain' from generate_series(1,12) g`);
 await t.as('writer');
 const st=await t.one('select admin_incentive_prepare($1,$2::date)',[C.sami,nov]);
 assert.deepEqual([st.summary.tier.key,Number(st.amount),st.blocking],['silver',132000,false]);
 return t.one('select admin_incentive_approve($1,$2)',[st.id,st.fingerprint]);
}

test('at the month end a console order pays the incentive by deducting it from the captain custody',async()=>{
 const t=await setup();
 try{
  const custody=async()=>(await t.raw(`select balance,fees_total from captain_balances where captain_id='${C.sami}'`))[0];
  const st=await approvedNovember(t);
  const before=await custody();
  await t.as('cashier');
  const settled=await t.one('select admin_incentive_settle($1,$2,$3)',[id(410),st.id,'حافز تشرين الثاني']);
  assert.deepEqual([settled.status,Number(settled.paid),Number(settled.remaining)],['paid',132000,0]);
  const after=await custody();
  assert.equal(Number(after.balance),Number(before.balance)-132000,'the custody he owes falls by the incentive');
  assert.equal(Number(after.fees_total),Number(before.fees_total),'the delivery wage stays the same');
  const offsets=await t.raw(`select amount::float amount,incentive_entry_id from naturecare_private.custody_entries where kind='incentive_offset'`);
  assert.deepEqual(offsets,[{amount:-132000,incentive_entry_id:id(410)}]);
 }finally{await t.db.close();}
});

test('the custody deduction appears in the captain custody log, survives a rebuild and keeps the audit matched',async()=>{
 const t=await setup();
 try{
  const st=await approvedNovember(t);
  await t.as('cashier');
  await t.one('select admin_incentive_settle($1,$2,$3)',[id(410),st.id,null]);
  await t.as('sami');
  const log=await t.one("select captain_custody_log(null,null,'incentive_offset')");
  assert.equal(log.rows.length,1);
  assert.deepEqual([log.rows[0].title,Number(log.rows[0].amount)],['حافز التوصيل الشهري',-132000]);
  const entry=await t.one('select captain_custody_entry('+log.rows[0].seq+')');
  assert.match(entry.why,/حافز التوصيل/);
  await t.raw('select naturecare_private.rebuild_custody()');
  assert.equal(Number((await t.raw("select count(*) n from naturecare_private.custody_entries where kind='incentive_offset'"))[0].n),1);
  const audit=(await t.raw('select naturecare_private.custody_audit_snapshot() audit'))[0].audit;
  assert.equal(audit.summary.issues,0,JSON.stringify(audit.captains));
 }finally{await t.db.close();}
});

test('the custody deduction is guarded: finance permission, one deduction per statement, the custody currency',async()=>{
 const t=await setup();
 try{
  const st=await approvedNovember(t);
  await t.as('writer');
  await assert.rejects(t.one('select admin_incentive_settle($1,$2,$3)',[id(410),st.id,null]),/صلاحية الحوافز والتحصيل/);
  await t.raw(`update naturecare_private.captain_incentive_statements set currency='ل.س' where id='${st.id}'`);
  await t.as('cashier');
  await assert.rejects(t.one('select admin_incentive_settle($1,$2,$3)',[id(410),st.id,null]),/عملة العهدة/);
  await t.raw(`update naturecare_private.captain_incentive_statements set currency=naturecare_private.currency_label() where id='${st.id}'`);
  await t.as('cashier');
  await t.one('select admin_incentive_settle($1,$2,$3)',[id(410),st.id,null]);
  const again=await t.one('select admin_incentive_settle($1,$2,$3)',[id(410),st.id,null]);
  assert.equal(again.status,'paid','a retried request returns the same statement');
  await assert.rejects(t.one('select admin_incentive_settle($1,$2,$3)',[id(411),st.id,null]),/صُرف حافز هذا الكشف كاملاً/);
  assert.equal(Number((await t.raw("select count(*) n from naturecare_private.custody_entries where kind='incentive_offset'"))[0].n),1);
  const [notice]=await t.raw(`select title,body from notifications where captain_id='${C.sami}' and kind='incentive_paid'`);
  assert.match(notice.body,/عهدتك/);
  await t.as('sami');
  const mine=await t.one("select captain_incentives('2026-11-01')");
  assert.equal(mine.statement.status,'paid');
 }finally{await t.db.close();}
});
