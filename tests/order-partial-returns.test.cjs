// Partial returns of delivered sales and shipping orders from the console, on the real migration chain.
const assert=require('node:assert/strict');
const test=require('node:test');
const {company,id}=require('./goals-fixture.cjs');

// One company per test: Mira markets for team A; the captain delivers from warehouse W1.
async function shop(prefix){
 const c=await company(prefix);
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 return c;
}

test('the console reads the returnable lines of a delivered sales order',async()=>{
 const c=await shop('prctx');
 try{
  const o=await c.place('Mira',id(31),[{product_id:id(1),qty:3,profit:2},{product_id:id(4),qty:2,profit:2}]);
  await c.deliver(o);
  const ctx=await c.call('admin','select order_return_context($1)',[o]);
  assert.equal(ctx.eligible,true);
  assert.deepEqual(ctx.items.map(i=>[i.qty,i.returned_qty,i.remaining_qty]).sort(),[[2,0,2],[3,0,3]]);
 }finally{await c.db.close();}
});

// Per-unit values exactly as saved on each line when the order was priced.
async function unitShares(c,o){
 return (await c.raw(`select i.id item_id,i.product_id,i.unit_price::numeric price,s.marketer_profit::numeric marketer,
   (s.marketer_price-s.admin_price)::numeric supervisor,s.manager_share::numeric manager,s.deputy_share::numeric deputy,c.marketer_points::int points
   from order_items i join order_price_snapshots s on s.item_id=i.id join order_item_capital c on c.item_id=i.id where i.order_id=$1 order by i.product_id`,[o]))
   .map(r=>({...r,price:Number(r.price),marketer:Number(r.marketer),supervisor:Number(r.supervisor),manager:Number(r.manager),deputy:Number(r.deputy)}));
}

test('the preview shows the exact effect of a partial return before anything is written',async()=>{
 const c=await shop('prprev');
 try{
  await c.call('admin',"select earnings_save_settings('{\"manager_rate\":2,\"deputy_rate\":1}'::jsonb)");
  const o=await c.place('Mira',id(32),[{product_id:id(1),qty:3,profit:2},{product_id:id(4),qty:2,profit:2}]);
  await c.deliver(o);
  const [rose,oil]=await unitShares(c,o);
  const p=await c.call('admin','select order_return_preview($1,$2::jsonb)',[o,JSON.stringify([{item_id:rose.item_id,qty:1},{item_id:oil.item_id,qty:1}])]);
  const share=role=>Number(p.shares.find(s=>s.role===role).amount);
  assert.equal(Number(p.refund),rose.price+oil.price);
  assert.equal(Number(p.owed_reduction),rose.price+oil.price);
  assert.equal(Number(p.cod_reduction),0);
  assert.deepEqual(['marketer','supervisor','manager','deputy'].map(share),
   [rose.marketer+oil.marketer,rose.supervisor+oil.supervisor,rose.manager+oil.manager,rose.deputy+oil.deputy]);
  assert.ok(share('manager')>0&&share('deputy')>0);
  assert.equal(Number(p.points),rose.points+oil.points);
  assert.equal(p.warehouse_id,id(3));
  assert.equal(p.all_returned,false);
  assert.equal(await c.count('select count(*) n from naturecare_private.order_returns'),0,'a preview writes nothing');
 }finally{await c.db.close();}
});

