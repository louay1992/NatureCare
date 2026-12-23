// Supabase loads pg-safeupdate for the role every API request connects with (authenticator), so an UPDATE or a DELETE
// without a WHERE raises «UPDATE requires a WHERE clause» there, also inside a security definer function or a trigger.
// PGlite and a plain PostgreSQL 17 do not load it: the change-only catalogue passed every database suite and still
// refused every first sync on the real stack (PR #525, device (sale, API 35), job 157219559465). This reads every
// function the whole chain leaves in the database; a single-row table is written with its key (`where l.id`).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap}=require('./database-fixture.cjs');
const {unguarded}=require('./safeupdate-fixture.cjs');

test('safeupdate | the reader finds an unguarded write and leaves the guarded ones',()=>{
 assert.equal(unguarded('begin update a.t x set n=(select 1 from b where b.id=1); end').length,1);
 assert.equal(unguarded('with g as (delete from a.t returning 1) select 1 from g where true').length,1);
 assert.deepEqual(unguarded(`update a.t set n=now()where id; delete from a.t x where x.n=1; -- update a.t set n=1;
  insert into a.t values(1) on conflict (id) do update set n=1; select 1 from a.t for update;`),[]);
});

test('safeupdate | no function of the database updates or deletes without a WHERE',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db);
 const {rows}=await db.query(`select p.oid::regprocedure::text name,p.prosrc src from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','naturecare_private') and p.prokind in ('f','p') order by 1`);
 assert.ok(rows.length>1000,`${rows.length} functions`);
 assert.deepEqual(rows.flatMap(f=>unguarded(f.src).map(s=>f.name+': '+s)),[]);
});
