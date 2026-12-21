/* The six Realtime migrations in production's real order (owner, 21 December 2026). Production recorded the four gallery
   files and then the six NatureCare AI files (latest 20261221023000), so the six Realtime files (20261220090000 to
   20261220100300) run after files with later numbers. On PGlite with the Realtime stub:
   - the six on top of production's order build exactly the schema that filename order builds (functions with their
     bodies, settings, volatility and grants, triggers, policies, columns, indexes, tables with row-level security and
     grants, the publication), and realtime.messages ends with exactly the five policies the preview has;
   - scripts/realtime-production-apply.cjs generates one guarded script per migration, the path the preview used: they
     apply in order and leave a journal that the production checker accepts after every step;
   - the guards refuse, and leave everything as it was, out of order, an already recorded version, tampered text, an
     unexpected latest version and a gap in the rollout; the check scripts run every guard and change nothing;
   - the generator writes outside the repository only and has no option to skip a check. */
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
const {realtimeRollout,applyScripts,checkScripts,writeRolloutScripts}=require('../scripts/realtime-production-apply.cjs');

const root=path.join(__dirname,'..');
const script=path.join(root,'scripts/realtime-production-apply.cjs');
const {latest,migrations}=realtimeRollout();
const six=migrations.map(m=>m.file);
const files=sourceMigrationFiles.filter(f=>f.slice(0,14)<=latest);
const productionBase=files.filter(f=>!six.includes(f));
const plan=productionMigrationPlan(files);
const source=f=>fs.readFileSync(path.join(migrationDirectory,f),'utf8');
const policies=['captain_live_receive','live_no_client_broadcast','live_receive_only_allowed','nc_live_presence','nc_live_receive'];

let PGlite,baseImage,fileOrder;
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
  journal:await journal(db),
 };
}
const objects=async db=>(await db.query(`select (select count(*) from pg_proc)::int functions,(select count(*) from pg_trigger)::int triggers,
 (select count(*) from pg_policies)::int policies,(select count(*) from pg_class)::int relations`)).rows[0];

before(async()=>{
 ({PGlite}=await import('@electric-sql/pglite'));
 const base=await build(productionBase);
 baseImage=await base.dumpDataDir('none');
 await base.close();
 const full=await build(files);
 fileOrder=await snapshot(full);
 await full.close();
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
  // A later migration recorded since the scripts were generated, or NatureCare AI not yet recorded.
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
   assert.ok(!/insert into supabase_migrations/i.test(s.sql)&&/\nrollback;\s*$/.test(s.sql),s.name+': no record and a rollback');
  }
  const before={journal:await journal(db),objects:await objects(db),snapshot:await snapshot(db)};
  const passed=await db.query(checks[0].sql.replace(/^[\s\S]*\n(select [^\n]*);\nrollback;\s*$/,'$1'));
  assert.deepEqual(passed.rows,[{result:'check passed: '+checks[0].version}],'a passing check says so, without the refusal prefix');
  await run(db,checks[0].sql);
  assert.deepEqual({journal:await journal(db),objects:await objects(db),snapshot:await snapshot(db)},before,'the first check changes nothing');
  await assert.rejects(run(db,checks[1].sql),/guard: .*rollout/);
  const marker='-- Captain private Realtime channels';
  await assert.rejects(run(db,checks[0].sql.replace(marker,marker+'!')),/guard: md5/);
  await run(db,applyScripts()[0].sql);
  await run(db,checks[1].sql);
  await assert.rejects(run(db,checks[0].sql),/guard: .*already recorded/);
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
 }finally{fs.rmSync(scratch,{recursive:true,force:true});}
});

