// Captain stock levels on the real migration chain: on hand, reserved for orders in delivery and the product image,
// for the captain's own warehouse only; reservations move to deductions at delivery.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('captain stock levels: on hand, reserved, available, image, own warehouse only',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={cap1:'sl-cap1@test',cap2:'sl-cap2@test'};
 const as=async role=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[role],userId(emails[role]))]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const rows=async()=>(await one('select captain_stock()')).rows.map(r=>[r.name,Number(r.on_hand),Number(r.reserved),r.image]);
 try{
  await bootstrap(db);for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into products(id,name,price,cost,marketer_profit_cap) values('${id(1)}','Rose',100,40,20),('${id(4)}','Oil',50,20,null);
   insert into product_media(product_id,kind,role,url,position) values('${id(1)}','image','card','https://img.test/rose.jpg',0);
   insert into warehouses(id,name) values('${id(3)}','W1'),('${id(5)}','W2');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
    ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0),
    ('${id(6)}','Nour','0944000002','${emails.cap2}','${id(5)}','${userId(emails.cap2)}',0);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',5),('${id(3)}','${id(4)}',3),('${id(5)}','${id(1)}',9);`);
  await db.exec(`insert into product_categories(id,name) values('${id(7)}','Creams');update products set category_id='${id(7)}' where id='${id(1)}';`);
  await as('cap1');
  assert.deepEqual((await one('select captain_stock()')).rows.map(r=>[r.name,r.category]),[['Oil',null],['Rose','Creams']],'each row carries its category name');
  assert.deepEqual(await rows(),[['Oil',3,0,null],['Rose',5,0,'https://img.test/rose.jpg']]);
  const sale=await one('select captain_sale_submit($1,$2::jsonb,null)',[id(80),JSON.stringify([{product_id:id(1),qty:2,profit:0}])]);
  assert.deepEqual(await rows(),[['Oil',3,0,null],['Rose',5,2,'https://img.test/rose.jpg']],'an order in delivery reserves; on hand is unchanged');
  await one('select deliver_order($1,null)',[sale.order_id]);
  assert.deepEqual(await rows(),[['Oil',3,0,null],['Rose',3,0,'https://img.test/rose.jpg']],'delivery turns the reservation into a deduction');
  await as('cap2');
  assert.deepEqual(await rows(),[['Rose',9,0,'https://img.test/rose.jpg']],'each captain sees only his own warehouse');
  await db.exec('reset role;set role anon');
  await assert.rejects(db.query('select captain_stock()'),/permission denied/);
 }finally{await db.close();}
});
