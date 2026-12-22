/* The six Realtime migrations in production's real order (owner, 21 December 2026). Production recorded the four gallery
   files, then the six NatureCare AI files (20261220235500 to 20261221023000), NatureCare AI on the web
   (20261221120500_nature_ai_web, #513), the daily initiative of #512 (20261221135500_nature_ai_initiative and
   20261221135600_nature_ai_initiative_web) and the order review of #521 (20261221234500_nature_ai_order_review, the
   latest), so the six Realtime files (20261220090000 to 20261220100300) run after ten files with later numbers. On
   PGlite with the Realtime stub:
   - the six share no object with nature_ai_web, nature_ai_initiative, nature_ai_initiative_web or nature_ai_order_review,
     in either direction, and the guards generated for the former latest (20261221135600) refuse on today's journal while
     the current ones accept it;
   - the six on top of production's order build exactly the schema that filename order builds (functions with their
     bodies, settings, volatility and grants, triggers, policies, columns, indexes, tables with row-level security and
     grants, the publication), and realtime.messages ends with exactly the five policies the preview has;
   - scripts/realtime-production-apply.cjs generates one guarded script per migration, the path the preview used: they
     apply in order and leave a journal that the production checker accepts after every step;
   - the guards refuse, and leave everything as it was, out of order, an already recorded version, tampered text, an
     unexpected latest version and a gap in the rollout; a migration that fails part-way leaves nothing behind either;
     the check scripts run every guard, change nothing and end with "check passed: V" as their last result;
   - the preflight reads the production journal saved from list_migrations and runs the production checker on it before
     anything is sent;
   - the guarded rollback scripts (the three files of docs/verification with the same locks, the reviewed md5 and the
     journal state each part expects) refuse out of order, tampered, during maintenance or after a later migration, and
     run in reverse order back to production's schema of today, also after an apply that stopped after the signal core;
   - the generator writes outside the repository only and has no option to skip a check.
   The snapshot also covers constraints, views, enum types and the rows of every table either set writes, so a change in
   data or a conditional constraint that depends on the order shows. */
const {test,before}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {bootstrapRealtime}=require('./realtime-stub.cjs');
const {installPeerStorageFixture}=require('./captain-peer-storage-fixture.cjs');
const {sourceMigrationFiles,migrationDirectory,productionMigrationPlan,journalEntry}=require('../scripts/production-ads-plan.cjs');
const {productionReleaseState}=require('../scripts/production-owner-access-plan.cjs');
const {realtimeRollout,applyScripts,checkScripts,rollbackScripts,killSwitchScripts,preflight,writeRolloutScripts}=require('../scripts/realtime-production-apply.cjs');

const root=path.join(__dirname,'..');
const script=path.join(root,'scripts/realtime-production-apply.cjs');
const {latest,migrations}=realtimeRollout();
const six=migrations.map(m=>m.file);
const files=sourceMigrationFiles.filter(f=>f.slice(0,14)<=latest);
const productionBase=files.filter(f=>!six.includes(f));
const plan=productionMigrationPlan(files);
const source=f=>fs.readFileSync(path.join(migrationDirectory,f),'utf8');
const policies=['captain_live_receive','live_no_client_broadcast','live_receive_only_allowed','nc_live_presence','nc_live_receive'];

