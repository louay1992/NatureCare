const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id}=require('./database-fixture.cjs');
const {transferFixture}=require('./marketer-transfer-fixture.cjs');

test('only the authorized initial membership can exceed capacity, without duplicate identity or invitation',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  await bootstrap(db);
  await db.exec('insert into commerce_settings(supervisor_min,supervisor_max) values(0,10)');
  const f=await transferFixture(db);
  await f.fill(99);
  const full=()=>f.one('select naturecare_private.team_full($1)',[f.team]);
  assert.equal(await full(),false);
  const {ticket,batch}=await f.issue(1,25);
  for(const role of ['anon','authenticated','service_role']){
    await db.exec('set role '+role);
    await assert.rejects(f.one('select phone from naturecare_private.marketer_transfer_rows'),/permission denied/);
    if(role!=='service_role')await assert.rejects(f.claim(ticket),/permission denied/);
    await db.exec('reset role');
  }
  await db.exec('set role service_role');
  const rows=await f.claim(ticket);
  assert.equal(rows.length,25);
  assert.deepEqual(await f.claim(ticket),[]);
  await db.exec('reset role');
  await assert.rejects(db.query(...f.login({...rows[0],phone:'0936000010'},id(880000))),/متطابقة/);
  await db.exec("update naturecare_private.transfer_teams set hold='review'");
  await assert.rejects(db.query(...f.login(rows[0],id(880000))),/الفريق المنقول/);
  await db.exec("update naturecare_private.transfer_teams set hold=null");
  await db.query(...f.login(rows[0],id(880000)));
  assert.equal(await f.size(),100);
  assert.equal(await full(),true);
  await assert.rejects(db.query(...f.plain),/الفريق مكتمل/);
  const registration=await f.one("select marketer_register_prepare($1,'TRM111','New user','0936999911',$2,repeat('r',32))",[id(880190),f.province]);
  assert.equal(registration.ok,false);assert.match(registration.error,/مكتمل/);
  // Real Auth may apply protected metadata only in the second statement of its transaction.
  const [sql,args]=f.login(rows[1],id(880001));
  await db.transaction(async tx=>{
   await tx.query(sql,[...args.slice(0,3),{}]);
   await tx.query("update auth.users set raw_app_meta_data=$1 where id=$2",[args[3],args[0]]);
  });
  assert.equal(await f.size(),101);
  await assert.rejects(db.query(...f.login(rows[1],id(880170))),/متطابقة/);
  for(let n=2;n<25;n++)await db.query(...f.login(rows[n],id(880000+n)));
  assert.equal(await f.one('select ended_at is not null and linked=25 from naturecare_private.marketer_transfer_batches where id=$1',[batch]),true);
  const last=await f.issue(26,1);
  const [final]=await f.claim(last.ticket);
  await db.query(...f.login(final,id(880025)));
  assert.equal(await f.size(),125);
  assert.equal(await f.one(`select count(*)::int from naturecare_private.marketer_transfer_rows r
    join naturecare_private.staff_accounts s on s.user_id=r.user_id and s.role='marketer' and s.phone=r.phone
    join public.marketer_memberships m on m.auth_user_id=s.user_id and m.id=r.member_id and m.team_id=r.team_id and m.status='approved'
    join public.marketers u on u.id=m.marketer_id and u.active and u.phone=r.phone
    join naturecare_private.membership_periods h on h.member_id=m.id and h.ended_at is null`),26);
  assert.equal(await f.one("select count(*)::int from marketer_memberships where status='pending'"),0);
  assert.equal(await f.one('select team_capacity=100 and team_capacity_warn=95 from commerce_settings'),true);
  await assert.rejects(db.query(...f.plain),/الفريق مكتمل/);
  await db.query("update marketer_memberships set team_id=$1 where auth_user_id=$2",[f.other,id(880025)]);
  await assert.rejects(db.query("update marketer_memberships set team_id=$1 where auth_user_id=$2",[f.team,id(880025)]),/الفريق مكتمل/);
  await db.query("update marketer_memberships set status='suspended' where team_id=$1 and auth_user_id is not null",[f.team]);
  assert.equal(await f.size(),99);
  await db.query(...f.plain);
  await assert.rejects(db.query("update marketer_memberships set status='approved' where auth_user_id=$1",[id(880001)]),/الفريق مكتمل/);
  const shut=await f.issue(27,1),[unused]=await f.claim(shut.ticket);
  await db.query("update naturecare_private.marketer_transfer_batches set ended_at=now() where id=$1",[shut.batch]);
  await assert.rejects(db.query(...f.login(unused,id(880050))),/دفعة غير معتمدة/);
  assert.equal(await f.one('select count(*)::int from auth.users where id=$1',[id(880050)]),0);
 }finally{await db.close();}
});
