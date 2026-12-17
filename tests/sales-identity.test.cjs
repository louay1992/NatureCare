const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId,seedSession}=require('./database-fixture.cjs');

test('private transfer preserves one login, fixed referrals and separate team positions',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'), db=new PGlite();
 const one=async(q,a=[])=>Object.values((await db.query(q,a)).rows[0]||{})[0];
 const owner=userId('owner@test'),admin=userId('admin@test');
 const as=async(uid,email='staff@test')=>{
  await db.exec('reset role;set role authenticated');
  await one("select set_config('request.jwt.claims',$1,false)",[claims(email,uid)]);
 };
 const token='e'.repeat(64);
 const provision=async(i,parent,sales)=>{
  await db.exec("reset role;select set_config('request.jwt.claims','{}',false)");
  const phone='093000000'+i,name='Test '+i;
  await db.query(`insert into naturecare_private.transfer_people(supervisor_key,sales_key,parent_key,name,phone,margin,actor,request_id,token,deadline)
     values($1,$2,$3,$4,$5,5,$6,$7,$8,now()+interval '1 minute')`,[i,sales,parent,name,phone,owner,id(i+30),token]);
  await db.exec('set role service_role');
  const [row]=await one('select claim_staff_transfer($1)',[token]);
  assert.deepEqual(await one('select claim_staff_transfer($1)',[token]),[]);
  await db.exec('reset role');
  const insert=(identity,value)=>db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data) values($1,$2,now(),$3,$4)',
    [identity,phone+'@sales.naturecare.local',{nc_transfer:row.request,sales_role:row.role},{name:value}]);
  await assert.rejects(insert(id(i),'Wrong'),/الهوية/);
  if(i===1)await insert(id(i),name);
  else await db.transaction(async tx=>{
   await tx.query("insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),'{}')",[id(i),phone+'@sales.naturecare.local']);
   await tx.query("update auth.users set raw_app_meta_data=$2 where id=$1",[id(i),{nc_transfer:row.request,sales_role:row.role}]);
   await tx.query("update auth.users set raw_user_meta_data=$2,raw_app_meta_data=raw_app_meta_data where id=$1",[id(i),{name}]);
  });
  await assert.rejects(insert(id(i+50),name),/دفعة/);
  await seedSession(db,id(i));
 };
 try{
  await bootstrap(db);
  for(const email of ['owner@test','admin@test'])await seedAccount(db,email);
  await db.query('insert into subscription_owners(user_id) values($1)',[owner]);
  await db.query("insert into admins(email,auth_user_id) values('admin@test',$1)",[admin]);
  await db.exec('insert into commerce_settings(supervisor_min,supervisor_max) values(0,10)');
  await as(admin,'admin@test');
  await assert.rejects(one('select claim_staff_transfer($1)',[token]),/permission denied/);
  await assert.rejects(one('select * from naturecare_private.transfer_people'),/permission denied/);
  await assert.rejects(one("select sales_fix_referral($1,'HELP1234')",[id(1)]),/مالك/);
  await provision(1,null,101);
  await provision(2,101,102);
  await provision(3,null,null);
  await db.exec(`insert into naturecare_private.transfer_teams(source_id,name,original_code,sales_key,general_key,supervisor_key)
    values(1,'First','abc123',102,101,3),(2,'Other','def456',101,null,2),(3,'Conflict','xyz123',102,null,3),
      (4,'Personal','own',null,null,1),(5,'Missing','bad123',null,null,3),(6,'Twice','dup123',101,null,1)`);
  const finish=i=>one('select naturecare_private.finish_team_transfer($1)',[i]);
  for(const key of [3,5,6])await assert.rejects(finish(key),/التعيين/);
  const first=await finish(1),other=await finish(2);
  assert.equal(await finish(1),first);
  assert.equal(await one('select count(*)::int from sales_teams'),2);
  assert.ok(await one("select supervisor_auth_id=$1 and manager_id=$2 and deputy_id=$3 and not leader_shares_swapped and default_margin=5 from sales_teams where join_code='ABC123'",[id(3),id(2),id(1)]));
  await as(owner,'owner@test');
  const titles=await one('select sales_titles()');
  assert.equal(titles.length,2);
  const {salesTeamPosition}=await import('../console-users.js');
  const general=titles.find(t=>t.id===id(1)),line=titles.find(t=>t.id===id(2));
  assert.equal(salesTeamPosition(general,first),'مديرة عامة لمديرة الفريق');
  assert.equal(salesTeamPosition(general,other),'إدارة مبيعات مباشرة');
  assert.equal(salesTeamPosition(line,other),'مشرفة الفريق');
  assert.equal(salesTeamPosition(line,first),'إدارة مبيعات مباشرة');
  assert.equal((await one("select admin_user_details('manager',$1)",[id(1)])).teams.length,2);
  assert.equal((await one("select admin_user_details('manager',$1)",[id(2)])).teams.length,2);
  await db.exec('reset role');
  await assert.rejects(finish(4),/كود الفريق/);
  await db.exec("update naturecare_private.transfer_teams set replacement_code='623491' where source_id=4");
  const personal=await finish(4);
  assert.equal(await one('select join_code from sales_teams where id=$1',[personal]),'623491');
  assert.ok(await one('select supervisor_auth_id=$1 and default_margin=5 and manager_id is null and deputy_id is null and leader_assignment_id is null from sales_teams where id=$2',[id(1),personal]));
  await as(owner,'owner@test');
  await assert.rejects(one('select save_sales_team($1,$2)',[personal,{name:'Personal',join_code:'623491',supervisor_id:id(1),manager_id:id(1)}]),/حصة مبيعات/);
  await one("select sales_fix_referral($1,'sale١٢٣٤')",[id(2)]);
  await assert.rejects(one("select sales_fix_referral($1,'NEWX2345')",[id(2)]),/تثبيت/);
  await assert.rejects(one("select sales_prepare_title($1,'0930000004',$2)",[id(14),id(2)]),/عامة/);
  const ref=await one("select staff_referral_preview('SALE1234')");
  assert.equal(ref.manager_auth_id,id(2));assert.equal(ref.deputy_auth_id,id(1));
  await assert.rejects(one("select admin_leader_assignment_save($1,$2)",[ref.assignment_id,{manager_auth_id:id(2),deputy_auth_id:id(1),holder:'manager',code:'NEWX2345'}]),/ثابت/);
  await as(id(2));
  const profile=await one('select staff_my_profile()');
  assert.equal(profile.role,'supervisor');assert.equal(profile.sales_title,'team');
  assert.equal((await one('select marketer_account()')).id,id(2));
  assert.equal((await one('select supervisor_session()')).teams[0].id,other);
  await assert.rejects(one('select sales_promote_supervisor($1,$2)',[first,id(3)]),/العامة/);
  await as(id(1));
  await one('select sales_promote_supervisor($1,$2)',[first,id(3)]);
  await db.exec('reset role');
  assert.equal(await one('select count(*)::int from naturecare_private.staff_accounts'),3);
  assert.equal(await one('select general_id from naturecare_private.sales_profiles where user_id=$1',[id(3)]),id(1));
 }finally{await db.close();}
});