let PGlite,baseImage,fileOrder,baseSnapshot;
const open=async image=>{const db=new PGlite(image?{loadDataDir:image}:undefined);await db.waitReady;return db;};
async function build(order){
 const db=await open();
 await bootstrapRealtime(db,{migrationFiles:order,beforeMigration:async f=>{if(f.endsWith('_peer_delivery_proofs.sql'))await installPeerStorageFixture(db);}});
 await db.exec(`create schema supabase_migrations;
  create table supabase_migrations.schema_migrations(version text primary key,statements text[],name text)`);
 for(const f of order)await record(db,f);
 return db;
}
const record=(db,f)=>db.query('insert into supabase_migrations.schema_migrations(version,name,statements) values($1,$2,$3)',[f.slice(0,14),f.slice(15,-4),[source(f)]]);
const journal=async db=>(await db.query("select version,name,md5(array_to_string(statements,'')) md5 from supabase_migrations.schema_migrations order by version")).rows;
const identity=rows=>rows.map(({version,name})=>({version,name}));
// A refused script leaves the session in an aborted transaction, as a failed query leaves Supabase's.
async function run(db,sql){try{await db.exec(sql);}catch(e){await db.exec('rollback').catch(()=>{});throw e;}}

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
  journal:await journal(db),
 };
}
// The rows of every table either set inserts into or updates, without the columns that hold the time of the build.
const written=['live_switches','team_room_seq','team_messages','nature_ai_routes','nature_ai_topics','nature_ai_lab'].map(t=>'naturecare_private.'+t);
async function rows(db){
 const out={};
 for(const table of written){
  if(!(await db.query('select to_regclass($1) r',[table])).rows[0].r)continue;
  const [schema,name]=table.split('.');
  const times=(await db.query(`select coalesce(array_agg(column_name::text),'{}') c from information_schema.columns
   where table_schema=$1 and table_name=$2 and data_type like 'timestamp%'`,[schema,name])).rows[0].c;
  out[table]=(await db.query(`select count(*)::int n,md5(coalesce(string_agg((to_jsonb(x)-$1::text[])::text,E'\n'
   order by (to_jsonb(x)-$1::text[])::text),'')) md5 from ${table} x`,[times])).rows[0];
 }
 return out;
}
const objects=async db=>(await db.query(`select (select count(*) from pg_proc)::int functions,(select count(*) from pg_trigger)::int triggers,
 (select count(*) from pg_policies)::int policies,(select count(*) from pg_class)::int relations`)).rows[0];

before(async()=>{
 ({PGlite}=await import('@electric-sql/pglite'));
 const base=await build(productionBase);
 baseSnapshot=await snapshot(base);
 baseImage=await base.dumpDataDir('none');
 await base.close();
 const full=await build(files);
 fileOrder=await snapshot(full);
 await full.close();
});

const OLD_LATEST='20261221135600';
const WEB='20261221120500_nature_ai_web.sql';
const INITIATIVE='20261221135500_nature_ai_initiative.sql';
const INITIATIVE_WEB='20261221135600_nature_ai_initiative_web.sql';
const ORDER_REVIEW='20261221234500_nature_ai_order_review.sql';
const AFTER=[WEB,INITIATIVE,INITIATIVE_WEB,ORDER_REVIEW];

test('production\'s latest is nature_ai_order_review, recorded before the six although they sort before it by filename',()=>{
 assert.equal(latest,'20261221234500');
 assert.deepEqual(productionBase.slice(-4),AFTER,'production recorded nature_ai_web, nature_ai_initiative, nature_ai_initiative_web and nature_ai_order_review last');
 assert.ok(productionBase.includes('20261221023000_nature_ai_expansion.sql'));
 assert.deepEqual(files.slice(-4),AFTER,'filename order ends with the same four');
 for(const f of AFTER)assert.ok(files.indexOf(six.at(-1))<files.indexOf(f),'by filename the six come before '+f+': production\'s order is a real reordering');
 assert.equal(files.filter(f=>f>six.at(-1)).length,10,'the six NatureCare AI files, nature_ai_web, the two initiative files and nature_ai_order_review follow the six by filename');
});