const net=async(c,o,role)=>Number((await c.raw("select coalesce(sum(amount),0) n from naturecare_private.ledger_entries where order_id=$1 and role=$2 and kind in ('order_profit','order_return')",[o,role]))[0].n);
const stockOf=async(c,p)=>Number((await c.raw('select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),p]))[0].qty);
const order=async(c,o)=>(await c.raw('select * from orders where id=$1',[o]))[0];
const submit=(c,request,o,revision,items,note,restock=true)=>c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[request,o,revision,JSON.stringify(items),note,restock]);

test('a receipt applies exactly the previewed effect: shares, captain due and custody, warehouse stock, points',async()=>{
 const c=await shop('prsub');
 try{
  await c.call('admin',"select earnings_save_settings('{\"manager_rate\":2,\"deputy_rate\":1}'::jsonb)");
  const o=await c.place('Mira',id(33),[{product_id:id(1),qty:3,profit:2},{product_id:id(4),qty:2,profit:2}]);
  await c.deliver(o);
  const roles=['marketer','supervisor','manager','deputy'];
  const custody=async()=>Number((await c.raw('select coalesce(sum(amount),0) n from naturecare_private.custody_entries where order_id=$1',[o]))[0].n);
  const captain=async()=>Number((await c.raw('select balance from captain_balances where captain_id=$1',[id(2)]))[0].balance);
  const lot=async()=>Number((await c.raw('select earned from naturecare_private.marketer_point_lots where order_id=$1',[o]))[0].earned);
  const before={owed:Number((await order(c,o)).owed_amount),custody:await custody(),captain:await captain(),lot:await lot(),
   rose:await stockOf(c,id(1)),oil:await stockOf(c,id(4)),shares:await Promise.all(roles.map(r=>net(c,o,r)))};
  const [rose,oil]=await unitShares(c,o),pick=[{item_id:rose.item_id,qty:1},{item_id:oil.item_id,qty:1}];
  const p=await c.call('admin','select order_return_preview($1,$2::jsonb)',[o,JSON.stringify(pick)]);
  const ctx=await c.call('admin','select order_return_context($1)',[o]);
  const r=await submit(c,id(40),o,ctx.revision,pick,'أعاد الزبون قطعة من كل منتج');
  assert.equal(Number(r.refund),Number(p.refund));assert.equal(r.all_returned,false);assert.equal(r.replayed,false);
  const after=await order(c,o);
  assert.equal(after.status,'delivered','a partial return keeps the order delivered');
  assert.equal(Number(after.wallet_refunded_total),Number(p.refund));
  assert.equal(Number(after.owed_amount),before.owed-Number(p.owed_reduction));
  assert.equal(await custody(),before.custody-Number(p.owed_reduction),'the custody ledger follows the lower due');
  assert.equal(await captain(),before.captain-Number(p.owed_reduction));
  for(const [n,role] of roles.entries())assert.equal(await net(c,o,role),before.shares[n]-Number(p.shares.find(s=>s.role===role).amount),role);
  assert.equal(await stockOf(c,id(1)),before.rose+1);assert.equal(await stockOf(c,id(4)),before.oil+1);
  assert.equal(await c.count("select count(*) n from stock_movements where order_id=$1 and kind='return'",[o]),2);
  assert.equal(await lot(),before.lot-Number(p.points));
  assert.deepEqual((await c.raw('select wallet_returned_qty::int r from order_items where order_id=$1 order by product_id',[o])).map(x=>x.r),[1,1]);
  const again=await c.call('admin','select order_return_context($1)',[o]);
  assert.equal(again.history.length,1);assert.equal(Number(again.history[0].refund),Number(p.refund));
 }finally{await c.db.close();}
});

test('a full return after a partial one reverses only what is left: each order nets to zero, stock never doubles',async()=>{
 const c=await shop('prfull');
 try{
  await c.call('admin',"select earnings_save_settings('{\"manager_rate\":2,\"deputy_rate\":1}'::jsonb)");
  const roseStart=await stockOf(c,id(1));
  const o=await c.place('Mira',id(34),[{product_id:id(1),qty:3,profit:2}]);
  await c.deliver(o);
  const [rose]=await unitShares(c,o),ctx=await c.call('admin','select order_return_context($1)',[o]);
  await submit(c,id(41),o,ctx.revision,[{item_id:rose.item_id,qty:1}],'أعاد الزبون قطعة');
  await c.giveBack(o,'أعاد الزبون الباقي');
  assert.equal((await order(c,o)).status,'returned');
  for(const role of ['marketer','supervisor','manager','deputy'])assert.equal(await net(c,o,role),0,role);
  assert.equal(await stockOf(c,id(1)),roseStart,'three pieces left and three came back, never four');
  assert.equal(Number((await c.raw('select coalesce(sum(amount),0) n from naturecare_private.custody_entries where order_id=$1',[o]))[0].n),0);
 }finally{await c.db.close();}
});

// Since 20261205150000_shipping_captain_accounts a shipping order's price falls on the shipping captain's (id 2)
// shipping balance when the company delivers it, and the shares are credited then. What the company collected is
// between it and the captain: it pays him later, and he records that payment.
const shippingBalance=async c=>Number((await c.raw("select naturecare_private.custody_scope_balance($1,'shipping') n",[id(2)]))[0].n);
test('a shipping order delivered by the company: the captain owes less, the company pays him less, the shares follow the kept pieces',async()=>{
 const {installPeerStorageFixture}=require('./captain-peer-storage-fixture.cjs');
 const db=new (await import('@electric-sql/pglite')).PGlite();let ready=false;
 const c=await company('prship',db,{beforeMigration:async()=>{if(!ready){ready=true;await installPeerStorageFixture(db);}}});
 try{
  await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
  const zone=await c.call('admin','select commerce_save($1,null,$2::jsonb)',['area',JSON.stringify({name:'Qudsaya',province_id:c.province,delivery_fee:15})]);
  const carrier=await c.call('admin','select admin_save_shipping_company(null,$1::jsonb)',[JSON.stringify({name:'Zajil',tracking_url:'https://zajil.example/t/{waybill}',remit_days:5,cod_fee_percent:2,return_loss_bearer:'captain'})]);
  await c.call('admin','select admin_set_fulfillment($1,$2,$3,$4,$5,$6,$7)',[null,[zone],'shipping',carrier,id(2),15,3]);
  await c.as('Mira');const list=JSON.stringify([{product_id:id(1),qty:3,profit:2}]);
  const q=await c.one('select commerce_quote_order($1,$2,$3::jsonb)',[c.province,zone,list]);
  const o=await c.one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(35),q.revision,c.province,zone,JSON.stringify({name:'Adel',phone:'0933111111',address:'Qudsaya 1'}),list]);
  await c.call('cap1','select shipping_contact($1,$2,null,true,true)',[o,'confirmed']);
  const rid=crypto.randomUUID();
  await c.raw(`insert into naturecare_private.shipping_receipts(id,order_id,actor_id,request_id,object_name,file_name,mime_type,size_bytes,kind,confirmed_at)
   values($1,$2,$3,$4,$5,'notice.jpg','image/jpeg',1000,'handoff',now())`,[rid,o,c.who('cap1').uid,crypto.randomUUID(),o+'/'+rid]);
  await c.call('cap1','select shipping_handoff($1,$2,$3,null)',[o,'ZJ-7001',rid]);
  await c.call('cap1','select shipping_deliver($1,null)',[o]);
  const before=await order(c,o),[rose]=await unitShares(c,o),roses=await stockOf(c,id(1)),shipping=await shippingBalance(c);
  assert.equal(await net(c,o,'marketer'),rose.marketer*3,'the shares were credited at delivery');
  const ctx=await c.call('admin','select order_return_context($1)',[o]);
  assert.equal(ctx.kind,'shipping');
  const p=await c.call('admin','select order_return_preview($1,$2::jsonb)',[o,JSON.stringify([{item_id:rose.item_id,qty:1}])]);
  assert.deepEqual([Number(p.owed_reduction),Number(p.cod_reduction),p.shares_posted,p.customer_refund_by],[rose.price,rose.price,true,'carrier'],
   'the company has not paid the captain yet: it refunds the customer and pays him less, and his due drops');
  await submit(c,id(42),o,ctx.revision,[{item_id:rose.item_id,qty:1}],'رفض الزبون قطعة');
  const after=await order(c,o);
  assert.equal(Number(after.owed_amount),Number(before.owed_amount)-rose.price);
  assert.equal(Number(after.cod_amount),Number(before.cod_amount)-rose.price);
  assert.equal(await shippingBalance(c),shipping-rose.price,'the captain\'s shipping balance follows the lower due');
  assert.equal(await stockOf(c,id(1)),roses+1,'the piece goes back to the officer\'s warehouse');
  assert.equal(await net(c,o,'marketer'),rose.marketer*2,'the marketer keeps the share of the two kept pieces only');
  assert.equal(await net(c,o,'supervisor'),rose.supervisor*2);
  const ov=await c.call('cap1','select captain_carrier_overview()');
  assert.equal(Number(ov.totals.due.total),Number(after.cod_amount),'his account with the company waits for the lower amount');
  await c.call('cap1','select captain_record_carrier_payment($1,$2,current_date,$3,$4::jsonb,null)',[id(43),carrier,Number(after.cod_amount)-10,JSON.stringify([{order_id:o,fee:10}])]);
  assert.equal(await net(c,o,'marketer'),rose.marketer*2,'the company\'s payment credits nothing again');
 }finally{await c.db.close();}
});

