/* The night jobs of the change-only catalogue beside each other and beside the day's work, on real concurrent
   transactions of PostgreSQL 17 (owner's acceptance request of 22 December 2026, section 3; migration 20261222123000).
   Cases 1 to 4 rebuild, one by one, the lock cycles that existed before that migration: the night's labels against the
   prune (their rows in two orders, and the log state row), and the prune against a sync that writes the audience's card
   memo. Each one ended in 40P01 there. Cases 5 to 7 run a job twice, kill one in the middle and run it again, and let a
   held row outlast the night's lock timeout. Cases 9 to 11: lock 1 held by a transaction left open, what lock 1 protects,
   and the correction applied while a night of the old functions runs. Case 8 repeats everything together: the ranks, the end of «new», the
   reconciler in two shards, the prune, label batches, syncs of both roles and order saves.
   Destructive only to an explicitly supplied EMPTY disposable database:
     bash scripts/ci/postgres-17.sh catalogue_night_locks node tests/catalogue-night-locks.cjs [part]
   part: `cases` (1 to 7, 9 to 11), `storm` (8), or nothing for both. NIGHT_ROUNDS: the storm's rounds (default 6). */
const assert=require('node:assert/strict');
const {Client}=require('pg');
const {bootstrap,claims}=require('./database-fixture.cjs');
const {deltaCatalogue,P,D}=require('./support/catalogue-delta-fixture.cjs');
const {sync,assemble,assembleLabels,empty,fullOf}=require('./support/catalogue-sync-client.cjs');
const {nightPlan}=require('./support/night-plan-sql.cjs');
const fs=require('node:fs');
const path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const plan=nightPlan();

const VIEWERS=['A1','B1','sup','supB'];
const ROUNDS=Number(process.env.NIGHT_ROUNDS||6);
const PART=process.argv[2]||'all';
// Records the failures instead of stopping at the first (to show the cycles on a tree without the fix).
const REPORT=process.env.NIGHT_REPORT_ONLY==='1';
const zero='00000000-0000-0000-0000-000000000000';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const wrap=client=>({exec:async q=>{await client.query(q);},query:(q,a)=>client.query(q,a),close:()=>client.end()});
const clone=s=>({...s,byKey:new Map(s.byKey),order:[...s.order]});
const outcome=p=>p.then(r=>({ok:true,rows:r?.rows}),e=>({ok:false,code:e.code,message:e.message,detail:e.detail,where:e.where}));

