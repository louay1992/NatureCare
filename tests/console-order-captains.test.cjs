// Choosing a captain with information (20261231035400_order_captains.sql): who may take the order, how much each one has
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

 await t.test('what is free is what the assignment gate counts, warehouse by warehouse',async()=>{
  // Boxes and their sachets, goods held for orders, for transfers and for rewards, orders that wait, and supplies promised to
  // another warehouse: every part of warehouse_net, in three warehouses.
  await db.exec(`set session_replication_role=replica;
   insert into warehouses(id,name) values('${id(13)}','W3');insert into captains(id,name,phone,warehouse_id) values('${id(25)}','مجد','0944000005','${id(13)}');
   insert into products(id,name,price,cost,pack_of,pack_size) select ('00000000-0000-4000-8000-'||lpad((500+n)::text,12,'0'))::uuid,'منتج '||n,9,1,
     case when n%4=1 then ('00000000-0000-4000-8000-'||lpad((499+n)::text,12,'0'))::uuid end,case when n%4=1 then 3 end from generate_series(4,23) n;
   insert into stock(warehouse_id,product_id,qty) select w.id,p.id,(ascii(substr(md5(w.id::text||p.id::text),1,1))*7)%23 from warehouses w cross join products p where p.name like 'منتج %' and md5(p.id::text||w.id::text) !~ '^[0-3]';`);
  for(let n=0;n<24;n++)await fresh({status:n%2?'assigned':'new',captain_id:[id(21),id(23),id(25)][n%3],order_source:n%5?'marketer_app':'operations',area_id:n%10?id(61):null},[[504+n%20,1+n%4],[504+(n*3+5)%20,2]]);
  await db.exec(`set session_replication_role=replica;
   insert into stock_reservations(order_id,warehouse_id,product_id,qty) select distinct on (o.id,i.product_id) o.id,c.warehouse_id,i.product_id,1 from orders o join captains c on c.id=o.captain_id join order_items i on i.order_id=o.id join products p on p.id=i.product_id
     where p.name like 'منتج %' and md5(o.id::text||p.id::text) ~ '^[0-7]' on conflict do nothing;
   insert into stock_reservations(transfer_id,warehouse_id,product_id,qty) select '${id(990)}','${id(12)}',id,2 from products where name in ('منتج 5','منتج 8','منتج 13');
   insert into order_supply_claims(order_id,product_id,warehouse_id,source_warehouse_id,qty,route,status) select o.id,p.id,'${id(13)}','${id(11)}',3,'shipping','open' from products p cross join lateral (select id from orders order by id limit 1) o where p.name in ('منتج 5','منتج 6','منتج 8','منتج 12','منتج 21');
   set session_replication_role=origin;`);
  const rows=await raw(`select w.id w,p.id p,naturecare_private.warehouse_net(w.id,p.id)::int net,n.units::int units,naturecare_private.openable_units(w.id,p.id)::int opened,naturecare_private.promised_packs(w.id,p.id)::int promised,naturecare_private.claims_uncovered(w.id,p.id)::int claimed
    from warehouses w cross join products p left join naturecare_private.warehouses_net(array(select id from warehouses),array(select id from products)) n on n.warehouse_id=w.id and n.product_id=p.id`);
  assert.ok(rows.length>=66);assert.deepEqual(rows.filter(r=>r.net!==r.units),[]);
  for(const part of ['opened','promised','claimed'])assert.ok(rows.some(r=>r[part]>0),part);
  assert.ok(rows.some(r=>r.net<0));
  // One product alone brings its box and its sachets into the count.
  for(const n of [504,505,506,507])assert.deepEqual((await raw('select warehouse_id,units::int from naturecare_private.warehouses_net($1,$2)',[[id(11),id(13)],[id(n)]])).map(r=>[r.warehouse_id,r.units]).sort(),
   rows.filter(r=>r.p===id(n)&&[id(11),id(13)].includes(r.w)).map(r=>[r.w,r.net]).sort());
  await raw('delete from order_supply_claims where source_warehouse_id=$1',[id(11)]);await raw('update captains set active=false where id=$1',[id(25)]);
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