test('the six share no object with nature_ai_web, nature_ai_initiative, nature_ai_initiative_web or nature_ai_order_review, in either direction',()=>{
 const realtime=six.map(source).join('\n');
 // Everything a file creates, replaces, alters or drops, by qualified name.
 const pattern=/\b(?:create(?:\s+or\s+replace)?\s+(?:function|table|view|type|sequence)|alter\s+(?:table|function)|drop\s+(?:function|table|view|trigger|policy)(?:\s+if\s+exists)?)\s+([a-z_]+\.[a-z_]+)/gi;
 const defined=new Set([...realtime.matchAll(pattern)].map(m=>m[1].toLowerCase()));
 assert.ok(defined.size>40,'the six define their objects by qualified name ('+defined.size+')');
 assert.ok(!/nature_ai/i.test(realtime),'no Realtime file names a NatureCare AI object');
 const later={};
 for(const f of AFTER){
  const text=source(f);
  // The later file names nothing the six define.
  for(const name of defined)assert.ok(!text.toLowerCase().includes(name.split('.')[1]),f+' names '+name+', which the six define');
  // And the six name nothing the later file defines.
  later[f]=new Set([...text.matchAll(pattern)].map(m=>m[1].toLowerCase()));
  for(const name of later[f])assert.ok(!realtime.toLowerCase().includes(name.split('.')[1]),'the six name '+name+', which '+f+' defines');
 }
 for(const name of ['naturecare_private.launch_nature_ai_web','public.nature_ai_identity'])assert.ok(later[WEB].has(name),name);
 for(const name of ['naturecare_private.nature_ai_initiatives','public.nature_ai_initiative','public.nature_ai_ad_capacity'])
  assert.ok(later[INITIATIVE].has(name),name);
 assert.deepEqual([...later[ORDER_REVIEW]],['public.nature_ai_order_review'],'nature_ai_order_review defines its one function');
 // nature_ai_web rewrites three routines in place through pg_get_functiondef, nature_ai_initiative_web the two of #512.
 for(const routine of ['nature_ai_orders','nature_ai_watch','nature_ai_expand'])assert.ok(source(WEB).includes('public.'+routine+'('),routine);
 for(const routine of ['nature_ai_initiative(jsonb,text,jsonb)','nature_ai_ad_capacity(jsonb,uuid,uuid)'])
  assert.ok(source(INITIATIVE_WEB).includes('public.'+routine),routine);
 // The tables the four read keep the same columns: the six only add triggers to them, never a column.
 for(const table of ['marketer_memberships','sales_teams','marketers','staff_accounts','membership_periods','seller_stores','nature_ai_lab',
  'orders','order_items','delivery_areas','delivery_provinces','ads_campaigns','marketer_followups','nature_ai_permissions','nature_ai_routes','order_edit_requests'])
  assert.ok(!new RegExp('alter\\s+table\\s+(?:only\\s+)?(?:if\\s+exists\\s+)?[a-z_]+\\.'+table+'\\b','i').test(realtime),table);
 // nature_ai_initiative writes only its own table, so none of the six's triggers fires from it.
 for(const m of source(INITIATIVE).matchAll(/\b(?:insert\s+into|update|delete\s+from)\s+([a-z_]+\.[a-z_]+)/gi))
  assert.equal(m[1].toLowerCase(),'naturecare_private.nature_ai_initiatives',m[0]);
 // nature_ai_order_review writes nothing at all: one stable read over the orders.
 assert.match(source(ORDER_REVIEW),/create function public\.nature_ai_order_review\(p_scope jsonb, p_data jsonb\)\s+returns jsonb language plpgsql stable /);
 assert.doesNotMatch(source(ORDER_REVIEW),/\b(?:insert\s+into|update\s+[a-z_]+\.|delete\s+from|truncate|create\s+(?:trigger|policy|table))\b/i);
});

test('the guards of the former latest refuse today\'s journal; the current ones accept it',async()=>{
 const db=await open(baseImage);
 try{
  assert.equal((await journal(db)).at(-1).version,'20261221234500');
  const before={journal:await journal(db),objects:await objects(db)};
  const [oldApply]=applyScripts({latest:OLD_LATEST});
  const [oldCheck]=checkScripts({latest:OLD_LATEST});
  assert.match(oldApply.sql,/latest recorded version 20261221135600/);
  await assert.rejects(run(db,oldApply.sql),/guard: the latest recorded version is not 20261221135600/);
  await assert.rejects(run(db,oldCheck.sql),/guard: the latest recorded version is not 20261221135600/);
  const [oldTeam]=rollbackScripts({latest:OLD_LATEST});
  await assert.rejects(run(db,oldTeam.sql),/guard: /);
  assert.deepEqual({journal:await journal(db),objects:await objects(db)},before,'nothing changed');
  const today=productionBase.map(journalEntry);
  assert.throws(()=>preflight(today,{latest:OLD_LATEST}),/latest|differ|journal/);
  // Today's journal less the file of #521 is the former production, which the current guards refuse.
  const former=today.filter(r=>r.version<=OLD_LATEST);
  assert.equal(former.at(-1).version,OLD_LATEST);
  assert.throws(()=>preflight(former),/latest|differ/);
  assert.equal(preflight(today).next,migrations[0].version);
  const [check]=checkScripts();
  assert.deepEqual((await db.exec(check.sql)).at(-1).rows,[{result:'check passed: '+check.version}]);
  await run(db,applyScripts()[0].sql);
  assert.equal((await journal(db)).at(-1).version,'20261221234500');
 }finally{await db.close();}
});

