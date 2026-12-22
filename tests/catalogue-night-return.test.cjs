// The night's work is finished whatever stops it, and a viewer who comes back within or past the kept week gets the
// differences (owner's acceptance request of 22 December 2026, section 3; migration 20261222190500). The locks between the
// jobs, the syncs and the orders are proved on PostgreSQL 17 (tests/catalogue-night-locks.cjs); here, on one connection:
// - returns after 6, 7 and 8 days, with a night and a prune every day, and with every night missed: always a delta,
//   deep-equal to a fresh full read, for marketers and supervisors, with the availability labels;
// - a night run again by hand after it was killed continues where it stopped, for three hours; later it is a new night (the
//   scheduled runs continue it for its whole day: tests/catalogue-night-ticks.cjs, case 6);
// - an audience and the end of the night stopped by another session's lock are tried again the same night.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {syncFixture,sync,assemble,assembleLabels,fresh}=require('./support/catalogue-sync-client.cjs');
const {D}=require('./support/catalogue-delta-fixture.cjs');
const {nightPlan,CRON}=require('./support/night-plan-sql.cjs');

// A night belongs to one UTC day, and the cases below set its start up to 20 minutes back: in the first 25 minutes of a
// UTC day the clock (the database's too) reads half an hour later, so that both moments are of the same day.
const clock=Date.now.bind(Date);
if(clock()%86400e3<25*60e3)Date.now=()=>clock()+30*60e3;

const DAY=86400000000n;                       // a day in a cursor's microseconds
const clone=states=>Object.fromEntries(Object.entries(states).map(([v,s])=>[v,{...s,byKey:new Map(s.byKey),order:[...s.order]}]));
const removedOf=stats=>new Set(stats.answers.flatMap(a=>a.removed||[]));

for(const nights of [true,false])test(`catalogue returns after 6, 7 and 8 days | ${nights?'a night and a prune every day':'every night missed, then one'}`,async t=>{
 const {c,states,check}=await syncFixture(t);
 await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
  select x.id,'Leaving '||x.n,25,8,$2,20,true,now()-interval '40 days','leaving' from unnest($1::uuid[]) with ordinality x(id,n)`,
  [Array.from({length:8},(_,i)=>D(1100+i)),c.care]);
 await check('first download');
 // Who leaves when, with the newest transaction of that moment: her own last sync logs the labels it computed after the
 // snapshot of her cursor, so the cursor itself does not separate what she left behind from what came later.
 const xid=async()=>(await c.raw('select pg_current_xact_id()::text x'))[0].x;
 const groups={8:clone(states)},leftAt={8:await xid()};
 // One day later: every clock of the kept rows and of the devices' cursors is a day older.
 const dayPasses=async()=>{
  for(const q of ['catalogue_changes set at=at','catalogue_reconcile_state set at=at','catalogue_rank_state set built_at=built_at'])
   await c.raw(`update naturecare_private.${q}-interval '1 day'`);
  // «new» is counted from the publication: that clock moves without a write anybody would log.
  await c.raw('set session_replication_role=replica');
  await c.raw("update products set published_at=published_at-interval '1 day'");
  await c.raw('set session_replication_role=origin');
  for(const g of [states,...Object.values(groups)])for(const s of Object.values(g)){
   const parts=s.cursor.split('.');parts[3]=String(BigInt(parts[3])-DAY);s.cursor=parts.join('.');
  }
 };
 const night=async()=>{await c.raw('call naturecare_private.catalogue_nightly()');await c.raw('select naturecare_private.catalogue_prune()');};
 for(let d=1;d<=8;d++){
  // Day d: a price, a hide (shown again two days later), a delete, a stock-out, a new product.
  await c.raw('update products set price=price+$2 where id=$1',[c.bulk[d],d]);
  await c.raw('update products set app_published=false where id=$1',[c.bulk[20+d]]);
  if(d>2)await c.raw('update products set app_published=true where id=$1',[c.bulk[18+d]]);
  await c.raw('delete from products where id=$1',[D(1099+d)]);
  await c.raw('update stock set qty=0 where product_id=$1',[c.bulk[40+d]]);
  await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
   values($1,'Day '||$2::text,31,9,$3,20,true,now(),'fresh')`,[D(1200+d),d,c.care]);
  await check(`day ${d}`);
  if(nights)await night();
  await dayPasses();
  if(d<=2){groups[8-d]=clone(states);leftAt[8-d]=await xid();}   // who left at the end of day 1 is away 7 days, of day 2, 6 days
 }
 if(!nights)await night();
 // The kept week: what changed in the last six days is in the log itself; the changes of the eighth day are folded.
 const folded=async days=>Number((await c.raw('select count(*) n from naturecare_private.catalogue_compact where max_xid>$1::xid8',
  [leftAt[days]]))[0].n);
 assert.equal(await folded(6),0,'six days: the log still holds every change since');
 assert.ok(await folded(8)>0,'eight days: the first changes are folded into the compacted log');
 for(const days of [6,7,8]){
  for(const [v,held] of Object.entries(groups[days])){
   const r=await sync(c,v,held),label=`back after ${days} days · ${v}`;
   assert.equal(r.stats.complete,false,`${label}: the differences, not the catalogue`);
   assert.deepEqual(assemble(r.state),await fresh(c,v),label);
   const now=await c.call(v,'select marketer_availability_catalogue()');
   assert.deepEqual(assembleLabels(r.state),{products:now.products,multi_provinces:now.multi_provinces},`${label}: the labels`);
   const gone=removedOf(r.stats);
   for(let d=9-days;d<=8;d++)assert.ok(gone.has('s:'+D(1099+d)),`${label}: the product deleted on day ${d} is removed`);
   if(days<8)assert.ok(!gone.has('s:'+D(1100)),`${label}: nothing from before she left`);
   assert.ok(r.state.byKey.has('s:'+c.bulk[21])&&!r.state.byKey.has('s:'+c.bulk[28]),`${label}: shown again, still hidden`);
   assert.ok(r.stats.cards<r.state.order.length/4,`${label}: ${r.stats.cards} cards of ${r.state.order.length}`);
  }
 }
 await check('who never left');
});

