// The custody before and after a pickup is for the accounts that may open the finance section (20261231100500_pickup_custody_right.sql).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {consolePeople,id,uid,email}=require('./support/console-people.cjs');
const {seedAccount}=require('./database-fixture.cjs');

test('custody of a pickup is for the finance right',async t=>{
 const {db,raw,call}=await consolePeople();t.after(()=>db.close());
 for(const [who,grants] of [['pickups',['console:pickups:read']],['money',['console:pickups:read','console:finance:read']]]){
  await seedAccount(db,email(who),uid(who));
  await db.query('insert into admins(email,auth_user_id,name,perms) values($1,$2,$3,$4)',[email(who),uid(who),who,grants]);
 }
 await db.exec('set session_replication_role=replica');
 await raw(`insert into naturecare_private.withdrawals(id,user_id,amount,fee,status,captain_id,area_id,custody_before,custody_after)
  values($1,$2,1000,50,'paid',$3,$4,5000,4050)`,[id(910),uid('marketer'),id(21),id(61)]);
 await db.exec('set session_replication_role=origin');
 const row=async who=>{const r=(await call(who,'earnings_admin_pickups')).requests[0];return [r.custody_before,r.custody_after,r.net];};
 assert.deepEqual(await row('full'),[5000,4050,950]);
 assert.deepEqual(await row('money'),[5000,4050,950]);
 assert.deepEqual(await row('pickups'),[null,null,950]);

 // The way back is this migration's file first, then the one of 20261231093000: the other order would silently show both amounts to everyone.
 const file=name=>fs.readFileSync(path.join(__dirname,'..','docs/verification',name),'utf8');
 const run=async name=>{await db.exec('begin');try{await db.exec(file(name));await db.exec('commit');}catch(e){await db.exec('rollback');throw e;}};
 await assert.rejects(run('launch-query-plans-rollback.sql'),/20261231100500 is still applied/);
 assert.deepEqual(await row('pickups'),[null,null,950]);
 await run('pickup-custody-right-rollback.sql');
 await run('launch-query-plans-rollback.sql');
 assert.deepEqual(await row('pickups'),[5000,4050,950]);
});