test('the six Realtime files on top of production\'s order build the schema of filename order, with exactly five Realtime policies',async()=>{
 const db=await open(baseImage);
 try{
  assert.equal((await journal(db)).at(-1).version,latest);
  for(const f of six){await db.exec(source(f));await record(db,f);}
  const prod=await snapshot(db);
  for(const part of Object.keys(fileOrder))assert.deepEqual(prod[part],fileOrder[part],part);
  assert.deepEqual(prod.policies.filter(p=>p.schemaname==='realtime'&&p.tablename==='messages').map(p=>p.policyname),policies);
  assert.ok(prod.tables.some(t=>t.nspname==='realtime'&&t.relname==='messages'&&t.relrowsecurity));
 }finally{await db.close();}
});

test('the guarded scripts apply in production\'s order, record the exact text and leave a journal the checker accepts',async()=>{
 const db=await open(baseImage);
 try{
  const scripts=applyScripts();
  assert.deepEqual(scripts.map(s=>s.version),migrations.map(m=>m.version));
  assert.deepEqual(productionReleaseState(identity(await journal(db)),plan),{adsState:'applied',ownerAccessState:'applied'});
  for(const s of scripts){
   await run(db,s.sql);
   const rows=await journal(db);
   assert.equal(rows.find(r=>r.version===s.version)?.md5,s.md5,s.name);
   assert.equal(rows.at(-1).version,latest,'the latest recorded version stays '+latest);
   assert.deepEqual(productionReleaseState(identity(rows),plan),{adsState:'applied',ownerAccessState:'applied'},s.name);
  }
  const recorded=(await db.query('select statements from supabase_migrations.schema_migrations where version=any($1) order by version',
   [migrations.map(m=>m.version)])).rows;
  assert.deepEqual(recorded.map(r=>r.statements),six.map(f=>[source(f)]),'one statement each: the file text verbatim');
  const prod=await snapshot(db);
  for(const part of Object.keys(fileOrder))assert.deepEqual(prod[part],fileOrder[part],part);
 }finally{await db.close();}
});

test('the guards refuse out of order, an already recorded version, tampered text, an unexpected latest version and a gap, changing nothing',async()=>{
 const db=await open(baseImage);
 try{
  const [first,second]=applyScripts();
  const refused=async(sql,pattern,label)=>{
   const before={journal:await journal(db),objects:await objects(db)};
   await assert.rejects(run(db,sql),pattern,label);
   assert.deepEqual({journal:await journal(db),objects:await objects(db)},before,label+': nothing changed');
  };
  await refused(second.sql,/guard: .*rollout/,'out of order');
  // A gap before the six: the gallery's admin guard missing from the journal.
  const admin=(await db.query("select * from supabase_migrations.schema_migrations where version='20261219230000'")).rows[0];
  await db.exec("delete from supabase_migrations.schema_migrations where version='20261219230000'");
  await refused(first.sql,/guard: .*rollout/,'gap in the gallery files');
  await db.query('insert into supabase_migrations.schema_migrations(version,name,statements) values($1,$2,$3)',[admin.version,admin.name,admin.statements]);
  // A later migration recorded since the scripts were generated, or the latest NatureCare AI file not yet recorded.
  await db.exec("insert into supabase_migrations.schema_migrations(version,name,statements) values('20261222000000','later',array['select 1'])");
  await refused(first.sql,/guard: .*latest/,'a later version');
  await db.exec("delete from supabase_migrations.schema_migrations where version='20261222000000'");
  const ai=(await db.query("select * from supabase_migrations.schema_migrations where version=$1",[latest])).rows[0];
  await db.query('delete from supabase_migrations.schema_migrations where version=$1',[latest]);
  await refused(first.sql,/guard: .*latest/,'NatureCare AI not recorded');
  await db.query('insert into supabase_migrations.schema_migrations(version,name,statements) values($1,$2,$3)',[ai.version,ai.name,ai.statements]);
  // Text that differs from main by one character, inside the embedded migration only.
  const marker='-- A silent `access_revoked` push';
  assert.equal(second.sql.split(marker).length,2);
  await run(db,first.sql);
  await refused(second.sql.replace(marker,marker+'!'),/guard: md5/,'tampered text');
  await refused(first.sql,/guard: .*already recorded/,'already recorded');
  // A version recorded out of band, after the first: the rollout journal is no longer the expected prefix.
  await db.exec("insert into supabase_migrations.schema_migrations(version,name,statements) values('20261220100000','live_signal_core',array['x'])");
  await refused(second.sql,/guard: .*rollout/,'a later Realtime version recorded first');
  await db.exec("delete from supabase_migrations.schema_migrations where version='20261220100000'");
  await run(db,second.sql);
  assert.deepEqual(productionReleaseState(identity(await journal(db)),plan),{adsState:'applied',ownerAccessState:'applied'});
 }finally{await db.close();}
});

