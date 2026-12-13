const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('admin financial statements show the entire person history with balances independent of paging and filters',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 const full='finance-full@test', reader='finance-reader@test', denied='finance-staff@test';
 const marketer='finance-marketer@test', other='finance-other@test';
 const user=userId(marketer), captain=id(901), legacy=id(902), withdrawal=id(903);
 const one=async(sql,args)=>Object.values((await db.query(sql,args)).rows[0])[0];
 const as=async email=>{
  await db.exec('reset role; set role authenticated');
  await one("select set_config('request.jwt.claims',$1,false)",[claims(email)]);
 };
 const people=(q,r=null,off=0)=>one('select admin_financial_people($1,$2,$3)',[q,r,off]);
 const statement=({person=user,type='user',book=null,from=null,to=null,flow=null,kind=null,cursor=null,limit=40}={})=>
  one('select admin_financial_statement($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
   [person,type,book,from,to,flow,kind,cursor?.at??null,cursor?.key??null,limit]);
 const sumWallet=x=>x.summaries.find(s=>s.book==='wallet');
 try{
  await bootstrap(db);
  for(const email of [full,reader,denied,marketer,other]) await seedAccount(db,email);
  await db.query("insert into admins(email,auth_user_id,perms) values ($1,$2,null),($3,$4,array['console:financial-statements:read']),($5,$6,array['console:staff:read'])",
   [full,userId(full),reader,userId(reader),denied,userId(denied)]);
  await db.query("insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values($1,$2,$3,'marketer','مسوّقة الاختبار','0911000001')",
   [user,id(991),userId(full)]);
  await db.query("insert into public.captains(id,name,email) values($1,'كابتن المالية','finance-captain@test')",[captain]);
  await db.query("insert into public.marketers(id,name) values($1,'حساب قديم')",[legacy]);
  await db.query("insert into public.marketer_payments(marketer_id,amount,note,created_at) values($1,80,'دفعة قديمة','2026-12-04 10:11:33+00')",[legacy]);
  await db.query(`insert into naturecare_private.ledger_entries(user_id,role,kind,amount,reason,dedupe_key,created_at)
   select $1,'marketer','admin_reward',1.25,'دفعة قديمة', 'test:'||n,'2026-12-03 04:00:00+00'
   from generate_series(1,305) n order by n`,[user]);
  await db.query(`insert into naturecare_private.ledger_entries(user_id,kind,amount,ref_id,dedupe_key,created_at) values
   ($1,'admin_deduction',-20,null,'test:deduction','2026-12-04 20:59:59+00'),
   ($1,'withdrawal',-100,$2,'test:withdrawal','2026-12-04 21:00:00+00'),
   ($1,'admin_reward',30,null,'marketer-redemption:test','2026-12-04 21:00:00+00'),
   ($1,'invest_transfer_out',-60,$3,'test:invest','2026-12-05 08:00:00+00'),
   ($4,'admin_reward',999,null,'test:other','2026-12-05 08:01:00+00')`,[user,withdrawal,id(904),userId(other)]);
  await db.query(`insert into naturecare_private.withdrawals(id,user_id,amount,fee,status,requested_at,decided_at,decided_by)
    values ($1,$2,100,5,'paid','2026-12-04 21:00:00+00','2026-12-05 07:30:18+00',$3)`,[withdrawal,user,userId(full)]);
  await db.query(`insert into naturecare_private.invest_entries(user_id,role,kind,amount,currency,balance_after,ref_type,ref_id,dedupe_key,created_at)
    values ($1,'marketer','transfer_in',60,'ل.س',60,'transfer',$2,'test:invest:in','2026-12-05 08:00:00+00')`,[user,id(904)]);
  await db.query(`insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency,note)
    values($1,'2026-12-05 08:00:00+00','collection',100,'ل.س','تحصيل'),($1,'2026-12-05 08:00:00+00','admin_payment',-40,'ل.س','قبض إدارة')`,[captain]);
  await db.query(`insert into naturecare_private.captain_incentive_cycles(id,captain_id,starts_at,ends_at,tiers,plan_source,sla_hours,currency)
    values($1,$2,'2026-11-01 08:00:00+00','2026-12-01 08:00:00+00',naturecare_private.incentive_cap_plan(100),'captain',48,'ل.س')`,[id(908),captain]);
  await db.query(`insert into naturecare_private.captain_incentive_statements(id,captain_id,cycle_id,status,summary,orders,fingerprint,currency,approved_at)
    values($1,$2,$3,'approved','{}','[]','statement','ل.س','2026-12-01 08:00:00+00')`,[id(905),captain,id(908)]);
  await db.query(`insert into naturecare_private.captain_incentive_ledger(id,captain_id,month,statement_id,kind,amount,currency,dedupe_key,created_at) values
    ($1,$3,'2026-11-01',$4,'accrual',50,'ل.س','test:incentive:accrual','2026-12-01 08:00:00+00'),
    ($2,$3,'2026-11-01',$4,'payout',20,'ل.س','test:incentive:payout','2026-12-02 08:00:00+00')`,[id(906),id(907),captain,id(905)]);

  await t.test('global permission and scoped read access are enforced on both endpoints',async()=>{
   for (const email of [denied,marketer]){
    await as(email);
    await assert.rejects(people(null),{code:'PT403'});
    await assert.rejects(statement(),{code:'PT403'});
   }
   await db.exec('reset role; set role anon');
   await assert.rejects(people(null),{code:'42501'});
   await as(reader);
   assert.equal((await people('0911000001')).rows[0].id,user);
   assert.equal((await people('كابتن','captain')).rows[0].id,captain);
   assert.equal((await people('%')).rows.length,0);
   assert.equal((await statement()).person.id,user);
   await as(full);
   await assert.rejects(statement({type:'legacy'}),{code:'PT404'});
   await assert.rejects(statement({from:'2026-12-06',to:'2026-12-01'}),{code:'PT400'});
  });

  await t.test('all 310 wallet events are reachable, including 305 equal timestamps',async()=>{
   let page=await statement({book:'wallet',limit:42});
   const rows=[];
   do{
    rows.push(...page.rows);
    if(!page.has_more)break;
    page=await statement({book:'wallet',limit:42,cursor:page.next});
   }while(true);
   assert.equal(rows.length,310);
   assert.equal(new Set(rows.map(r=>r.entry_key)).size,310);
   assert.equal(rows.at(-1).before,0);
   assert.equal(rows[0].balance_after,231.25);
   for(let i=0;i<rows.length-1;i++)assert.equal(rows[i].before,rows[i+1].balance_after);
   assert.deepEqual(rows.slice(0,5).map(r=>r.kind),['invest_transfer_out','withdrawal_paid','points_cash','withdrawal','admin_deduction']);
  });

  await t.test('Damascus midnight and movement filters preserve historical balances and statement totals',async()=>{
   const all=await statement({book:'wallet',from:'2026-12-05',to:'2026-12-05'});
   assert.deepEqual(all.rows.map(r=>[r.amount,r.before,r.balance_after]),[
    [-60,291.25,231.25],[0,291.25,291.25],[30,261.25,291.25],[-100,361.25,261.25],
   ]);
   assert.deepEqual([all.rows[1].detail.gross,all.rows[1].detail.fee,all.rows[1].detail.net],[100,5,95]);
   const filtered=await statement({book:'wallet',from:'2026-12-05',to:'2026-12-05',flow:'out',kind:'withdrawal'});
   assert.equal(filtered.rows.length,1);
   assert.equal(filtered.rows[0].before,361.25);
   assert.deepEqual(sumWallet(filtered),sumWallet(all));
   assert.deepEqual([sumWallet(all).opening,sumWallet(all).total_in,sumWallet(all).total_out,sumWallet(all).closing],[361.25,30,160,231.25]);
   const day=await statement({book:'wallet',from:'2026-12-04',to:'2026-12-04'});
   assert.deepEqual(day.rows.map(r=>r.kind),['admin_deduction']);
  });

  await t.test('investment transfer legs, captain custody, incentives and legacy payments retain their own balances',async()=>{
   const current=await statement();
   const transfer=current.rows.filter(r=>r.ref_id===id(904));
   assert.deepEqual(transfer.map(r=>[r.book,r.amount,r.before,r.balance_after]),[
    ['wallet',-60,291.25,231.25],['investment',60,0,60],
   ]);
   const own=await statement({person:captain,type:'captain'});
   assert.deepEqual(own.rows.map(r=>[r.book,r.kind,r.amount,r.before,r.balance_after]),[
    ['custody','admin_payment',-40,100,60],['custody','collection',100,0,100],
    ['incentives','incentive_payout',-20,50,30],['incentives','incentive_accrual',50,0,50],
   ]);
   const old=await statement({person:legacy,type:'legacy'});
   assert.deepEqual(old.rows.map(r=>[r.book,r.amount,r.before,r.balance_after]),[['legacy',-80,0,-80]]);
  });
  await t.test('export includes every page once, the same balances, filters and scoped authorization',async()=>{
   const run=(person=user,type='user',book=null,from=null,to=null,flow=null,kind=null)=>one(
    'select public.admin_financial_statement_export($1,$2,$3,$4,$5,$6,$7)',[person,type,book,from,to,flow,kind]);
   const all=await run();
   assert.equal(all.total,311);
   assert.equal(all.rows.length,311);
   assert.equal(new Set(all.rows.map(r=>r.entry_key)).size,311);
   assert.deepEqual(all.rows.slice(0,40),(await statement()).rows);
   assert.deepEqual(all.summaries,(await statement()).summaries);
   assert.ok(Number.isFinite(Date.parse(all.issued_at)));
   const filtered=await run(user,'user','wallet','2026-12-05','2026-12-05','out','withdrawal');
   assert.equal(filtered.total,1);
   assert.equal(filtered.rows[0].before,361.25);
   assert.deepEqual(filtered.filters,{book:'wallet',from:'2026-12-05',to:'2026-12-05',flow:'out',kind:'withdrawal'});
   assert.equal((await run(captain,'captain')).total,4);
   assert.equal((await run(legacy,'legacy')).total,1);
   assert.equal((await run(user,'user',null,'2020-01-01','2020-01-01')).total,0);
   await assert.rejects(run(user,'user',null,'2026-12-06','2026-12-01'),{code:'PT400'});
   for(const email of [denied,marketer]){await as(email);await assert.rejects(run(),{code:'PT403'});}
   await db.exec('reset role; set role anon');
   await assert.rejects(run(),{code:'42501'});
   await as(reader);assert.equal((await run()).total,311);
   await db.exec('reset role');
   const properties=(await db.query("select provolatile,prosecdef from pg_proc where oid='public.admin_financial_statement_export(uuid,text,text,date,date,text,text)'::regprocedure")).rows[0];
   assert.deepEqual(properties,{provolatile:'s',prosecdef:false});
   await db.query(`insert into naturecare_private.ledger_entries(user_id,role,kind,amount,reason,dedupe_key,created_at)
    select $1,'marketer','admin_reward',1,'export limit','export-limit:'||n,'2026-12-06 04:00:00+00'
    from generate_series(1,4690) n`,[user]);
   await as(full);
   assert.equal((await run(user,'user','wallet')).total,5000);
   await assert.rejects(run(),/يتجاوز 5000/);
  });
 }finally{
  await db.close();
 }
});