test('after the company paid the captain for a shipping order, a return lowers only what he owes',async()=>{
 const {installPeerStorageFixture}=require('./captain-peer-storage-fixture.cjs');
 const db=new (await import('@electric-sql/pglite')).PGlite();let ready=false;
 const c=await company('prship2',db,{beforeMigration:async()=>{if(!ready){ready=true;await installPeerStorageFixture(db);}}});
 try{
  await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
  const zone=await c.call('admin','select commerce_save($1,null,$2::jsonb)',['area',JSON.stringify({name:'Qudsaya',province_id:c.province,delivery_fee:15})]);
  const carrier=await c.call('admin','select admin_save_shipping_company(null,$1::jsonb)',[JSON.stringify({name:'Zajil',tracking_url:'https://zajil.example/t/{waybill}',remit_days:5,cod_fee_percent:2,return_loss_bearer:'captain'})]);
  await c.call('admin','select admin_set_fulfillment($1,$2,$3,$4,$5,$6,$7)',[null,[zone],'shipping',carrier,id(2),15,3]);
  await c.as('Mira');const list=JSON.stringify([{product_id:id(1),qty:3,profit:2}]);
  const q=await c.one('select commerce_quote_order($1,$2,$3::jsonb)',[c.province,zone,list]);
  const o=await c.one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(37),q.revision,c.province,zone,JSON.stringify({name:'Adel',phone:'0933111111',address:'Qudsaya 1'}),list]);
  await c.call('cap1','select shipping_contact($1,$2,null,true,true)',[o,'confirmed']);
  const rid=crypto.randomUUID();
  await c.raw(`insert into naturecare_private.shipping_receipts(id,order_id,actor_id,request_id,object_name,file_name,mime_type,size_bytes,kind,confirmed_at)
   values($1,$2,$3,$4,$5,'notice.jpg','image/jpeg',1000,'handoff',now())`,[rid,o,c.who('cap1').uid,crypto.randomUUID(),o+'/'+rid]);
  await c.call('cap1','select shipping_handoff($1,$2,$3,null)',[o,'ZJ-7002',rid]);
  await c.call('cap1','select shipping_deliver($1,null)',[o]);
  const before=await order(c,o),[rose]=await unitShares(c,o),shipping=await shippingBalance(c);
  await c.call('cap1','select captain_record_carrier_payment($1,$2,current_date,$3,$4::jsonb,null)',[id(47),carrier,Number(before.cod_amount)-10,JSON.stringify([{order_id:o,fee:10}])]);
  const ctx=await c.call('admin','select order_return_context($1)',[o]);
  const p=await c.call('admin','select order_return_preview($1,$2::jsonb)',[o,JSON.stringify([{item_id:rose.item_id,qty:1}])]);
  assert.deepEqual([Number(p.owed_reduction),Number(p.cod_reduction),p.customer_refund_by],[rose.price,0,'captain'],
   'the company already paid him: he refunds the customer, and his due drops');
  await submit(c,id(48),o,ctx.revision,[{item_id:rose.item_id,qty:1}],'أعاد الزبون قطعة بعد أيام');
  assert.equal(Number((await order(c,o)).cod_amount),Number(before.cod_amount),'what the company collected and paid stays as it was');
  assert.equal(await shippingBalance(c),shipping-rose.price);
 }finally{await c.db.close();}
});