test('owner chooses an independent title or one active general, and fixes the code once',async()=>{
 const {staffRoleFields}=await import('../staff-fields.js');
 const {editForm,syncSalesParent}=await import('../console-forms.js');
 const label={},parent={value:'',dataset:{},options:[{}],closest:()=>({querySelector:()=>label})},manager={value:'live:b'};
 const form={elements:{manager_id:manager,deputy_id:parent,supervisor_id:{value:'live:z'}},querySelector:()=>null};
 const profiles=[{id:'a',general:null},{id:'b',general:'a'}];
 syncSalesParent(form,profiles);assert.equal(parent.value,'live:a');assert.equal(parent.disabled,true);
 assert.equal(label.textContent,'مديرة المبيعات العامة المرتبطة');
 manager.value='live:a';syncSalesParent(form,profiles);assert.equal(parent.value,'');assert.equal(parent.disabled,true);
 manager.value='practice:b';syncSalesParent(form,profiles);assert.equal(parent.value,'');assert.equal(parent.disabled,false);
 assert.equal(label.textContent,'نائبة مديرة المبيعات (اختياري)');
 assert.equal(parent.options[0].textContent,'بدون نائبة');
 const fields=staffRoleFields('manager',{ownerSales:true,salesTitles:[
  {id:'a',name:'General <A>',enabled:true},{id:'b',name:'Subordinate',general:'a',enabled:true},
  {id:'c',name:'Inactive',enabled:false}
 ]});
 assert.match(fields,/مديرة مبيعات عامة/);assert.match(fields,/General &lt;A&gt;/);
 assert.doesNotMatch(fields,/Subordinate|Inactive/);
 const fixed=editForm('sales-code',id(1),{});
 assert.match(JSON.stringify(fixed),/تثبيت رمز الإحالة/);
});
