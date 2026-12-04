// Shared synthetic world for the investment tests. Nothing here is real: accounts, money, stock and orders are made up.
//   Team A: supervisor supA, marketers m1 and m2, manager above it.   Team B: supervisor supB, marketer m3.
//   Two captains with one area each, a main warehouse and a second one, three stocked products.
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');
const ROLES=['admin','admin2','m1','m2','m3','supA','supB','manager','captain','captain2','stranger'];
const STAFF={m1:'marketer',m2:'marketer',m3:'marketer',supA:'supervisor',supB:'supervisor',manager:'manager'};
const P={one:id(1),two:id(4),three:id(5)},WAREHOUSE={main:id(3),second:id(6)},CAPTAIN={one:id(2),two:id(7)};
async function investWorld(db,{balance=1000000,stock=100}={}){
 const emails=Object.fromEntries(ROLES.map(r=>[r,`invest-${r}@test`]));
 const uid=r=>userId(emails[r]);
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async()=>{await db.exec('reset role');};
 const as=async r=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[r])]);};
 const anon=async()=>{await db.exec('reset role;set role anon');};
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 await bootstrap(db);for(const e of Object.values(emails))await seedAccount(db,e);
 await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${uid('admin')}'),('${emails.admin2}','${uid('admin2')}');
  insert into products(id,name,price,cost) values('${P.one}','Rose',100,40),('${P.two}','Jasmine',100,40),('${P.three}','Lavender',100,40);
  insert into warehouses(id,name) values('${WAREHOUSE.main}','Main'),('${WAREHOUSE.second}','Second');
  insert into captains(id,name,email,warehouse_id,auth_user_id,delivery_fee) values
   ('${CAPTAIN.one}','Captain One','${emails.captain}','${WAREHOUSE.main}','${uid('captain')}',0),
   ('${CAPTAIN.two}','Captain Two','${emails.captain2}','${WAREHOUSE.second}','${uid('captain2')}',0);
  insert into stock(warehouse_id,product_id,qty) values('${WAREHOUSE.main}','${P.one}',${stock}),('${WAREHOUSE.main}','${P.two}',${stock}),
   ('${WAREHOUSE.main}','${P.three}',${stock}),('${WAREHOUSE.second}','${P.one}',${stock});`);
 for(const [n,[role,kind]] of Object.entries(STAFF).entries())
  await db.query('insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values($1,$2,$3,$4,$5,$6)',
   [uid(role),id(80+n),uid('admin'),kind,`Person ${role}`,'091100008'+n]);
 await as('admin');
 const province=await save('province',null,{name:'Damascus'}),category=await save('category',null,{name:'Care'});
 await save('limits',null,{min:5,max:15});
 const area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});
 const area2=await save('area',null,{name:'Kafarsouseh',province_id:province,delivery_fee:7});
 await one('select save_captain_areas($1,$2,$3)',[CAPTAIN.one,[area],[]]);
 await one('select save_captain_areas($1,$2,$3)',[CAPTAIN.two,[area2],[]]);
 const teamA=await save('team',null,{name:'Team A',join_code:'INVESTA26',supervisor_email:emails.supA,default_margin:10});
 const teamB=await save('team',null,{name:'Team B',join_code:'INVESTB26',supervisor_email:emails.supB,default_margin:10});
 for(const p of Object.values(P))await save('product',p,{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
 await one('select earnings_save_settings($1::jsonb)',[JSON.stringify({manager_rate:2,deputy_rate:1,enabled:true,personal_orders_enabled:true})]);
 await raw();
 await db.query('update sales_teams set manager_id=$1 where id=$2',[uid('manager'),teamA]);
 await db.query('update naturecare_private.staff_accounts set province_id=$1',[province]);
 for(const [role,team,sup] of [['m1',teamA,'supA'],['m2',teamA,'supA'],['m3',teamB,'supB']]){
  await as('admin');await one('select staff_assign_marketer($1,$2)',[uid(role),team]);
  await raw();const member=await one('select id from marketer_memberships where auth_user_id=$1',[uid(role)]);
  await as(sup);await one('select commerce_decide_member($1,true)',[member]);
 }
 for(const [n,role] of Object.keys(STAFF).entries()){
  await as('admin');await one("select earnings_admin_adjust($1,$2,'reward',$3,'رصيد قبول اصطناعي')",[id(200+n),uid(role),balance]);
 }
 const financial=async r=>{await raw();return Number(await one('select naturecare_private.ledger_balance($1)',[uid(r)]));};
 const wallet=async r=>{await raw();return Number(await one('select naturecare_private.invest_balance($1)',[uid(r)]));};
 const custody=async(c='one')=>{await raw();return Number(await one('select naturecare_private.custody_balance($1)',[CAPTAIN[c]]));};
 const settings=async patch=>{
  await as('admin');const now=await one('select invest_admin_settings(null)');
  return one('select invest_admin_settings($1::jsonb)',[JSON.stringify({...patch,revision:now.revision})]);
 };
 return {db,emails,uid,one,raw,as,anon,save,province,area,area2,teamA,teamB,financial,wallet,custody,settings,P,WAREHOUSE,CAPTAIN};
}
module.exports={investWorld,P,WAREHOUSE,CAPTAIN};
