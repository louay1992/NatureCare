const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('custody reconciliation preserves an independent source audit and a Damascus04:00 schedule',async t=>{
 // The worker's time is the start of the test, before the schedule begins: at 04:00 in Damascus the report of the day falls due and
 // goes before a requested one, so a run that met that hour found its request still waiting.
 const began=new Date().toISOString();
 const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();
 const full='audit-full@test',reader='audit-read@test',writer='audit-write@test',denied='audit-denied@test';
 const cap=id(9701),cap2=id(9702),order=id(9710),second=id(9711);
 const one=async(q,a=[])=>{await db.exec('savepoint audit_query');try{const value=Object.values((await db.query(q,a)).rows[0])[0];await db.exec('release savepoint audit_query');return value;}catch(error){await db.exec('rollback to savepoint audit_query;release savepoint audit_query');throw error;}};
 const root=async()=>{await db.exec('reset role');await one("select set_config('request.jwt.claims','{}',false)");};
 const as=async email=>{await db.exec('reset role;set role authenticated');await one("select set_config('request.jwt.claims',$1,false)",[claims(email)]);};
 const snap=()=>one('select naturecare_private.custody_audit_snapshot()');
 const request=n=>one('select admin_custody_audit_request($1)',[id(n)]);
 const tick=at=>one('select naturecare_private.custody_audit_tick($1::timestamptz)',[at??began]);
 const report=n=>one('select admin_custody_audit_report($1)',[id(n)]);
 const configure=async()=>db.exec("create schema if not exists cron;create table if not exists cron.job(jobname text,active boolean,command text);insert into cron.job values('naturecare-custody-audit',true,'set statement_timeout=''55s''; select naturecare_private.custody_audit_tick()')");
 const scoped=async(name,fn)=>t.test(name,async()=>{
  await root();await db.exec('savepoint audit_case');try{await fn();}finally{await db.exec('rollback to savepoint audit_case;release savepoint audit_case');await root();}
 });
 try{
  await bootstrap(db);for(const email of[full,reader,writer,denied])await seedAccount(db,email);
  await db.query(`insert into admins(email,auth_user_id,perms)values($1,$2,null),($3,$4,array['console:custody-reconciliation:read']),
   ($5,$6,array['console:custody-reconciliation:write']),($7,$8,array['console:finance:read'])`,
   [full,userId(full),reader,userId(reader),writer,userId(writer),denied,userId(denied)]);
  await db.exec(`insert into captains(id,name,email)values('${cap}','كابتن المطابقة','auditcap@test'),('${cap2}','كابتن ثانٍ','auditcap2@test');
   alter table orders disable trigger captain_sale_transition;
   insert into orders(id,customer_name,customer_phone,captain_id,status,items_total,list_total,total,owed_amount,delivered_at,order_source)
    values('${order}','أول','0933123450','${cap}','delivered',100,100,100,100,now(),'captain_sale'),
    ('${second}','ثان','0933123451','${cap}','delivered',100,100,100,100,now(),'captain_sale');`);
  await configure();await db.exec('begin');const currency=await one('select naturecare_private.currency_label()');
  await scoped('equal totals cannot hide offsetting missing and excess source postings',async()=>{
   let s=await snap();assert.equal(s.summary.matched,2);assert.equal(s.summary.difference,0);
   await db.query('delete from naturecare_private.custody_entries where order_id=$1',[order]);
   await db.query('update naturecare_private.custody_entries set amount=200 where order_id=$1',[second]);
   s=await snap();const c=s.captains.find(c=>c.captain_id===cap);
   assert.equal(c.ledger_total,'200.00');assert.equal(Number(c.source_total),200);assert.equal(Number(c.operational_total),200);
   assert.equal(Number(c.ledger_gap),0);assert.equal(c.state,'difference');assert.equal(c.issue_count,2);
   assert.deepEqual(c.issues.map(i=>i.reason).sort(),['amount_mismatch','missing_posting']);
   assert.equal(c.issues.reduce((n,i)=>n+Number(i.gap),0),0);
  });
  await scoped('corrections, returns, and cancelled payments use their net evidence without double counting',async()=>{
   await db.query('update orders set owed_amount=90 where id=$1',[order]);
   await db.query('update orders set status=\'returned\' where id=$1',[second]);
   await db.query('insert into captain_payments(id,captain_id,amount,note)values($1,$2,10,\'مصروف\')',[id(9720),cap]);
   let s=await snap(),c=s.captains.find(c=>c.captain_id===cap);
   assert.equal(c.state,'matched');assert.equal(Number(c.source_total),80);assert.equal(Number(c.ledger_total),80);
   await db.query('delete from captain_payments where id=$1',[id(9720)]);
   s=await snap();c=s.captains.find(c=>c.captain_id===cap);assert.equal(c.state,'matched');assert.equal(Number(c.ledger_total),90);
  });
  await scoped('peer cash and confirmed investment sources are checked even when the displayed balance trusts the ledger',async()=>{
   const transfer=id(9780),deposit=id(9781);await db.exec('update naturecare_private.peer_settings set cash_enabled=true');
   await db.query("insert into naturecare_private.peer_transfers(id,kind,sender_id,receiver_id,sender_name,receiver_name,status,revision,amount,currency)values($1,'cash',$2,$3,'أول','ثان','accepted',2,30,$4)",[transfer,cap,cap2,currency]);
   await db.query("insert into naturecare_private.peer_events(transfer_id,request_id,revision,action,payload,actor_id,actor_name,status,result,postings,snapshot)values($1,$2,2,'accept','{}',$3,'ثان','accepted','{}',$4::jsonb,'{}')",[transfer,id(9782),userId(full),JSON.stringify([{captain_id:cap,amount:-30},{captain_id:cap2,amount:30}])]);
   await db.query("insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency,peer_transfer_id)values($1,now(),'peer_out',-30,$3,$4),($2,now(),'peer_in',30,$3,$4)",[cap,cap2,currency,transfer]);
   await db.query('insert into delivery_provinces(id,name)values($1,\'Audit province\')',[id(9788)]);
   await db.query('insert into delivery_areas(id,name,province_id,delivery_fee)values($1,\'Audit area\',$2,0)',[id(9789),id(9788)]);
   await db.query("insert into naturecare_private.invest_deposits(id,user_id,role,channel,status,amount,confirmed_amount,currency,captain_id,entry_id,confirmed_at,area_id,contact_name,contact_phone)values($1,$2,'marketer','captain_cash','confirmed',50,40,$3,$4,$5,now(),$6,'Audit','0933123456')",[deposit,userId(full),currency,cap,id(9787),id(9789)]);
   await db.query("insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency,invest_deposit_id)values($1,now(),'invest_deposit',40,$2,$3)",[cap,currency,deposit]);
   let s=await snap();assert.ok(s.captains.every(c=>c.state==='matched'));
   await db.query("delete from naturecare_private.custody_entries where invest_deposit_id=$1 or(peer_transfer_id=$2 and captain_id=$3)",[deposit,transfer,cap2]);
   await db.query('delete from naturecare_private.peer_events where transfer_id=$1',[transfer]);
   s=await snap();const a=s.captains.find(c=>c.captain_id===cap),b=s.captains.find(c=>c.captain_id===cap2);
   assert.ok(a.issues.some(i=>i.family==='investment'&&i.reason==='missing_posting'&&Number(i.expected)===40));
   assert.ok(b.issues.some(i=>i.family==='peer'&&i.reason==='missing_posting'&&Number(i.expected)===30));
   assert.equal(Number(a.operational_total),Number(a.ledger_total),'view trusts investment ledger; independent source still finds loss');
   await db.query('update naturecare_private.invest_deposits set reversed_at=now()where id=$1',[deposit]);
   assert.equal((await snap()).captains.find(c=>c.captain_id===cap).issues.some(i=>i.family==='investment'),false);
  });
  await scoped('report pages retain all accounts, issues and evidence beyond page limits',async()=>{
   for(let n=0;n<31;n++)await db.query('insert into captains(id,name,email)values($1,$2,$3)',[id(9800+n),'كابتن '+n,'page'+n+'@test']);
   for(let n=0;n<41;n++)await db.query("insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency,order_id)values($1,now(),'collection_adjust',1,$2,$3)",[cap,currency,order]);
   for(let n=0;n<31;n++)await db.query("insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency)values($1,now(),'collection',1,$2)",[cap,currency]);
   await as(full);await request(9790);await root();await tick();await as(reader);
   const first=await report(9790),last=await one('select admin_custody_audit_report($1,null,null,30)',[id(9790)]);
   assert.equal(first.rows.length,30);assert.equal(first.has_more,true);assert.equal(last.rows.length,3);assert.equal(last.has_more,false);
   const a=await one('select admin_custody_audit_issues($1,$2,$3)',[id(9790),cap,currency]),b=await one('select admin_custody_audit_issues($1,$2,$3,30)',[id(9790),cap,currency]);
   assert.equal(a.rows.length,30);assert.equal(b.rows.length,2);
   const item=[...a.rows,...b.rows].find(i=>i.ref===order),e=await one('select admin_custody_audit_evidence($1,$2,$3,$4)',[id(9790),cap,currency,item.key]),e2=await one('select admin_custody_audit_evidence($1,$2,$3,$4,40)',[id(9790),cap,currency,item.key]);
   assert.equal(e.postings.length,40);assert.equal(e.has_more,true);assert.equal(e2.postings.length,2);assert.equal(e2.has_more,false);
  });
  await scoped('reader, writer, anonymous, and unrelated staff permissions are independent of money permissions',async()=>{
   for(const role of['anon','authenticated']){
    await db.exec('reset role;set role '+role);await one("select set_config('request.jwt.claims','{}',false)");
    await assert.rejects(one('select admin_custody_audit_status()'),role==='anon'?/permission denied/:{code:'PT403'});
    await assert.rejects(one('select naturecare_private.custody_audit_snapshot()'),/permission denied/);
    await assert.rejects(one('select naturecare_private.custody_audit_tick()'),/permission denied/);
    await assert.rejects(one('select count(*)from naturecare_private.custody_audit_runs'),/permission denied/);
   }
   await as(denied);await assert.rejects(one('select admin_custody_audit_status()'),{code:'PT403'});
   await as(reader);assert.equal((await one('select admin_custody_audit_status()')).configured,true);
   await assert.rejects(request(9730),{code:'PT403'});
   await as(writer);const r=await request(9730);assert.equal(r.status,'queued');
   await assert.rejects(one('select naturecare_private.custody_audit_tick()'),/permission denied/);
  });
  await scoped('manual requests survive a lost reply and retain the original capture when source data changes',async()=>{
   await as(full);const r=await request(9740),again=await request(9740);assert.equal(r.id,again.id);
   await assert.rejects(request(9741),{code:'PT409'});
   await as(writer);await assert.rejects(request(9740),/مرجع طلب/);
   await root();assert.equal(await tick(),1);await as(reader);const saved=await report(9740);
   assert.equal(saved.run.status,'completed');assert.equal(saved.run.summary.matched,2);
   assert.ok(saved.run.as_of);assert.equal(saved.rows[0].issues,undefined,'evidence is paged, not dumped in every summary row');
   await root();await db.query('update orders set owed_amount=150 where id=$1',[order]);
   await as(reader);assert.deepEqual(await report(9740),saved);
   const archive=await one('select admin_custody_audit_runs()');assert.equal(archive.rows.length,1);
   await as(full);assert.equal((await request(9740)).status,'completed','retry does not create a second snapshot');
  });
  await scoped('a missing source reference is visible even when the operational balance happens to match',async()=>{
   await db.query('update naturecare_private.custody_entries set order_id=null where order_id=$1',[order]);
   const c=(await snap()).captains.find(c=>c.captain_id===cap);
   assert.equal(c.state,'difference');assert.ok(c.issues.some(i=>i.reason==='missing_reference'));
   assert.ok(c.issues.some(i=>i.reason==='missing_posting'));
  });
  await scoped('currency changes are explicit review cases and never produce a false green or mixed-currency total',async()=>{
   await db.query("update naturecare_private.custody_entries set currency='USD' where order_id=$1",[order]);
   const s=await snap(),rows=s.captains.filter(c=>c.captain_id===cap);
   assert.equal(rows.length,2);assert.ok(rows.every(c=>c.state==='review'));
   assert.ok(rows.every(c=>c.source_total===null&&c.operational_total===null&&c.ledger_gap===null));
   assert.ok(rows.every(c=>c.issues.some(i=>i.reason==='currency_review')));
  });
  await scoped('Damascus04:00 is selected once, with bounded retries and failures preserved as failures',async()=>{
   await db.exec("update naturecare_private.custody_audit_settings set enabled_at='2026-12-11 00:00+00'");
   assert.equal(await tick('2026-12-11 00:59:59+00'),0);
   assert.equal(await one('select count(*)from naturecare_private.custody_audit_runs'),0);
   const definition=await one("select pg_get_functiondef('naturecare_private.custody_audit_snapshot()'::regprocedure)");
   await db.exec("create or replace function naturecare_private.custody_audit_snapshot()returns jsonb language plpgsql stable as $$begin raise exception 'test failure';end$$");
   assert.equal(await tick('2026-12-11 01:00+00'),0);
   let rows=(await db.query('select * from naturecare_private.custody_audit_runs')).rows;
   assert.equal(rows.length,1);assert.equal(rows[0].status,'failed');assert.equal(rows[0].payload,null);assert.equal(rows[0].attempt,1);
   assert.equal(new Date(rows[0].scheduled_for).toISOString(),'2026-12-11T01:00:00.000Z');
   await db.exec(definition);
   // completed_at is actual wall time; position it at the tested failure time in this disposable database.
   await db.exec("update naturecare_private.custody_audit_runs set completed_at='2026-12-11 01:00+00'");
   assert.equal(await tick('2026-12-11 01:04+00'),0);
   assert.equal(await tick('2026-12-11 01:05+00'),1);
   assert.equal(await tick('2026-12-11 01:06+00'),0);
   rows=(await db.query('select status,attempt from naturecare_private.custody_audit_runs order by attempt')).rows;
   assert.deepEqual(rows,[{status:'failed',attempt:1},{status:'completed',attempt:2}]);
  });
  await scoped('a live heartbeat cannot conceal a missing, queued or failed daily report',async()=>{
   await db.exec("update naturecare_private.custody_audit_settings set enabled_at=now()-interval'2 days',last_tick_at=clock_timestamp()");
   let s=await one('select naturecare_private.custody_audit_scheduler()');assert.equal(s.delayed,false);assert.equal(s.daily.status,'not_started');
   const due=s.daily.scheduled_for;
   await db.query("insert into naturecare_private.custody_audit_runs(trigger,scheduled_for)values('scheduled',$1)",[due]);
   s=await one('select naturecare_private.custody_audit_scheduler()');assert.equal(s.daily.status,'queued');
   await db.exec("update naturecare_private.custody_audit_runs set status='failed',error_code='57014',completed_at=now(),attempt=3");
   s=await one('select naturecare_private.custody_audit_scheduler()');assert.equal(s.delayed,false);assert.equal(s.daily.status,'failed');assert.equal(s.daily.attempt,3);
   await tick(new Date(new Date(due).getTime()+3600000).toISOString());assert.equal(await one('select count(*)from naturecare_private.custody_audit_runs'),1,'three attempts is the limit');
   await db.exec("update naturecare_private.custody_audit_runs set status='completed',error_code=null,payload=naturecare_private.custody_audit_snapshot()");
   s=await one('select naturecare_private.custody_audit_scheduler()');assert.equal(s.daily.status,'completed');
  });
  await scoped('a missing scheduler is surfaced instead of silently promising a periodic report',async()=>{
   await db.exec('delete from cron.job');await as(full);
   assert.equal((await one('select admin_custody_audit_status()')).configured,false);
   await assert.rejects(request(9750),{code:'PT503'});
   await root();assert.equal(await one('select count(*)from naturecare_private.custody_audit_runs'),0);
  });
  await scoped('snapshot details preserve source numbers and ledger postings, with guarded pagination',async()=>{
   await db.query('update naturecare_private.custody_entries set amount=110 where order_id=$1',[order]);
   await as(full);await request(9760);await root();await tick();await as(reader);
   const list=await one('select admin_custody_audit_issues($1,$2,$3)',[id(9760),cap,currency]);
   assert.equal(list.rows.length,1);assert.equal(list.rows[0].postings,undefined);assert.equal(list.rows[0].family,'order');
   const ev=await one('select admin_custody_audit_evidence($1,$2,$3,$4)',[id(9760),cap,currency,list.rows[0].key]);
   assert.equal(ev.postings.length,1);assert.equal(Number(ev.postings[0].amount),110);
   await assert.rejects(one('select admin_custody_audit_evidence($1,$2,$3,$4)',[id(9760),cap2,currency,list.rows[0].key]),/غير موجود/);
   await assert.rejects(one('select admin_custody_audit_report($1,null,\'invented\')',[id(9760)]),/غير صالحة/);
   assert.equal((await one('select admin_custody_audit_report($1,null,\'matched\')',[id(9760)])).rows.length,1);
  });
  await db.exec('rollback');
 }finally{await db.close();}
});

