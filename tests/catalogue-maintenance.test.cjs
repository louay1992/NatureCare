// T12 of the change-only catalogue (catalogue-delta spec §5.7, §5.8, §9 and the owner's correction §20.5): maintenance.
// - naturecare_private.catalogue_prune() really runs: log rows moved back in time are folded into catalogue_compact and
//   deleted, and viewers that come back after 8 and after 30 days (products hard-deleted, hidden, shown again,
//   repriced and moved between families, offers started, ended by the clock, run out and revived in between) still get
//   a delta, never a complete set, deep-equal to a fresh full read, with the deleted and hidden cards in `removed`;
// - the xip case of §9.2: a key changed by a transaction still running at the cursor and later by a visible one is
//   resent after pruning (max_xid >= xmin, not a visibility test);
// - the nightly reconciler: changes made with the triggers off (session_replication_role = replica) are found as drift,
//   logged and healed at the next sync; logged changes give no drift;
// - the jobs (§5.8, owner decision e): the migration schedules nothing unless the owner's opt-in setting is present,
//   scheduling is idempotent and can be undone, and the prune trims the jobs' run history.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {syncFixture,sync,assemble,fresh,sleep}=require('./support/catalogue-sync-client.cjs');
const {P,D,id}=require('./support/catalogue-delta-fixture.cjs');

const O=n=>id(500+n);
const clone=states=>Object.fromEntries(Object.entries(states).map(([v,s])=>[v,{...s,byKey:new Map(s.byKey),order:[...s.order]}]));
const removedOf=stats=>new Set(stats.answers.flatMap(a=>a.removed||[]));
const labelsOf=async(c,role)=>{const r=await c.call(role,'select marketer_availability_catalogue()');delete r.checked_at;return r;};

// Sync every viewer of `states` and compare with a fresh read; return the stats.
async function syncAll(c,states,label){
 const out={};
 for(const v of Object.keys(states)){
  const r=await sync(c,v,states[v]);
  states[v]=r.state;out[v]=r.stats;
  assert.deepEqual(assemble(r.state),await fresh(c,v),`${label} · ${v}`);
 }
 return out;
}

// Move every log row back by `days` (as if written then) and run the real prune.
async function age(c,days){
 await c.raw(`update naturecare_private.catalogue_changes set at=at-make_interval(days=>$1)`,[days]);
 return (await c.raw('select naturecare_private.catalogue_prune() r'))[0].r;
}

