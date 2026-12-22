/* The night of the change-only catalogue on a server that cuts every long statement (owner's acceptance request of
   22 December 2026, section 3; migration 20261222190500). Supabase caps a statement at 2 minutes for the whole server
   (statement_timeout, from the configuration file), pg_cron sends each run as one statement, and the commits inside a
   procedure do not restart that timer: the night, 18 minutes at 5,200 products, was cut after 2 minutes, every night.
   Here a real PostgreSQL 17 has a server-wide limit of LIMIT_MS and every audience is slowed, so that the night is longer
   than the limit; the jobs run through a stand-in of pg_cron that behaves like the real one (pg-cron-stand-in.cjs):
   1. the functions production has: the night is cut (57014), and the next one repeats the same first audiences;
   2. the old command after the correction and before the jobs are scheduled again: one short piece, not cut;
   3. the corrected night: short runs, none cut, each audience, each ranking and the end done once, the results of a
      computation from nothing, and the runs after the end do nothing;
   4. runs killed at random, and the scheduler restarted in the middle;
   5. two sessions on the same part of the night: the second leaves at once;
   6. a night finished in the morning counts nobody's finished work as undone;
   7. the prune in parts, killed and resumed;
   8. the plan's query of the limits shows the server's own.
   Destructive only to an explicitly supplied EMPTY disposable cluster (it sets the server's statement_timeout, and puts
   it back):  bash scripts/ci/postgres-17.sh catalogue_night_ticks node tests/catalogue-night-ticks.cjs */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {Client}=require('pg');
const {bootstrap}=require('./database-fixture.cjs');
const {deltaCatalogue,P}=require('./support/catalogue-delta-fixture.cjs');
const {nightPlan,CRON}=require('./support/night-plan-sql.cjs');
const {CronStandIn}=require('./support/pg-cron-stand-in.cjs');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');

const LIMIT_MS=5000,MINUTE_MS=1000;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const wrap=client=>({exec:async q=>{await client.query(q);},query:(q,a)=>client.query(q,a),close:()=>client.end()});

