const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,seedAccount,userId}=require('./database-fixture.cjs');

// admin-set-password and native-device read staff identities with the service role. A database built from the
// migrations must allow exactly those reads, as production does: select only, never writes.
test('the service role reads admins and captains for the edge functions, and still cannot write them',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 const admin='staff-admin@example.test', captain='staff-captain@example.test', captainId=id(901);
 try{
  await bootstrap(db);
  for(const email of [admin,captain])await seedAccount(db,email);
  await db.query('insert into admins(email,auth_user_id) values($1,$2)',[admin,userId(admin)]);
  await db.query('insert into captains(id,name,email,auth_user_id) values($1,$2,$3,$4)',[captainId,'Fixture captain',captain,userId(captain)]);
  await db.exec('set role service_role');
  // The reads admin-set-password makes (supabase/functions/_shared/admin-set-password.ts).
  assert.deepEqual((await db.query('select email,auth_user_id from admins where email=$1',[admin])).rows,
   [{email:admin,auth_user_id:userId(admin)}]);
  assert.deepEqual((await db.query('select email,auth_user_id from captains where id=$1',[captainId])).rows,
   [{email:captain,auth_user_id:userId(captain)}]);
  assert.equal((await db.query('select email from admins where auth_user_id=$1',[userId(admin)])).rows.length,1);
  assert.equal((await db.query('select id from captains where auth_user_id=$1',[userId(captain)])).rows.length,1);
  // The read native-device makes (supabase/functions/native-device/index.ts).
  assert.deepEqual((await db.query('select active from captains where id=$1',[captainId])).rows,[{active:true}]);
  // Writes stay with the reviewed functions.
  await assert.rejects(db.query("insert into admins(email) values('other@example.test')"),/permission denied/);
  await assert.rejects(db.query('update admins set name=$1 where email=$2',['x',admin]),/permission denied/);
  await assert.rejects(db.query('delete from admins where email=$1',[admin]),/permission denied/);
  await assert.rejects(db.query("insert into captains(id,name) values($1,'x')",[id(902)]),/permission denied/);
  await assert.rejects(db.query('update captains set name=$1 where id=$2',['x',captainId]),/permission denied/);
  await assert.rejects(db.query('delete from captains where id=$1',[captainId]),/permission denied/);
 }finally{
  await db.close();
 }
});
