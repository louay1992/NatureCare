// The quick search answers «وين طلبي؟» in its own line (20261231032000_quick_search_answer.sql): the state of the order,
// who carries it, when it was placed, its new appointment when it is postponed, and the amount with its currency.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {consolePeople,at,same,id}=require('./support/console-people.cjs');

test('the quick search says where an order is',async t=>{
 const {db,raw,call,order,postpone}=await consolePeople();
 const find=async q=>(await call('full','admin_search',{p_query:q})).orders;
 const days=n=>at(-24*n);
 try{
  await raw("insert into settings(key,value) values('currency','$') on conflict(key) do update set value=excluded.value");
  // The same customer: an old delivered order, a newer one without a captain, the newest with a captain and postponed.
  await order(5,{customer_phone:'0933111222',status:'delivered',created_at:days(30),total:250});
  await order(900,{customer_phone:'0933111222',status:'new',captain_id:null,created_at:days(3)});
  await order(901,{customer_phone:'0933111222',created_at:days(1),total:105.5});
  const from=at(20),to=at(23),f=await postpone(id(1001),20,{p_deliver_from:from,p_deliver_to:to,p_confirmed:true});

  await t.test('the line holds the whole answer and every field it held before',async()=>{
   const [newest,middle,oldest,...rest]=await find('0933111222');
   assert.deepEqual([newest.order_no,middle.order_no,oldest.order_no,rest.length],[901,900,5,0],'newest first');
   assert.deepEqual(Object.keys(newest).sort(),['captain','created_at','currency','customer','id','order_no','phone','postponed','status','total']);
   assert.deepEqual([newest.id,newest.customer,newest.phone,newest.status,newest.captain,Number(newest.total),newest.currency],
    [id(1001),'هبة قاسم','0933111222','in_delivery','سامي',105.5,'$']);
   assert.ok(same(newest.created_at,(await raw('select created_at from orders where order_no=901'))[0].created_at));
   assert.deepEqual([middle.captain,middle.status,middle.postponed],[null,'new',null]);
   assert.deepEqual([oldest.status,oldest.postponed,Number(oldest.total)],['delivered',null,250]);
  });
  await t.test('the appointment is the one the order shows in its list',async()=>{
   const [{postponed}]=await find('901');
   assert.ok(same(postponed.deliver_from,from)&&same(postponed.deliver_to,to));
   assert.deepEqual([postponed.id,postponed.version,postponed.confirmed],[f.id,1,true]);
   const listed=(await call('full','admin_order_directory',{p_filters:'{"search":"901"}'})).rows.find(o=>o.order_no===901);
   assert.deepEqual(postponed,listed.postponed);
  });
  await t.test('an order number is found as it is said, and comes first',async()=>{
   for(const q of ['5','٥','#5','# ٥'])assert.equal((await find(q))[0]?.order_no,5,q);
  });
  await t.test('products, people and teams are what they were',async()=>{
   await raw("insert into products(id,name,price) values($1,'سيروم',10)",[id(1)]);
   const all=await call('full','admin_search',{p_query:'سيروم'});
   assert.deepEqual(Object.keys(all).sort(),['orders','people','products','teams']);
   assert.deepEqual(Object.keys(all.products[0]).sort(),['id','name','status']);
   const [captain]=(await call('full','admin_search',{p_query:'سامي'})).people;
   assert.deepEqual(captain,{role:'captain',id:id(21),name:'سامي',phone:'0944000001'});
  });
  await t.test('it stays the full administration’s, as before',async()=>{
   for(const who of ['ordersRead','ordersWrite','followupsRead','captain','marketer',null])await assert.rejects(call(who,'admin_search',{p_query:'0933111222'}),undefined,String(who));
  });
 }finally{await db.close();}
});