test('returning every piece through receipts closes the order as returned with nothing left credited',async()=>{
 const c=await shop('prall');
 try{
  await c.call('admin',"select earnings_save_settings('{\"manager_rate\":2,\"deputy_rate\":1}'::jsonb)");
  const o=await c.place('Mira',id(36),[{product_id:id(1),qty:2,profit:2}]);
  await c.deliver(o);
  const [rose]=await unitShares(c,o);
  let ctx=await c.call('admin','select order_return_context($1)',[o]);
  await submit(c,id(44),o,ctx.revision,[{item_id:rose.item_id,qty:1}],'تالفة عند الزبون',false);
  const roses=await stockOf(c,id(1));
  ctx=await c.call('admin','select order_return_context($1)',[o]);
  const last=await submit(c,id(45),o,ctx.revision,[{item_id:rose.item_id,qty:1}],'أعاد الزبون الباقية');
  assert.equal(last.all_returned,true);
  const after=await order(c,o);
  assert.deepEqual([after.status,Number(after.owed_amount),Number(after.wallet_refunded_total)],['returned',0,Number(after.items_total)]);
  assert.equal(await stockOf(c,id(1)),roses+1,'only the restocked piece comes back');
  for(const role of ['marketer','supervisor','manager','deputy'])assert.equal(await net(c,o,role),0,role);
  assert.equal(await c.count('select count(*) n from naturecare_private.marketer_point_lots where order_id=$1 and reversed_at is null',[o]),0);
  assert.equal(await c.count('select coalesce(sum(points),0) n from naturecare_private.marketer_point_debts'),0,'unspent points leave no debt');
  ctx=await c.call('admin','select order_return_context($1)',[o]);
  assert.equal(ctx.eligible,false);
 }finally{await c.db.close();}
});