test('catalogue night | the plan: what it says to paste works, before and after the jobs are stopped',async t=>{
 const {c}=await syncFixture(t,{viewers:['A1']});
 const {db}=c;
 const plan=nightPlan();
 const run=async name=>(await db.exec(plan.sql[name])).map(r=>r.rows);
 await db.exec(CRON);
 await db.exec('select naturecare_private.catalogue_jobs_schedule()');

 await t.test('it names the very file it tells to apply',()=>{
  const file=fs.readFileSync(path.join(__dirname,'../supabase/migrations/20261222190500_catalogue_night_locks.sql'));
  assert.ok(plan.text.includes('`'+crypto.createHash('md5').update(file).digest('hex')+'`'),'the md5 of 20261222190500 is the one in the plan');
 });

 // Changed with the short runs of 20261222190500: five jobs instead of three, and a line of `runs` is a part of a night (its
 // runs counted, its failures and the last message with them), not a run.
 await t.test('the state it describes: the correction is in, the five jobs are scheduled, none runs',async()=>{
  const [[state],jobs]=await run('state');
  assert.deepEqual(state,{pg_cron:true,night_locks:true,jobs:5,old_jobs:0});
  assert.deepEqual(jobs.map(j=>[j.jobname,j.schedule,j.active]),[['naturecare-catalogue-nightly','30-59 0 * * *',true],
   ['naturecare-catalogue-nightly-0-late','0-14 1 * * *',true],['naturecare-catalogue-nightly-1','30-59 0 * * *',true],
   ['naturecare-catalogue-nightly-1-late','0-14 1 * * *',true],['naturecare-catalogue-prune','20-29 1 * * *',true]]);
  assert.deepEqual(await run('running'),[[]],'nobody runs a job or holds its lock');
 });

 await t.test('the runs and their messages are still there once the jobs are stopped',async()=>{
  await db.exec(`insert into cron.job_run_details(jobid,command,status,return_message,start_time,end_time)
    select jobid,command,'succeeded','CALL',x.at+n*interval '1 minute',x.at+n*interval '1 minute'+interval '30 seconds'
    from cron.job cross join generate_series(0,3) n cross join (select date_trunc('day',now(),'UTC')-interval '23 hours' as at) x where jobname<>'naturecare-catalogue-prune';
   insert into cron.job_run_details(jobid,command,status,return_message,start_time,end_time)
    select jobid,command,'failed','ERROR: canceling statement due to lock timeout',x.at,x.at+interval '1 minute'
    from cron.job cross join (select date_trunc('day',now(),'UTC')-interval '22 hours 30 minutes' as at) x where jobname='naturecare-catalogue-prune';
   insert into cron.job(jobname,schedule,command) values('another','* * * * *','select 1');
   insert into cron.job_run_details(jobid,command,status,start_time,end_time) select jobid,command,'succeeded',now(),now() from cron.job where jobname='another'`);
  const [before]=await run('runs');
  assert.deepEqual(before.map(r=>[r.command,Number(r.runs),Number(r.failed),Number(r.work_minutes)]).sort(),[
   ['call naturecare_private.catalogue_night_tick(0, 2)',8,0,4],['call naturecare_private.catalogue_night_tick(1, 2)',8,0,4],
   ['call naturecare_private.catalogue_prune_tick()',1,1,1]],'the night\'s two parts and the prune, no other job');
  assert.ok(before.every(r=>r.scheduled));
  const [[stopped]]=await run('stop');
  assert.equal(stopped.catalogue_jobs_unschedule,5);
  assert.equal((await run('state'))[0][0].jobs,0);
  const [after]=await run('runs');
  assert.deepEqual(after.map(r=>[r.command,r.runs,r.failed,r.message]),before.map(r=>[r.command,r.runs,r.failed,r.message]),'the same runs, the failure and its message included');
  assert.match(after.find(r=>/prune/.test(r.command)).message,/lock timeout/);
  assert.ok(after.every(r=>r.scheduled===false),'marked as no longer scheduled');
  for(const name of ['shards','drift','health','waiting','limits'])assert.ok((await run(name)).length>=1,`${name} answers`);
 });

 await t.test('a stopped night is finished by the line it gives: a shard that ended is not done again',async()=>{
  // As many shards as it takes for shard 0 not to have every team (their ids are random).
  let n=2;
  while(!Number((await c.raw(`select count(*) n from sales_teams t where t.active and (hashtext(t.id::text) & 2147483647)%$1<>0`,[n]))[0].n))n++;
  for(let i=1;i<n;i++)await c.raw(`call naturecare_private.catalogue_reconcile(null,${i},${n})`);
  const others=async()=>c.raw(`select s.kind::text,s.aud,s.at from naturecare_private.catalogue_reconcile_state s
   where s.kind<>'L' and (hashtext(s.aud::text) & 2147483647)%$1<>0 order by 1,2`,[n]);
  const done=await others();
  assert.ok(done.length>0);
  // Shard 0 as a kill at its end leaves it.
  await c.raw(`insert into naturecare_private.catalogue_reconcile_runs(shard,shards,started_at,beat_at,finished_at)
   values(0,$1,now()-interval '20 minutes',now()-interval '6 minutes',null)`,[n]);
  const [shards]=await run('shards');
  assert.deepEqual(shards.map(s=>s.finish_with),[`call naturecare_private.catalogue_night_tick(0, ${n})`,...Array(n-1).fill(null)],'only the shard that did not end');
  await c.raw(shards[0].finish_with);
  assert.deepEqual(await others(),done,'the shard that ended was not done again');
  assert.deepEqual((await run('shards'))[0].map(s=>s.finish_with),Array(n).fill(null),'nothing is left');
  // The scheduled line of a shard that ended does nothing. What the plan warns of is catalogue_reconcile: it starts that
  // shard afresh, the same results and all of its time.
  for(let i=0;i<n;i++)await c.raw(`call naturecare_private.catalogue_night_tick(${i}, ${n})`);
  assert.deepEqual(await others(),done);
  const [{shard}]=await c.raw('select (hashtext($1::text) & 2147483647)%$2::int shard',[done[0].aud,n]);
  await c.raw(`call naturecare_private.catalogue_reconcile(null,${shard},${n})`);
  assert.notEqual(+(await others())[0].at,+done[0].at,'a finished shard run again does its audiences again');
 });
});

