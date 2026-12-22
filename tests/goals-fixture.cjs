/* A small company on the real migration chain for the «أهدافي» tests: one administration account, two teams with
   their supervisors, a sales manager and a deputy over the first team, marketers, two products with stock in one
   warehouse, and a captain who serves one area. Every helper goes through the same RPCs the apps call. */
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

// `existing` is a connection to an empty real PostgreSQL database, for the tests that need two transactions at once.
// `migrationFiles` builds the chain from those files in that order (default: every migration in filename order).
async function company(prefix,existing,{beforeMigration,migrationFiles,availability=false}={}){
 const db=existing||new (await import('@electric-sql/pglite')).PGlite();
 const emails={admin:prefix+'-admin@test',sup:prefix+'-sup@test',supB:prefix+'-supb@test',manager:prefix+'-manager@test',deputy:prefix+'-deputy@test',cap1:prefix+'-cap1@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const call=async(role,q,a)=>{await as(role);return one(q,a);};
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const count=async(q,a)=>Number((await raw(q,a))[0].n);
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const balance=async role=>Number((await raw('select naturecare_private.ledger_balance($1) n',[who(role).uid]))[0].n);
 const c={db,id,emails,who,as,one,call,raw,count,save,balance,assert,teams:{},members:{}};
 c.place=async(role,key,items,{note}={})=>{
  await as(role);const list=JSON.stringify(items);
  const q=await one('select commerce_quote_order($1,$2,$3::jsonb)',[c.province,c.area,list]);
  return one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,c.province,c.area,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1',note}),list]);
 };
 c.deliver=async o=>{await as('cap1');await one('select set_order_status($1,$2,null)',[o,'in_delivery']);await one('select deliver_order($1,null)',[o]);};
 // One unit earns the marketer 2 and her supervisor 10 (a 10% margin on the price of 100).
 c.sell=async(role,key,qty=1,product=id(1))=>{const o=await c.place(role,key,[{product_id:product,qty,profit:2}]);await c.deliver(o);return o;};
 c.giveBack=async(o,note='الزبون رفض المنتج')=>call('admin','select return_order($1,true,$2)',[o,note]);
 c.marketer=async(role,request,uid,name,phone,team,supervisor)=>{
  await as('admin');
  const prepared=await one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[request,'marketer',name,phone,c.province,team,null,[],null,null,null,null,null,null]);
  await db.exec('reset role');
  await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[uid,prepared.email,{nc_staff_request:request,sales_role:'marketer'}]);
  await seedSession(db,uid);managed[role]={email:prepared.email,uid};
  const member=await one('select id from marketer_memberships where auth_user_id=$1',[uid]);
  await as(supervisor);await one('select commerce_decide_member($1,true)',[member]);
  c.members[role]=member;return member;
 };
 await bootstrap(db,{beforeMigration,migrationFiles,availability});for(const e of Object.values(emails))await seedAccount(db,e);
 await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
  insert into products(id,name,price,cost,marketer_points) values('${id(1)}','Rose',100,40,5),('${id(4)}','Oil',50,20,10);
  insert into warehouses(id,name) values('${id(3)}','W1');
  insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee,active) values
   ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0,true);
  insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',2000),('${id(3)}','${id(4)}',60);
  insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values
   ('${userId(emails.sup)}','${id(81)}','${userId(emails.admin)}','supervisor','هدى المشرفة','0911000081'),
   ('${userId(emails.supB)}','${id(84)}','${userId(emails.admin)}','supervisor','سلمى المشرفة','0911000084'),
   ('${userId(emails.manager)}','${id(82)}','${userId(emails.admin)}','manager','مديرة','0911000082'),
   ('${userId(emails.deputy)}','${id(83)}','${userId(emails.admin)}','deputy','نائبة','0911000083');`);
 await as('admin');
 c.province=await save('province',null,{name:'Damascus'});
 const category=await save('category',null,{name:'Care'});await save('limits',null,{min:5,max:15});
 c.area=await save('area',null,{name:'Mazza',province_id:c.province,delivery_fee:7});
 await one('select save_captain_areas($1,$2,$3)',[id(2),[c.area],[]]);
 c.teams.A=await save('team',null,{name:'Team A',join_code:prefix.toUpperCase()+'A2026',supervisor_email:emails.sup,default_margin:10});
 c.teams.B=await save('team',null,{name:'Team B',join_code:prefix.toUpperCase()+'B2026',supervisor_email:emails.supB,default_margin:10});
 for(const p of [id(1),id(4)])await save('product',p,{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
 await db.exec(`reset role;update warehouses set province_id='${c.province}';
  update sales_teams set manager_id='${userId(emails.manager)}',deputy_id='${userId(emails.deputy)}' where id='${c.teams.A}'`);
 return c;
}
module.exports={company,id};
