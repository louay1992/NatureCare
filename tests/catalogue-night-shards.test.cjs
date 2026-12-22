// The night in shards (catalogue-delta spec §9.4, §20.5; review findings night-perf-1, -2, -4 and -5 of 2026-12-21).
// The night's reconciler reads one audience in about 4 s at 5,200 SKUs, so 400 audiences take 28 minutes in one session,
// over the owner's 25-minute budget. The owner's schedule (still opt-in) therefore runs it in sessions side by side.
const {test}=require('node:test');
const assert=require('node:assert/strict');

// A database with the whole chain and a stand-in for pg_cron (not in PGlite), with the same function signatures.
async function cronDb(t){
 const {bootstrap}=require('./database-fixture.cjs');
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db);
 const q=async(s,a)=>(await db.query(s,a)).rows;
 await db.exec(`create schema cron;
  create table cron.job(jobid bigserial primary key,jobname text unique,schedule text,command text);
  create table cron.job_run_details(runid bigserial primary key,jobid bigint,end_time timestamptz);
  create function cron.schedule(p_name text,p_schedule text,p_command text) returns bigint language sql as
   'insert into cron.job(jobname,schedule,command) values(p_name,p_schedule,p_command)
    on conflict (jobname) do update set schedule=excluded.schedule,command=excluded.command returning jobid';
  create function cron.unschedule(p_id bigint) returns boolean language sql as 'delete from cron.job where jobid=p_id returning true';`);
 const jobs=async()=>q(`select jobname,schedule,command from cron.job where jobname like 'naturecare-catalogue-%' order by jobname`);
 return {db,q,jobs};
}

test('catalogue night shards | the jobs',async t=>{
 const {db,q,jobs}=await cronDb(t);

 // Changed with 20261222190500: one run a night of each part was cut by the server's 2-minute statement limit, so the
 // schedule is now many short runs (a window for each part), and it replaces the three jobs of before by name.
 await t.test('the owner\'s schedule runs the night in two sessions side by side, in short runs, and replaces the old jobs',async()=>{
  await db.exec(`select cron.schedule('naturecare-catalogue-nightly','30 0 * * *','call naturecare_private.catalogue_nightly(2)');
   select cron.schedule('naturecare-catalogue-nightly-1','31 0 * * *','call naturecare_private.catalogue_reconcile(null, 1, 2)');
   select cron.schedule('naturecare-catalogue-prune','20 1 * * *','select naturecare_private.catalogue_prune()');`);
  assert.deepEqual(await q('select naturecare_private.catalogue_jobs_schedule() n'),[{n:5}]);
  assert.deepEqual(await jobs(),[
   {jobname:'naturecare-catalogue-nightly',schedule:'30-59 0 * * *',command:'call naturecare_private.catalogue_night_tick(0, 2)'},
   {jobname:'naturecare-catalogue-nightly-0-late',schedule:'0-14 1 * * *',command:'call naturecare_private.catalogue_night_tick(0, 2)'},
   {jobname:'naturecare-catalogue-nightly-1',schedule:'30-59 0 * * *',command:'call naturecare_private.catalogue_night_tick(1, 2)'},
   {jobname:'naturecare-catalogue-nightly-1-late',schedule:'0-14 1 * * *',command:'call naturecare_private.catalogue_night_tick(1, 2)'},
   {jobname:'naturecare-catalogue-prune',schedule:'20-29 1 * * *',command:'call naturecare_private.catalogue_prune_tick()'}]);
 });

 await t.test('unscheduling removes every shard\'s job',async()=>{
  await q('select naturecare_private.catalogue_jobs_schedule(3)');
  await q('select naturecare_private.catalogue_jobs_unschedule()');
  assert.deepEqual(await jobs(),[]);
 });

 await t.test('the rollback script unschedules every shard\'s job too',async()=>{
  const sql=require('node:fs').readFileSync(require('node:path').join(__dirname,'../docs/verification/catalogue-delta-rollback.sql'),'utf8');
  const step=sql.match(/^-- 1\. The night jobs[^\n]*\n(do \$\$[\s\S]*?end \$\$;)/m);
  await q('select naturecare_private.catalogue_jobs_schedule(3)');
  await db.exec(step[1]);
  assert.deepEqual(await jobs(),[]);
 });
});

// The delta fixture (three teams: five audiences) with the whole chain.
async function nightDb(t){
 const {bootstrap}=require('./database-fixture.cjs');
 const {deltaCatalogue}=require('./support/catalogue-delta-fixture.cjs');
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db,{availability:true});
 await deltaCatalogue(db);
 const q=async(s,a)=>(await db.query(s,a)).rows;
 return {db,q};
}