test('refusals and retries: a stale revision, too many pieces, no reason, others than the administration; a retry counts once',async()=>{
 const c=await shop('prref');
 try{
  const o=await c.place('Mira',id(37),[{product_id:id(1),qty:2,profit:2}]);
  await c.deliver(o);
  const [rose]=await unitShares(c,o),ctx=await c.call('admin','select order_return_context($1)',[o]),one=[{item_id:rose.item_id,qty:1}];
  await assert.rejects(c.call('Mira','select order_return_context($1)',[o]),/الإدارة/);
  await assert.rejects(c.call('Mira','select order_return_submit($1,$2,$3,$4::jsonb,$5,true)',[id(46),o,ctx.revision,JSON.stringify(one),'أعاد قطعة']),/الإدارة/);
  await assert.rejects(submit(c,id(46),o,'stale',one,'أعاد قطعة'),/تغيّرت/);
  await assert.rejects(submit(c,id(46),o,ctx.revision,[{item_id:rose.item_id,qty:3}],'أعاد قطعة'),/تتجاوز/);
  await assert.rejects(submit(c,id(46),o,ctx.revision,one,' '),/سبب/);
  const first=await submit(c,id(46),o,ctx.revision,one,'أعاد قطعة');
  const roses=await stockOf(c,id(1)),marketer=await net(c,o,'marketer');
  const again=await submit(c,id(46),o,ctx.revision,one,'أعاد قطعة');
  assert.deepEqual([again.id,again.replayed],[first.id,true]);
  assert.equal(await stockOf(c,id(1)),roses);assert.equal(await net(c,o,'marketer'),marketer);
  await assert.rejects(submit(c,id(46),o,ctx.revision,[{item_id:rose.item_id,qty:2}],'أعاد قطعة'),/مختلفة/);
  await assert.rejects(submit(c,id(47),o,ctx.revision,one,'أعاد قطعة'),/تغيّرت/,'the old preview no longer applies after a receipt');
 }finally{await c.db.close();}
});

test('the marketer is told of a partial return in her inbox and by push; the captain is told his due changed',async()=>{
 const c=await shop('prnote');
 try{
  await c.raw("insert into push_config(key,value) values('fn_url','https://push.example/fn'),('push_secret','secret') on conflict(key) do update set value=excluded.value");
  await c.raw("insert into native_push_devices(installation_id,app_scope,secret_hash,fcm_token,user_id,binding_id,enabled) values($1,'marketer',$2,'pr-token',$3,$4,true)",[id(900),'a'.repeat(64),id(120),id(901)]);
  const o=await c.place('Mira',id(38),[{product_id:id(1),qty:2,profit:2}]);
  await c.deliver(o);
  const pushes=async()=>c.count("select count(*) n from net.calls where payload->>'marketer_user'=$1 and payload->>'body' like '%مرتجع جزئي%'",[id(120)]);
  const [rose]=await unitShares(c,o),ctx=await c.call('admin','select order_return_context($1)',[o]);
  await submit(c,id(48),o,ctx.revision,[{item_id:rose.item_id,qty:1}],'أعاد قطعة');
  const notice=await c.raw("select title,body from naturecare_private.marketer_notices where member_id=$1 and order_id=$2 and body like 'مرتجع جزئي%'",[c.members.Mira,o]);
  assert.equal(notice.length,1);assert.match(notice[0].body,/Rose × 1/);
  assert.equal(await pushes(),1);
  assert.equal(await c.count("select count(*) n from notifications where audience='captain' and captain_id=$1 and order_id=$2 and title like 'مرتجع جزئي%'",[id(2),o]),1);
  const events=await c.raw("select note from order_events where order_id=$1 and note like 'مرتجع جزئي%'",[o]);
  assert.equal(events.length,1);assert.match(events[0].note,/خُفّض المستحق على الكابتن/);
 }finally{await c.db.close();}
});

