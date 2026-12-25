// Three functions wrote without a WHERE, which pg-safeupdate refuses for every request that comes through the API:
// resuming Express from the console, every change to the NatureCare AI lab (its safety stop included), and the base of
// the custody rebuild. 20261223232000_safeupdate_three_functions.sql names the rows each of them means. This suite calls
// them with the refusal on, on the real migration chain; tests/safeupdate-three-concurrency.cjs holds two at once.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,userId}=require('./database-fixture.cjs');
const f=require('./safeupdate-fixture.cjs');

const describe=`select p.oid::regprocedure::text name,pg_get_functiondef(p.oid) def,p.proacl::text acl,p.proowner::regrole::text owner,
 p.prosecdef secdef,p.proconfig::text config from pg_proc p where p.oid=any($1::regprocedure[]::oid[]) order by 1`;

test('safeupdate | the reader finds an unguarded write and leaves the guarded ones',()=>{
 assert.equal(f.unguarded('begin update a.t x set n=(select 1 from b where b.id=1); end').length,1);
 assert.equal(f.unguarded('with g as (delete from a.t returning 1) select 1 from g where true').length,1);
 assert.deepEqual(f.unguarded(`update a.t set n=now()where id; delete from a.t x where x.n=1; -- update a.t set n=1;
  insert into a.t values(1) on conflict (id) do update set n=1; select 1 from a.t for update;`),[]);
});

