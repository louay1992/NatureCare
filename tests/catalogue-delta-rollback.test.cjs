// T14 of the change-only catalogue (catalogue-delta spec §16): docs/verification/catalogue-delta-rollback.sql undoes
// every migration of the change-only sync (20261222100000 to its last correction). On the chain up to the last of them, with
// the delta fixture seeded just before the first and every later migration run in the same transaction (one now()):
// after the rollback script, every function (definition, owner, grants), table, column, index, trigger, view and policy
// of public and naturecare_private is exactly as it was before 20261222100000, and every old catalogue RPC answers
// exactly as it did then, for every role (ranks included: they are live again).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {captureAll,chainAround}=require('./support/catalogue-delta-fixture.cjs');
const {bootstrap}=require('./database-fixture.cjs');

const {FIRST,LAST}=require('../scripts/catalogue-delta-rollback.cjs');
const SCRIPT=path.join(__dirname,'../docs/verification/catalogue-delta-rollback.sql');

// Everything the migrations could have added or changed in the two schemas.
async function schema(db){
 const q=async(s)=>(await db.query(s)).rows;
 const S=`n.nspname in ('public','naturecare_private')`;
 const map=(rows,k)=>Object.fromEntries(rows.map(r=>[r[k],r]));
 return {
  functions:map(await q(`select p.oid::regprocedure::text f,p.prokind kind,pg_get_functiondef(p.oid) def,p.proowner::regrole::text owner,
    coalesce(p.proacl::text,'') acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where ${S}`),'f'),
  relations:map(await q(`select c.oid::regclass::text r,c.relkind kind,c.relowner::regrole::text owner,coalesce(c.relacl::text,'') acl,
    c.relrowsecurity rls,c.relforcerowsecurity force,
    (select string_agg(a.attname||' '||format_type(a.atttypid,a.atttypmod)||case when a.attnotnull then ' not null' else '' end
      ||coalesce(' default '||pg_get_expr(d.adbin,d.adrelid),''),', ' order by a.attnum)
     from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
     where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped) cols,
    case when c.relkind in ('v','m') then pg_get_viewdef(c.oid) end view
   from pg_class c join pg_namespace n on n.oid=c.relnamespace where ${S} and c.relkind in ('r','v','m','p','S')`),'r'),
  indexes:(await q(`select indexdef d from pg_indexes where schemaname in ('public','naturecare_private') order by 1`)).map(r=>r.d),
  triggers:(await q(`select pg_get_triggerdef(t.oid) d from pg_trigger t join pg_class c on c.oid=t.tgrelid
    join pg_namespace n on n.oid=c.relnamespace where ${S} and not t.tgisinternal order by 1`)).map(r=>r.d),
  constraints:(await q(`select conrelid::regclass::text||' '||conname||' '||pg_get_constraintdef(o.oid) d from pg_constraint o
    join pg_namespace n on n.oid=o.connamespace where ${S} order by 1`)).map(r=>r.d),
  policies:await q(`select schemaname,tablename,policyname,permissive,roles::text,cmd,qual,with_check from pg_policies order by 1,2,3`),
  comments:(await q(`select d.objoid::regprocedure::text||' '||d.description c from pg_description d join pg_proc p on p.oid=d.objoid
    join pg_namespace n on n.oid=p.pronamespace where d.classoid='pg_proc'::regclass and ${S} order by 1`)).map(r=>r.c),
 };
}

test('catalogue delta rollback | the script restores every object and every old answer',async t=>{
 const {db,c,state}=await chainAround(t,{before:FIRST,until:LAST,inside:async c=>({answers:await captureAll(c),schema:await schema(c.db)})});
 assert.ok(state,`${FIRST} ran on the chain`);
 assert.ok((await db.query(`select to_regprocedure('naturecare_private.catalogue_prune(interval)') p`)).rows[0].p,`${LAST}'s chain ran`);
 const sql=fs.readFileSync(SCRIPT,'utf8');
 assert.ok(sql.startsWith(`-- Rollback of the change-only catalogue sync, ${FIRST} to ${LAST} `),`the script was generated after ${LAST}: run node scripts/catalogue-delta-rollback.cjs`);
 // The script is one transaction; here it runs inside the test's own (same now() as the capture).
 assert.match(sql,/^begin;$/m);assert.match(sql,/^commit;$/m);
 await db.exec(sql.replace(/^begin;$/m,'').replace(/^commit;$/m,''));
 const after=await schema(db);
 // As before the stage; when migrations of other work stand between its own (20261222110000), as the chain leaves the
 // schema without the stage: the script keeps what they did.
 const all=fs.readdirSync(path.join(__dirname,'../supabase/migrations')).sort().filter(f=>f<=LAST);
 const chain=all.filter(f=>!/^20261222\d{6}_catalogue_/.test(f));
 let before=state.schema;
 if(chain.at(-1)>FIRST){
  const {PGlite}=await import('@electric-sql/pglite');
  const other=new PGlite();t.after(()=>other.close());
  await bootstrap(other,{availability:true,migrationFiles:chain});
  before=await schema(other);
 }
 for(const k of Object.keys(state.schema))assert.deepEqual(after[k],before[k],`${k} as before ${FIRST}, with the other migrations up to ${LAST}`);
 const answers=await captureAll(c);
 assert.deepEqual(Object.keys(answers),Object.keys(state.answers));
 for(const key of Object.keys(state.answers))assert.equal(answers[key],state.answers[key],key);
 await db.exec('rollback');
});
