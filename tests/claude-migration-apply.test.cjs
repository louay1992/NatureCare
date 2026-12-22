const {test,before}=require('node:test');
const assert=require('node:assert/strict');
const {generate}=require('../scripts/claude/migration-apply.cjs');

// The guarded scripts of the apply-migrations skill, run on PGlite against a small journal.
const texts={
 '20260101000000_first.sql':'select 1;\n',
 '20260102000000_held.sql':'create table public.held(id int);\n',
 '20260103000000_third.sql':'select 3;\n',
 '20260104000000_pets.sql':'-- pets\nbegin;\ncreate table public.pets(id int);\nalter table public.pets enable row level security;\ncommit;\n',
 '20260105000000_toys.sql':'create table public.toys(id int);\nalter table public.toys enable row level security;\n',
};
const journal=[{version:'20260101000000',name:'first'},{version:'20260103000000',name:'third'}];
const make=options=>generate({files:Object.keys(texts),read:file=>texts[file],journal,database:'production',held:['20260102000000'],...options});
let PGlite;
before(async()=>{({PGlite}=await import('@electric-sql/pglite'));});
async function database(t){
 const db=new PGlite();await db.waitReady;t.after(()=>db.close());
 await db.exec(`create schema owner_private;create table owner_private.runtime_state(maintenance boolean);insert into owner_private.runtime_state values(false);
  create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key,statements text[],name text)`);
 for(const {version,name} of journal)await db.query('insert into supabase_migrations.schema_migrations values($1,$2,$3)',[version,[texts[`${version}_${name}.sql`]],name]);
 const run=async sql=>{try{return (await db.exec(sql)).at(-1).rows;}catch(error){await db.exec('rollback').catch(()=>{});throw error;}};
 const versions=async()=>(await db.query('select version from supabase_migrations.schema_migrations order by 1')).rows.map(row=>row.version);
 return {db,run,versions};
}

test('the scripts apply in order, record the exact text and pass their own verification',async t=>{
 const {db,run,versions}=await database(t),{items,verify}=make({mode:'apply'});
 assert.deepEqual(items.map(item=>item.version),['20260104000000','20260105000000']);
 for(const item of items)assert.deepEqual(await run(item.sql),[{result:'applied: '+item.version}]);
 assert.deepEqual(await versions(),['20260101000000','20260103000000','20260104000000','20260105000000']);
 const {rows}=await db.query("select statements from supabase_migrations.schema_migrations where version='20260104000000'");
 assert.deepEqual(rows[0].statements,[texts['20260104000000_pets.sql']]);
 assert.deepEqual((await run(verify)).filter(row=>!row.ok),[]);
 await db.exec('create table public.open(id int)');
 assert.deepEqual((await run(verify)).filter(row=>!row.ok).map(row=>row.detail),['open']);
});

test('check and rehearse leave nothing behind',async t=>{
 const {db,run,versions}=await database(t);
 for(const [mode,word] of [['check','check passed'],['rehearse','rehearsal passed']]){
  assert.deepEqual(await run(make({mode}).items[0].sql),[{result:word+': 20260104000000'}]);
  assert.equal((await versions()).length,2);
  assert.equal((await db.query("select to_regclass('public.pets') r")).rows[0].r,null);
 }
});

test('a script refuses out of order, twice, damaged or during maintenance',async t=>{
 const {db,run,versions}=await database(t),[pets,toys]=make({mode:'apply'}).items;
 await assert.rejects(run(toys.sql),/guard: the latest recorded version is not 20260104000000/);
 await assert.rejects(run(pets.sql.replace('-- pets','-- cats')),/guard: md5/);
 await db.exec('update owner_private.runtime_state set maintenance=true');
 await assert.rejects(run(pets.sql),/guard: maintenance/);
 await db.exec('update owner_private.runtime_state set maintenance=false');
 assert.equal((await versions()).length,2);
 await run(pets.sql);await assert.rejects(run(pets.sql),/guard: 20260104000000 is already recorded/);
});

test('held, unknown or renamed versions stop the generation, and the preview may hold unmerged ones',()=>{
 assert.throws(()=>make({held:[]}),/20260102000000/);
 assert.throws(()=>make({held:['20260102000000','20260104000000']}),/must name exactly/);
 const extra=[...journal,{version:'20260103120000',name:'draft'}];
 assert.throws(()=>make({journal:extra}),/does not have: 20260103120000_draft/);
 assert.deepEqual(make({journal:extra,database:'preview'}).unknown,['20260103120000_draft']);
 assert.throws(()=>make({journal:[{version:'20260101000000',name:'other'}]}),/another name/);
});

test('a text that cannot run in one guarded transaction is refused',()=>{
 for(const text of ['commit;\nselect 1;\n','begin;\nselect 1;\nrollback;\n','create index concurrently i on t(a);\n','select $nc_migration$x$nc_migration$;\n']){
  assert.throws(()=>make({read:()=>text}),/20260104000000_pets\.sql/,text);
 }
 assert.equal(make({read:()=>'-- moved concurrently: create index\nselect 1;\n'}).items.length,2);
});

test('a procedure that commits inside its own body is a text like any other, and is recorded and created whole',async t=>{
 // catalogue_reconcile_audiences commits between two audiences: those lines are the procedure's, not the migration's.
 const body='create procedure public.sweep() language plpgsql as $$\nbegin\n  perform 1; -- it\'s one step\n  commit;\nend $$;\n';
 for(const text of [body,'begin;\n'+body+'commit;\n',body.replaceAll('$$','$body$')]){
  const {db,run,versions}=await database(t);
  const [item]=make({mode:'apply',files:['20260106000000_sweep.sql'],journal:journal.slice(1),held:[],database:'preview',read:()=>text}).items;
  assert.deepEqual(await run(item.sql),[{result:'applied: 20260106000000'}]);
  assert.equal((await versions()).at(-1),'20260106000000');
  assert.match((await db.query("select prosrc from pg_proc where proname='sweep'")).rows[0].prosrc,/\n {2}commit;\n/);
 }
 // The runner takes the first whole-line begin; and commit; of a text away: inside a body they would be the wrong ones.
 const refused=text=>assert.throws(()=>make({files:['20260106000000_sweep.sql'],journal:journal.slice(1),held:[],database:'preview',read:()=>text}),/transaction lines/);
 refused(body.replace('  commit;','commit;'));
 refused('commit;\n'+body);
 refused("select '$$';\ncommit;\nselect '$$';\n");
 refused('-- $$\nrollback;\n-- $$\n');
});