test('catalogue night | what stops it is finished the same night',async t=>{
 const {c}=await syncFixture(t,{viewers:['A1']});
 const {db}=c;
 const q=async(s,a)=>c.raw(s,a);
 const NIGHT='call naturecare_private.catalogue_reconcile()';
 await q(NIGHT);
 const kept=async()=>q(`select kind::text,aud::text,at from naturecare_private.catalogue_reconcile_state where kind<>'L' order by 1,2`);
 const errors=async()=>q(`select aud::text,detail from naturecare_private.catalogue_drift where lane='error' order by id`);
 const audiences=(await kept()).length;
 assert.ok(audiences>=4);

 await t.test('run again the same night, a killed night does only what is left',async()=>{
  // As the kill left it: started ten minutes ago, never finished, half of its audiences done since.
  await q(`update naturecare_private.catalogue_reconcile_runs set started_at=now()-interval '10 minutes',beat_at=now()-interval '9 minutes',finished_at=null`);
  await q(`update naturecare_private.catalogue_reconcile_state set at=now()-interval '1 day'`);
  const [half]=await q(`with x as (select kind,aud from naturecare_private.catalogue_reconcile_state where kind<>'L' order by 1,2 limit 2)
   update naturecare_private.catalogue_reconcile_state s set at=now()-interval '9 minutes' from x where s.kind=x.kind and s.aud=x.aud returning s.at`);
  await q(NIGHT);
  assert.equal((await kept()).filter(r=>+r.at===+half.at).length,2,'the two audiences done are kept');
  assert.equal(Number((await q(`select count(*) n from naturecare_private.catalogue_reconcile_state where at>now()-interval '1 minute'`))[0].n),audiences-2+1,'the others and the labels are done');
  assert.ok((await q('select finished_at f from naturecare_private.catalogue_reconcile_runs where shard=0'))[0].f);
 });

 await t.test('a finished night, or one stopped more than three hours ago, is not continued',async()=>{
  for(const [label,set] of [['finished',"started_at=now()-interval '10 minutes'"],['four hours old',"started_at=now()-interval '4 hours',finished_at=null"]]){
   await q(`update naturecare_private.catalogue_reconcile_runs set ${set}`);
   await q(`update naturecare_private.catalogue_reconcile_state set at=now()-interval '2 minutes'`);
   await q(NIGHT);
   assert.equal(Number((await q(`select count(*) n from naturecare_private.catalogue_reconcile_state where at>now()-interval '1 minute'`))[0].n),audiences+1,`${label}: every audience again`);
  }
 });

 // A lock another session holds too long, planted: the first n writes of a run's state row fail with 55P03. The count is
 // a sequence, which a rollback does not undo.
 await db.exec(`create sequence public.night_busy_n;
  create function public.night_busy() returns trigger language plpgsql as $$ begin
   if new.kind::text = tg_argv[0] and nextval('public.night_busy_n') <= tg_argv[1]::integer then
    raise exception 'planted lock' using errcode = '55P03'; end if; return new; end $$;`);
 const busy=async(kind,n,f)=>{
  await db.exec(`alter sequence public.night_busy_n restart;
   create trigger night_busy before insert or update on naturecare_private.catalogue_reconcile_state for each row execute function public.night_busy('${kind}', ${n})`);
  try{return await f();}finally{await db.exec('drop trigger night_busy on naturecare_private.catalogue_reconcile_state');}
 };

 await t.test('an audience stopped by a lock is done at the next try',async()=>{
  const before=(await errors()).length;
  await q(`update naturecare_private.catalogue_reconcile_state set at=now()-interval '1 day'`);
  await busy('m',2,()=>q(NIGHT));
  assert.equal(Number((await q(`select count(*) n from naturecare_private.catalogue_reconcile_state where at>now()-interval '1 minute'`))[0].n),audiences+1);
  assert.equal((await errors()).length,before,'nothing was left behind, nothing is reported');
 });

 await t.test('the end of the night stopped by a lock is tried again, and says so',async()=>{
  const before=(await errors()).length;
  await q(`update naturecare_private.catalogue_reconcile_state set at=now()-interval '1 day'`);
  await busy('L',2,()=>q(NIGHT));
  assert.equal(Number((await q(`select count(*) n from naturecare_private.catalogue_reconcile_state where kind='L' and at>now()-interval '1 minute'`))[0].n),1,'the labels are done');
  assert.deepEqual((await errors()).slice(before).map(r=>r.detail),[1,2].map(n=>({step:'end',try:n,state:'55P03',message:'planted lock'})));
 });

 await t.test('an end that never succeeds fails the job, and the next run does it',async()=>{
  await db.exec("set naturecare.catalogue_night_end_tries='2'");
  const failed=await busy('L',99,()=>q(NIGHT)).then(()=>null,e=>e);
  await db.exec('reset naturecare.catalogue_night_end_tries');
  assert.match(failed?.message||'',/the end of the night failed 2 times/,'pg_cron records a failed run');
  assert.equal((await q('select finished_at f from naturecare_private.catalogue_reconcile_runs where shard=0'))[0].f,null,'the night is not marked finished');
  await q(NIGHT);
  assert.ok((await q('select finished_at f from naturecare_private.catalogue_reconcile_runs where shard=0'))[0].f);
 });

 await t.test('its functions are closed to clients',async()=>{
  assert.deepEqual(await q(`select p.oid::regprocedure::text f,r.r from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   cross join (values ('anon'),('authenticated')) r(r) where n.nspname='naturecare_private'
    and (p.proname in ('catalogue_prune','catalogue_reconcile','catalogue_reconcile_end','catalogue_reconcile_labels','catalogue_reconcile_step','catalogue_jobs_schedule')
     or p.proname ~ '^catalogue_(night|prune)_?')
    and has_function_privilege(r.r,p.oid,'execute')`),[]);
  assert.equal(Number((await q(`select count(*) n from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='naturecare_private' and p.proname='catalogue_reconcile_end'`))[0].n),1);
 });
});
