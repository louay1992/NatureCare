const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId,seedSession}=require('./database-fixture.cjs');

test('managed staff identities, coverage, team selection and pricing',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'), db=new PGlite();
 const one=async(sql,args)=>Object.values((await db.query(sql,args)).rows[0])[0];
 const admin=userId('admin@test');
 const owner=userId('owner@test');
 const as=async(uid,email='staff@test')=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email,uid)]);};
 const prepare=(i,role,opts={})=>one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,p_referral_code=>$15)',
  [id(i),role,'Staff '+i,'0900000'+String(i).padStart(3,'0'),opts.province||null,opts.team||null,opts.warehouse||null,opts.areas||[],opts.margin??null,opts.name||null,opts.code||null,opts.previous||null,opts.manager||null,opts.deputy||null,opts.referral||null]);
 const activate=async(i,role,email)=>{
   await db.exec("reset role; select set_config('request.jwt.claims','{}',false)");
   await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[id(i+100),email,{nc_staff_request:id(i),sales_role:role}]);
   await seedSession(db,id(i+100));
 };
 const create=async(i,role,opts)=>{await as(admin);const {email}=await prepare(i,role,opts);await activate(i,role,email);};
 try{
  await bootstrap(db);await seedAccount(db,'admin@test');
  await db.query("insert into admins(email,auth_user_id) values('admin@test',$1)",[admin]);
  await db.exec(`insert into delivery_provinces(id,name) values('${id(1)}','Province'),('${id(2)}','Other');
   insert into warehouses(id,name) values('${id(3)}','Warehouse');
   insert into delivery_areas(id,name,province_id,delivery_fee) values('${id(4)}','Area','${id(1)}',0),('${id(5)}','Other area','${id(2)}',3);
   insert into commerce_settings(supervisor_min,supervisor_max) values(1,12)`);
  await create(10,'manager');await create(11,'deputy');
  await as(admin);
  await one('select admin_leader_assignment_save($1,$2)',[id(710),{manager_auth_id:id(110),deputy_auth_id:id(111),holder:'deputy',code:'DEPT1234'}]);
  await assert.rejects(prepare(12,'supervisor',{province:id(1),margin:5,name:'Team',code:'TEAM123',manager:id(110)}),/إحالة/);
  await assert.rejects(prepare(12,'supervisor',{province:id(1),margin:5,name:'Team',code:'TEAM123',referral:'DEPT1234',manager:id(111)}),/لا يطابق/);
  await create(12,'supervisor',{province:id(1),margin:5,name:'Team',code:'TEAM123',referral:'dept١٢٣٤'});
  assert.equal(await one('select leader_shares_swapped and leader_assignment_id=$1 and deputy_id=$2 from sales_teams',[id(710),id(111)]),true);
  const team=await one("select id from sales_teams where join_code='TEAM123'");
  assert.equal(await one('select primary_team_id from naturecare_private.supervisor_profiles where user_id=$1',[id(112)]),team);
  await as(admin);
  const replacement=await prepare(21,'supervisor',{province:id(1),team,margin:5,previous:'0900000012@sales.naturecare.local'});
  assert.equal(replacement.created,false,'an existing team needs no new referral');
  await as(id(112));assert.equal((await one('select staff_my_profile()')).teams[0].margin,5);
  await one('select staff_set_default_margin($1,8)',[team]);
  await assert.rejects(one('select staff_set_default_margin($1,15)',[team]));
  await create(13,'marketer',{province:id(1)});
  await as(id(113));assert.equal((await one('select staff_my_profile()')).team,null);
  await assert.rejects(prepare(14,'captain',{}));await assert.rejects(one('select staff_directory()'));
  await as(admin);await one('select staff_assign_marketer($1,$2)',[id(113),team]);
  await as(id(113));assert.equal((await one('select staff_my_profile()')).membership,'pending');
  await create(14,'marketer',{province:id(2),team});await as(admin);
  await assert.rejects(prepare(15,'captain',{province:id(1),warehouse:id(3),areas:[id(5)]}),/مناطق/);
  const opts={province:id(1),warehouse:id(3),areas:[id(4)]};
  const stale=await prepare(16,'captain',opts);
  await create(15,'captain',opts);
  await assert.rejects(activate(16,'captain',stale.email),/المناطق/);
  assert.equal(await one('select count(*)::int from auth.users where id=$1',[id(116)]),0);
  const firstCaptain=await one('select id from captains where auth_user_id=$1',[id(115)]);
  await as(admin);
  const moved=await one('select staff_prepare($1,$2,$3,$4,$5,null,$6,$7,null,null,null,null,null,null,$8)',[id(17),'captain','Next','0900000017',id(1),id(3),[id(4)],{[id(4)]:firstCaptain}]);
  await activate(17,'captain',moved.email);
  assert.equal(await one('select c.auth_user_id from delivery_areas a join captains c on c.id=a.captain_id where a.id=$1',[id(4)]),id(117));
  await as(id(115));assert.ok(await one('select my_captain_id()'));
  await as(admin);assert.deepEqual(await prepare(15,'captain',opts),{created:true});
  const dir=await one('select team_directory()');
  assert.equal(dir.accounts.find(a=>a.id===id(111)).role,'deputy');
  assert.equal(dir.teams[0].manager_id,id(110));
  assert.equal(dir.teams[0].default_margin,8);

  await db.exec('reset role');
  await seedAccount(db,'owner@test');
  await db.query('insert into subscription_owners(user_id) values($1)',[owner]);
  const order=id(201);
  await db.query("insert into orders(id,customer_name,customer_phone,captain_id,status) values($1,'Customer','555123',$2,'assigned')",[order,firstCaptain]);
  await as(owner,'owner@test');
  const newAccount=await prepare(19,'deputy');
  await activate(19,'deputy',newAccount.email);
  assert.equal(await one('select created_by from naturecare_private.staff_accounts where user_id=$1',[id(119)]),owner);
  await as(owner,'owner@test');
  assert.deepEqual(await prepare(19,'deputy'),{created:true});
  await one('select set_order_note($1,$2)',[order,'Owner update']);
  await one("select set_order_status($1,'in_delivery')",[order]);
  await db.exec('reset role');
  assert.deepEqual((await db.query('select audience,kind from notifications where order_id=$1 order by kind',[order])).rows,[
   {audience:'captain',kind:'admin_note'},
   {audience:'captain',kind:'status'},
  ]);
  await as(owner,'owner@test');
  const delayed=await prepare(20,'deputy');
  await db.exec('reset role; update owner_private.runtime_state set maintenance=true where id');
  await assert.rejects(activate(20,'deputy',delayed.email),/مطابقة/);
  await db.exec('update owner_private.runtime_state set maintenance=false where id');
  await db.query('update subscription_owners set active=false where user_id=$1',[owner]);
  await assert.rejects(activate(20,'deputy',delayed.email),/مطابقة/);
  assert.equal(await one('select count(*)::int from auth.users where id=$1',[id(120)]),0);
 }finally{await db.close();}
});
test('Syrian phones and per-role editor fields',async()=>{
 const {localPhone,staffRoleFields,areaFields}=await import('../staff-fields.js');
 for(const n of ['٠٩٣٤٥٦٧٨٩٠','+963 934567890','۰۰۹۶۳۹۳۴۵۶۷۸۹۰','934567890'])assert.equal(localPhone(n),'0934567890');
 const d={teams:[],warehouses:[],provinces:[],areas:[],leaders:[]};
 assert.match(staffRoleFields('supervisor',d),/name="margin"/);
 assert.ok(!staffRoleFields('marketer',d).includes('name="team_id" required'));
 assert.match(areaFields('p',{...d,areas:[{id:'a',name:'A',active:true,province_id:'p'}]}),/data-select-areas/);
});
