// The marketer web reports its installation too, so the console's device panel tells a web marketer apart from a phone
// that stopped reporting (supabase/migrations/20261207130000_marketer_web_installations.sql).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

test('web and Android installations are reported with their platform and build, and the console sees both', async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'mw-admin@test',sup:'mw-sup@test'};const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 try{
  await bootstrap(db);for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}')`);
  await as('admin');
  const province=await one('select commerce_save($1,$2,$3::jsonb)',['province',null,JSON.stringify({name:'Damascus'})]);
  await one('select commerce_save($1,$2,$3::jsonb)',['limits',null,JSON.stringify({min:5,max:15})]);
  const team=await one('select commerce_save($1,$2,$3::jsonb)',['team',null,JSON.stringify({name:'Web Team',join_code:'WEB2026',supervisor_email:emails.sup,default_margin:10})]);
  const request=id(40),uid=id(41);
  const prepared=await one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[request,'marketer','Lina','0999000111',province,team,null,[],null,null,null,null,null,null]);
  await db.exec('reset role');
  await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[uid,prepared.email,{nc_staff_request:request,sales_role:'marketer'}]);
  await seedSession(db,uid);managed.lina={email:prepared.email,uid};
  const member=await one('select id from marketer_memberships where auth_user_id=$1',[uid]);
  await as('sup');await one('select commerce_decide_member($1,true)',[member]);

  await as('lina');
  const commit='a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
  await one('select marketer_report_installation($1,$2,$3,$4,$5)',[id(50),'1.4.2',10402,'web',commit]);
  await one('select marketer_report_installation($1,$2,$3)',[id(51),'1.4.1',10401]);
  // A forged platform or commit is ignored, as a wrong build already is.
  await one('select marketer_report_installation($1,$2,$3,$4,$5)',[id(52),'1.4.2',10402,'ios',null]);
  await one('select marketer_report_installation($1,$2,$3,$4,$5)',[id(53),'1.4.2',10402,'web','not-a-commit; drop']);

  await as('admin');
  const devices=(await one('select admin_marketer_programme()')).devices.filter(d=>d.id===member);
  const web=devices.find(d=>d.installation===id(50)),android=devices.find(d=>d.installation===id(51));
  assert.equal(devices.length,2);
  assert.equal(web.platform,'web');assert.equal(web.source_commit,commit);assert.equal(web.version,'1.4.2');
  assert.equal(android.platform,'android');assert.equal(android.source_commit,null);
 }finally{await db.close();}
});