test('a delivered product reward pays no collection and its frozen fee remains an independent audit source',async()=>{
 const {company}=require('./goals-fixture.cjs');const c=await company('auditreward');
 try{
  await c.marketer('Mira',id(20),id(120),'Mira','0933111222',c.teams.A,'sup');await c.sell('Mira',id(300),4);
  await c.raw("insert into marketer_rewards(id,name,kind,points,product_id,quantity,active)values($1,'Rose prize','product',5,$2,8,true)",[id(400),id(1)]);
  await c.call('Mira','select marketer_club_redeem($1,$2,5,$3::jsonb)',[id(402),id(400),JSON.stringify({name:'Mira',phone:'0933111222',address:'Mazza street',province_id:c.province,area_id:c.area,note:'Call first'})]);
  await c.call('cap1',"select club_reward_action($1,1,'deliver')",[id(402)]);
  let s=(await c.raw('select naturecare_private.custody_audit_snapshot() audit'))[0].audit;assert.equal(s.captains[0].state,'matched');
  assert.equal(Number(s.captains[0].sources.find(x=>x.family==='reward').expected),-7);
  await c.raw('delete from naturecare_private.custody_entries where reward_claim_id=$1',[id(402)]);
  await c.raw('delete from naturecare_private.reward_delivery_payments where claim_id=$1',[id(402)]);
  s=(await c.raw('select naturecare_private.custody_audit_snapshot() audit'))[0].audit;
  const issue=s.captains[0].issues.find(i=>i.family==='reward');assert.equal(issue.reason,'missing_posting');assert.equal(Number(issue.expected),-7);assert.ok(issue.facts.reward_no);
 }finally{await c.db.close();}
});
