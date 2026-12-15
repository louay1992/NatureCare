const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');
// Supabase Auth inserts a user with only its provider metadata, then writes app_metadata in a separate UPDATE
// inside the same transaction. The staff ticket therefore arrives by UPDATE, not INSERT.
test('a staff account activates when Auth adds the ticket by update, atomically, and only once',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const admin='activation-admin@test',adminId=userId(admin);
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const asAdmin=async()=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(admin,adminId)]);};
 const prepare=(i,role,phone,extra={})=>one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,p_referral_code=>$15)',
  [id(i),role,'Staff '+i,phone,extra.province||null,extra.team||null,null,[],extra.margin??null,extra.teamName||null,extra.code||null,null,extra.manager||null,null,extra.referral||null]);
 // Auth's two steps in one transaction; a failing trigger rolls back the user too.
 const authCreate=async(uid,email,meta)=>db.transaction(async tx=>{
  await tx.query("insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),'{\"provider\":\"email\",\"providers\":[\"email\"]}')",[uid,email]);
  await tx.query('update auth.users set raw_app_meta_data=raw_app_meta_data||$2::jsonb where id=$1',[uid,JSON.stringify(meta)]);
 });
 try{
  await bootstrap(db);await seedAccount(db,admin);
  await db.exec(`insert into admins(email,auth_user_id) values('${admin}','${adminId}');
   insert into delivery_provinces(id,name) values('${id(1)}','Province');
   insert into commerce_settings(supervisor_min,supervisor_max) values(5,15)`);
  await asAdmin();
  // 1) The manager: the ticket is consumed and the account exists.
  const manager=await prepare(1,'manager','0911000001');
  await db.exec('reset role');
  await authCreate(id(101),manager.email,{nc_staff_request:id(1),sales_role:'manager'});
  assert.equal(await one("select role from naturecare_private.staff_accounts where user_id=$1",[id(101)]),'manager');
  assert.equal(Number(await one('select count(*) from naturecare_private.staff_requests where id=$1',[id(1)])),0,'the ticket is used');
  // 2) The supervisor creates the team in the same activation.
  await asAdmin();
  await one('select admin_leader_assignment_save($1,$2)',[id(710),{manager_auth_id:id(101),holder:'manager',code:'MAIN1234'}]);
  const stale=await prepare(7,'supervisor','0911000007',{province:id(1),margin:10,teamName:'Stale',code:'OLDTEAM7',referral:'MAIN1234'});
  await one('select admin_leader_assignment_save($1,$2)',[id(710),{manager_auth_id:id(101),holder:'manager',code:'MAIN5678'}]);
  await db.exec('reset role');
  await assert.rejects(authCreate(id(107),stale.email,{nc_staff_request:id(7),sales_role:'supervisor'}),/رمز الإحالة/);
  assert.equal(await one('select count(*)::int from auth.users where id=$1',[id(107)]),0);
  assert.equal(await one('select count(*)::int from sales_teams'),0);
  await asAdmin();
  const supervisor=await prepare(2,'supervisor','0911000002',{province:id(1),margin:10,teamName:'Team',code:'TEAM2026',referral:'MAIN5678'});
  await db.exec('reset role');
  await authCreate(id(102),supervisor.email,{nc_staff_request:id(2),sales_role:'supervisor'});
  const team=(await db.query("select name,join_code,manager_id,supervisor_auth_id,default_margin::numeric m from sales_teams")).rows[0];
  assert.deepEqual([team.name,team.join_code,team.manager_id,team.supervisor_auth_id,Number(team.m)],['Team','TEAM2026',id(101),id(102),10]);
  // 3) The marketer joins that team (pending until her supervisor approves).
  await asAdmin();
  const teamId=await one("select id from sales_teams");
  const marketer=await prepare(3,'marketer','0911000003',{province:id(1),team:teamId});
  await db.exec('reset role');
  await authCreate(id(103),marketer.email,{nc_staff_request:id(3),sales_role:'marketer'});
  assert.equal(await one("select status from marketer_memberships where auth_user_id=$1",[id(103)]),'pending');
  // 4) An unrelated later update of the same user does not run the activation again.
  await db.query("update auth.users set raw_app_meta_data=raw_app_meta_data||'{\"note\":\"x\"}'::jsonb where id=$1",[id(103)]);
  assert.equal(Number(await one('select count(*) from naturecare_private.staff_accounts')),3);
  assert.equal(Number(await one("select count(*) from marketer_memberships where auth_user_id=$1",[id(103)])),1);
  // 5) A ticket that does not match is refused and the user is not left behind.
  await asAdmin();
  const wrong=await prepare(4,'marketer','0911000004',{province:id(1),team:teamId});
  await db.exec('reset role');
  await assert.rejects(authCreate(id(104),wrong.email,{nc_staff_request:id(4),sales_role:'manager'}),/تعذر مطابقة طلب الحساب/);
  assert.equal(Number(await one('select count(*) from auth.users where id=$1',[id(104)])),0,'the refused account leaves no Auth user');
  // 6) Without a ticket in the metadata nothing is created.
  await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,'plain@example.test',now())",[id(105)]);
  await db.query("update auth.users set raw_app_meta_data='{\"provider\":\"email\"}' where id=$1",[id(105)]);
  assert.equal(Number(await one('select count(*) from naturecare_private.staff_accounts')),3);
 }finally{await db.close();}
});
