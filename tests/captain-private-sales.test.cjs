// Captain private sales on the real migration chain: created in the captain's name from his free stock, priced at
// the administration price plus his own profit within the ceiling (or none), owed at the administration price,
// delivered or cancelled with its reservation, never handed over or restored, and summarised as his profits.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('captain private sales: submit, reserve, deliver, cancel, profits',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'ps-admin@test',cap1:'ps-cap1@test',cap2:'ps-cap2@test'};
 const as=async role=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[role],userId(emails[role]))]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const submit=(key,items,note=null)=>one('select captain_sale_submit($1,$2::jsonb,$3)',[key,JSON.stringify(items),note]);
 const held=async o=>(await raw('select product_id,qty::int qty from stock_reservations where order_id=$1 order by product_id',[o])).map(r=>[r.product_id,r.qty]);
 const stock=async p=>Number((await raw(`select qty from stock where warehouse_id='${id(3)}' and product_id=$1`,[p]))[0].qty);
 try{
  await bootstrap(db);for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into products(id,name,price,cost,marketer_profit_cap) values('${id(1)}','Rose',100,40,20),('${id(4)}','Oil',50,20,null);
   insert into warehouses(id,name) values('${id(3)}','W1'),('${id(5)}','W2');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
    ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0),
    ('${id(6)}','Nour','0944000002','${emails.cap2}','${id(5)}','${userId(emails.cap2)}',0);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',5),('${id(3)}','${id(4)}',5);`);
  let first;

  await t.test('submit: the captain name and number, his profit within the ceiling, reserved at once, repeat-safe',async()=>{
   await as('cap1');
   await assert.rejects(submit(id(70),[{product_id:id(1),qty:1,profit:25}]),/يتجاوز السقف/);
   await assert.rejects(submit(id(71),[{product_id:id(4),qty:1,profit:1}]),/يتجاوز السقف/,'a product without a ceiling takes no profit');
   await assert.rejects(submit(id(72),[{product_id:id(1),qty:6,profit:0}]),/المتاح من Rose في مستودعك 5 فقط/);
   first=await submit(id(73),[{product_id:id(1),qty:2,profit:15},{product_id:id(4),qty:1,profit:0}],'بيع مباشر');
   assert.deepEqual([Number(first.total),Number(first.owed),Number(first.profit)],[2*115+50,250,30]);
   const o=(await raw('select * from orders where id=$1',[first.order_id]))[0];
   assert.deepEqual([o.customer_name,o.customer_phone,o.status,o.order_source,o.captain_id,Number(o.delivery_fee)],['Sami','0944000001','in_delivery','captain_sale',id(2),0]);
   assert.deepEqual(await held(first.order_id),[[id(1),2],[id(4),1]]);
   assert.equal((await submit(id(73),[{product_id:id(1),qty:2,profit:15},{product_id:id(4),qty:1,profit:0}],'بيع مباشر')).order_id,first.order_id,'a lost reply returns the same order');
   await assert.rejects(submit(id(73),[{product_id:id(1),qty:1,profit:0}]),/لبيانات مختلفة/);
   assert.equal((await raw("select count(*)::int n from customers where phone='0944000001'"))[0].n,0,'the captain is not added to customers');
   const second=await submit(id(74),[{product_id:id(1),qty:1,profit:0}]);
   assert.ok(second.order_id,'a second private order right away is not blocked by the click guard');
   const w=await one('select working_orders(10,$1)',[id(2)]);
   assert.equal(w.filter(x=>x.order_source==='captain_sale').length,2);
  });

  await t.test('private orders stay with their captain: no hand-off, no reassign, no restore',async()=>{
   await as('cap1');await assert.rejects(one('select captain_handoff_candidates($1)',[first.order_id]),/حالته الحالية/);
   await assert.rejects(one('select captain_edit_order($1,$2::jsonb,null)',[first.order_id,JSON.stringify([{product_id:id(1),qty:1}])]),/حالته الحالية/);
   await as('admin');await assert.rejects(one('select admin_order_reassign($1,$2,$3)',[first.order_id,id(6),'test']),/يبقى مع الكابتن/);
   assert.deepEqual(await held(first.order_id),[[id(1),2],[id(4),1]],'the failed reassign kept the reservation');
  });

  await t.test('delivery: stock leaves, custody owes the administration price, profits are counted',async()=>{
   await as('cap1');await one('select deliver_order($1,null)',[first.order_id]);
   assert.deepEqual([await stock(id(1)),await stock(id(4))],[3,4]);
   const o=(await raw('select owed_amount,status from orders where id=$1',[first.order_id]))[0];
   assert.deepEqual([o.status,Number(o.owed_amount)],['delivered',250]);
   assert.equal(Number((await raw(`select balance from captain_balances where captain_id='${id(2)}'`))[0].balance),250);
   const s=await one('select captain_sales_summary(30)');
   assert.deepEqual([Number(s.orders),Number(s.pieces),Number(s.revenue),Number(s.owed),Number(s.profit),Number(s.open)],[1,3,280,250,30,1]);
   assert.deepEqual(s.products.map(p=>[p.name,Number(p.qty),Number(p.profit)]),[['Rose',2,30],['Oil',1,0]]);
   assert.equal(s.by_day.length,1);
  });

  await t.test('cancel releases the reservation; a cancelled private order cannot come back',async()=>{
   await as('cap1');const open=(await one('select working_orders(10,$1)',[id(2)])).find(x=>x.order_source==='captain_sale'&&x.status==='in_delivery');
   await one('select cancel_order($1,$2)',[open.id,'الزبون ألغى']);
   assert.deepEqual(await held(open.id),[]);
   await assert.rejects(one('select restore_order($1,null)',[open.id]),/أنشئ طلبًا جديدًا/);
   await as('cap2');await assert.rejects(one('select deliver_order($1,null)',[first.order_id]),/غير مسموح/);
   assert.equal(Number((await one('select captain_sales_summary(30)')).orders),0,'another captain sees only his own');
  });
 }finally{await db.close();}
});
