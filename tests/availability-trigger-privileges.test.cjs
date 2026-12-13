// The product availability triggers (20261213100000) run as their owner: like every other private trigger function,
// nobody else keeps EXECUTE on them (20261212010000_advisor_hardening.sql, point 2).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap}=require('./database-fixture.cjs');

const triggers=['availability_on_stock','close_supply_claims_on_order','supply_claim_on_hold','close_ready_balance_claims',
 'check_allocation','check_supply_reassignment','sync_claim_short','recheck_released'];

test('availability trigger functions keep EXECUTE for their owner only',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  await bootstrap({exec:s=>db.exec(s),query:(s,a)=>db.query(s,a)},{availability:true});
  const rows=(await db.query(`select p.proname,
    has_function_privilege('public',p.oid,'execute') as public_exec,
    has_function_privilege('anon',p.oid,'execute') as anon_exec,
    has_function_privilege('authenticated',p.oid,'execute') as authenticated_exec
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='naturecare_private' and p.proname=any($1) order by p.proname`,[triggers])).rows;
  assert.deepEqual(rows.map(r=>r.proname),[...triggers].sort());
  for(const r of rows)assert.deepEqual([r.proname,r.public_exec,r.anon_exec,r.authenticated_exec],[r.proname,false,false,false]);
 }finally{await db.close();}
});