test('the check scripts run every guard and change nothing',async()=>{
 const db=await open(baseImage);
 try{
  const checks=checkScripts();
  assert.deepEqual(checks.map(s=>s.version),migrations.map(m=>m.version));
  for(const s of checks){
   // The rollback comes first and the message last, so a channel that shows only the last result shows the message, and
   // a refused guard stops the script before it.
   assert.ok(!/insert into supabase_migrations/i.test(s.sql),s.name+': no record');
   assert.ok(s.sql.endsWith(`\nrollback;\nselect 'check passed: ${s.version}' as result;\n`),s.name+': rollback, then the message');
  }
  const before={journal:await journal(db),objects:await objects(db),snapshot:await snapshot(db)};
  const results=await db.exec(checks[0].sql);
  assert.deepEqual(results.at(-1).rows,[{result:'check passed: '+checks[0].version}],'the last result of a passing check says so');
  assert.deepEqual({journal:await journal(db),objects:await objects(db),snapshot:await snapshot(db)},before,'the first check changes nothing');
  await assert.rejects(run(db,checks[1].sql),/guard: .*rollout/);
  const marker='-- Captain private Realtime channels';
  await assert.rejects(run(db,checks[0].sql.replace(marker,marker+'!')),/guard: md5/);
  await run(db,applyScripts()[0].sql);
  await run(db,checks[1].sql);
  await assert.rejects(run(db,checks[0].sql),/guard: .*already recorded/);
 }finally{await db.close();}
});

test('a migration that fails part-way leaves the journal and every object as they were',async()=>{
 const db=await open(baseImage);
 try{
  // 20261220090000 creates its triggers first and captain_live_digest() later: a function of that name already there
  // makes it fail after part of its body ran.
  await db.exec('create function public.captain_live_digest() returns jsonb language sql as $$ select null::jsonb $$');
  const before={journal:await journal(db),objects:await objects(db),snapshot:await snapshot(db)};
  const [first]=applyScripts();
  assert.ok(first.sql.indexOf('create trigger captain_rt_')<first.sql.indexOf('function public.captain_live_digest'),'the triggers come first');
  await assert.rejects(run(db,first.sql),/already exists/);
  assert.deepEqual({journal:await journal(db),objects:await objects(db),snapshot:await snapshot(db)},before,'nothing of the failed migration stays');
 }finally{await db.close();}
});