test('catalogue maintenance | returns after 8 and 30 days with real pruning are exact deltas',async t=>{
 const {c,states,check}=await syncFixture(t);
 // Two products the absences will see deleted, present in every first download.
 await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
  values($1,'Old soap',25,8,$3,20,true,now()-interval '40 days','soap'),($2,'Old comb',15,4,$3,20,true,now()-interval '40 days','comb')`,
  [D(910),D(911),c.care]);
 await check('first download');
 const away30=clone(states);
 const sale=async(n,qty)=>{
  await c.raw(`insert into orders(id,customer_name,customer_phone,status,items_total,total,list_total)
   values($1,'Client '||$2,'0933000000','new',0,0,0)`,[D(820+n),n]);
  await c.raw(`insert into order_items(order_id,product_id,qty,unit_price,list_price,wallet_returned_qty,offer)
   values($1,$2,$3,1,1,0,jsonb_build_object('id',$4::text,'role','discounted'))`,[D(820+n),P(1),qty,O(1)]);
 };

 // Days 1 to 22: a delete, a hide, a price, a family move, an offer that starts by the clock, a limited offer run out.
 await c.raw('delete from products where id=$1',[D(910)]);
 await c.raw('update products set app_published=false where id=$1',[c.bulk[5]]);
 await c.raw('update products set price=price+7 where id=$1',[P(1)]);
 await c.raw('update products set family_id=null,family_name=null,option_name=null,option_value=null where id=$1',[c.loose[1]]);
 await c.raw(`insert into product_offers(id,title,kind,scope,product_ids,discount_type,discount_value,position,active,starts_at,ends_at,channels)
  values($1,'Towel hour','discount','products',array[$2]::uuid[],'amount',3,5,true,now()+interval '2 seconds',now()+interval '1 hour',
   array['customer','personal'])`,[D(520),P(20)]);
 const towelLive=s=>JSON.stringify([...s.byKey.values()]).includes(D(520));
 const left=Number(await c.one('select total_limit-naturecare_private.offer_used(id) from product_offers where id=$1',[O(1)]));
 assert.ok(left>=1,`${left} left of the limited offer`);
 await sale(1,left);
 await sleep(2500);
 const first=await age(c,29);
 assert.ok(Number(first.deleted)>0,'the prune deleted old rows');
 assert.equal(Number((await c.raw(`select count(*) n from naturecare_private.catalogue_changes
  where xid<(select pruned_through from naturecare_private.catalogue_log_state)`))[0].n),0,'nothing older than the cutoff is left');
 assert.ok(Number((await c.raw('select count(*) n from naturecare_private.catalogue_compact'))[0].n)>0,'the old rows are compacted');

 // The 8-day viewers synced on day 22 (itself a 22-day return over the compacted log).
 const away8=clone(away30);
 const mid=await syncAll(c,away8,'day 22 return');
 for(const [v,s] of Object.entries(away8))assert.ok(towelLive(s),`${v}: the offer that started by the clock is on`);
 for(const [v,s] of Object.entries(mid)){
  assert.equal(s.complete,false,`${v}: a delta after 22 days`);
  const gone=removedOf(s);
  assert.ok(gone.has('s:'+D(910)),`${v}: the deleted product is removed`);
  assert.ok(gone.has('s:'+c.bulk[5]),`${v}: the hidden product is removed`);
 }

 // Days 23 to 29: shown again, another delete and hide, prices, the family move back, the offer ends by the clock, the
 // limited offer revived; then the prune folds them (8 days old).
 await c.raw('update products set app_published=true where id=$1',[c.bulk[5]]);
 await c.raw('delete from products where id=$1',[D(911)]);
 await c.raw('update products set active=false where id=$1',[c.bulk[6]]);
 await c.raw('update products set price=price+3 where id=any($1::uuid[])',[[P(1),P(2)]]);
 await c.raw(`update products set family_id=$2,family_name='Musk',option_name='الحجم',option_value='10 مل',option_position=1 where id=$1`,[c.loose[1],c.loose[0]]);
 await c.raw("update orders set status='cancelled' where id=$1",[D(821)]);
 // The offer ends by the clock, after every sync above and before the prune, on a machine of any speed: its end is moved
 // to this moment with the triggers off, so nobody logs it (it was nine real seconds after its insert, and on a slow
 // machine that fell between a sync and the fresh read it is compared with).
 const logged=async()=>Number((await c.raw('select count(*) n from naturecare_private.catalogue_changes'))[0].n);
 const rows=await logged();
 await c.raw('set session_replication_role=replica');
 await c.raw('update product_offers set ends_at=clock_timestamp() where id=$1',[D(520)]);
 await c.raw('set session_replication_role=origin');
 assert.equal(await logged(),rows,'only the clock ends it: the log has no row of it');
 await sleep(50);
 await age(c,8);
 // Day 30: recent changes that stay in the log.
 await c.raw('update products set price=price+1 where id=$1',[P(4)]);
 await c.raw('update products set app_published=false where id=$1',[c.bulk[7]]);
 await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
  values($1,'Day 30 balm',31,9,$2,20,true,now(),'fresh')`,[D(912),c.care]);

 for(const [label,group] of [['8 days',away8],['30 days',away30]]){
  const s=await syncAll(c,group,`return after ${label}`);
  for(const [v,x] of Object.entries(s)){
   assert.equal(x.complete,false,`${label} · ${v}: a delta, not a complete set`);
   const gone=removedOf(x);
   for(const k of [D(911),c.bulk[6],c.bulk[7]])assert.ok(gone.has('s:'+k),`${label} · ${v}: ${k} removed`);
   if(label==='30 days')assert.ok(gone.has('s:'+D(910)),`${v}: the product deleted on day 1 is removed`);
   assert.ok(!towelLive(group[v]),`${label} · ${v}: the offer that ended by the clock is off`);
   assert.ok(group[v].byKey.has('s:'+c.bulk[5]),`${label} · ${v}: the product shown again is back`);
   assert.equal(group[v].byKey.get('s:'+D(912))?.fresh,true,`${label} · ${v}: the new product is «new»`);
   assert.ok(x.cards<group[v].order.length/4,`${label} · ${v}: ${x.cards} cards of ${group[v].order.length}`);
  }
  assert.deepEqual(group.A1.labels,(await labelsOf(c,'A1')),`${label}: the labels lane recombines`);
 }
 // The viewers that never left are still exact.
 const now=await check('the viewers that stayed');
 for(const x of Object.values(now))assert.equal(x.complete,false);
});

