const fs=require('node:fs'),path=require('node:path');
const {bootstrap,id,userId,seedAccount,claims}=require('./database-fixture.cjs');
const email={admin:'cash-admin@test',supervisor:'cash-supervisor@test',marketer:'cash-marketer@test',other:'cash-other@test',captain:'cash-captain@test',otherCaptain:'cash-second-captain@test'};
const as=async(db,role)=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email[role])]);};
const one=async(db,q,args)=>Object.values((await db.query(q,args)).rows[0])[0];
async function prepare(db){
 await bootstrap(db);
 await db.exec("set naturecare.withdrawal_lab='enabled'");
 await db.exec(fs.readFileSync(path.join(__dirname,'../proposals/cash-withdrawal-kernel.sql'),'utf8'));
 for(const em of Object.values(email))await seedAccount(db,em);
 await db.exec(`insert into admins(email,auth_user_id) values('${email.admin}','${userId(email.admin)}');
 insert into products(id,name,price,cost) values('${id(1)}','Synthetic product',100,40);
 insert into warehouses(id,name) values('${id(3)}','Synthetic warehouse');
 insert into captains(id,name,email,warehouse_id,auth_user_id) values
 ('${id(2)}','Synthetic captain','${email.captain}','${id(3)}','${userId(email.captain)}'),
 ('${id(12)}','Another captain','${email.otherCaptain}','${id(3)}','${userId(email.otherCaptain)}');
 insert into delivery_provinces(id,name) values('${id(4)}','Synthetic province');
 insert into delivery_areas(id,province_id,name,captain_id,delivery_fee) values('${id(5)}','${id(4)}','Synthetic area','${id(2)}',0);
 insert into commerce_settings(id,supervisor_min,supervisor_max) values(true,5,15);
 insert into sales_teams(id,name,join_code,supervisor_auth_id,default_margin)
 values('${id(7)}','Synthetic team','CASHTEST','${userId(email.supervisor)}',10);
 insert into marketers(id,name,phone) values('${id(8)}','Synthetic marketer','0000000000'),('${id(18)}','Other marketer','0000000001');
 insert into marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status,marketer_id) values
 ('${id(9)}','${userId(email.marketer)}','${id(7)}','Synthetic marketer','0000000000','${id(4)}','approved','${id(8)}'),
 ('${id(19)}','${userId(email.other)}','${id(7)}','Other marketer','0000000001','${id(4)}','approved','${id(18)}');
 insert into orders(id,customer_name,customer_phone,captain_id,marketer_id,status,items_total,list_total,total,owed_amount,delivery_fee,delivered_at)
 values('${id(20)}','Synthetic customer','0000000002','${id(2)}','${id(8)}','delivered',500,500,500,500,0,now());
 insert into order_items(order_id,product_id,qty,unit_price,list_price) values('${id(20)}','${id(1)}',1,500,500);`);
 await as(db,'marketer');
 const wallet=await one(db,'select cash_my_wallet()');
 if(wallet.balance!==400)throw Error('Unexpected real-chain synthetic wallet balance '+JSON.stringify(wallet));
}
module.exports={prepare,as,one,id,email,claims};