test('the preflight runs the production checker on the journal list_migrations returned, before anything is sent',()=>{
 const today=productionBase.map(f=>({version:f.slice(0,14),name:f.slice(15,-4)}));
 assert.deepEqual(preflight(today),{latest,state:{adsState:'applied',ownerAccessState:'applied'},recorded:[],next:migrations[0].version});
 const two=[...today,...migrations.slice(0,2).map(({version,name})=>({version,name}))];
 assert.deepEqual(preflight(two).recorded,migrations.slice(0,2).map(m=>m.version));
 assert.equal(preflight(two).next,migrations[2].version);
 const all=[...today,...migrations.map(({version,name})=>({version,name}))];
 assert.equal(preflight(all).next,null);
 // The shape the main session saves: a list, or an object holding it.
 assert.deepEqual(preflight({migrations:today}).next,migrations[0].version);
 const without=v=>today.filter(r=>r.version!==v);
 assert.throws(()=>preflight(without('20261221002000')),/differ/,'a NatureCare AI version missing from the middle');
 assert.throws(()=>preflight(without('20261221023000')),/differ/,'nature_ai_expansion missing under nature_ai_web');
 assert.throws(()=>preflight(without('20261221120500')),/differ/,'nature_ai_web missing under #512');
 assert.throws(()=>preflight(without('20261221135500')),/differ/,'nature_ai_initiative missing under nature_ai_initiative_web');
 assert.throws(()=>preflight(without('20261221135600')),/differ/,'the former latest nature_ai_initiative_web missing under #521');
 assert.throws(()=>preflight(without('20261221135500').filter(r=>r.version!=='20261221135600')),/differ/,'neither file of #512 recorded under #521');
 assert.throws(()=>preflight(without(latest)),/latest|differ/,'nature_ai_order_review not recorded');
 assert.throws(()=>preflight([...today,{version:'20261222000000',name:'later'}]),/latest|differ/,'a later version');
 assert.throws(()=>preflight(without('20261220003000')),/Gap|differ/,'the last gallery file missing');
 assert.throws(()=>preflight([...today,{version:migrations[1].version,name:migrations[1].name}]),/Gap/,'a Realtime file skipped');
 assert.throws(()=>preflight([...today,{version:migrations[0].version,name:'renamed'}]),/differ|name/,'a renamed Realtime file');
 assert.throws(()=>preflight([...today,today[3]]),/twice/,'a version listed twice');
 assert.throws(()=>preflight([{version:'x'}]),/version, name/,'not a journal');
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'realtime-preflight-'));
 try{
  const file=path.join(scratch,'journal.json');
  fs.writeFileSync(file,JSON.stringify(today));
  const ok=spawnSync(process.execPath,[script,'--journal',file],{encoding:'utf8'});
  assert.equal(ok.status,0,ok.stderr);
  assert.equal(JSON.parse(ok.stdout).next,migrations[0].version);
  // The former latest is refused on today's journal.
  const former=spawnSync(process.execPath,[script,'--journal',file,'--latest',OLD_LATEST],{encoding:'utf8'});
  assert.notEqual(former.status,0);
  assert.match(former.stderr,/preflight refused/);
  fs.writeFileSync(file,JSON.stringify(without('20261221002000')));
  const refused=spawnSync(process.execPath,[script,'--journal',file],{encoding:'utf8'});
  assert.notEqual(refused.status,0);
  assert.match(refused.stderr,/preflight refused/);
  const mixed=spawnSync(process.execPath,[script,'--journal',file,'--out',path.join(scratch,'x')],{encoding:'utf8'});
  assert.notEqual(mixed.status,0,'the preflight writes nothing');
  assert.ok(!fs.existsSync(path.join(scratch,'x')));
 }finally{fs.rmSync(scratch,{recursive:true,force:true});}
});

