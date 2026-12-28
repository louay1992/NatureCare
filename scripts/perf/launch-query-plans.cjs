// bash scripts/ci/postgres-17.sh launch_plans node scripts/perf/launch-query-plans.cjs
// Local PostgreSQL 17 only. The wrapper provisions an empty, single-use cluster.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { Client, Pool } = require('pg');
const { bootstrap, claims } = require('../../tests/database-fixture.cjs');
const read = name => fs.readFileSync(name, 'utf8');
const migration = '20261231062000_launch_query_plans.sql';
const connectionString = process.env.PG_TEST_URL || '';
const samples = 20;
const round = n => Math.round(n*100)/100;
const summary = a => {
 const sorted = [...a].sort((x,y)=>x-y);
 return {n:a.length,p50:round(sorted[Math.ceil(a.length*.5)-1]),p95:round(sorted[Math.ceil(a.length*.95)-1])};
};
const roleQueries = {
 account:['mu1','marketer_account()'],
 history:['mu1','marketer_order_window()'],
 wallet:['mu1','earnings_my_statement()'],
 captain:['capu1','captain_orders_since(null,100)'],
 pickups:['capu1','captain_pickups()'],
 filtered:['admin',"earnings_admin_pickups(md5('cap1')::uuid)"],
 quote:['mu1',`commerce_quote_order(md5('prov2')::uuid,md5('area1')::uuid,
  jsonb_build_array(jsonb_build_object('product_id',md5('p3')::uuid,'qty',1,'profit',5)))`],
 catalogue:['mu1','catalogue_sync(null,null)'],
};
const probes = {
 captainFilter:"select count(*) from naturecare_private.withdrawals where coalesce(delivered_by_captain,captain_id)=md5('cap1')::uuid",
 historyCursor:"select id from orders where membership_id=md5('mm1')::uuid order by created_at desc,id desc limit 100",
 activeOffers:"select id from product_offers where active and starts_at<=now() and (ends_at is null or ends_at>now())",
 limitedOffer:"select naturecare_private.offer_for(md5('p3')::uuid,'customer',1)",
 insert100:`insert into naturecare_private.withdrawals(id,user_id,amount,captain_id)
   select md5('testwrite'||i)::uuid,md5('mu1')::uuid,50000,md5('cap'||(1+i%40))::uuid from generate_series(1,100) i`,
};
const tree = plan => [plan['Node Type']+(plan['Index Name']?' '+plan['Index Name']:''),...(plan.Plans||[]).flatMap(tree)];
async function benchmark(client){
 const query=(sql,args)=>client.query(sql,args);
 const actors={};
 for(const [name] of Object.values(roleQueries)){
  const {rows:[user]}=await query('select id,email from auth.users where id=md5($1)::uuid',[name]);
  actors[name]=claims(user.email,user.id);
 }
 async function profile(after=false){
  const plans={},routes={};
  for(const [name,sql] of Object.entries(probes)){
   const values=[];
   let plan;
   for(let i=0;i<=samples;i++){
    await query('savepoint probe');
    const filter = after && name==='captainFilter'
     ? sql.replace("coalesce(delivered_by_captain,captain_id)=md5('cap1')::uuid",
       "delivered_by_captain=md5('cap1')::uuid or (delivered_by_captain is null and captain_id=md5('cap1')::uuid)")
     : sql;
    const {rows}=await query('explain (analyze,buffers,wal,timing off,format json) '+filter);
    await query('rollback to probe; release probe');
    const parsed=rows[0]['QUERY PLAN'][0];
    plan=parsed.Plan;
    if(i)values.push(parsed['Execution Time']);
   }
   plans[name]={...summary(values),blocks:plan['Shared Hit Blocks']+plan['Shared Read Blocks'],
    wal:plan['WAL Bytes'],rows:plan['Actual Rows'],path:tree(plan)};
  }
  for(const [name,[actor,sql]] of Object.entries(roleQueries)){
   await query("select set_config('request.jwt.claims',$1,true)",[actors[actor]]);
   await query('set local role authenticated');
   const ms=[];
   let bytes,rows;
   const n=name==='catalogue'?4:samples;
   for(let i=0;i<=n;i++){
    const start=performance.now();
    const {rows:[{payload}]}=await query('select ('+sql+')::text as payload');
    if(i)ms.push(performance.now()-start);
    bytes=Buffer.byteLength(payload);
    const obj=JSON.parse(payload);
    rows=(obj.rows||obj.requests||obj.cards)?.length;
    if(name==='catalogue')assert.ok(rows>0,'expected a catalogue page');
    if(name==='filtered')assert.equal(rows,300);
    if(name==='history')assert.ok(rows>=100);
    if(name==='quote')assert.ok(obj.total>0);
   }
   await query('reset role');
   routes[name]={...summary(ms),bytes,rows};
  }
  return {plans,routes};
 }
 // Same input, transaction time and identities. Compare catalogue cards, top and
 // labels independently of pagination tokens, and ignore the captain clock.
 async function answers(){
  const result={};
  for(const [name,[actor,sql]] of Object.entries(roleQueries)){
   await query("select set_config('request.jwt.claims',$1,true)",[actors[actor]]);
   await query('set local role authenticated');
   const {rows:[{v}]}=await query('select '+sql+' v');
   if(name==='captain')delete v.at;
   if(name==='catalogue') {
    assert.ok(v.cards.length);result[name]=[v.cards,v.top,v.labels];
   }else result[name]=v;
   await query('reset role');
  }
  return result;
 }
 async function poolTest(){
  const pool=new Pool({connectionString,max:4,connectionTimeoutMillis:30000});
  const waits=[],times=[];let blocked=0;
  try {
   await Promise.all(Array.from({length:4},async()=>{const c=await pool.connect();c.release()}));
   const start=performance.now();
   const tasks=Array.from({length:40},async(_,i)=>{
    const ticket=performance.now(),c=await pool.connect();
    const begin=performance.now();waits.push(begin-ticket);
    try{
     const [actor,sql]=roleQueries[['account','filtered','wallet','quote'][i%4]];
     await c.query("begin;set local role authenticated;set local statement_timeout='20s'");
     await c.query("select set_config('request.jwt.claims',$1,true)",[actors[actor]]);
     await c.query('select '+sql);
     await c.query('rollback');times.push(performance.now()-begin);
    }finally{c.release()}
   });
   const all=Promise.allSettled(tasks);
   while(times.length<tasks.length){
    const r=await query("select count(*)::int n from pg_stat_activity where datname=current_database() and wait_event_type='Lock'");
    blocked=Math.max(blocked,r.rows[0].n);
    if(await Promise.race([all.then(()=>true),new Promise(resolve=>setTimeout(()=>resolve(false),15))]))break;
   }
   for(const x of await all)if(x.status==='rejected')throw x.reason;
   return {elapsed:round(performance.now()-start),poolWait:summary(waits),roundTrip:summary(times),peakLockWaiters:blocked};
  }finally{await pool.end()}
 }
 // Recheck apparently slower controls in both orders, in the same transaction.
 // Rotate AB / BA. The same SAVEPOINT keeps catalogue caches and ACLs identical.
 async function crossover(){
  const measured={};
  const names=['history','wallet','pickups','catalogue','quote','filtered'];
  for(const name of names)measured[name]={before:[],after:[]};
  await query('begin');
  try{
   const baseline=await answers();
   for(let i=0;i<8;i++)for(const state of (i%2?['after','before']:['before','after'])){
    await query('savepoint crossover');
    if(state==='after')await query(read('supabase/migrations/'+migration));
    for(const name of names){
     const [actor,sql]=roleQueries[name];
     await query("select set_config('request.jwt.claims',$1,true)",[actors[actor]]);
     await query('set local role authenticated');
     const start=performance.now();
     const {rows:[{payload}]}=await query('select ('+sql+')::text as payload');
     measured[name][state].push(round(performance.now()-start));
     const v=JSON.parse(payload);
     assert.deepEqual(name==='catalogue'?[v.cards,v.top,v.labels]:v,baseline[name],name);
     await query('reset role');
    }
    await query('rollback to crossover; release crossover');
   }
  }finally{await query('rollback')}
  return Object.fromEntries(names.map(name=>[name,Object.fromEntries(
   Object.entries(measured[name]).map(([k,a])=>[k,{...summary(a),ms:a}]))]));
 }
 const definitions=async()=> (await query(`select pg_get_functiondef(oid) as body from pg_proc
  where oid in ('public.earnings_admin_pickups(uuid,uuid,text)'::regprocedure,
   'naturecare_private.offer_for(uuid,text,integer)'::regprocedure) order by oid`)).rows;
 const original=await definitions();
 const report={};
 await query("set statement_timeout='30s'; set lock_timeout='2s'");
 report.poolBefore=await poolTest();
 await query('begin');
 const initial=await answers();
 report.before=await profile();
 const start=performance.now();
 await query(read('supabase/migrations/'+migration));
 report.build=round(performance.now()-start);

 const final=await answers();
 for(const name in initial)assert.deepEqual(final[name],initial[name],name+' must match');
 report.after=await profile(true);

 await query('commit');
 report.poolAfter=await poolTest();
 await query('begin read only');
 const inv=(await query(read('scripts/perf/launch-index-inventory.sql'))).rows;
 report.indexZeroScans=inv.filter(x=>x.category==='index'&&x.details.zero_scans).length;
 await query('commit');
 await query('begin');
 await query(read('docs/verification/launch-query-plans-rollback.sql'));
 assert.deepEqual(await definitions(),original,'revert both function bodies');
 await query('commit');
 report.crossover=await crossover();
 console.log(JSON.stringify(report,null,2));
}
(async()=>{
 assert.match(connectionString,/^postgresql:\/\/postgres:[0-9a-f]+@127\.0\.0\.1:\d+\/launch_plans$/);
 const c=new Client({connectionString});await c.connect();
 try{
  const {rows:[info]}=await c.query("select current_setting('server_version_num')::int v,(select count(*) from pg_tables where schemaname='public')::int n");
  assert.equal(info.n,0);assert.equal(Math.floor(info.v/10000),17);
  const files=fs.readdirSync('supabase/migrations').sort().filter(f=>f<migration);
  await bootstrap({exec:q=>c.query(q),query:(...args)=>c.query(...args)},{availability:true,migrationFiles:files});
  await c.query(read('scripts/perf/catalogue-seed.sql').replace(/^\\.*$/gm,'').replaceAll(':n','5200'));
  await c.query(read('scripts/perf/launch-volume.sql'));
  await benchmark(c);
 }finally{await c.end()}
})().catch(e=>{console.error(e.message.slice(0,500),e.where?.slice(-300),e.stack?.split('\n').filter(x=>x.includes(' at ')).slice(-4));process.exitCode=1});
