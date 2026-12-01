const {bootstrap,id,claims,userId,seedAccount}=require('./database-fixture.cjs');
const peerFixture={
 emails:{admin:'peer-admin@example.test',sender:'test@example.test',receiver:'peer-receiver@example.test',other:'peer-other@example.test'},
 sender:id(7001),receiver:id(7002),other:id(7003),province:id(7010),otherProvince:id(7011),
 source:id(7021),destination:id(7022),otherWarehouse:id(7023),product:id(7031),secondProduct:id(7032),
};
async function seedPeerFixture(db,{install=true,enabled=true}={}){
 if(install)await bootstrap(db);
 const f=peerFixture;
 for(const email of Object.values(f.emails))await seedAccount(db,email);
 await db.exec(`update settings set value='ل.س' where key='currency';
 insert into admins(email,auth_user_id) values('${f.emails.admin}','${userId(f.emails.admin)}');
 insert into delivery_provinces(id,name) values('${f.province}','دمشق'),('${f.otherProvince}','حمص');
 insert into warehouses(id,name,province_id) values('${f.source}','مستودع سامر','${f.province}'),('${f.destination}','مستودع نور','${f.province}'),('${f.otherWarehouse}','مستودع حمص','${f.otherProvince}');
 insert into captains(id,name,phone,email,warehouse_id,auth_user_id) values
 ('${f.sender}','سامر العلي','0999700001','${f.emails.sender}','${f.source}','${userId(f.emails.sender)}'),
 ('${f.receiver}','نور الخطيب','0999700002','${f.emails.receiver}','${f.destination}','${userId(f.emails.receiver)}'),
 ('${f.other}','كابتن محافظة أخرى','0999700003','${f.emails.other}','${f.otherWarehouse}','${userId(f.emails.other)}');
 insert into products(id,name,price,cost) values('${f.product}','كريم الورد الطبيعي',100000,40000),('${f.secondProduct}','صابون زيت الزيتون الطبيعي',50000,20000);
 insert into stock(warehouse_id,product_id,qty) values('${f.source}','${f.product}',50),('${f.destination}','${f.product}',5),('${f.source}','${f.secondProduct}',20);
 insert into orders(id,customer_name,customer_phone,captain_id,status,items_total,list_total,total,owed_amount,delivered_at,order_source)
 values('${id(7041)}','تحصيل افتتاحي أ','0999700001','${f.sender}','delivered',1000000,1000000,1000000,1000000,now()-interval '1 hour','captain_sale'),
 ('${id(7042)}','تحصيل افتتاحي ب','0999700002','${f.receiver}','delivered',200000,200000,200000,200000,now()-interval '1 hour','captain_sale');
 update naturecare_private.peer_settings set stock_enabled=${enabled},cash_enabled=${enabled} where id;`);
 return f;
}
async function peerAs(db,role){
 await db.exec('reset role;set role authenticated');
 await db.query("select set_config('request.jwt.claims',$1,false)",[claims(peerFixture.emails[role])]);
}
const peerOne=async(db,sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
const peerAction=(db,transfer,request,revision,action,payload={})=>peerOne(db,'select peer_transfer_action($1,$2,$3,$4,$5::jsonb)',[transfer,typeof request==='number'?id(request):request,revision,action,JSON.stringify(payload)]);
module.exports={seedPeerFixture,peerFixture,peerAs,peerOne,peerAction,id,claims,userId};