test('safeupdate | the three functions with the refusal on',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 const names=Object.keys(f.THREE);
 const functions=async()=>(await db.query(describe,[names])).rows;
 let main, afterSafeUpdate;
 await bootstrap(db,{beforeMigration:async file=>{if(file===f.MIGRATION)main=await functions();else if(main&&!afterSafeUpdate)afterSafeUpdate=await functions();}});
 await f.seed(db);
 await db.exec(f.digestFunction+f.refuseUnguarded);

 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const as=async(role,claim)=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claims',$1,false)",[claim??'']);await db.exec('set role '+role);};
 const admin=()=>as('authenticated',f.adminClaims());
 const express=(action,data={})=>one('select express_admin($1,$2)',[action,data]);
 const ai=(action,data={},role='owner')=>one('select nature_ai_control($1,$2,$3)',[action,f.lab(role),data]);
 const digest=async()=>(await raw('select public.fixture_digest() d'))[0].d;
 // The tables that a call changed, by name: nothing else in the database may differ.
 const changedBy=async call=>{
  const before=await digest();
  const out=await call();
  const after=await digest();
  assert.deepEqual(Object.keys(after),Object.keys(before));
  return {out,tables:Object.keys(after).filter(k=>after[k]!==before[k]).sort()};
 };
 const PAUSE='naturecare_private.express_pause',EVENTS='naturecare_private.express_events';
 const LAB='naturecare_private.nature_ai_lab',CHANGES='naturecare_private.nature_ai_changes';
 const LEDGER='naturecare_private.custody_entries';
 const labRow=async()=>(await raw(`select * from ${LAB}`))[0];
 const ledger=()=>raw(`select captain_id,at,kind,amount::float amount,currency,order_id,payment_id,scope,note,source from ${LEDGER} order by captain_id,at,kind,amount`);
 const balances=()=>raw(`select c.captain_id,c.balance::float owed,coalesce((select sum(amount) from ${LEDGER} e where e.captain_id=c.captain_id),0)::float ledger from captain_balances c order by 1`);

 await t.test('no function of the database updates or deletes without a WHERE, with no exception',async()=>{
  const rows=await raw(`select p.oid::regprocedure::text name,p.prosrc src from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname in ('public','naturecare_private') and p.prokind in ('f','p') and p.proname not like 'fixture_%' order by 1`);
  assert.ok(rows.length>1000,`${rows.length} functions`);
  assert.deepEqual(rows.flatMap(r=>f.unguarded(r.src).map(s=>r.name+': '+s)),[]);
 });

 await t.test('Express: resume removes the pause record and nothing else',async()=>{
  await raw(`insert into naturecare_private.express_policy(area,enabled) values($1,true)`,[f.area]);
  await admin();
  assert.equal((await express('pause')).paused,true);
  assert.equal((await express('pause')).paused,true,'pausing twice keeps one record');
  assert.equal((await raw(`select count(*)::int n from ${PAUSE}`))[0].n,1);
  const {out,tables}=await changedBy(async()=>{await admin();return express('resume');});
  assert.equal(out.paused,false);
  assert.deepEqual(Object.keys(out.policies),[f.area],'the area policies stay');
  assert.deepEqual(tables,[EVENTS,PAUSE]);
  assert.equal((await raw(`select count(*)::int n from ${PAUSE}`))[0].n,0);
 });

 await t.test('Express: a repeated resume finds nothing to remove and still answers',async()=>{
  const {out,tables}=await changedBy(async()=>{await admin();return express('resume');});
  assert.equal(out.paused,false);
  assert.deepEqual(tables,[EVENTS]);
 });

 await t.test('Express: only the pause record is named, not whatever the table holds',async()=>{
  // The table allows the one record today. Without that check, a second row must survive a resume.
  await db.exec('reset role;begin');
  try{
   await db.exec(`alter table ${PAUSE} drop constraint express_pause_paused_check;insert into ${PAUSE} values(false),(true)`);
   await admin();await express('resume');
   assert.deepEqual(await raw(`select paused from ${PAUSE}`),[{paused:false}]);
  }finally{await db.exec('rollback');}
 });

 await t.test('Express: a wrong action, a captain and a visitor change nothing',async()=>{
  await admin();await express('pause');
  const {tables}=await changedBy(async()=>{
   await admin();await assert.rejects(express('resum'),/طلب غير صالح/);
   await as('authenticated',claims(f.emails.cap1,userId(f.emails.cap1)));await assert.rejects(express('resume'),/يلزم حساب الإدارة الكامل/);
   await as('anon');await assert.rejects(express('resume'),/permission denied/);
   await as('service_role');await assert.rejects(express('resume'),/permission denied/);
  });
  assert.deepEqual(tables,[]);
  await admin();assert.equal((await express('read')).paused,true);
  await express('resume');
 });

 await t.test('NatureCare AI: each owner change writes the one lab record and its log line',async()=>{
  const config={enabled:true,providerEnabled:false,imagesEnabled:false,skills:['lab.simulate','knowledge.read']};
  const fact={id:'delivery.quote',validUntil:'2027-01-01T00:00:00Z'};
  let revision=Number((await labRow()).revision);
  for(const [action,data,check] of [
   ['configure',{config},l=>assert.deepEqual(l.settings,config)],
   ['approve',{fact},l=>assert.deepEqual(l.facts,{'delivery.quote':fact})],
   ['compare',{comparison:{passed:true}},l=>assert.deepEqual(l.comparison,{passed:true})],
   ['checkpoint',{},l=>assert.deepEqual(l.fallback,config)],
   ['stop',{},l=>assert.equal(l.settings.enabled,false)],
   ['rollback',{},l=>assert.deepEqual(l.settings,config)],
  ]){
   const {out,tables}=await changedBy(async()=>{await as('service_role');return ai(action,{revision,...data});});
   assert.deepEqual(out,{ok:true,revision:revision+1},action);
   assert.deepEqual(tables,[CHANGES,LAB],action);
   const row=await labRow();
   assert.equal(Number(row.revision),++revision);check(row);
  }
 });

 await t.test('NatureCare AI: a critical measure pauses its skill, once for one event',async()=>{
  const before=await labRow();
  const record={id:id(950),metric:{skill:'knowledge.read',outcome:'failed',critical:'leak'}};
  await as('service_role');
  assert.equal((await ai('record',record,'marketer')).ok,true);
  const paused=await labRow();
  assert.deepEqual(paused.paused,['knowledge.read']);
  assert.equal(Number(paused.revision),Number(before.revision)+1);
  const {out,tables}=await changedBy(async()=>{await as('service_role');return ai('record',record,'marketer');});
  assert.deepEqual([out,tables],[{ok:true},[]]);
 });

 await t.test('NatureCare AI: a stale panel, another scope, a seller and the app roles change nothing',async()=>{
  const {revision}=await labRow();
  const {tables}=await changedBy(async()=>{
   await as('service_role');
   assert.deepEqual(await ai('configure',{revision:Number(revision)-1,config:{enabled:true}}),{ok:false,code:'stale_revision'});
   await assert.rejects(ai('stop',{},'marketer'),/owner_required/);
   await assert.rejects(ai('erase',{revision}),/invalid_action/);
   await assert.rejects(one('select nature_ai_control($1,$2,$3)',['stop',{...f.lab(),environment:'production'},{}]),/invalid_scope/);
   for(const role of ['anon','authenticated']){await as(role);await assert.rejects(ai('stop'),/permission denied/);}
  });
  assert.deepEqual(tables,[]);
 });

 await t.test('NatureCare AI: a write that reaches no record fails and leaves no log line',async()=>{
  await db.exec(`reset role;create function public.fixture_swallow() returns trigger language plpgsql as 'begin return null; end';
   create trigger fixture_swallow before update on ${LAB} for each row execute function public.fixture_swallow();`);
  const {tables}=await changedBy(async()=>{await as('service_role');await assert.rejects(ai('stop'),{code:'P0002'});});
  assert.deepEqual(tables,[]);
  await db.exec(`reset role;drop trigger fixture_swallow on ${LAB};drop function public.fixture_swallow();`);
 });

 await t.test('Custody: the rebuild replaces the ledger from the orders and payments, and only the ledger',async()=>{
  const live=await balances();
  assert.deepEqual(live.map(b=>[b.owed,b.ledger]),[[300,300],[200,200]]);
  assert.ok((await ledger()).some(e=>e.kind==='collection_reversal'));
  const {out,tables}=await changedBy(()=>raw('select naturecare_private.rebuild_custody() n'));
  assert.equal(out[0].n,3);
  assert.deepEqual(tables,[LEDGER]);
  assert.deepEqual(await balances(),live);
  const rows=await ledger();
  assert.deepEqual(rows.map(e=>[e.captain_id,e.kind,e.amount,e.source]).sort(),[
   [f.cap1,'admin_payment',-150,'backfill'],[f.cap1,'collection',450,'backfill'],[f.cap2,'collection',200,'backfill']]);
  // A repeat gives the same ledger, not a second copy of it; an empty ledger is filled.
  await raw('select naturecare_private.rebuild_custody()');
  assert.deepEqual(await ledger(),rows);
  await raw(`delete from ${LEDGER}`);
  await raw('select naturecare_private.rebuild_custody_before_invest()');
  assert.deepEqual(await ledger(),rows);
 });

 // A new column that refers to another table would make the rebuild wait for a row while it holds the ledger: this fails
 // until rebuild_custody_before_invest takes that table's rows too, and the race file gets a writer for it.
 const held=['public.captains','naturecare_private.peer_transfers','naturecare_private.invest_deposits','naturecare_private.marketer_reward_claims',
  'naturecare_private.exchange_receipts','naturecare_private.captain_incentive_ledger','naturecare_private.telecom_transfers'];
 await t.test('Custody: the rebuild holds a row of every table a ledger entry refers to, before it writes',async()=>{
  const refers=(await raw(`select distinct n.nspname||'.'||c.relname name from pg_constraint k join pg_class c on c.oid=k.confrelid
   join pg_namespace n on n.oid=c.relnamespace where k.contype='f' and k.conrelid='${LEDGER}'::regclass`)).map(r=>r.name);
  assert.deepEqual([...held].sort(),refers.sort());
  const src=(await raw("select prosrc from pg_proc where oid='naturecare_private.rebuild_custody_before_invest()'::regprocedure"))[0].prosrc;
  const taken=[...src.slice(0,src.indexOf('delete from')).matchAll(/perform 1 from (\S+) for key share nowait;/g)].map(m=>m[1]);
  assert.deepEqual(taken,held);
  assert.deepEqual(Object.keys(f.referenced).concat('naturecare_private.telecom_transfers').filter((x,i,all)=>all.indexOf(x)===i).sort(),refers,'a race for each');
 });

 await t.test('Custody: no API role may rebuild it',async()=>{
  const {tables}=await changedBy(async()=>{
   for(const [role,claim] of [['authenticated',f.adminClaims()],['anon'],['service_role']]){
    await as(role,claim);
    for(const fn of ['rebuild_custody','rebuild_custody_before_invest'])await assert.rejects(one(`select naturecare_private.${fn}()`),/permission denied/,role);
   }
  });
  assert.deepEqual(tables,[]);
 });

 await t.test('the migration changes those writes alone, and its rollback gives back what main had',async()=>{
  // Runtime cases above use the entire chain. Exercise the exact historical pair for rollback,
  // before the later direct-payment exclusion in the custody rebuild.
  const current=await functions();
  const fixed=afterSafeUpdate;
  assert.equal(fixed?.length,3);
  assert.equal(main?.length,3);
  const rest=rows=>rows.map(({def,...r})=>r);
  assert.deepEqual(rest(current),rest(fixed),'later migrations preserve grants, owner and settings');
  for(const row of fixed)await db.exec(row.def);
  assert.deepEqual(await functions(),fixed);
  assert.deepEqual(rest(fixed),rest(main),'grants, owner, definer and settings');
  // Comments apart, every line that is not in the other version.
  const lines=(a,b)=>a.def.split('\n').filter(l=>!b.def.split('\n').includes(l)).map(l=>l.trim()).filter(l=>!l.startsWith('--'));
  const changed=Object.fromEntries(main.map((m,i)=>[m.name.replace(/\(.*/,''),[lines(m,fixed[i]),lines(fixed[i],m)]]));
  assert.deepEqual(changed,{
   express_admin:[['else delete from naturecare_private.express_pause; end if;'],
    ['else delete from naturecare_private.express_pause where paused; end if;']],
   nature_ai_control:[['facts=s.facts, comparison=s.comparison, paused=s.paused, fallback=s.fallback;'],
    ['facts=s.facts, comparison=s.comparison, paused=s.paused, fallback=s.fallback',
     'where singleton=s.singleton returning singleton into strict s.singleton;']],
   'naturecare_private.rebuild_custody_before_invest':[['declare n integer;','delete from naturecare_private.custody_entries;'],
    ["declare n integer; last_seq bigint; asked text:=current_setting('lock_timeout'); patience integer; give_up timestamptz;",
     "select setting::integer into patience from pg_catalog.pg_settings where name='lock_timeout';",
     'give_up:=clock_timestamp()+make_interval(secs=>coalesce(nullif(patience,0),60000)/1000.0);','loop','begin',
     "perform set_config('lock_timeout',least(coalesce(nullif(patience,0),500),500)||'ms',true);",
     'lock table naturecare_private.custody_entries in share row exclusive mode;',
     ...held.map(t=>`perform 1 from ${t} for key share nowait;`),
     "perform set_config('lock_timeout',asked,true);",'exit;','exception when lock_not_available then',
     'if clock_timestamp()>=give_up then raise; end if;','end;','perform pg_sleep(0.02+random()*0.03);','end loop;',
     'select max(seq) into last_seq from naturecare_private.custody_entries;',
     'delete from naturecare_private.custody_entries where seq<=last_seq;']],
  });

  await assert.rejects(db.exec(f.migration()),/unexpected definition/,'a second run is refused');
  await db.exec('rollback');
  assert.deepEqual(await functions(),fixed,'and changes nothing');

  await db.exec(f.rollback());
  assert.deepEqual(await functions(),main);
  // What production does today with these three, call by call.
  await admin();await express('pause');
  await assert.rejects(express('resume'),{code:'21000',message:'DELETE requires a WHERE clause'});
  assert.equal((await express('read')).paused,true,'Express stays paused');
  await as('service_role');
  await assert.rejects(ai('stop'),{code:'21000',message:'UPDATE requires a WHERE clause'});
  await assert.rejects(raw('select naturecare_private.rebuild_custody()'),{code:'21000',message:'DELETE requires a WHERE clause'});
  await assert.rejects(db.exec(f.rollback()),/unexpected definition/,'the rollback runs once too');
  await db.exec('rollback');

  await db.exec(f.migration());
  assert.deepEqual(await functions(),fixed);
  await admin();assert.equal((await express('resume')).paused,false);
 });
});
