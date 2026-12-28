/* The catalogue eight (20261222100000 to 20261222104500) in production's real order (acceptance, 21 December 2026).
   Production's journal ends at 20261221135600 (nature_ai_initiative_web, #512): it holds the six NatureCare AI files,
   nature_ai_web (20261221120500, #513) and #512's nature_ai_initiative (20261221135500) and nature_ai_initiative_web,
   and not the six Realtime files (20261220090000 to 20261220100300), which the preview holds and production receives
   next. So on production the order is: every file up to 20261221135600 but the Realtime six, then the Realtime six,
   then any file numbered between 20261221135600 and the catalogue eight (none today; #514 adds no migration), then the
   eight, which come after the last migration applied to production, then any file numbered after them. Production
   also recorded 20261202020000_captain_delivery_plan.sql after the shipping settlements (20261202060000): its
   orders.captain_eta is column 56 there and 44 in filename order.
   On PGlite with the Realtime stub and Supabase's default privileges in the public schema:
   - production's order builds exactly the schema of filename order (functions with their bodies, settings, volatility
     and grants, triggers, policies, columns, indexes, tables with row-level security and grants, constraints, views,
     enum types and the rows every migration writes), although orders' columns stand in another order;
   - every old catalogue answer (the compat matrix of catalogue-sync-compat, every role) is the same JSON after the
     eight as before them, on that column order (the eight run in one transaction, as one now());
   - the production checker accepts production's journal of today and every step of the rollout after it;
   - every table the eight create has row-level security on and no grant to a client role, and every function they
     create or change is SECURITY DEFINER only with search_path '' and callable by a client only where it is an RPC of
     the apps (nothing relies on Supabase's ensure_rls or rls_auto_enable, which production does not have). */
const {test,before}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrapRealtime}=require('./realtime-stub.cjs');
const {installPeerStorageFixture}=require('./captain-peer-storage-fixture.cjs');
const {sourceMigrationFiles,migrationDirectory,productionMigrationPlan}=require('../scripts/production-ads-plan.cjs');
const {productionReleaseState}=require('../scripts/production-owner-access-plan.cjs');
const {deltaCatalogue,captureAll}=require('./support/catalogue-delta-fixture.cjs');

const {LATEST,realtime,catalogue,firstCatalogue,between,later,productionBase,productionOrder,JOURNAL_TAIL,NOW,applied,pending,TAIL_NOW,SUPABASE_DEFAULTS}=
 require('./support/production-order.cjs');
const plan=productionMigrationPlan(sourceMigrationFiles);
const source=f=>fs.readFileSync(path.join(migrationDirectory,f),'utf8');
// A migration as bootstrap runs it (PGlite has no pg_net).
const apply=(db,f)=>db.exec(source(f).replace(/create extension if not exists pg_net with schema extensions;/i,''));
const identity=rows=>rows.map(({version,name})=>({version,name}));
const entry=f=>({version:f.slice(0,14),name:f.slice(15,-4)});

let PGlite,fileOrder,production,today,beforeEight,afterEight,atNow;
const open=async image=>{const db=new PGlite(image?{loadDataDir:image}:undefined);await db.waitReady;return db;};
async function build(order,stops={}){
 const db=await open();
 let first=true;
 await bootstrapRealtime(db,{migrationFiles:order,beforeMigration:async f=>{
  if(first){first=false;await db.exec(SUPABASE_DEFAULTS);}
  if(f.endsWith('_peer_delivery_proofs.sql'))await installPeerStorageFixture(db);
  await stops[f]?.(db);
 }});
 return db;
}
async function journalOf(db,order){
 await db.exec(`create schema supabase_migrations;
  create table supabase_migrations.schema_migrations(version text primary key,statements text[],name text)`);
 for(const f of order)await db.query('insert into supabase_migrations.schema_migrations(version,name,statements) values($1,$2,$3)',[f.slice(0,14),f.slice(15,-4),[source(f)]]);
}