(async()=>{
 if(!process.env.PG_TEST_URL)throw Error('PG_TEST_URL must identify an empty disposable database');
 const open=new Set();
 const connect=async()=>{const x=new Client({connectionString:process.env.PG_TEST_URL});x.on('error',()=>{});open.add(x);x.on('end',()=>open.delete(x));await x.connect();return x;};
 const main=await connect();await main.query('set statement_timeout=0');
 let limited=false;
 try{
  assert.equal(Number((await main.query("select count(*) n from pg_tables where schemaname='public'")).rows[0].n),0,'Refuse a nonempty database');
  assert.equal(Math.floor(Number((await main.query('show server_version_num')).rows[0].server_version_num)/10000),17,'PostgreSQL 17');
  await bootstrap(wrap(main),{availability:true});
  const c=await deltaCatalogue(wrap(main));
  await c.raw('select naturecare_private.refresh_catalogue_ranks()');
  await main.query(CRON);
  // The limit of the whole server, as the platform sets it: every new session has it, none asked for it.
  limited=true;
  await main.query(`alter system set statement_timeout='${LIMIT_MS}ms'`);await main.query('select pg_reload_conf()');
  for(let i=0;;i++){
   const x=await connect(),{rows:[r]}=await x.query("select setting,source from pg_settings where name='statement_timeout'");await x.end();
   if(r.setting===String(LIMIT_MS)){assert.equal(r.source,'configuration file');break;}
   if(i===100)throw Error('the server-wide limit is not in force');
   await sleep(50);
  }
  // Every audience and every ranking is slowed, and each write of theirs is counted.
  await main.query(`create table public.night_log(what text,kind text,aud uuid,at timestamptz default clock_timestamp());
   create function public.night_slow() returns trigger language plpgsql as $$ begin
    if current_setting('test.quiet',true)='on' then return new; end if;
    perform pg_sleep(tg_argv[1]::numeric);
    insert into public.night_log(what,kind,aud) values(tg_argv[0],to_jsonb(new)->>'kind',new.aud); return new; end $$;
   create trigger night_slow after insert or update on naturecare_private.catalogue_reconcile_state for each row execute function public.night_slow('audience','0.9');
   create trigger night_slow after insert or update on naturecare_private.catalogue_rank_state for each row execute function public.night_slow('ranks','0.2');`);
  const q=c.raw,one=async(s,a)=>(await q(s,a))[0];
  const quietly=async f=>{await main.query("set test.quiet='on'");try{return await f();}finally{await main.query("set test.quiet='off'");}};
  const AUDIENCES=5,RANKINGS=(await one('select count(*)::int+1 n from sales_teams')).n;
  // Every clock of the night's bookkeeping, back by so many hours.
  const back=hours=>quietly(async()=>{
   for(const s of ['reconcile_runs set started_at=started_at-x.i,beat_at=beat_at-x.i,finished_at=finished_at-x.i','reconcile_state set at=at-x.i','rank_state set built_at=built_at-x.i'])
    await q(`update naturecare_private.catalogue_${s} from (select $1::float*interval '1 hour' i) x where true`,[hours]);});
  const did=async what=>q('select kind,aud::text,count(*)::int n from public.night_log where what=$1 group by 1,2 order by min(at)',[what]);
  const fresh=()=>q('truncate public.night_log');
  const change=n=>q('update products set price=price+$1 where id=any($2::uuid[])',[n,[P(1),P(2),...c.bulk.slice(0,10)]]);
  const finished=async()=>(await one(`select coalesce(bool_and(finished_at is not null),false) f from naturecare_private.catalogue_reconcile_runs
   where shard=0 and started_at>=date_trunc('day',now(),'UTC')`)).f;
  const drift=()=>q('select lane,aud::text,detail from naturecare_private.catalogue_drift order by id');
  const results=async()=>({
   cards:await q('select kind::text,aud,gkey,fam,fp from naturecare_private.catalogue_fingerprints order by 1,2,3'),
   labels:await q('select product_id,fp from naturecare_private.catalogue_label_fingerprints order by 1'),
   ranks:await q('select aud,fam,popular_rank,fresh_rank from naturecare_private.catalogue_ranks order by 1,2')});
  const fromNothing=()=>quietly(async()=>{
   await q(`truncate naturecare_private.catalogue_fingerprints,naturecare_private.catalogue_label_fingerprints,
    naturecare_private.catalogue_reconcile_state,naturecare_private.catalogue_reconcile_runs,naturecare_private.catalogue_reconcile_overdue`);
   await q('delete from naturecare_private.catalogue_ranks where true');await q('delete from naturecare_private.catalogue_rank_state where true');
   await q('call naturecare_private.catalogue_nightly()');
   return results();});
  const cron=from=>new CronStandIn({admin:main,connect,from,minuteMs:MINUTE_MS});
  const cut=runs=>runs.filter(r=>r.code==='57014'),longest=runs=>Math.round(Math.max(...runs.map(r=>r.ms)));

  // 1. Without the correction: the functions and the jobs production has.
  await main.query(read('docs/verification/catalogue-night-locks-rollback.sql'));
  await q('select naturecare_private.catalogue_jobs_schedule(1)');
  const command=async()=>(await one("select command from cron.job where jobname='naturecare-catalogue-nightly'")).command;
  assert.equal(await command(),'call naturecare_private.catalogue_nightly(1)');
  const nights=[];
  for(const n of [1,2]){
   await fresh();
   const old=cron('00:29');await old.run({until:'00:31'});
   assert.deepEqual(old.runs.map(r=>[r.status,r.code]),[['failed','57014']],`night ${n}: cut by the server's limit`);
   assert.ok(old.runs[0].ms>=LIMIT_MS*0.9&&old.runs[0].ms<LIMIT_MS*2,`after ${longest(old.runs)} ms`);
   assert.equal(await finished(),false,'the night did not end');
   assert.equal((await one("select count(*)::int n from naturecare_private.catalogue_reconcile_state where kind='L'")).n,0,'no labels, no end of the night');
   nights.push((await did('audience')).map(r=>r.kind+r.aud));
   await back(24);
  }
  assert.ok(nights[0].length>=1&&nights[0].length<AUDIENCES,`${nights[0].length} of ${AUDIENCES} audiences before the cut`);
  assert.equal(nights[1][0],nights[0][0],'the second night begins again with the same audience');
  console.log(`1. without the correction: 57014 after ${LIMIT_MS} ms, two nights, ${nights.map(n=>n.length).join(' and ')} of ${AUDIENCES} audiences, the same first ones, never the end`);

  // 2. The correction applied, the jobs not scheduled again yet: the old command does one short piece.
  await main.query('begin');await main.query(read('supabase/migrations/20261222190500_catalogue_night_locks.sql'));await main.query('commit');
  assert.equal(await command(),'call naturecare_private.catalogue_nightly(1)','the migration changes no job');
  await fresh();
  const between=cron('00:29');await between.run({until:'00:31'});
  assert.deepEqual(between.runs.map(r=>r.status),['succeeded'],'one short run, not cut');
  assert.equal(await finished(),false,'the night is not finished by one run');
  assert.ok((await did('ranks')).length>=1,'what it finished is kept');
  await back(24);
  console.log(`2. the old command under the correction: ${longest(between.runs)} ms, not cut, the night left unfinished until the jobs are scheduled again`);

  // 3. The corrected night, as catalogue_jobs_schedule() schedules it.
  await q('select naturecare_private.catalogue_jobs_schedule(2)');
  const night=async(label,during=async()=>{})=>{
   await fresh();
   const s=cron('00:29'),work=during(s);let over=0;
   await s.run({until:'01:15',stop:async x=>{if(!over&&await finished())over=x.minute;return over&&x.minute>=over+3;}});
   await work;
   assert.equal(await finished(),true,`${label}: the night ended ${JSON.stringify({parts:await q('select * from naturecare_private.catalogue_reconcile_runs order by shard'),
    drift:await drift(),runs:s.runs.map(r=>[r.at,r.jobname,r.status,r.message,Math.round(r.ms)].join(' '))},null,1)}`);
   return s;
  };
  await change(3);
  const known=(await drift()).length,s3=await night('3');
  assert.deepEqual(cut(s3.runs),[],'no run was cut');
  assert.deepEqual(s3.runs.filter(r=>r.status!=='succeeded'),[],'every run succeeded');
  assert.ok(s3.runs.filter(r=>r.ms>500).length>=3,'the night took several runs');
  assert.ok(longest(s3.runs)<LIMIT_MS,`the longest run took ${longest(s3.runs)} ms`);
  assert.deepEqual((await did('ranks')).map(r=>r.n),Array(RANKINGS).fill(1),'each ranking once a night');
  assert.deepEqual((await did('audience')).map(r=>r.n),Array(AUDIENCES+1).fill(1),'each audience and the labels once a night');
  assert.deepEqual((await drift()).slice(known),[],'no drift, no error');
  // A run after the end does nothing and costs nearly nothing.
  const books=async()=>JSON.stringify([await q('select * from naturecare_private.catalogue_reconcile_runs order by shard'),await q('select kind::text,aud,at from naturecare_private.catalogue_reconcile_state order by 1,2')]);
  const before=await books(),A=await connect(),B=await connect(),idle=[];
  for(let i=0;i<21;i++){const t=performance.now();await A.query('call naturecare_private.catalogue_night_tick(0,2)');idle.push(performance.now()-t);}
  assert.equal(await books(),before,'nothing is written after the end');
  idle.sort((a,b)=>a-b);assert.ok(idle[10]<50,`${idle[10]} ms`);
  const got3=await results();
  assert.deepEqual(got3,await fromNothing(),'the same as computed from nothing');
  console.log(`3. the corrected night: ${s3.runs.length} runs, 0 cut, the longest ${longest(s3.runs)} ms of ${LIMIT_MS}; a run after the end ${idle[10].toFixed(1)} ms; the results of a computation from nothing`);

  // 4. Runs killed at random moments, and the scheduler restarted (its waiting runs forgotten).
  for(const round of [1,2,3]){
   await back(24);await change(round%2?-3:3);
   let killed=0;
   const s4=await night(`4, round ${round}`,async s=>{
    while(killed<4&&!await finished()){
     await sleep(300+Math.random()*900);
     const live=s.runs.filter(r=>r.client);if(!live.length)continue;
     if((await one('select pg_terminate_backend($1) k',[live[Math.floor(Math.random()*live.length)].pid])).k)killed+=1;
     s.restart();
    }});
   assert.ok(killed>=1,`${killed} killed`);
   assert.deepEqual(cut(s4.runs),[]);
   assert.equal((await one("select count(*)::int n from pg_locks where locktype='advisory'")).n,0,'nothing is held');
   assert.ok((await did('audience')).every(r=>r.n===1),'what was finished is not done again');
   assert.equal((await drift()).length,known,'no drift, no error, no shard reported missing');
   const got=await results();
   assert.deepEqual(got,await fromNothing(),`round ${round}: the same as computed from nothing`);
   console.log(`4. round ${round}: ${killed} runs killed of ${s4.runs.length}, the scheduler restarted each time: the night ended, the same results`);
  }

  // 5. Two sessions on the same part: pg_cron never does it with one job; two jobs of a part, or a person, can.
  await back(24);await fresh();
  const a=A.query('call naturecare_private.catalogue_night_tick(0,1)');await sleep(150);
  const tb=performance.now();await B.query('call naturecare_private.catalogue_night_tick(0,1)');const mb=performance.now()-tb;
  await a;
  assert.ok(mb<150,`the second session left after ${Math.round(mb)} ms`);
  assert.ok([...await did('ranks'),...await did('audience')].every(r=>r.n===1),'nothing was done twice');
  console.log(`5. two sessions on the same part of the night: the second left after ${mb.toFixed(1)} ms`);

  // 6. The other shards finished at night, shard 0 did not; it is finished five hours later.
  await back(24);await q('truncate naturecare_private.catalogue_reconcile_runs');
  let N=2;
  for(;;N++){const r=await one('select bool_or((hashtext(id::text)&2147483647)%$1<>0) o from sales_teams where active and supervisor_auth_id is not null',[N]);if(r.o)break;}
  for(let i=1;i<N;i++)for(let k=0;k<20;k++){
   await A.query('call naturecare_private.catalogue_night_tick($1,$2)',[i,N]);
   if((await one('select finished_at is not null f from naturecare_private.catalogue_reconcile_runs where shard=$1',[i])).f)break;
  }
  // Inside the same night, which lasts from 03:00 to 03:00 in Damascus.
  const {h}=await one("select least(5.0,greatest(0,extract(epoch from clock_timestamp()-date_trunc('day',now(),'UTC'))/3600-0.2))::float h");
  await back(h);await fresh();
  for(let k=0;k<30&&!await finished();k++)await A.query('call naturecare_private.catalogue_night_tick(0,$1)',[N]);
  assert.equal(await finished(),true);
  assert.deepEqual((await drift()).slice(known),[],'nobody is reported missing');
  assert.deepEqual(await q('select * from naturecare_private.catalogue_reconcile_overdue'),[],'nothing is left to the next night');
  const again=(await did('audience')).filter(r=>r.kind!=='L').map(r=>r.aud);
  assert.deepEqual(await q('select x from unnest($1::uuid[]) x where (hashtext(x::text)&2147483647)%$2<>0',[again,N]),[],'only shard 0 was done');
  console.log(`6. a night finished ${h.toFixed(1)} hours later: nobody's finished work was counted as undone (${N} shards)`);

  // 7. The prune in parts. The old rows are older than every row of this week, and the last night older than the window.
  await back(24*9);
  for(let i=0;i<12;i++)await q(`insert into naturecare_private.catalogue_changes(kind,key) select 'a',$1::uuid from generate_series(1,25)`,[c.bulk[i]]);
  await q(`insert into naturecare_private.catalogue_changes(kind,key) select 'a',gen_random_uuid() from generate_series(1,90)`);
  await q("update naturecare_private.catalogue_changes set at=at-interval '9 days' where true");await change(1);
  const log=async()=>one(`select (select count(*)::int from naturecare_private.catalogue_changes where at<now()-interval '7 days') old,
   (select pruned_through::text from naturecare_private.catalogue_log_state) mark`);
  const newest=await q(`select key::text,max(xid)::text x from naturecare_private.catalogue_changes
   where at<now()-interval '7 days' and aud is null and kind='a' and key is not null group by 1 order by 1`);
  // A slow part, so that the prune is longer than the limit; one part is killed.
  await main.query(`create function public.prune_slow() returns trigger language plpgsql as 'begin perform pg_sleep(0.7); return null; end';
   create trigger prune_slow after update on naturecare_private.catalogue_log_state for each statement execute function public.prune_slow()`);
  const {old}=await log();assert.ok(old>300);
  await q(`alter database ${(await one('select quote_ident(current_database()) d')).d} set naturecare.catalogue_prune_rows='${Math.ceil(old/8)}'`);
  const s7=cron('01:19'),marks=[];let killed7=false;
  await s7.run({until:'01:31',stop:async x=>{
   const {mark}=await log();if(marks.at(-1)!==mark)marks.push(mark);
   const live=x.runs.find(r=>r.client);
   if(!killed7&&marks.length>=3&&live)killed7=(await one('select pg_terminate_backend($1) k',[live.pid])).k;
   return false;}});
  assert.equal(killed7,true,'one run was killed');
  assert.deepEqual(cut(s7.runs),[]);
  assert.deepEqual([...new Set(s7.runs.map(r=>r.jobname))],['naturecare-catalogue-prune']);
  assert.equal(s7.runs.filter(r=>r.status!=='succeeded').length,1,'only the killed one failed');
  assert.ok(marks.length>=6,`${marks.length} marks: one a part`);
  assert.equal((await log()).old,0,'every old row is folded');
  assert.deepEqual(await q(`select key::text,max_xid::text x from naturecare_private.catalogue_compact where key::text=any($1) and kind='a'
   and aud='00000000-0000-0000-0000-000000000000' order by 1`,[newest.map(k=>k.key)]),newest,'each key with its newest change');
  assert.ok((await one('select finished_at f from naturecare_private.catalogue_reconcile_runs where shard=-1')).f,'the prune ended');
  assert.ok(s7.runs.slice(-2).every(r=>r.ms<300),`the runs after it: ${s7.runs.slice(-2).map(r=>Math.round(r.ms))} ms`);
  console.log(`7. the prune: ${marks.length-1} parts in ${s7.runs.length} runs, one killed, none cut, nothing lost`);

  // 8. The plan's check on this server: the limit nobody set for a role is shown, with where it comes from.
  const limits=[].concat(await B.query(nightPlan().sql.limits)).flatMap(r=>r.rows);
  assert.ok(limits.some(r=>r.name==='statement_timeout'&&Number(r.setting)===LIMIT_MS&&r.source==='configuration file'),`the server-wide limit is shown: ${JSON.stringify(limits)}`);
  console.log('8. the plan\'s `limits` shows the server-wide limit and its source');
  console.log('Catalogue night under a server-wide statement limit verified on PostgreSQL 17.');
 }finally{
  if(limited)await main.query('alter system reset statement_timeout').then(()=>main.query('select pg_reload_conf()')).catch(()=>{});
  await Promise.allSettled([...open].map(x=>x.end()));
 }
})().catch(err=>{console.error(err);process.exitCode=1;});