test('the guarded rollback scripts refuse out of order, tampered, in maintenance or after a later version, then run back to today\'s schema',async()=>{
 const db=await open(baseImage);
 try{
  for(const s of applyScripts())await run(db,s.sql);
  const back=rollbackScripts();
  assert.deepEqual(back.map(s=>s.file),['team-chat-realtime-rollback.sql','marketer-access-revoked-push-rollback.sql','captain-realtime-rollback.sql']);
  for(const s of back){
   const text=fs.readFileSync(path.join(root,'docs/verification',s.file),'utf8');
   assert.equal(s.md5,require('node:crypto').createHash('md5').update(text).digest('hex'),s.file);
   assert.ok(s.sql.includes(text),s.file+': the reviewed text verbatim');
   assert.match(s.sql,/^begin;$/m);
   assert.match(s.sql,/set local lock_timeout = '3s';/);
   assert.match(s.sql,/set local statement_timeout = '\d+s';/);
   assert.ok(s.sql.endsWith('commit;\n'),s.file);
  }
  const [team,access,captain]=back;
  const refused=async(sql,pattern,label)=>{
   const before={journal:await journal(db),objects:await objects(db)};
   await assert.rejects(run(db,sql),pattern,label);
   assert.deepEqual({journal:await journal(db),objects:await objects(db)},before,label+': nothing changed');
  };
  await refused(access.sql,/guard: .*rollout/,'access_revoked before team chat');
  await refused(captain.sql,/guard: .*rollout/,'captain before team chat');
  const marker='-- 20261220100300_express_areas_next_change.sql';
  assert.equal(team.sql.split(marker).length,2);
  await refused(team.sql.replace(marker,marker+'!'),/guard: md5/,'tampered rollback text');
  await db.exec("insert into supabase_migrations.schema_migrations(version,name,statements) values('20261222000000','later',array['select 1'])");
  await refused(team.sql,/guard: .*latest/,'a later version');
  await db.exec("delete from supabase_migrations.schema_migrations where version='20261222000000'");
  await db.exec('update owner_private.runtime_state set maintenance=true');
  await refused(team.sql,/guard: .*maintenance/,'maintenance');
  await db.exec('update owner_private.runtime_state set maintenance=false');

  await run(db,team.sql);
  const versions=async()=>(await journal(db)).map(r=>r.version).filter(v=>migrations.some(m=>m.version===v));
  assert.deepEqual(await versions(),['20261220090000','20261220093000'],'the team chat part removes its four rows (owner decision)');
  await refused(team.sql,/guard: .*rollout/,'team chat rolled back twice');
  await refused(captain.sql,/guard: .*access_revoked/,'captain before access_revoked');
  await run(db,access.sql);
  await refused(access.sql,/guard: .*access_revoked/,'access_revoked rolled back twice');
  await run(db,captain.sql);
  await refused(captain.sql,/guard: .*captain/,'captain rolled back twice');

  const rolled=await snapshot(db);
  for(const part of Object.keys(baseSnapshot).filter(p=>p!=='journal'))assert.deepEqual(rolled[part],baseSnapshot[part],part);
  assert.deepEqual(rolled.journal.filter(r=>!['20261220090000','20261220093000'].includes(r.version)),baseSnapshot.journal,'nothing else in the journal moved');
  assert.deepEqual(await versions(),['20261220090000','20261220093000'],'the access_revoked and captain parts leave their rows');
  assert.deepEqual(productionReleaseState(identity(await journal(db)),plan),{adsState:'applied',ownerAccessState:'applied'});
 }finally{await db.close();}
});

test('a rollback after an apply that stopped part-way takes back only what was recorded',async()=>{
 const db=await open(baseImage);
 try{
  const [first]=applyScripts();
  const [team,access,captain]=rollbackScripts();
  await run(db,first.sql);
  await assert.rejects(run(db,team.sql),/guard: .*rollout/,'no team chat row to roll back');
  await assert.rejects(run(db,access.sql),/guard: .*rollout/,'no access_revoked row to roll back');
  await run(db,captain.sql);
  const rolled=await snapshot(db);
  for(const part of Object.keys(baseSnapshot).filter(p=>p!=='journal'))assert.deepEqual(rolled[part],baseSnapshot[part],part);
 }finally{await db.close();}
});

test('apply stopped after 100000 rolls back cleanly to the base schema',async()=>{
 // The apply stopped at 20261220100100 (its backfill under the short timeouts, say): only the signal core of the four
 // team chat versions is recorded, so live_switches, team_room_seq and the 11-argument team_chat were never created.
 const db=await open(baseImage);
 try{
  const applied=applyScripts();
  assert.equal(applied[2].version,'20261220100000');
  for(const s of applied.slice(0,3))await run(db,s.sql);
  const [team,access,captain]=rollbackScripts();
  await run(db,team.sql);
  const versions=async()=>(await journal(db)).map(r=>r.version).filter(v=>migrations.some(m=>m.version===v));
  assert.deepEqual(await versions(),['20261220090000','20261220093000'],'the team chat part removes the signal core row');
  await run(db,access.sql);
  await run(db,captain.sql);
  const rolled=await snapshot(db);
  for(const part of Object.keys(baseSnapshot).filter(p=>p!=='journal'))assert.deepEqual(rolled[part],baseSnapshot[part],part);
  assert.deepEqual(rolled.journal.filter(r=>!['20261220090000','20261220093000'].includes(r.version)),baseSnapshot.journal,'nothing else in the journal moved');
  assert.deepEqual(productionReleaseState(identity(await journal(db)),plan),{adsState:'applied',ownerAccessState:'applied'});
 }finally{await db.close();}
});

