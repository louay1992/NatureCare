// Club preferences saved together (owner, 2 December 2026): marketer_club_preferences_save applies every changed
// preference of the «تفضيلات نادي NatureCare» sheet in one transaction, for her own membership only. A single invalid
// field rejects the whole call in Arabic and changes nothing; the same call twice leaves the same state. The older
// single-field marketer_club_preference keeps working.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

test('Club preferences saved in one call',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'cps-admin@test',sup:'cps-sup@test',cap1:'cps-cap1@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const anon=async()=>{await db.exec("reset role;set role anon");await db.query("select set_config('request.jwt.claims','{\"role\":\"anon\"}',false)");};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const saveAll=async(role,prefs)=>{await as(role);return one('select marketer_club_preferences_save($1::jsonb)',[JSON.stringify(prefs)]);};
 const stored=async member=>(await raw('select garden,expiry_reminders,account_target,remind_days,target_reward from naturecare_private.marketer_club_preferences where member_id=$1',[member]))[0];
 let province,team;
 const marketer=async(role,request,uid,name,phone)=>{
  await as('admin');
  const prepared=await one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[request,'marketer',name,phone,province,team,null,[],null,null,null,null,null,null]);
  await db.exec('reset role');
  await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[uid,prepared.email,{nc_staff_request:request,sales_role:'marketer'}]);
  await seedSession(db,uid);managed[role]={email:prepared.email,uid};
  const member=await one('select id from marketer_memberships where auth_user_id=$1',[uid]);
  await as('sup');await one('select commerce_decide_member($1,true)',[member]);
  return member;
 };
 try{
  await bootstrap(db);for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into warehouses(id,name) values('${id(3)}','W1');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee,active) values
    ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0,true);`);
  await as('admin');
  province=await save('province',null,{name:'Damascus'});await save('limits',null,{min:5,max:15});
  team=await save('team',null,{name:'Team Alpha',join_code:'CPS2026',supervisor_email:emails.sup,default_margin:10});
  const mira=await marketer('Mira',id(20),id(120),'Mira Saleh','0900000401');
  const rana=await marketer('Rana',id(21),id(121),'Rana Haddad','0900000402');

  await t.test('every field in one call, returned as the programme, for her own membership only',async()=>{
   const p=await saveAll('Mira',{garden:'hide',expiry_reminders:false,account_target:true,remind_days:14});
   assert.deepEqual([p.preferences.garden,p.preferences.expiry_reminders,p.preferences.account_target,p.preferences.remind_days],['hide',false,true,14]);
   assert.equal(p.club_schema,1,'the answer is the whole programme, as the single-field function returns');
   assert.deepEqual(await stored(mira),{garden:'hide',expiry_reminders:false,account_target:true,remind_days:14,target_reward:null});
   assert.equal(await stored(rana),undefined,'another marketer is untouched');
  });

  await t.test('only the fields sent change; the same call twice leaves the same state',async()=>{
   await saveAll('Mira',{garden:'show'});
   assert.deepEqual(await stored(mira),{garden:'show',expiry_reminders:false,account_target:true,remind_days:14,target_reward:null});
   const again=await saveAll('Mira',{garden:'show'});
   assert.equal(again.preferences.garden,'show');
   assert.deepEqual(await stored(mira),{garden:'show',expiry_reminders:false,account_target:true,remind_days:14,target_reward:null});
   const first=await saveAll('Rana',{remind_days:3});
   assert.deepEqual([first.preferences.garden,first.preferences.remind_days,first.preferences.expiry_reminders],['compact',3,true],'server defaults for the rest');
  });

  await t.test('one invalid field rejects the whole call in Arabic and nothing is applied',async()=>{
   const before=await stored(mira);
   await assert.rejects(saveAll('Mira',{garden:'hide',remind_days:5}),/موعد التنبيه/);
   await assert.rejects(saveAll('Mira',{account_target:true,garden:'tiny'}),/طريقة عرض الحديقة/);
   await assert.rejects(saveAll('Mira',{expiry_reminders:'yes'}),/تنبيه انتهاء النقاط/);
   await assert.rejects(saveAll('Mira',{account_target:1}),/هدفي في حسابي/);
   await assert.rejects(saveAll('Mira',{garden:'hide',target_reward:id(9)}),/تفضيل غير معروف/);
   await assert.rejects(saveAll('Mira',{}),/لا تغييرات/);
   await assert.rejects(saveAll('Mira',null),/لا تغييرات/);
   await assert.rejects(saveAll('Mira',['hide']),/لا تغييرات/);
   assert.deepEqual(await stored(mira),before,'a rejected call changes nothing');
  });

  await t.test('the single-field function still works alongside',async()=>{
   await as('Mira');
   const p=await one("select marketer_club_preference('garden',null,'compact')");
   assert.equal(p.preferences.garden,'compact');
   assert.equal((await stored(mira)).remind_days,14);
  });

  await t.test('only an active marketer may call it; definer, fixed search path, no anonymous access',async()=>{
   await assert.rejects(saveAll('cap1',{garden:'hide'}),/عضوية/);
   await anon();
   await assert.rejects(one('select marketer_club_preferences_save($1::jsonb)',[JSON.stringify({garden:'hide'})]),/permission denied/);
   const [fn]=await raw("select prosecdef,proconfig from pg_proc where proname='marketer_club_preferences_save'");
   assert.equal(fn.prosecdef,true);
   assert.ok(fn.proconfig.some(c=>/^search_path=(""|)$/.test(c)),'search_path is empty');
  });
 }finally{await db.close();}
});