async function snapshot(db){
 const q=async s=>(await db.query(s)).rows;
 const own="n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg\\_%'";
 return {
  functions:await q(`select n.nspname s,p.proname n,pg_get_function_identity_arguments(p.oid) a,md5(p.prosrc) b,p.prosecdef d,
   p.proconfig c,p.provolatile v,p.proacl::text acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where ${own} order by 1,2,3`),
  triggers:await q(`select c.oid::regclass::text t,g.tgname n,pg_get_triggerdef(g.oid) d,g.tgenabled e from pg_trigger g
   join pg_class c on c.oid=g.tgrelid where not g.tgisinternal order by 1,2`),
  policies:await q('select schemaname,tablename,policyname,permissive,roles::text,cmd,qual,with_check from pg_policies order by 1,2,3'),
  columns:await q(`select table_schema,table_name,column_name,data_type,is_nullable,column_default from information_schema.columns
   where table_schema not in ('pg_catalog','information_schema') order by 1,2,3`),
  indexes:await q(`select schemaname,tablename,indexname,indexdef from pg_indexes where schemaname not in ('pg_catalog','information_schema') order by 1,2,3`),
  tables:await q(`select n.nspname,c.relname,c.relkind,c.relrowsecurity,c.relforcerowsecurity,c.relpersistence,c.relacl::text
   from pg_class c join pg_namespace n on n.oid=c.relnamespace where ${own} and c.relkind in ('r','p','v','m','S') order by 1,2`),
  publication:await q('select * from pg_publication_tables order by 1,2,3'),
  constraints:await q(`select c.conrelid::regclass::text t,c.conname n,c.contype k,pg_get_constraintdef(c.oid) d from pg_constraint c
   join pg_namespace n on n.oid=c.connamespace where ${own} order by 1,2,4`),
  views:await q(`select schemaname,viewname,definition from pg_views where schemaname not in ('pg_catalog','information_schema') order by 1,2`),
  enums:await q(`select n.nspname,t.typname,array_agg(e.enumlabel order by e.enumsortorder)::text labels from pg_type t
   join pg_enum e on e.enumtypid=t.oid join pg_namespace n on n.oid=t.typnamespace group by 1,2 order by 1,2`),
  rows:await rows(db),
 };
}
// The rows of every table a migration wrote, by column name, without the columns that hold the build's time or a
// key (uuid columns, which gen_random_uuid fills), and without push_config's random push_secret.
async function rows(db){
 const out={};
 const tables=(await db.query(`select c.oid::regclass::text t,n.nspname s,c.relname r from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where c.relkind in ('r','p') and n.nspname in ('public','naturecare_private','owner_private','storage') order by 1`)).rows;
 for(const {t,s,r} of tables){
  const skip=(await db.query(`select coalesce(array_agg(column_name::text),'{}') c from information_schema.columns
   where table_schema=$1 and table_name=$2 and (data_type like 'timestamp%' or data_type='uuid')`,[s,r])).rows[0].c;
  const x=(await db.query(`select count(*)::int n,md5(coalesce(string_agg((to_jsonb(x)-$1::text[])::text,E'\n'
   order by (to_jsonb(x)-$1::text[])::text),'')) md5 from ${t} x
   where ${t==='push_config'?"x.key<>'push_secret'":'true'}`,[skip])).rows[0];
  if(x.n)out[t]=x;
 }
 return out;
}
const position=async(db,table,column)=>(await db.query('select attnum from pg_attribute where attrelid=$1::regclass and attname=$2',[table,column])).rows[0]?.attnum;
const order=async db=>(await db.query(`select c.oid::regclass::text t,array_agg(a.attname::text order by a.attnum) cols from pg_attribute a
 join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace
 where a.attnum>0 and not a.attisdropped and c.relkind in ('r','p') and n.nspname in ('public','naturecare_private') group by 1 order by 1`)).rows;

before(async()=>{
 ({PGlite}=await import('@electric-sql/pglite'));
 assert.equal(realtime.length,6,'the six Realtime files');
 assert.equal(catalogue.length,8,'the catalogue eight');
 assert.ok(firstCatalogue.slice(0,14)>LATEST,'the eight come after production\'s last applied migration, '+LATEST);
 assert.deepEqual(productionBase.slice(-3),JOURNAL_TAIL,'production\'s journal of today ends as production\'s does');
 assert.equal(JOURNAL_TAIL.at(-1).slice(0,14),LATEST,'LATEST is the last row of production\'s journal');
 assert.deepEqual([...productionOrder].sort(),sourceMigrationFiles,'production\'s order holds every file once');
 const full=await build(sourceMigrationFiles);
 fileOrder={snapshot:await snapshot(full),order:await order(full),eta:await position(full,'public.orders','captain_eta')};
 await full.close();
 const db=await build(productionOrder,{[realtime[0]]:async db=>{today=await db.dumpDataDir('none');},
  [firstCatalogue]:async db=>{beforeEight=await db.dumpDataDir('none');},
  ...later.length?{[later[0]]:async db=>{afterEight=await db.dumpDataDir('none');}}:{},
  ...pending.length?{[pending[0]]:async db=>{atNow=await db.dumpDataDir('none');}}:{}});
 production={snapshot:await snapshot(db),order:await order(db),eta:await position(db,'public.orders','captain_eta')};
 if(!pending.length)atNow=await db.dumpDataDir('none');
 if(!later.length)afterEight=await db.dumpDataDir('none');
 await db.close();
});