test('catalogue night shards | the procedure',async t=>{
 const {db,q}=await nightDb(t);

 await t.test('a run that fails leaves no lock that would block the next night',async()=>{
  // The marketers' audiences fail (a fault planted where their run is recorded).
  await db.exec(`create function public.night_fault() returns trigger language plpgsql as
    'begin if new.kind = ''m'' then raise exception ''planted fault''; end if; return new; end';
   create trigger night_fault before insert or update on naturecare_private.catalogue_reconcile_state
    for each row execute function public.night_fault();`);
  t.after(()=>db.exec('drop trigger if exists night_fault on naturecare_private.catalogue_reconcile_state').catch(()=>{}));
  await q('call naturecare_private.catalogue_reconcile()').catch(()=>{});
  await db.exec('drop trigger night_fault on naturecare_private.catalogue_reconcile_state');
  assert.deepEqual(await q(`select objid from pg_locks where locktype='advisory' and pid=pg_backend_pid()`),[]);
 });

 // Each night starts from nothing; every write of an audience's run (its state row) is counted. The tables are emptied
 // only where they exist, so that on a tree without the shards' bookkeeping these tests fail on the behaviour.
 const reset=()=>db.exec(`do $$ declare t text; begin
   foreach t in array array['catalogue_fingerprints','catalogue_label_fingerprints','catalogue_reconcile_state',
     'catalogue_reconcile_runs','catalogue_reconcile_overdue','catalogue_drift'] loop
    if to_regclass('naturecare_private.'||t) is not null then execute format('truncate naturecare_private.%I',t); end if;
   end loop; end $$;delete from public.night_runs`);
 const result=async()=>({
  cards:await q('select kind::text,aud,gkey,fp from naturecare_private.catalogue_fingerprints order by 1,2,3'),
  labels:await q('select product_id,fp from naturecare_private.catalogue_label_fingerprints order by 1'),
  runs:await q('select kind::text,aud::text,count(*)::int n from public.night_runs group by 1,2 order by 1,2')});
 await db.exec(`create table public.night_runs(kind "char",aud uuid);
  create function public.night_count() returns trigger language plpgsql as
   'begin insert into public.night_runs values (new.kind, new.aud); return new; end';
  create trigger night_count after insert or update on naturecare_private.catalogue_reconcile_state
   for each row execute function public.night_count();`);
 // The teams' ids are random, so the number of shards is the smallest that leaves audiences in shard 0 and elsewhere
 // (the shard rule of catalogue_reconcile: the team's hash modulo the number of shards).
 const shardsOf=async n=>q(`select x.kind::text,x.team::text aud,(hashtext(x.team::text) & 2147483647) % $1 shard from (
   select 'm'::"char" kind,t.id team from sales_teams t where t.active
    and exists (select 1 from marketer_memberships m where m.team_id=t.id and m.status='approved')
   union all select 's',t.id from sales_teams t where t.active and t.supervisor_auth_id is not null) x order by 1,2`,[n]);
 let N=2;
 while(N<16&&new Set((await shardsOf(N)).map(a=>a.shard===0)).size<2)N++;
 const audiences=await shardsOf(N);
 const others=audiences.filter(a=>a.shard!==0);

 await t.test('the shards reconcile every audience exactly once, with the result of one session',async()=>{
  await reset();
  await q('call naturecare_private.catalogue_reconcile()');
  const one=await result();
  assert.equal(one.runs.length,6,'five audiences and the labels');
  await reset();
  for(let i=N-1;i>=0;i--)await q('call naturecare_private.catalogue_reconcile(null, $1, $2)',[i,N]);
  assert.deepEqual(await result(),{...one,runs:one.runs.map(r=>({...r,n:1}))});
 });

 // No grace for shards not started yet in the next two (their jobs run a minute after shard 0's; default 5 minutes).
 const graceless=async()=>{
  await db.exec("set naturecare.catalogue_shard_grace = '0'");
  t.after(()=>db.exec('reset naturecare.catalogue_shard_grace').catch(()=>{}));
 };

 await t.test('a shard whose job never ran is reported',async()=>{
  await reset();await graceless();
  await q('call naturecare_private.catalogue_nightly($1)',[N]);
  assert.deepEqual((await q(`select detail from naturecare_private.catalogue_drift where lane='shard'`)).map(r=>r.detail),
   [{shards:N,missing:[...new Set(others.map(a=>a.shard))].sort((a,b)=>a-b),audiences:others.length}]);
 });

 await t.test('the next night reconciles the audiences of a shard whose job never ran',async()=>{
  await reset();await graceless();
  await q('call naturecare_private.catalogue_nightly($1)',[N]);
  await q('call naturecare_private.catalogue_nightly($1)',[N]);
  assert.deepEqual((await result()).runs,[{kind:'L',aud:'00000000-0000-0000-0000-000000000000',n:2},
   ...audiences.map(a=>({kind:a.kind,aud:a.aud,n:a.shard===0?2:1}))],'shard 0 and the labels each night, the others once');
 });

 // (A shard that started and never ends is waited for at most naturecare.catalogue_shard_wait: concurrency case 17 on
 // PostgreSQL 17, with the shard's session really held.)

 await t.test('an audience that fails is logged as an error drift row, and the night goes on',async()=>{
  await reset();
  await db.exec(`create trigger night_fault before insert or update on naturecare_private.catalogue_reconcile_state
    for each row execute function public.night_fault();`);
  t.after(()=>db.exec('drop trigger if exists night_fault on naturecare_private.catalogue_reconcile_state').catch(()=>{}));
  const failed=await q('call naturecare_private.catalogue_reconcile()').then(()=>null,e=>e.message);
  await db.exec('drop trigger night_fault on naturecare_private.catalogue_reconcile_state');
  assert.equal(failed,null,'the night ends');
  const marketers=audiences.filter(a=>a.kind==='m');
  assert.deepEqual(await q(`select aud::text,detail->>'kind' kind,detail->>'message' message from naturecare_private.catalogue_drift
    where lane='error' order by 1`),marketers.map(a=>({aud:a.aud,kind:'m',message:'planted fault'})),'one error row per failed audience');
  assert.deepEqual((await result()).runs,[{kind:'L',aud:'00000000-0000-0000-0000-000000000000',n:1},
   ...audiences.filter(a=>a.kind!=='m').map(a=>({kind:a.kind,aud:a.aud,n:1}))],'the other audiences and the labels are reconciled');
 });
});
