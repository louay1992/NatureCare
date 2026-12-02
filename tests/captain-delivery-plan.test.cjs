// Captain delivery plan on the real migration chain: a private note and a planned time on his own order in delivery,
// visible to the administration, refused to other captains and outside delivery, and cleared when the order moves on.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('captain delivery plan: own order in delivery, bounded time, admin visibility, cleared after delivery',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'dp-admin@test',cap1:'dp-cap1@test',cap2:'dp-cap2@test'};
 const as=async role=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[role],userId(emails[role]))]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const row=async o=>{await db.exec('reset role');return (await db.query('select status,captain_note,captain_eta,captain_note_at from orders where id=$1',[o])).rows[0];};
 const plan=(o,note,eta)=>one('select captain_set_plan($1,$2,$3::timestamptz)',[o,note,eta]);
 const inHours=h=>new Date(Date.now()+h*3600e3).toISOString();
 try{
  await bootstrap(db);for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into products(id,name,price,cost,marketer_profit_cap) values('${id(1)}','Rose',100,40,20);
   insert into warehouses(id,name) values('${id(3)}','W1'),('${id(5)}','W2');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
    ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0),
    ('${id(6)}','Nour','0944000002','${emails.cap2}','${id(5)}','${userId(emails.cap2)}',0);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',5);`);
  await as('cap1');
  const sale=await one('select captain_sale_submit($1,$2::jsonb,null)',[id(80),JSON.stringify([{product_id:id(1),qty:1,profit:0}])]);
  const order=sale.order_id;
  assert.equal((await row(order)).status,'in_delivery');

  await as('cap1');
  const eta=inHours(2);
  const saved=await plan(order,'  المزة  ',eta);
  assert.equal(saved.captain_note,'المزة','the note is trimmed');
  assert.equal(new Date(saved.captain_eta).toISOString(),eta);
  let r=await row(order);
  assert.equal(r.captain_note,'المزة');assert.ok(r.captain_note_at,'the note keeps its time stamp');
  assert.equal(new Date(r.captain_eta).toISOString(),eta);

  // The administration sees the note and the planned time in the order list it reads.
  await as('admin');
  const directory=await one('select admin_order_directory($1::jsonb)',['{}']);
  const listed=directory.rows.find(x=>x.id===order);
  assert.equal(listed.captain_note,'المزة');assert.equal(new Date(listed.captain_eta).toISOString(),eta);

  // Bounds and ownership.
  await as('cap1');
  await assert.rejects(plan(order,'x',inHours(30)),/الساعات الأربع والعشرين/);
  await assert.rejects(plan(order,'x',inHours(-2)),/الساعات الأربع والعشرين/);
  await assert.rejects(plan(order,'ن'.repeat(201),null),/200 حرف/);
  await as('cap2');
  await assert.rejects(plan(order,'ليس طلبي',null),/غير مسموح/);
  await db.exec('reset role;set role anon');
  await assert.rejects(db.query('select captain_set_plan($1,null,null)',[order]),/permission denied/);

  // Clearing: an empty note and no time clear both.
  await as('cap1');
  await plan(order,'',null);
  r=await row(order);assert.equal(r.captain_note,null);assert.equal(r.captain_eta,null);

  // A planned time only lives while the order is in delivery.
  await plan(order,'الشعلان',inHours(1));
  await one('select deliver_order($1,null)',[order]);
  r=await row(order);
  assert.equal(r.status,'delivered');assert.equal(r.captain_eta,null,'delivery clears the planned time');
  await as('cap1');
  await assert.rejects(plan(order,'بعد التسليم',null),/قيد التوصيل فقط/);
 }finally{await db.close();}
});