test('production\'s order builds the schema of filename order, although orders\' columns stand in production\'s order',t=>{
 for(const part of Object.keys(fileOrder.snapshot))assert.deepEqual(production.snapshot[part],fileOrder.snapshot[part],part);
 assert.equal(fileOrder.eta,44,'filename order: captain_eta is column 44, as on the preview');
 assert.equal(production.eta,56,'production\'s order: captain_eta is column 56, as on production');
 const moved=production.order.filter(t=>JSON.stringify(t.cols)!==JSON.stringify(fileOrder.order.find(x=>x.t===t.t)?.cols)).map(t=>t.t);
 assert.ok(moved.includes('orders'),'orders\' columns stand in another order');
 t.diagnostic('tables whose columns stand in another order: '+moved.join(', '));
});

test('the production checker accepts production\'s journal of today and every step of the rollout after it',async()=>{
 const db=await open(today);
 try{
  await journalOf(db,productionBase);
  const journal=async()=>identity((await db.query('select version,name from supabase_migrations.schema_migrations order by version')).rows);
  assert.equal((await journal()).at(-1).version,LATEST);
  assert.deepEqual(productionReleaseState(await journal(),plan),{adsState:'applied',ownerAccessState:'applied'},'today');
  for(const f of [...between,...catalogue,...later])assert.ok(plan.laterConsoleFiles.includes(f),f+' is outside the historical release baseline');
  for(const f of [...realtime,...between,...catalogue,...later]){
   await apply(db,f);
   await db.query('insert into supabase_migrations.schema_migrations(version,name,statements) values($1,$2,$3)',[f.slice(0,14),f.slice(15,-4),[source(f)]]);
   assert.deepEqual(productionReleaseState(await journal(),plan),{adsState:'applied',ownerAccessState:'applied'},f);
  }
  assert.deepEqual(await journal(),[...sourceMigrationFiles].map(entry),'the journal ends as the preview\'s');
 }finally{await db.close();}
});

test('every table the catalogue eight create is closed to clients, and their functions run with search_path \'\'',async()=>{
 const db=await open(afterEight);
 try{
  // The objects the eight create or change: those right after them minus those right before them.
  const base=await open(beforeEight);
  const objects=async d=>({
   tables:(await d.query(`select c.oid::regclass::text t from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname in ('public','naturecare_private') and c.relkind in ('r','p','v','m','S')`)).rows.map(r=>r.t),
   functions:Object.fromEntries((await d.query(`select p.oid::regprocedure::text f,md5(pg_get_functiondef(p.oid))||coalesce(p.proacl::text,'') h
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','naturecare_private')`)).rows.map(r=>[r.f,r.h])),
  });
  const [was,now]=[await objects(base),await objects(db)];
  await base.close();
  const tables=now.tables.filter(t=>!was.tables.includes(t));
  assert.ok(tables.length>=20,`${tables.length} new relations`);
  const open_=(await db.query(`select c.oid::regclass::text t,c.relkind k,c.relrowsecurity rls,
    array(select r from unnest(array['public','anon','authenticated']) r where exists(select 1 from aclexplode(coalesce(c.relacl,acldefault((case when c.relkind='S' then 's' else 'r' end)::"char",c.relowner))) a
     where a.grantee=case when r='public' then 0 else (select oid from pg_roles where rolname=r) end)) clients
   from pg_class c where c.oid::regclass::text=any($1)`,[tables])).rows;
  for(const t of open_){
   if(t.k!=='S')assert.equal(t.rls,true,t.t+': row-level security on');
   assert.deepEqual(t.clients,[],t.t+': no grant to a client role');
  }
  const changed=Object.keys(now.functions).filter(f=>now.functions[f]!==was.functions[f]);
  assert.ok(changed.length>=100,`${changed.length} functions created or changed`);
  const fns=(await db.query(`select p.oid::regprocedure::text f,n.nspname s,p.prosecdef d,coalesce(p.proconfig,'{}') c,
    array(select r from unnest(array['anon','authenticated']) r where has_function_privilege(r,p.oid,'execute')) callers,
    exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f'::"char",p.proowner))) a where a.grantee=0) public_
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid::regprocedure::text=any($1) order by 1`,[changed])).rows;
  const rpcs={'commerce_catalog()':['authenticated'],'supervisor_storefront_catalog()':['authenticated'],
   'supervisor_pricing_book(uuid)':['authenticated'],'catalogue_sync(text,text)':['authenticated'],
   'supervisor_catalogue_sync(text,text)':['authenticated']};
  for(const f of fns){
   if(f.d)assert.deepEqual(f.c.filter(x=>x.startsWith('search_path=')),['search_path=""'],f.f+': SECURITY DEFINER with search_path \'\'');
   assert.equal(f.public_,false,f.f+': not executable by PUBLIC');
   assert.deepEqual(f.callers,rpcs[f.f]??[],f.f+': callable by '+(rpcs[f.f]??['no client']).join(', '));
  }
  assert.deepEqual(Object.keys(rpcs).filter(r=>!fns.some(f=>f.f===r)),[],'every catalogue RPC was checked');
 }finally{await db.close();}
});