test('catalogue maintenance | a key changed by a transaction running at the cursor survives pruning (§9.2)',async t=>{
 const {c,states,check}=await syncFixture(t,{viewers:['A1']});
 await check('first download');
 // A viewer away for the day and the night: the day's publication moved the «new» ranks of the other new products
 // (§20.2), and the night keeps them, so the night logs nothing for them; the return must still bring them.
 const away=clone(states);
 await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
  values($1,'Morning cream',27,9,$2,20,true,now(),'new')`,[D(940),c.care]);
 await c.raw('select naturecare_private.refresh_catalogue_ranks()');
 const back=await sync(c,'A1',away.A1);
 assert.deepEqual(assemble(back.state),await fresh(c,'A1'),'a return after the day and the night');
 assert.equal(back.stats.cards,1,'only the new card is a full card');
 const x=(await c.raw('update products set price=price+1 where id=$1 returning pg_current_xact_id()::text x',[P(8)]))[0].x;
 const y=(await c.raw('update products set price=price+1 where id=$1 returning pg_current_xact_id()::text x',[P(8)]))[0].x;
 await check('both changes delivered');
 // The cursor as if taken while x was still running and y had committed: xmin = x, xmax = y + 1, xip = {x}.
 const forged=clone(states);
 const parts=forged.A1.cursor.split('.');
 parts[4]=`${x}:${BigInt(y)+1n}:${x}`;
 forged.A1.cursor=parts.join('.');
 await age(c,9);
 const xmin=BigInt((await c.raw('select pruned_through::text p from naturecare_private.catalogue_log_state'))[0].p);
 assert.ok(xmin>BigInt(y),'both changes are pruned');
 const r=await sync(c,'A1',forged.A1);
 assert.equal(r.stats.complete,false);
 const sent=r.stats.answers.flatMap(a=>[...(a.cards||[]).map(k=>'s:'+k.id),...(a.patches||[]).flatMap(b=>b.r.map(row=>row[0]))]);
 assert.ok(sent.includes('s:'+P(8)),'the key of the running transaction is resent');
 assert.deepEqual(assemble(r.state),await fresh(c,'A1'));
});

test('catalogue maintenance | the nightly reconciler finds silent changes and the next sync heals them',async t=>{
 const {c,states,check}=await syncFixture(t,{viewers:['A1','sup']});
 await check('first download');
 const drift=async()=>Number((await c.raw('select count(*) n from naturecare_private.catalogue_drift'))[0].n);
 await c.raw('call naturecare_private.catalogue_reconcile()');
 assert.ok(Number((await c.raw('select count(*) n from naturecare_private.catalogue_fingerprints'))[0].n)>300,'fingerprints stored');
 assert.ok(Number((await c.raw('select count(*) n from naturecare_private.catalogue_label_fingerprints'))[0].n)>300,'label fingerprints stored');
 assert.equal(await drift(),0,'the first run only records');
 const log=(await c.raw('select reconciled_at,reconciled_snapshot from naturecare_private.catalogue_log_state'))[0];
 assert.ok(log.reconciled_at&&log.reconciled_snapshot);

 // Logged changes of every lane: no drift.
 await c.raw('update products set price=price+2 where id=$1',[P(1)]);
 await c.raw('update products set app_published=false where id=$1',[c.bulk[7]]);
 await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
  values($1,'Night oil',44,10,$2,20,true,now(),'n')`,[D(930),c.care]);
 await c.raw('update stock set qty=0 where product_id=$1',[c.options[1]]);
 await c.raw("update product_offers set discount_value=discount_value+1 where id=$1",[O(1)]);
 await c.raw('call naturecare_private.catalogue_nightly()');
 assert.equal(await drift(),0,'logged changes and the night give no drift');
 await check('after the night');

 // Silent changes: the triggers are off.
 await c.raw('set session_replication_role=replica');
 await c.raw("update products set description='silent words' where id=$1",[P(2)]);
 await c.raw('update stock set qty=0 where product_id=$1',[c.box]);
 await c.raw('set session_replication_role=origin');
 const stale=await sync(c,'A1',states.A1);
 assert.notDeepEqual(assemble(stale.state),await fresh(c,'A1'),'the silent change is not seen by the sync');
 states.A1=stale.state;
 const rows=async()=>(await c.raw(`select kind::text||':'||key k,count(*)::int n from naturecare_private.catalogue_changes
  where (kind='p' and key=$1) or (kind='a' and key=$2) group by 1`,[P(2),c.box])).reduce((m,r)=>({...m,[r.k]:r.n}),{});
 const before=await rows();
 await c.raw('call naturecare_private.catalogue_reconcile()');
 const after=await rows();
 assert.deepEqual(Object.keys(after).filter(k=>after[k]>(before[k]||0)).sort(),['a:'+c.box,'p:'+P(2)],'the drift is logged for the next sync');
 const found=await c.raw('select aud,gkey,lane from naturecare_private.catalogue_drift order by lane,gkey');
 assert.ok(found.some(d=>d.lane==='card'&&d.gkey==='s:'+P(2)),'the card drift is recorded');
 assert.ok(found.some(d=>d.lane==='label'&&d.gkey==='s:'+c.box),'the label drift is recorded');
 assert.ok(found.length<=8,`${found.length} drift rows`);
 await check('healed by the next sync');
 assert.deepEqual(states.A1.labels,await labelsOf(c,'A1'),'the labels are healed too');
 await c.raw('call naturecare_private.catalogue_reconcile()');
 assert.equal(await drift(),found.length,'a healed drift is not found again');

 // Private: no client role can run or read any of it.
 const open=await c.raw(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  cross join (values ('anon'),('authenticated')) r(r)
  where n.nspname='naturecare_private' and p.proname in ('catalogue_prune','catalogue_reconcile','catalogue_nightly',
   'catalogue_reconcile_audience','catalogue_reconcile_labels','catalogue_jobs_schedule','catalogue_jobs_unschedule')
   and has_function_privilege(r.r,p.oid,'execute')`);
 assert.deepEqual(open,[]);
 const tables=await c.raw(`select c.relname,c.relrowsecurity rls,(select count(*) from information_schema.role_table_grants g
  where g.table_schema='naturecare_private' and g.table_name=c.relname and g.grantee in ('anon','authenticated','PUBLIC'))::int grants
  from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='naturecare_private'
   and c.relname in ('catalogue_fingerprints','catalogue_label_fingerprints','catalogue_drift','catalogue_reconcile_state') order by 1`);
 assert.deepEqual(tables.map(x=>[x.relname,x.rls,x.grants]),[['catalogue_drift',true,0],['catalogue_fingerprints',true,0],
  ['catalogue_label_fingerprints',true,0],['catalogue_reconcile_state',true,0]]);
});

test('catalogue maintenance | the jobs are scheduled only with the owner\'s opt-in, at night, staggered',async t=>{
 const {bootstrap}=require('./database-fixture.cjs');
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db);
 const q=async(s,a)=>(await db.query(s,a)).rows;
 // A stand-in for pg_cron (not in PGlite), with the same function signatures.
 await db.exec(`create schema cron;
  create table cron.job(jobid bigserial primary key,jobname text unique,schedule text,command text);
  create table cron.job_run_details(runid bigserial primary key,jobid bigint,end_time timestamptz);
  create function cron.schedule(p_name text,p_schedule text,p_command text) returns bigint language sql as
   'insert into cron.job(jobname,schedule,command) values(p_name,p_schedule,p_command)
    on conflict (jobname) do update set schedule=excluded.schedule,command=excluded.command returning jobid';
  create function cron.unschedule(p_id bigint) returns boolean language sql as 'delete from cron.job where jobid=p_id returning true';
  insert into cron.job(jobname,schedule,command) values('naturecare-wheel-reminders','15 * * * *','select 1');`);
 const file=fs.readFileSync(path.join(__dirname,'../supabase/migrations/20261222104500_catalogue_cron.sql'),'utf8');
 const jobs=async()=>q(`select jobname,schedule,command from cron.job where jobname like 'naturecare-catalogue-%' order by jobname`);
 await db.exec(file);
 assert.deepEqual(await jobs(),[],'without the opt-in the migration schedules nothing');
 await db.exec("set naturecare.catalogue_jobs='on'");
 await db.exec(file);
 await db.exec(file);
 const want=[
  {jobname:'naturecare-catalogue-nightly',schedule:'30 0 * * *',command:'call naturecare_private.catalogue_nightly(2)'},
  {jobname:'naturecare-catalogue-nightly-1',schedule:'31 0 * * *',command:'call naturecare_private.catalogue_reconcile(null, 1, 2)'},
  {jobname:'naturecare-catalogue-prune',schedule:'20 1 * * *',command:'select naturecare_private.catalogue_prune()'}];
 assert.deepEqual(await jobs(),want,'with the opt-in: the night in two sessions (03:30 and 03:31 Damascus) and the prune (04:20), once');
 assert.equal(Number((await q('select naturecare_private.catalogue_jobs_unschedule() n'))[0].n),3);
 assert.deepEqual(await jobs(),[]);
 assert.equal((await q("select count(*)::int n from cron.job where jobname='naturecare-wheel-reminders'"))[0].n,1,'other jobs untouched');
 await db.exec('reset naturecare.catalogue_jobs');
 assert.equal(Number((await q('select naturecare_private.catalogue_jobs_schedule() n'))[0].n),3,'the owner schedules them after review');
 assert.deepEqual(await jobs(),want);
 // The prune trims the jobs' run history older than its window, and only theirs.
 await db.exec(`insert into cron.job_run_details(jobid,end_time) select jobid,now()-interval '9 days' from cron.job;
  insert into cron.job_run_details(jobid,end_time) select jobid,now()-interval '1 day' from cron.job`);
 await q('select naturecare_private.catalogue_prune()');
 assert.deepEqual((await q(`select j.jobname,count(*)::int n from cron.job_run_details d join cron.job j using (jobid) group by 1 order by 1`))
  .map(r=>[r.jobname,r.n]),[['naturecare-catalogue-nightly',1],['naturecare-catalogue-nightly-1',1],['naturecare-catalogue-prune',1],
   ['naturecare-wheel-reminders',2]]);
});
