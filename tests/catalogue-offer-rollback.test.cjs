// Rollback of the set-based offer engine (docs/offer-engine-performance.ar.md): the script in docs/verification puts back
// every function exactly as it was before 20261219140000_set_based_offers.sql, drops what the migration added, and the
// catalogues answer as they did before, for every role.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {OURS,capture,permissions,definitions,beforeAndAfter}=require('./catalogue-offer-fixture.cjs');

test('offer engine rollback | the rollback script restores every old function, grant and answer',async t=>{
 const {db,c,before,rights,old}=await beforeAndAfter(t);
 assert.ok(before,`${OURS} ran on the chain`);
 await db.exec(fs.readFileSync(path.join(__dirname,'../docs/verification/set-based-offers-rollback.sql'),'utf8'));
 assert.deepEqual({definitions:await definitions(db),rights:await permissions(db),answers:await capture(c)},
  {definitions:old,rights,answers:before});
 await db.exec('rollback');
});