test('every old catalogue answer is the same after the eight, on production\'s order and column order',async t=>{
 const db=await open(today);
 t.after(()=>db.close());
 // Production's journal of today, then the Realtime six and the files between, as production will receive them.
 for(const f of [...realtime,...between])await apply(db,f);
 const c=await deltaCatalogue(db);
 for(const role of ['A2','B1','sup','supB'])await c.call(role,'select showcase_open()');
 assert.equal(await position(db,'public.orders','captain_eta'),56);
 await db.exec('begin');
 const old=await captureAll(c);
 for(const f of catalogue)await apply(db,f);
 const now=await captureAll(c);
 await db.exec('rollback');
 assert.deepEqual(Object.keys(now),Object.keys(old));
 const errors=Object.entries(old).filter(([,v])=>v?.startsWith('error ')).length;
 assert.ok(Object.keys(old).length-errors>=60,`${Object.keys(old).length-errors} answers that are not errors`);
 for(const key of Object.keys(old))assert.equal(now[key],old[key],key);
});

test('from production\'s journal after the rollout of 22 December, old answers stay stable up to the new band policy and again after it',async t=>{
 assert.deepEqual(applied.slice(-3),TAIL_NOW);assert.equal(TAIL_NOW.at(-1).slice(0,14),NOW);
 const db=await open(atNow);
 t.after(()=>db.close());
 await journalOf(db,applied);
 const journal=async()=>identity((await db.query('select version,name from supabase_migrations.schema_migrations order by version')).rows);
 assert.equal((await journal()).at(-1).version,NOW);
 assert.deepEqual(productionReleaseState(await journal(),plan),{adsState:'applied',ownerAccessState:'applied'},'now');
 const c=await deltaCatalogue(db);
 for(const role of ['A2','B1','sup','supB'])await c.call(role,'select showcase_open()');
 await db.exec('begin');
 let old=await captureAll(c);
 for(const f of pending){
  const changesPricing=f.endsWith('_customer_profit_bands.sql');
  if(changesPricing)assert.deepEqual(await captureAll(c),old,'all historical answers before the pricing change');
  await apply(db,f);
  if(changesPricing){
   const {rows}=await db.query(`select naturecare_private.marketer_ceiling(500,r,null::uuid) mx from (values(null::numeric),(1),(200)) caps(r)`);
   assert.deepEqual(rows.map(x=>Number(x.mx)),[250,250,250],'the initial 50% band covers every product');
   const priced=await captureAll(c);
   assert.deepEqual(Object.keys(priced),Object.keys(old));
   for(const k of Object.keys(old))if(old[k].startsWith('error '))assert.equal(priced[k],old[k],k);
   assert.notDeepEqual(priced,old,'the seeded products now use the global bands');
   old=priced;
  }
  await db.query('insert into supabase_migrations.schema_migrations(version,name,statements) values($1,$2,$3)',[f.slice(0,14),f.slice(15,-4),[source(f)]]);
  assert.deepEqual(productionReleaseState(await journal(),plan),{adsState:'applied',ownerAccessState:'applied'},f);
 }
 const now=await captureAll(c);
 await db.exec('rollback');
 for(const key of Object.keys(old))assert.equal(now[key],old[key],key);
 t.diagnostic(`${pending.length} files, ${Object.keys(old).length} answers`);
});