test('the generator refuses a file that differs from the preview fingerprint and writes outside the repository only',()=>{
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'realtime-rollout-'));
 try{
  const copy=path.join(scratch,'migrations');
  fs.mkdirSync(copy);
  for(const f of six)fs.writeFileSync(path.join(copy,f),source(f));
  fs.appendFileSync(path.join(copy,six[2]),'\n');
  assert.throws(()=>realtimeRollout({directory:copy}),/preview fingerprint/);
  assert.throws(()=>writeRolloutScripts({out:path.join(root,'tmp-realtime')}),/outside the repository/);
  assert.ok(!fs.existsSync(path.join(root,'tmp-realtime')));
  // A folder whose name only starts with two dots is still inside.
  assert.throws(()=>writeRolloutScripts({out:path.join(root,'..realtime')}),/outside the repository/);
  assert.ok(!fs.existsSync(path.join(root,'..realtime')));
  assert.throws(()=>writeRolloutScripts({out:root}),/outside the repository/);
  // Two guarded runs at once: the second is told what holds the lock.
  for(const s of [...applyScripts(),...checkScripts(),...rollbackScripts()])assert.ok(s.sql.includes("'guard: a backup or another guarded run holds the lock'"),s.name);
  const out=path.join(scratch,'generated');
  const written=writeRolloutScripts({out});
  assert.deepEqual(written.files.map(f=>path.basename(f)),[...migrations.map((m,i)=>`${i+1}-${m.version}_${m.name}.apply.sql`),'manifest.json']);
  const checked=writeRolloutScripts({out:path.join(scratch,'checks'),check:true});
  assert.deepEqual(checked.files.map(f=>path.basename(f)),[...migrations.map((m,i)=>`${i+1}-${m.version}_${m.name}.check.sql`),'manifest.json']);
  const manifest=JSON.parse(fs.readFileSync(path.join(out,'manifest.json'),'utf8'));
  assert.equal(manifest.latest,latest);
  assert.deepEqual(manifest.migrations.map(m=>m.md5),migrations.map(m=>m.md5));
  for(const bad of [['--force'],['--skip-md5'],['--out',path.join(root,'x')]]){
   const r=spawnSync(process.execPath,[script,...bad],{encoding:'utf8'});
   assert.notEqual(r.status,0,bad.join(' '));
  }
  const r=spawnSync(process.execPath,[script,'--check','--out',path.join(scratch,'cli')],{encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
  assert.equal(fs.readdirSync(path.join(scratch,'cli')).filter(f=>f.endsWith('.check.sql')).length,6);
  const back=writeRolloutScripts({out:path.join(scratch,'rollback'),rollback:true});
  assert.deepEqual(back.files.map(f=>path.basename(f)),[...rollbackScripts().map(s=>s.script),...Object.keys(killSwitchScripts()).map(k=>k+'.sql'),'manifest.json']);
  const rollbackManifest=JSON.parse(fs.readFileSync(path.join(scratch,'rollback','manifest.json'),'utf8'));
  assert.equal(rollbackManifest.mode,'rollback');
  for(const item of rollbackManifest.scripts){
   assert.equal(item.scriptSha256,require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(scratch,'rollback',item.script))).digest('hex'),item.script);
  }
  const cliBack=spawnSync(process.execPath,[script,'--rollback','--out',path.join(scratch,'cli-rollback')],{encoding:'utf8'});
  assert.equal(cliBack.status,0,cliBack.stderr);
  assert.equal(fs.readdirSync(path.join(scratch,'cli-rollback')).filter(f=>f.endsWith('.rollback.sql')).length,3);
 }finally{fs.rmSync(scratch,{recursive:true,force:true});}
});

