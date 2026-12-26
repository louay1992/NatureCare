/* A company with a published seller's store and signed-up customers, for the customer app tests
   (docs/customer-app-plan.ar.md, phase 3). Customers sign up as customer-auth does it: a verified code, a sign-up,
   Auth's insert, and a live session. */
const {company,id}=require('./goals-fixture.cjs');
const {userId}=require('./database-fixture.cjs');

// `existing`: a connection to an empty real PostgreSQL database, for the tests that need two transactions at once.
// `options` go to company() (beforeMigration, for the Realtime stub).
async function shop(t,existing,options){
 const c=await company('clink',existing,options);
 t.after(()=>c.db.close());
 await c.marketer('Sara',id(20),id(120),'Sara','0900000801',c.teams.A,'sup');
 const publish=async(name,display)=>{
  await c.call(name,'select marketer_save_profit($1,$2)',[id(1),5]);
  const draft=await c.call(name,'select showcase_open()');
  await c.call(name,'select showcase_save($1::jsonb,$2)',[JSON.stringify({...draft.draft,identity:{...draft.draft.identity,display_name:display}}),draft.draft_revision]);
  await c.call(name,'select showcase_publish($1)',[(await c.call(name,'select showcase_open()')).draft_revision]);
  return (await c.call(name,'select showcase_open()')).store.code;
 };
 const codes={sara:await publish('Sara','معرض سارة')};
 const customer=async(phone,name)=>{
  await c.db.exec("reset role;set role service_role;select set_config('request.jwt.claims','',false)");
  const started=(await c.db.query('select customer_otp_start($1,$2) r',[phone,'customer-link-client-01'])).rows[0].r;
  const ticket=(await c.db.query('select marketer_otp_verify($1,$2,null,null) r',[started.challenge,started.code])).rows[0].r.ticket;
  const opened=(await c.db.query('select customer_otp_session($1,$2) r',[ticket,name])).rows[0].r;
  const email=phone+'@customer.naturecare.local', uid=userId(email);
  await c.db.exec('reset role');
  await c.db.query("insert into auth.users(id,email,raw_app_meta_data) values($1,$2,jsonb_build_object('nc_customer_signup',$3::text))",[uid,email,opened.signup]);
  await c.db.query('insert into auth.sessions(id,user_id) values($1,$1)',[uid]);
  return email;
 };
 const call=async(email,sql,params)=>{
  await c.db.exec('reset role;set role authenticated');
  await c.db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:userId(email),email,role:'authenticated',session_id:userId(email)})]);
  return Object.values((await c.db.query(sql,params)).rows[0])[0];
 };
 return {c,codes,publish,customer,call};
}
module.exports={shop,id};
