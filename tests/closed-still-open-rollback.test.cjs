// The rollback of 20261224042000 (docs/verification) brings the four readers it patches back exactly as the chain had
// them before it, and refuses to run twice.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap}=require('./database-fixture.cjs');
const root=path.resolve(__dirname,'..');
const fns=['naturecare_private.order_status_matches(public.orders,jsonb)','naturecare_private.order_status_sql(jsonb)',
 'naturecare_private.nature_ai_owner_rows(text)','public.nature_ai_order_review(jsonb,jsonb)'];
const defs=async db=>Object.fromEntries(await Promise.all(fns.map(async f=>[f,(await db.query('select pg_get_functiondef($1::regprocedure) d',[f])).rows[0].d])));

test('closed | the rollback restores the four readers from before 20261224042000',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const before=new PGlite(), after=new PGlite();
 t.after(()=>Promise.all([before.close(),after.close()]));
 const all=fs.readdirSync(path.join(root,'supabase/migrations')).sort();
 await bootstrap(before,{migrationFiles:all.filter(f=>f<'20261224042000')});
 await bootstrap(after,{migrationFiles:all.filter(f=>f<'20261224042001')});
 assert.notDeepEqual(await defs(after),await defs(before),'the migration changed them');
 const rollback=fs.readFileSync(path.join(root,'docs/verification/20261224042000-rollback.sql'),'utf8');
 await after.exec(rollback);
 assert.deepEqual(await defs(after),await defs(before));
 await assert.rejects(after.exec(rollback),/not once/,'a second run changes nothing');
 assert.deepEqual(await defs(after),await defs(before));
});