test('the console order sheet lists the receipts of a sales order with the returned quantity of each line',async()=>{
 const c=await shop('prsheet');
 try{
  const o=await c.place('Mira',id(39),[{product_id:id(1),qty:2,profit:2}]);
  await c.deliver(o);
  const [rose]=await unitShares(c,o),ctx=await c.call('admin','select order_return_context($1)',[o]);
  await submit(c,id(49),o,ctx.revision,[{item_id:rose.item_id,qty:1}],'أعاد قطعة');
  const d=await c.call('admin','select admin_order_details($1)',[o]);
  assert.equal(d.order_returns.history.length,1);
  assert.equal(Number(d.order_returns.refunded),rose.price);
  assert.deepEqual(d.items.map(i=>[i.returned_qty,i.remaining_qty]),[[1,1]]);
 }finally{await c.db.close();}
});

test('goals counted in units or points leave out the returned pieces',async()=>{
 const c=await shop('prgoal');
 try{
  await c.raw(`insert into marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,metric,minimum_contribution)
   values($1,'Units','prize',100,now()-interval '1 day',now()+interval '5 days',true,'units',1),($2,'Points','prize',1000,now()-interval '1 day',now()+interval '5 days',true,'points',1)`,[id(90),id(91)]);
  const progress=async g=>Number((await c.raw('select (naturecare_private.goal_metric_progress(g,$2)->>$3)::numeric n from marketer_sales_goals g where id=$1',[g,c.members.Mira,'progress']))[0].n);
  const o=await c.place('Mira',id(50),[{product_id:id(1),qty:3,profit:2}]);
  await c.deliver(o);
  assert.deepEqual([await progress(id(90)),await progress(id(91))],[3,15]);
  const [rose]=await unitShares(c,o),ctx=await c.call('admin','select order_return_context($1)',[o]);
  await submit(c,id(51),o,ctx.revision,[{item_id:rose.item_id,qty:1}],'أعاد قطعة');
  assert.deepEqual([await progress(id(90)),await progress(id(91))],[2,10]);
 }finally{await c.db.close();}
});

test('a postponement tells the order\'s marketer in her inbox and by push, once per new date',async()=>{
 const c=await shop('prpost');
 try{
  await c.raw("insert into push_config(key,value) values('fn_url','https://push.example/fn'),('push_secret','secret') on conflict(key) do update set value=excluded.value");
  await c.raw("insert into native_push_devices(installation_id,app_scope,secret_hash,fcm_token,user_id,binding_id,enabled) values($1,'marketer',$2,'pr-token',$3,$4,true)",[id(900),'a'.repeat(64),id(120),id(901)]);
  const o=await c.place('Mira',id(52),[{product_id:id(1),qty:1,profit:2}]);
  await c.call('cap1',"select set_order_status($1,'in_delivery',null)",[o]);
  const notices=async()=>(await c.raw("select body from naturecare_private.marketer_notices where member_id=$1 and order_id=$2 and kind='order' and body like 'أُجّل%' order by created_at,id",[c.members.Mira,o])).map(r=>r.body);
  const pushes=()=>c.count("select count(*) n from net.calls where payload->>'marketer_user'=$1 and payload->>'body' like 'أُجّل%'",[id(120)]);
  const postpone=(reason,shared,from,to,remind,confirmed,request)=>c.call('cap1',
   'select captain_postpone_order($1,$2,null,$3,now()+$4::interval,now()+$5::interval,now()+$6::interval,$7,$8)',[o,reason,shared,from,to,remind,confirmed,request]);
  await postpone('customer_request','الزبون مسافر حتى الخميس','2 days','2 days 3 hours','1 day',true,id(53));
  let list=await notices();
  assert.equal(list.length,1);
  assert.match(list[0],/طلب الزبون/);assert.match(list[0],/الزبون مسافر حتى الخميس/);assert.match(list[0],/مؤكد/);
  assert.equal(await pushes(),1);
  await postpone('customer_request','الزبون مسافر حتى الخميس','2 days','2 days 3 hours','1 day',true,id(53));
  assert.equal((await notices()).length,1,'a retry of the same postponement sends nothing new');
  await postpone('not_available',null,'3 days','3 days 2 hours','2 days',false,id(54));
  list=await notices();
  assert.equal(list.length,2,'a new date is a new notice');assert.match(list[1],/الزبون غير متاح/);
  assert.equal(await pushes(),2);
 }finally{await c.db.close();}
});
