// Choosing a captain with information (20261230035400_order_captains.sql): who may take the order, how much each one has
// already, whose area it is, and whether his warehouse holds the goods.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {orderWorld}=require('./support/console-order-world.cjs');
const {id,at,same}=require('./support/console-people.cjs');

test('the captains an order may be given to, with what each one carries',async t=>{
 const {db,raw,call,fresh,assign}=await orderWorld();t.after(()=>db.close());
 const captains=(orders,who='ordersWrite')=>call(who,'admin_order_captains',{p_orders:orders});
 const one=(answer,n)=>answer.captains.find(c=>c.id===id(n));

 await t.test('one line for each captain who works and has a warehouse, the area’s first',async()=>{
  const answer=await captains([await fresh()]);
  assert.deepEqual(answer.captains.map(c=>[c.name,c.warehouse,c.area_orders,c.with_him]),[['سامي','W1',1,0],['جاد','W2',0,0],['نور','W1',0,0]]);
  assert.deepEqual(answer.products,[{product_id:id(71),product:'سيروم الورد',qty:2}]);
  assert.deepEqual([answer.orders,answer.without_products],[1,0]);
 });

 await t.test('his open orders, the late ones among them and the oldest',async()=>{
  const old=await fresh({status:'assigned',captain_id:id(23),created_at:at(-80),status_at:at(-60)}),late=await fresh({status:'no_answer',captain_id:id(23),created_at:at(-40),status_at:at(-30)});
  await fresh({status:'in_delivery',captain_id:id(23),created_at:at(-50),status_at:at(-1)});
  for(const status of ['delivered','cancelled','returned'])await fresh({status,captain_id:id(23),created_at:at(-90),status_at:at(-90)});
  const answer=await captains([await fresh()]),c=one(answer,23);
  assert.deepEqual([c.open,c.late,c.oldest_order],[3,2,old]);assert.equal(c.oldest_no,(await raw('select order_no from orders where id=$1',[old]))[0].order_no);
  assert.ok(same(c.oldest_at,(await raw('select created_at from orders where id=$1',[old]))[0].created_at));
  // The same numbers as the list gives for his name, open and late.
  const list=async more=>(await call('ordersWrite','admin_order_directory',{p_filters:{captain:id(23),...more}}));
  assert.equal(Number((await list({stale:true})).total),2);
  assert.deepEqual([one(answer,22).open,one(answer,22).late,one(answer,22).oldest_at],[0,0,null]);
  await raw('delete from orders where id=any($1)',[[old,late]]);
 });

 await t.test('enough in his warehouse, or short with the product and how many are missing',async()=>{
  const answer=await captains([await fresh({},[[71,3],[72,4]])]);
  assert.deepEqual([one(answer,21).stock,one(answer,21).missing],['enough',[]]);
  assert.deepEqual([one(answer,23).stock,one(answer,23).missing],['short',[{product_id:id(72),product:'كريم الليل',need:4,free:0,short:4}]]);
 });

 await t.test('several orders are counted together',async()=>{
  const orders=[await fresh({},[[71,12]]),await fresh({area_id:id(62)},[[71,9],[72,1]])],answer=await captains(orders);
  assert.equal(answer.orders,2);assert.deepEqual(answer.products.map(p=>[p.product,p.qty]),[['سيروم الورد',21],['كريم الليل',1]]);
  const sami=one(answer,21);
  assert.equal(sami.area_orders,1);assert.equal(sami.stock,'short');
  assert.deepEqual(sami.missing.map(m=>[m.product,m.need]),[['سيروم الورد',21]]);assert.equal(sami.missing[0].need-sami.missing[0].free,sami.missing[0].short);
 });

 await t.test('goods that others already wait for are not free, and an order’s own goods are its own',async()=>{
  await raw('update stock set qty=20');
  const waiting=await fresh({},[[72,15]]);await assign([waiting]);
  assert.deepEqual(one(await captains([await fresh({},[[72,10]])]),22).missing.map(m=>[m.free,m.short]),[[5,5]]);
  assert.equal(one(await captains([waiting]),21).stock,'enough');
  assert.deepEqual([one(await captains([waiting]),21).with_him,one(await captains([waiting]),22).with_him],[1,0]);
  await call('ordersWrite','set_order_status',{p_order:waiting,p_status:'in_delivery'});
  assert.deepEqual([one(await captains([waiting]),21).stock,one(await captains([waiting]),22).stock,one(await captains([waiting]),23).stock],['enough','enough','short']);
 });

 await t.test('an order without products has no answer about the goods',async()=>{
  const bare=await fresh({},[]);
  const answer=await captains([bare]);
  assert.deepEqual([answer.without_products,answer.products],[1,[]]);assert.ok(answer.captains.every(c=>c.stock==='unknown'&&c.missing.length===0));
  // What is known to be missing is said all the same.
  assert.equal(one(await captains([bare,await fresh({},[[72,1]])]),23).stock,'short');
 });

 await t.test('no order chosen: only what each one carries',async()=>{
  const answer=await captains([]);
  assert.deepEqual([answer.orders,answer.captains.length],[0,3]);assert.ok(answer.captains.every(c=>c.stock==='unknown'));
 });

 await t.test('for the accounts that may assign, and for up to 50 orders',async()=>{
  const o=await fresh();
  for(const who of ['full','ordersWrite'])assert.equal((await captains([o],who)).orders,1);
  for(const who of ['ordersRead','both','followupsWrite','catalogue','captain','marketer','supervisor'])await assert.rejects(captains([o],who),/غير مسموح|permission denied/);
  await assert.rejects(captains(Array.from({length:51},(_,i)=>id(700+i))),/الحد 50 طلبًا في المرة الواحدة/);
 });
});
