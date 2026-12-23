// A small Express world for focused tests (the setup of express.test.cjs, without its journey): an admin, a supervisor,
// a captain who covers Mazza and is on shift, and one marketer (Mira) of the supervisor's team, on the real migration
// chain. Express time of day is pinned to noon so a run near midnight behaves the same. Each test gets its own database.
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

async function express(t){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 t.after(()=>db.close());
 const emails={admin:'xf-admin@test',sup:'xf-sup@test',cap1:'xf-cap1@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 await bootstrap(db);
 for(const e of Object.values(emails)) await seedAccount(db,e);
 await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
  insert into products(id,name,price,cost) values('${id(1)}','Rose',100,40);
  insert into warehouses(id,name) values('${id(3)}','W1');
  insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
   ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0);
  insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',100);
  insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values
   ('${userId(emails.sup)}','${id(81)}','${userId(emails.admin)}','supervisor','Salma','0911000081');`);
 await as('admin');
 const province=await save('province',null,{name:'Damascus'});
 const category=await save('category',null,{name:'Care'});
 await save('limits',null,{min:5,max:15});
 const area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});
 await one('select save_captain_areas($1,$2,$3)',[id(2),[area],[]]);
 const team=await save('team',null,{name:'Team A',join_code:'TEAMA2026',supervisor_email:emails.sup,default_margin:10});
 await save('product',id(1),{category_id:category,profit_cap:20,published:true,description:'x',
  media:[{kind:'image',url:'https://images.example/rose.png',role:'card'}]});
 const prepared=await one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',
  [id(20),'marketer','Mira','0900000201',province,team,null,[],null,null,null,null,null,null]);
 await db.exec('reset role');
 await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',
  [id(120),prepared.email,{nc_staff_request:id(20),sales_role:'marketer'}]);
 await seedSession(db,id(120));
 managed.Mira={email:prepared.email,uid:id(120)};
 const member=await one('select id from marketer_memberships where auth_user_id=$1',[id(120)]);
 await as('sup');
 await one('select commerce_decide_member($1,true)',[member]);
 await raw("create or replace function naturecare_private.express_local_time() returns timestamp language sql stable as $$ select timestamp '2026-12-16 12:00' $$");
 await raw('update commerce_settings set availability_gate=true');
 await as('admin');
 await one('select express_admin($1,$2)',['save',{area,enabled:true,starts:0,closes:1440,duration:3,travel:1,reply:1,depart:2,customer_wait:1,backups:[]}]);
 await as('cap1');
 await one('select express_captain($1,$2)',['shift',{areas:[area],minutes:60}]);
 await as('Mira');
 const policy=(await one('select express_areas()'))[area];
 const items=[{product_id:id(1),qty:2,profit:10}];
 /** A marketer's Express order (payer regular, profit or customer), to the customer 0933 + n. */
 const create=async(n,payer='regular',extra=0,options={})=>{
  await as('Mira');
  const q=await one('select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',[province,area,JSON.stringify(items),JSON.stringify(options)]);
  return one('select express_submit($1,$2,$3,$4,$5,$6,$7,false,$8)',[id(n),q.revision,province,area,
   {name:'Adel',phone:'0933'+String(n).padStart(6,'0'),address:'Mazza street 1',note:''},items,
   {payer,extra,method:'seller',updated:policy.updated,total:q.total+(payer==='customer'?extra:0)},options]);
 };
 const contract=async oid=>(await raw('select * from naturecare_private.express_contract where id=$1',[oid]))[0];
 const order=async oid=>(await raw('select * from orders where id=$1',[oid]))[0];
 /** The customer's page, as anyone holding the link. */
 const track=async(token,action='read',revision=1,review=null)=>{
  await db.exec('reset role;set role anon');
  try{return await one('select express_track($1,$2,$3,$4,$5)',[token,action,revision,null,review]);}finally{await db.exec('reset role');}
 };
 const deliver=async(oid,role='cap1')=>{
  await as(role);await one('select set_order_status($1,$2,null)',[oid,'in_delivery']);
  await as(role);await one('select captain_deliver_order($1,(select content_revision from orders where id=$1),null)',[oid]);
 };
 return {db,as,one,raw,id,area,province,team,create,contract,order,track,deliver};
}
module.exports={express};
