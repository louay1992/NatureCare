const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,claims,id,seedAccount}=require('./database-fixture.cjs');

// While the owner moves a pending invitation to a new address, only the new address can be activated, with the scope
// the owner approved last, and a removed invitation activates nothing.
test('a moved invitation activates one address with the latest approved scope',async ()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 const query=async (sql,args)=>Object.values((await db.query(sql,args)).rows[0]||{})[0];
 const email=n=>'scope'+n+'@example.test';
 const as=async (n,options={})=>{
  await db.exec('reset role; set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path','',false),set_config('request.method','',false)",[
   claims(email(n),id(n),options),
  ]);
 };
 const service=()=>db.exec('reset role; set role service_role');
 const send=async n=>{
  await db.exec('reset role');
  await db.query("update public.subscription_admin_invites set send_requested_at=now()-interval '2 minutes' where email=$1",[email(n)]);
  await service();
  const sent=await query('select reserve_subscription_admin_invite($1,$2,$3)',[id(owner),email(n),'Moved']);
  await query('select finish_subscription_admin_invite($1,$2,true,$3)',[sent.email,sent.send_token,id(n)]);
 };
 const activate=async n=>{
  await as(n,{method:'otp'});
  assert.equal((await query('select admin_setup_access()')).allowed,true);
  await db.exec('reset role');
  await db.query("update auth.users set encrypted_password=$2 where id=$1",[id(n),'changed-'+n]);
  await as(n,{method:'otp'});
  return query('select complete_admin_setup()');
 };
 const owner=921,oldAddress=922,newAddress=923,removedOld=924,removedNew=925;
 try {
  await bootstrap(db);
  for(const n of [owner,oldAddress,newAddress,removedOld,removedNew])await seedAccount(db,email(n),id(n));
  await db.query('insert into public.subscription_owners(user_id) values($1)',[id(owner)]);
  for(const n of [oldAddress,removedOld]){
   await service();
   await query('select reserve_console_admin_invite($1,$2,$3,$4,$5)',[id(owner),email(n),'Orders','custom',['console:orders:read']]);
   await send(n);
  }
  await as(owner);
  await query('select owner_begin_admin_email_change($1,$2,$3)',[email(oldAddress),email(newAddress),'Moved']);
  await query('select owner_save_console_permissions($1,$2,$3,$4)',[email(oldAddress),'custom',['console:orders:write'],['console:orders:read']]);
  await send(newAddress);
  await assert.rejects(activate(oldAddress),/الدعوة|البريد|تغيير/,'the old address waits for the pending move');
  assert.equal((await activate(newAddress)).active,true);
  assert.deepEqual((await query('select my_access()')).perms,['console:orders:write'],'the latest approved scope');
  await db.exec('reset role');
  assert.equal(await query('select count(*)::int from public.admins where email in ($1,$2)',[email(oldAddress),email(newAddress)]),1);
  await as(owner);
  await query('select owner_begin_admin_email_change($1,$2,$3)',[email(removedOld),email(removedNew),'Removed']);
  await send(removedNew);
  await as(owner);
  await query('select owner_prepare_admin_delete($1,$2)',[email(removedOld),email(removedOld)]);
  await as(removedNew,{method:'otp'});
  assert.equal((await query('select admin_setup_access()')).allowed,false,'a removed invitation offers no setup');
  await assert.rejects(query('select complete_admin_setup()'),/الدعوة|معتمد|أزيل/);
  await db.exec('reset role');
  assert.equal(await query('select count(*)::int from public.admins where email in ($1,$2)',[email(removedOld),email(removedNew)]),0);
 } finally {
  await db.close();
 }
});