(async()=>{
 if(!process.env.PG_TEST_URL)throw Error('PG_TEST_URL must identify an empty disposable database');
 const open=new Set();
 // The jobs run without a limit (pg_cron); a request runs under the API's 8 s.
 const connect=async(limit='0')=>{
  const x=new Client({connectionString:process.env.PG_TEST_URL});x.on('error',()=>{});open.add(x);
  await x.connect();await x.query(`set statement_timeout='${limit}'`);return x;
 };
 try{
  const main=await connect('120s');
  assert.equal(Number((await main.query("select count(*) n from pg_tables where schemaname='public'")).rows[0].n),0,'Refuse a nonempty database');
  assert.equal(Math.floor(Number((await main.query('show server_version_num')).rows[0].server_version_num)/10000),17,'PostgreSQL 17');
  await bootstrap(wrap(main),{availability:true});
  const c=await deltaCatalogue(wrap(main));
  await c.raw('select naturecare_private.refresh_catalogue_ranks()');
  const on=client=>{
   const call=async(role,q,a,rpc)=>{
    await client.query('reset role');
    await client.query("select set_config('request.path',$1,false),set_config('request.method','POST',false)",['/rpc/'+(rpc||(q.match(/select\s+([a-z_]+)\(/)||[])[1]||'')]);
    const w=c.who(role);
    await client.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);
    await client.query('set role authenticated');
    try{return Object.values((await client.query(q,a)).rows[0])[0];}finally{await client.query('reset role').catch(()=>{});}
   };
   return {call};
  };
  const H=await connect(),N0=await connect(),N1=await connect(),X=await connect(),W=await connect(),S=await connect('8s');
  const waits=async p=>(await main.query('select wait_event_type t from pg_stat_activity where pid=$1',[p])).rows[0]?.t==='Lock';
  // Until the session waits on a lock, or its statement is over.
  const settled=async(p,done)=>{for(let i=0;i<1200;i++){if(done())return 'done';if(await waits(p))return 'waits';await sleep(10);}throw Error('neither waiting nor done');};
  const start=(x,q,a)=>{const s={over:false};s.result=outcome(x.query(q,a)).finally(()=>{s.over=true;});return s;};
  const deadlocks=async()=>{await main.query('select pg_stat_clear_snapshot()');return Number((await main.query('select deadlocks n from pg_stat_database where datname=current_database()')).rows[0].n);};
  const states=Object.fromEntries(VIEWERS.map(v=>[v,empty()]));
  const exact=async(label,group=states)=>{
   for(const v of Object.keys(group)){
    group[v]=(await sync(c,v,group[v])).state;
    assert.deepEqual(assemble(group[v]),await c.call(v,`select ${fullOf(v)}()`),`${label} · ${v}`);
    const now=await c.call(v,'select marketer_availability_catalogue()');
    assert.deepEqual(assembleLabels(group[v]),{products:now.products,multi_provinces:now.multi_provinces},`${label} · labels · ${v}`);
   }
  };
  // A week without a night: the log and the last night's labels are nine days old, so the prune's cutoff passes the kept
  // labels and memos (as after a failed week, or at the first night of all).
  const oldWeek=async()=>{
   await c.raw("update naturecare_private.catalogue_changes set at=at-interval '9 days'");
   await c.raw("update naturecare_private.catalogue_reconcile_state set at=at-interval '9 days'");
   await c.raw('update products set price=price+1 where id=$1',[P(8)]);
  };
  // The table's rows, physically in descending key order (a scan then meets them in the opposite order of the night).
  const reversed=async(table,order)=>{
   await c.raw(`create temp table keep as select * from naturecare_private.${table}`);
   await c.raw(`delete from naturecare_private.${table}`);await c.raw(`vacuum naturecare_private.${table}`);
   await c.raw(`insert into naturecare_private.${table} select * from keep order by ${order}`);
   await c.raw('drop table keep');
  };
  const labels=async()=>(await c.raw('select product_id id from naturecare_private.catalogue_label_cache order by product_id')).map(r=>r.id);
  const logState=async()=>(await c.raw(`select pruned_through::text pruned,reconciled_at at,(select s.at from naturecare_private.catalogue_reconcile_state s
    where s.kind='L') labels_at from naturecare_private.catalogue_log_state`))[0];
  const PRUNE='select naturecare_private.catalogue_prune() r',NIGHT='call naturecare_private.catalogue_reconcile()';
  const both=(a,b)=>[a,b].map(x=>x.ok?'ok':x.code+' '+x.message);

  // The night's results, and the same computed from nothing.
  const results=async()=>({
   cards:await c.raw('select kind::text,aud,gkey,fam,fp from naturecare_private.catalogue_fingerprints order by 1,2,3'),
   labels:await c.raw('select product_id,fp from naturecare_private.catalogue_label_fingerprints order by 1'),
   ranks:await c.raw('select aud,fam,popular_rank,fresh_rank from naturecare_private.catalogue_ranks order by 1,2')});
  const fromNothing=async()=>{
   await c.raw(`truncate naturecare_private.catalogue_fingerprints,naturecare_private.catalogue_label_fingerprints,
    naturecare_private.catalogue_reconcile_state,naturecare_private.catalogue_reconcile_runs,naturecare_private.catalogue_reconcile_overdue`);
   await c.raw('delete from naturecare_private.catalogue_ranks where true');
   await c.raw('delete from naturecare_private.catalogue_rank_state where true');
   await c.raw('call naturecare_private.catalogue_nightly()');
   return results();
  };
  const keptLabelsTrue=async label=>assert.deepEqual(await c.raw(`select k.product_id from naturecare_private.catalogue_label_cache k
    join naturecare_private.catalogue_labels(null) l on l.product_id=k.product_id
    where not k.product_id=any(naturecare_private.catalogue_label_stale(array[k.product_id])) and k.label<>l.label`),[],`${label}: every valid kept label is the computed one`);
  const drift=async()=>c.raw('select lane,gkey,detail from naturecare_private.catalogue_drift order by id');

  await exact('first download');
  await c.raw('call naturecare_private.catalogue_nightly()');
  await exact('the first night');
  const dead0=await deadlocks();
  const cycles=[];
  const noCycle=async(name,results)=>{
   const bad=results.filter(r=>!r.ok);
   if(bad.length)cycles.push(name);
   for(const b of bad)console.log(`   ${b.detail||b.message}\n   ${b.where||''}`);
   console.log(`${name}: ${results.map(r=>r.ok?'ok':r.code).join(', ')}`);
   if(!REPORT)assert.deepEqual(both(...results),['ok','ok'],name);
  };

  if(PART!=='storm'){
   // 1. The log state row. The night's end holds every kept label, then writes catalogue_log_state; the prune wrote
   //    catalogue_log_state, then asks for the kept labels. A third session holds one label, only to order the two.
   await oldWeek();
   let ids=await labels();
   await H.query('begin');await H.query('select 1 from naturecare_private.catalogue_label_cache where product_id=$1 for update',[ids[Math.floor(ids.length/2)]]);
   let before=await logState();
   let night=start(N0,NIGHT);assert.equal(await settled(N0.processID,()=>night.over),'waits','the night waits for the held label');
   let prune=start(X,PRUNE);await settled(X.processID,()=>prune.over);
   await H.query('commit');
   await noCycle('1. the night first, then the prune (label rows, log state row)',[await night.result,await prune.result]);
   let after=await logState();
   if(!REPORT){
    assert.ok(BigInt(after.pruned)>BigInt(before.pruned),'the prune did its work');
    assert.ok(after.at>before.at&&after.labels_at>before.labels_at,'the night did its work');
   }
   await exact('case 1');

   // 2. The label rows in two orders: the prune takes them as they lie in the table, the night by id.
   await oldWeek();await reversed('catalogue_label_cache','product_id desc');
   ids=await labels();
   await H.query('begin');await H.query('select 1 from naturecare_private.catalogue_label_cache where product_id=$1 for update',[ids[Math.floor(ids.length/2)]]);
   before=await logState();
   prune=start(X,PRUNE);await settled(X.processID,()=>prune.over);
   night=start(N0,NIGHT);assert.equal(await settled(N0.processID,()=>night.over),'waits','the night waits for the held label');
   await H.query('commit');
   await noCycle('2. the prune first, then the night (label rows by place and by id)',[await prune.result,await night.result]);
   after=await logState();
   if(!REPORT)assert.ok(BigInt(after.pruned)>BigInt(before.pruned)&&after.labels_at>before.labels_at,'both did their work');
   await exact('case 2');

   // 3. The prune against a sync. A1's sync keeps the cards of three re-priced products in the audience's memo, by
   //    family; the prune deletes the old rows of the same families as they lie. Before the fix the seller's sync could
   //    be the one that failed.
   const three=(await c.raw(`select p.id from products p where p.id=any($1::uuid[]) and p.family_id is null
     and not p.id in (select x from naturecare_private.catalogue_top_products() x) order by p.id limit 3`,[c.bulk.slice(60,120)])).map(x=>x.id);
   await c.raw('update products set price=price+2 where id=any($1::uuid[])',[three]);
   await exact('the three families kept');
   assert.equal((await c.raw("select fam from naturecare_private.catalogue_card_memo where maud=$1 and kind='m' and fam=any($2::uuid[])",[c.teams.A,three])).length,3,'three memo rows');
   await oldWeek();
   await c.raw('update products set price=price+2 where id=any($1::uuid[])',[three]);
   await reversed('catalogue_card_memo','fam desc');
   await H.query('begin');await H.query("select 1 from naturecare_private.catalogue_card_memo where maud=$1 and kind='m' and fam=$2 for update",[c.teams.A,three[1]]);
   const asked=(()=>{const s={over:false};s.result=outcome(sync(on(S),'A1',states.A1)).finally(()=>{s.over=true;});return s;})();
   assert.equal(await settled(S.processID,()=>asked.over),'waits','the sync waits for the held memo row');
   prune=start(X,PRUNE);await settled(X.processID,()=>prune.over);
   await H.query('commit');
   await noCycle('3. the prune beside a sync that keeps the same cards',[await asked.result,await prune.result]);
   await exact('case 3');

   // 4. The prune never waits for a request's rows: with a sync's rows held (a label, a memo row, a size row), it ends.
   //    What it leaves is not lost: the log's mark makes the row invalid for every reader, and the next prune takes it.
   await oldWeek();
   ids=await labels();
   await H.query('begin');
   await H.query('select 1 from naturecare_private.catalogue_label_cache where product_id=$1 for update',[ids[3]]);
   await H.query('select 1 from naturecare_private.catalogue_card_memo for update');
   await H.query('select 1 from naturecare_private.catalogue_card_memo_size for update');
   await H.query('select 1 from naturecare_private.catalogue_top_memo for update');
   const heldMemos=Number((await c.raw('select count(*) n from naturecare_private.catalogue_card_memo'))[0].n);
   assert.ok(heldMemos>0,'memo rows are held');
   prune=start(X,PRUNE);
   const how=await settled(X.processID,()=>prune.over);
   const stale=await main.query('select $1=any(naturecare_private.catalogue_label_stale(array[$1::uuid])) s',[ids[3]]);
   await H.query('commit');
   const p4=await prune.result;
   if(REPORT&&how!=='done')console.log('4. the prune waits for a request');
   if(!REPORT)assert.equal(how,'done','the prune ends without waiting');assert.ok(p4.ok,p4.message);
   assert.equal(stale.rows[0].s,true,'the label it left is computed again when asked');
   await exact('case 4, beside what the prune left');
   await oldWeek();await c.raw(PRUNE);
   const pruned=(await logState()).pruned;
   assert.equal(Number((await c.raw(`select count(*) n from naturecare_private.catalogue_card_memo m where pg_snapshot_xmin(m.snap)<$1::xid8`,[pruned]))[0].n),0,'the next prune takes what was left');
   assert.deepEqual(await c.raw(`select maud,kind::text,n from naturecare_private.catalogue_card_memo_size order by 1,2`),
    await c.raw(`select maud,kind::text,count(*)::int n from naturecare_private.catalogue_card_memo group by 1,2 order by 1,2`),'the sizes are the counts');
   await exact('case 4');
   console.log(`4. the prune beside held rows: done without waiting, ${heldMemos} memo rows left to the next prune`);

   if(REPORT){console.log(`report only: the cycles of cases 1 to 3: ${cycles.length}`);return;}

   // 5. The same jobs run twice at once: the results of one run, no drift.
   await c.raw('call naturecare_private.catalogue_nightly()');
   const drift5=(await drift()).length;
   const N2=await connect(),N3=await connect(),X2=await connect();
   const twice=await Promise.all([outcome(N0.query('call naturecare_private.catalogue_nightly(2)')),outcome(N1.query('call naturecare_private.catalogue_reconcile(null,1,2)')),
    outcome(N2.query('call naturecare_private.catalogue_nightly(2)')),outcome(N3.query('call naturecare_private.catalogue_reconcile(null,1,2)')),
    outcome(X.query(PRUNE)),outcome(X2.query(PRUNE))]);
   assert.deepEqual(twice.filter(r=>!r.ok),[],'every run ends');
   const got5=await results();
   assert.equal((await drift()).length,drift5,'no drift');
   assert.deepEqual(got5,await fromNothing(),'the same as computed from nothing');
   await exact('case 5');
   console.log('5. every job run twice at once: the results of one computation');

   // 6. A job killed in the middle, then run again: the night picks up where it stopped (an audience already done is not
   //    done again), a killed prune leaves nothing half done, and the results are those of an uninterrupted night.
   await c.raw('update products set price=price+3 where id=any($1::uuid[])',[c.bulk.slice(0,20)]);
   await c.raw('update stock set qty=0 where product_id=any($1::uuid[])',[c.bulk.slice(10,30)]);
   const auds=Number((await c.raw(`select count(*) n from naturecare_private.catalogue_reconcile_state where kind<>'L'`))[0].n);
   const last=(await c.raw(`select kind::text,aud from naturecare_private.catalogue_reconcile_state where kind='s' order by aud desc limit 1`))[0];
   await H.query('begin');await H.query('select 1 from naturecare_private.catalogue_reconcile_state where kind::text=$1 and aud=$2 for update',[last.kind,last.aud]);
   const began=(await c.raw('select clock_timestamp() t'))[0].t;
   night=start(N0,'call naturecare_private.catalogue_nightly(1)');
   assert.equal(await settled(N0.processID,()=>night.over),'waits','the night is held at its last audience');
   await c.raw('select pg_terminate_backend($1)',[N0.processID]);
   assert.equal((await night.result).ok,false,'the night is killed');
   await H.query('commit');
   const done=await c.raw(`select kind::text,aud,at from naturecare_private.catalogue_reconcile_state where kind<>'L' and at>=$1 order by 1,2`,[began]);
   assert.equal(done.length,auds-1,'the others were done');
   assert.equal((await c.raw("select count(*)::int n from pg_locks where locktype='advisory'"))[0].n,0,'the killed night holds nothing');
   await c.raw('call naturecare_private.catalogue_nightly(1)');
   assert.deepEqual(await c.raw(`select kind::text,aud,at from naturecare_private.catalogue_reconcile_state where (kind::text,aud) in
     (select * from unnest($1::text[],$2::uuid[])) order by 1,2`,[done.map(d=>d.kind),done.map(d=>d.aud)]),done,'the audiences already done are not done again');
   assert.ok((await c.raw('select finished_at from naturecare_private.catalogue_reconcile_runs where shard=0'))[0].finished_at,'the night ended');
   const got6=await results();
   assert.equal((await drift()).length,drift5,'no drift');
   assert.deepEqual(got6,await fromNothing(),'the same as an uninterrupted night');
   // Killed while it holds every kept label (the end of the night), then run again.
   const labelState=(await logState()).labels_at;
   const E=await connect();
   await H.query('begin');await H.query('select 1 from naturecare_private.catalogue_log_state for update');
   night=start(E,NIGHT);await settled(E.processID,()=>night.over);
   await c.raw('select pg_terminate_backend($1)',[E.processID]);await night.result;await H.query('commit');
   assert.deepEqual((await logState()).labels_at,labelState,'the killed end left nothing');
   await c.raw(NIGHT);
   assert.ok((await logState()).labels_at>labelState,'the next run ends the night');
   // The prune, killed after its folds.
   await oldWeek();
   const logRows=async()=>(await c.raw(`select (select count(*)::int from naturecare_private.catalogue_changes) log,(select count(*)::int from naturecare_private.catalogue_compact) compact`))[0];
   const rows=await logRows();
   const K=await connect();
   await H.query('begin');await H.query('select 1 from naturecare_private.catalogue_log_state for update');
   prune=start(K,PRUNE);await settled(K.processID,()=>prune.over);
   await c.raw('select pg_terminate_backend($1)',[K.processID]);
   assert.equal((await prune.result).ok,false,'the prune is killed');await H.query('commit');
   assert.deepEqual(await logRows(),rows,'the killed prune folded nothing');
   await c.raw(PRUNE);
   assert.ok((await logRows()).log<rows.log,'the next one does all of it');
   await exact('case 6');
   console.log(`6. a killed night (at audience ${auds} of ${auds}, then at its end) and a killed prune: run again, the results of an uninterrupted night`);

   // 7. A request's transaction left open longer than the night's lock timeout: the night's end is tried again, logs why,
   //    and ends once the row is free, instead of leaving the labels to the next night.
   const Z=await connect();await Z.query("set naturecare.catalogue_night_lock_timeout='300ms'");
   const drift7=(await drift()).length,at7=(await logState()).labels_at;
   await H.query('begin');await H.query('select 1 from naturecare_private.catalogue_label_cache where product_id=$1 for update',[ids[5]]);
   night=start(Z,NIGHT);
   for(let i=0;i<1000&&(await drift()).length===drift7&&!night.over;i++)await sleep(20);
   await H.query('commit');
   const n7=await night.result;
   assert.ok(n7.ok,`the night ends: ${n7.message}`);
   const why=(await drift()).slice(drift7);
   assert.ok(why.length>=1&&why.every(d=>d.lane==='error'&&d.detail.state==='55P03'),`the wait is recorded: ${JSON.stringify(why)}`);
   assert.ok((await logState()).labels_at>at7,'the labels are reconciled the same night');
   await exact('case 7');
   console.log(`7. a row held past the lock timeout: ${why.length} attempt(s) logged, then the night ended`);

   // 9. Lock 1 itself held by a transaction somebody left open (a prune run by hand, not committed). The night does not
   //    wait for ever: each try gives up, says it was lock 1, and after the last one the job fails, so pg_cron shows it;
   //    the syncs go on meanwhile. Run again, it ends by itself once the lock is free.
   const within=(p,ms,label)=>Promise.race([p,sleep(ms).then(()=>{throw Error(label);})]);
   const drift9=(await drift()).length,at9=(await logState()).labels_at,X3=await connect();
   await X.query('begin');await X.query(PRUNE);
   await Z.query('set naturecare.catalogue_night_end_tries=2');
   const stuck=await within(outcome(Z.query(NIGHT)),20000,'the night still waits for lock 1 after 20 s');
   assert.match(stuck.message||'',/the end of the night failed 2 times/,'the job fails, for pg_cron to record');
   const wait9=(await drift()).slice(drift9).map(d=>[d.lane,d.detail.step,d.detail.state,d.detail.try]);
   assert.deepEqual(wait9,[['error','end-lock','55P03',1],['error','end-lock','55P03',2]],'each try says what it waited for');
   assert.equal((await c.raw('select finished_at f from naturecare_private.catalogue_reconcile_runs where shard=0'))[0].f,null,'the night is not marked finished');
   await c.raw('update products set price=price+1 where id=$1',[P(8)]);
   await exact('case 9, while lock 1 is held');
   // The scheduled prune beside it gives up too, having done nothing, and its own limit does not outlive its wait.
   const log9=await logRows();
   await X3.query("set naturecare.catalogue_prune_lock_timeout='300ms'");
   assert.equal((await within(outcome(X3.query(PRUNE)),20000,'the prune still waits for lock 1 after 20 s')).code,'55P03','the prune fails, for pg_cron to record');
   assert.deepEqual(await logRows(),log9,'it folded nothing');
   await Z.query('set naturecare.catalogue_night_end_tries=10');
   night=start(Z,NIGHT);
   for(let i=0;i<1000&&(await drift()).length===drift9+2&&!night.over;i++)await sleep(20);
   await X.query('commit');
   assert.ok((await within(night.result,30000,'the night does not end after the lock is free')).ok,'it ends once the lock is free');
   assert.ok((await logState()).labels_at>at9,'the labels are reconciled');
   await X3.query("set lock_timeout='7s'");await X3.query('begin');await X3.query(PRUNE);
   assert.equal((await X3.query('show lock_timeout')).rows[0].lock_timeout,'7s','the caller\'s own lock timeout is back after the prune');
   await X3.query('commit');
   await exact('case 9');
   console.log('9. lock 1 held by a transaction left open: 2 tries logged and the job failed; run again, it ended once the lock was free');

   // 10. What lock 1 is for. The cycles are already broken by the prune taking only free rows; without lock 1 (removed
   //     from catalogue_reconcile_end and catalogue_reconcile_labels) this case fails with all 337 labels old. After a week
   //     without a night and without a change, a prune beside the end of a night cannot see the snapshot of the labels
   //     being kept: it moved the log's mark above it, and every label of that night was old in the morning, to be
   //     computed again in the viewers' own calls. An older transaction, over in between, sets the two apart.
   await c.raw("update naturecare_private.catalogue_changes set at=at-interval '9 days'");
   await c.raw("update naturecare_private.catalogue_reconcile_state set at=at-interval '9 days'");
   const T=await connect();
   await T.query('begin');await T.query('select pg_current_xact_id()');
   await H.query('begin');await H.query("select 1 from naturecare_private.catalogue_reconcile_state where kind='L' for update");
   night=start(Z,NIGHT);
   assert.equal(await settled(Z.processID,()=>night.over),'waits','the end of the night waits, its labels kept but not committed');
   await T.query('commit');
   prune=start(X,PRUNE);
   const beside=await settled(X.processID,()=>prune.over);
   await H.query('commit');
   assert.deepEqual(both(await night.result,await prune.result),['ok','ok'],'both end');
   const old=(await c.raw(`select cardinality(naturecare_private.catalogue_label_stale(array(select product_id from naturecare_private.catalogue_label_cache))) stale,
     (select count(*)::int from naturecare_private.catalogue_label_cache) kept`))[0];
   assert.ok(old.kept>100,`${old.kept} labels kept`);
   assert.equal(old.stale,0,`${old.stale} of ${old.kept} labels of the night are old in the morning`);
   assert.equal(beside,'waits','the prune waited for the end of the night');
   await exact('case 10');
   console.log(`10. a prune beside the end of a night: it waits, and the night's ${old.kept} labels stay valid`);

   // 11. The correction applied to a database whose jobs already run without it (production since 22 December 2026). The
   //     plan's check (docs/catalogue-night-jobs.ar.md, `running`) shows a night at work and a transaction left open with
   //     lock 1, and nothing between nights. Applied all the same in the middle of a night of the old functions, that
   //     night ends and its results are right.
   const running=async()=>(await main.query(plan.sql.running)).rows.map(r=>[r.pid,r.state,r.holds_lock_1]);
   assert.deepEqual(await running(),[],'nothing runs between nights');
   await X.query('begin');await X.query(PRUNE);
   assert.deepEqual(await running(),[[X.processID,'idle in transaction',true]],'a prune left open is shown with lock 1');
   await X.query('commit');
   await main.query(read('docs/verification/catalogue-night-locks-rollback.sql'));
   const corrected=async()=>(await c.raw("select to_regprocedure('naturecare_private.catalogue_reconcile_end(timestamptz,integer,integer)') is not null y"))[0].y;
   assert.equal(await corrected(),false,'the functions production has');
   await c.raw('update products set price=price+1 where id=any($1::uuid[])',[c.bulk.slice(0,20)]);
   const last11=(await c.raw(`select kind::text,aud from naturecare_private.catalogue_reconcile_state where kind='s' order by aud desc limit 1`))[0],drift11=(await drift()).length;
   await H.query('begin');await H.query('select 1 from naturecare_private.catalogue_reconcile_state where kind::text=$1 and aud=$2 for update',[last11.kind,last11.aud]);
   const F=await connect(),at11=(await logState()).labels_at;
   night=start(F,'call naturecare_private.catalogue_nightly(1)');
   assert.equal(await settled(F.processID,()=>night.over),'waits','a night of the old functions is held at its last audience');
   assert.deepEqual((await running()),[[F.processID,'active',false]],'the check shows the night');
   await main.query('begin');await main.query(read('supabase/migrations/20261222123000_catalogue_night_locks.sql'));await main.query('commit');
   assert.equal(await corrected(),true);
   await H.query('commit');
   const n11=await night.result;
   assert.ok(n11.ok,`the night that was running ends: ${n11.message}`);
   assert.ok((await logState()).labels_at>at11,'with its labels');
   assert.equal((await drift()).length,drift11,'no drift, no error');
   assert.deepEqual(await results(),await fromNothing(),'the same as computed from nothing');
   await exact('case 11');
   console.log('11. the correction applied in the middle of a night of the old functions: the night ended, the results are right');
  }

  if(PART!=='cases'){
   // 8. Everything together, again and again.
   const Q=await Promise.all(VIEWERS.map(()=>connect('8s'))),O=await Promise.all([1,2].map(()=>connect('8s'))),L=await connect('8s'),X2=await connect();
   const time={sync:[],order:[],night:[],prune:[]};
   const timed=async(k,f)=>{const t=performance.now();try{return await f();}finally{time[k].push(performance.now()-t);}};
   const customer=JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'});
   await c.raw('update stock set qty=qty+100000 where product_id=any($1::uuid[])',[[P(1),P(2),...c.bulk.slice(200,260)]]);
   let n=0;const errors=[],refused={};
   // As the app: a submit refused because the price moved is quoted again; any other refusal is a rule's answer (P0001).
   const buy=async(x,i)=>{
    const line=JSON.stringify([{product_id:c.bulk[200+(i*7)%60],qty:1,profit:2},{product_id:P(2),qty:1,profit:2}]),request=D(20000+i);
    for(let k=0;k<20;k++){
     const quote=await on(x).call('A1','select commerce_quote_order($1,$2,$3::jsonb)',[c.province,c.area,line]);
     try{await timed('order',()=>on(x).call('A1','select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[request,quote.revision,c.province,c.area,customer,line]));return true;}
     catch(e){if(/تغيّر السعر/.test(e.message))continue;throw e;}
    }
    return false;
   };
   const guard=(who,p)=>p.catch(e=>{
    if(who==='order'&&e.code==='P0001'){refused[e.message]=(refused[e.message]||0)+1;return;}
    errors.push(`${who}: ${e.code} ${e.message}`);
   });
   const saved=async()=>(await c.raw("select count(*)::int n from orders where order_source='marketer_app'"))[0].n;
   const dead8=await deadlocks(),drift8=(await drift()).length,saved8=await saved();
   let sold=0,batches=0,killed=0,commits=0;
   for(let round=1;round<=ROUNDS;round++){
    // Half the rounds follow a missed week: the prune's cutoff then passes the kept labels and memos. Two «new»
    // products reach their last day (the clock's work, so the log has no row of it): the night ends their badge.
    if(round%2)await oldWeek();else await c.raw("update naturecare_private.catalogue_changes set at=at-interval '9 days'");
    const tired=[0,1].map(i=>c.bulk[(round*2+i)%20]);
    await c.raw(`update products set published_at=now()-interval '1 minute' where id=any($1::uuid[])`,[tired]);
    await exact(`round ${round}, before`);
    await c.raw('set session_replication_role=replica');
    await c.raw(`update products set published_at=now()-interval '90 days' where id=any($1::uuid[])`,[tired]);
    await c.raw('set session_replication_role=origin');
    const away=Object.fromEntries(VIEWERS.map(v=>[v,clone(states[v])]));
    let live=true;
    const loop=async(who,f)=>{for(let i=0;live;i++)await guard(who,f(i));};
    const kill=round%3===0;
    const day=[
     ...VIEWERS.map((v,i)=>loop('sync '+v,async()=>{states[v]=await timed('sync',async()=>(await sync(on(Q[i]),v,states[v])).state);})),
     ...O.map(x=>loop('order',async()=>{if(await buy(x,n++))sold++;})),
     loop('labels',async()=>{await L.query('select naturecare_private.catalogue_refresh_labels(50)');batches++;await sleep(5);}),
     loop('write',async i=>{
      await W.query('update products set price=price+$2 where id=$1',[c.bulk[40+i%40],Math.floor(i/40)%2?-1:1]);
      await W.query('update stock set qty=case when qty=0 then 5 else 0 end where product_id=$1',[c.bulk[100+i%50]]);commits+=2;await sleep(8);}),
     // The week's prune, and one that keeps nothing: that one folds everything and finds every kept label and memo old,
     // so it asks for the most rows, at every moment of the night.
     loop('prune',async i=>{await timed('prune',()=>i%2?X.query(PRUNE):X2.query("select naturecare_private.catalogue_prune(interval '0')"));await sleep(15);}),
    ];
    const nights=[await connect(),await connect()];
    const run=(x,i)=>timed('night',()=>x.query(i?'call naturecare_private.catalogue_reconcile(null,1,2)':'call naturecare_private.catalogue_nightly(2)'));
    const jobs=nights.map((x,i)=>kill?outcome(run(x,i)):guard('night '+i,run(x,i)));
    if(kill){
     // Both shards killed somewhere in the middle, then run again beside the same work.
     await sleep(200+Math.random()*1500);
     await main.query('select pg_terminate_backend(p) from unnest($1::int[]) p',[nights.map(x=>x.processID)]);
     killed+=(await Promise.all(jobs)).filter(r=>!r.ok).length;
     const again=[await connect(),await connect()];
     await Promise.all(again.map((x,i)=>guard('night again '+i,run(x,i))));
     await Promise.all(again.map(x=>{open.delete(x);return x.end();}));
    }else{await Promise.all(jobs);await Promise.all(nights.map(x=>{open.delete(x);return x.end();}));}
    live=false;await Promise.all(day);
    if(!REPORT)assert.deepEqual(errors,[],`round ${round}: no failure`);
    // No change lost: the viewers that synced all along, and those away since before the round.
    await exact(`round ${round}`);
    await exact(`round ${round}, the viewers that were away`,away);
    for(const v of ['A1','sup'])for(const t of tired)assert.equal(states[v].byKey.get('s:'+t)?.fresh,false,`${v}: «new» ended for ${t}`);
    await keptLabelsTrue(`round ${round}`);
    const false8=(await drift()).slice(drift8);
    if(!REPORT)assert.deepEqual(false8,[],`round ${round}: logged changes are no drift`);
    // The quiet night after it equals one computed from nothing.
    await c.raw('call naturecare_private.catalogue_nightly()');
    assert.deepEqual(await results(),await fromNothing(),`round ${round}: the results of a computation from nothing`);
    console.log(`   round ${round}${kill?' (both shards killed and run again)':''}: ${sold} orders, ${time.sync.length} syncs, ${time.prune.length} prunes so far`);
   }
   const of=xs=>{const s=[...xs].sort((a,b)=>a-b);return s.length?`${s.length}, p50 ${Math.round(s[Math.floor(s.length/2)])} ms, longest ${Math.round(s.at(-1))} ms`:'0';};
   assert.ok(sold>=ROUNDS,`${sold} orders saved`);
   assert.equal(await saved()-saved8,sold,'one order in the table for each one accepted');
   assert.ok(Math.max(...time.order)<8000&&Math.max(...time.sync)<8000,'no order save or sync reached the 8 s limit');
   console.log(`8. ${ROUNDS} rounds together: ${await deadlocks()-dead8} deadlocks, ${errors.length} errors${errors.length?' '+JSON.stringify([...new Set(errors)]):''}; ${killed} jobs killed and run again;`,
    `${commits} writes, ${batches} label batches, ${sold} orders accepted, refused ${JSON.stringify(refused)}\n   night ${of(time.night)}; prune ${of(time.prune)}\n   order save ${of(time.order)}; sync ${of(time.sync)}`);
  }
  await sleep(1200);// the statistics of the other sessions
  const dead=await deadlocks()-dead0;
  if(REPORT)console.log(`report only: ${dead} deadlocks counted by PostgreSQL; cycles: ${cycles.join(' | ')||'none'}`);
  else assert.equal(dead,0,`PostgreSQL counted ${dead} deadlocks`);
  console.log(`Catalogue night locks verified on PostgreSQL 17 (${PART}).`);
 }finally{
  await Promise.allSettled([...open].map(x=>x.end()));
 }
})().catch(err=>{console.error(err);process.exitCode=1;});
