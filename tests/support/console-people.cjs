// The people of the console tests on the real migration chain: a full administrator, one account for each section grant,
// two captains, a marketer in a team with her leaders. Accounts call functions as the API does (the role of a signed-in
// account, the path of the RPC), so a section account may do here exactly what it may do in the console.
const {randomUUID}=require('node:crypto');
const {bootstrap,id,claims,seedAccount,userId}=require('../database-fixture.cjs');

const email=who=>`cp-${who}@test`;
const uid=who=>userId(email(who));
const GRANTS={full:null,ordersRead:['console:orders:read'],ordersWrite:['console:orders:write'],followupsRead:['console:followups:read'],
 followupsWrite:['console:followups:write'],both:['console:followups:write','console:orders:read'],catalogue:['console:catalogue:write']};
const OTHERS=['captain','captain2','marketer','supervisor','manager'];
// Hours from the start of the file, so that the same appointment is the same second whenever it is asked.
const start=Math.floor(Date.now()/1000)*1000,at=hours=>new Date(start+hours*36e5).toISOString();
const same=(a,b)=>new Date(a).getTime()===new Date(b).getTime();

// On its own PGlite, or on the empty database a suite of real transactions gives as options.db.
async function consolePeople({db,...options}={}){
 db??=new (await import('@electric-sql/pglite')).PGlite();
 const raw=async(sql,args)=>{await db.exec('reset role');return (await db.query(sql,args)).rows;};
 try{
  await bootstrap(db,options);
  for(const who of [...Object.keys(GRANTS),...OTHERS])await seedAccount(db,email(who),uid(who));
  for(const [who,grants] of Object.entries(GRANTS))await db.query('insert into admins(email,auth_user_id,name,perms) values($1,$2,$3,$4)',[email(who),uid(who),who,grants]);
  await db.exec(`set session_replication_role=replica;
   insert into delivery_provinces(id,name) values('${id(51)}','دمشق');
   insert into delivery_areas(id,province_id,name,delivery_fee) values('${id(61)}','${id(51)}','المزة',5);
   insert into warehouses(id,name) values('${id(11)}','W1');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id) values
    ('${id(21)}','سامي','0944000001','${email('captain')}','${id(11)}','${uid('captain')}'),
    ('${id(22)}','نور','0944000002','${email('captain2')}','${id(11)}','${uid('captain2')}');
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values
    ('${uid('supervisor')}','${id(801)}','${id(802)}','supervisor','آلاء','0955000001'),
    ('${uid('manager')}','${id(803)}','${id(802)}','manager','رشا','0955000002');
   insert into sales_teams(id,name,join_code,supervisor_auth_id,manager_id,default_margin,team_no) overriding system value values
    ('${id(31)}','الوردة','ROSE2026','${uid('supervisor')}','${uid('manager')}',10,701);
   insert into marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status) values
    ('${id(41)}','${uid('marketer')}','${id(31)}','ربى','0966000001','${id(51)}','approved');
   set session_replication_role=origin;`);
 }catch(error){await db.close();throw error;}
 const call=async(who,fn,args={})=>{
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path',$2,false),set_config('request.method','POST',false)",
   [who?claims(email(who),uid(who)):'{}','/rpc/'+fn]);
  await db.exec(who?'set role authenticated':'set role anon');
  const names=Object.keys(args).map((name,i)=>name+'=>$'+(i+1)).join(',');
  try{return (await db.query('select '+fn+'('+names+') answer',Object.values(args))).rows[0].answer;}
  finally{await db.exec('reset role');}
 };
 // An order of the marketer with the captain, written as it is (no triggers). Order n has the id id(100+n).
 const order=async(n,values={})=>{
  const all={id:id(100+n),order_no:n,customer_name:'هبة قاسم',customer_phone:'0933000'+String(n).padStart(3,'0'),customer_address:'شارع '+n,status:'in_delivery',
   captain_id:id(21),membership_id:id(41),order_source:'marketer_app',province_id:id(51),area_id:id(61),items_total:100,delivery_fee:5,total:105,...values};
  const keys=Object.keys(all);
  await db.exec('set session_replication_role=replica');
  await db.query('insert into orders('+keys.join(',')+') overriding system value values('+keys.map((_,i)=>'$'+(i+1)).join(',')+')',Object.values(all));
  await db.exec('set session_replication_role=origin');
  return all.id;
 };
 // The captain postpones it, by his own function.
 const postpone=(orderId,hours=5,values={})=>call('captain','captain_postpone_order',{p_order:orderId,p_reason:'customer_request',p_note:null,p_shared_note:null,
  p_deliver_from:at(hours),p_deliver_to:at(hours+3),p_remind_at:at(hours-1),p_confirmed:false,p_request:randomUUID(),...values});
 return {db,raw,call,order,postpone};
}

module.exports={consolePeople,at,same,id,uid,email};
