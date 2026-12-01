const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');
test('personal wallet orders: role prices, commissions, wallet holds, zero cash and captain fee settlement',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails=Object.fromEntries(['admin','marketer','supervisor','manager','deputy','captain','stranger'].map(r=>[r,`personal-${r}@test`]));
 const uid=r=>userId(emails[r]);
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const as=async r=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[r])]);};
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const customer={name:'مستلمة',phone:'0933000777',address:'عنوان تفصيلي',note:''};
 const items=JSON.stringify([{product_id:id(1),qty:2}]);let team,area;
 const balance=async r=>{await db.exec('reset role');return Number(await one('select naturecare_private.ledger_balance($1)',[uid(r)]));};
 const quote=async r=>{await as(r);return one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,items]);};
 const place=async(r,key)=>{const q=await quote(r);return one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(key),q.revision,team,area,JSON.stringify(customer),items]);};
 const deliver=async order=>{await as('captain');await one("select set_order_status($1,'in_delivery',null)",[order]);await one('select deliver_order($1,null)',[order]);};
 try{
  await bootstrap(db);for(const e of Object.values(emails)) await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${uid('admin')}');
   insert into products(id,name,price,cost) values('${id(1)}','Rose',100,40);
   insert into warehouses(id,name) values('${id(3)}','Main');
   insert into captains(id,name,email,warehouse_id,auth_user_id,delivery_fee) values('${id(2)}','Captain','${emails.captain}','${id(3)}','${uid('captain')}',0);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',100);`);
  for(const [n,role] of ['marketer','supervisor','manager','deputy'].entries())await db.query("insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values($1,$2,$3,$4,$4,$5)",[uid(role),id(80+n),uid('admin'),role,'091100008'+n]);
  await as('admin');const province=await save('province',null,{name:'Damascus'}),category=await save('category',null,{name:'Care'});
  await save('limits',null,{min:5,max:15});area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});
  await one('select save_captain_areas($1,$2,$3)',[id(2),[area],[]]);
  team=await save('team',null,{name:'Personal team',join_code:'PERSONAL26',supervisor_email:emails.supervisor,default_margin:10});
  await save('product',id(1),{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
  await one('select earnings_save_settings($1::jsonb)',[JSON.stringify({manager_rate:2,deputy_rate:1,enabled:true,personal_orders_enabled:true})]);
  await db.exec('reset role');await db.query('update sales_teams set manager_id=$1,deputy_id=$2 where id=$3',[uid('manager'),uid('deputy'),team]);
  await db.exec('reset role');await db.query('update naturecare_private.staff_accounts set province_id=$1',[province]);
  await as('admin');await one('select staff_assign_marketer($1,$2)',[uid('marketer'),team]);
  await db.exec('reset role');const member=await one('select id from marketer_memberships where auth_user_id=$1',[uid('marketer')]);
  await as('supervisor');await one('select commerce_decide_member($1,true)',[member]);
  for(const role of ['marketer','supervisor','manager','deputy']){
   await as('admin');await one("select earnings_admin_adjust($1,$2,'reward',1000,'رصيد قبول')",[id(200+['marketer','supervisor','manager','deputy'].indexOf(role)),uid(role)]);
  }
  await t.test('all four roles see their own prices; commissions and private data are not leaked',async()=>{
   for(const [r,total] of [['marketer',227],['supervisor',207],['manager',207],['deputy',207]]){
    const q=await quote(r);assert.equal(Number(q.total),total,r);assert.equal(q.items[0].shares,undefined);assert.equal(Number(q.available),1000);
    const c=await one('select personal_order_context($1)',[team]);assert.equal(Number(c.products[0].price),r==='marketer'?110:100);
   }
   await as('stranger');await assert.rejects(one('select personal_order_context()'),/حساب مبيعات/);
   await as('marketer');await assert.rejects(one('select personal_order_quote($1,$2,$3::jsonb)',[id(999),area,items]),/فريق/);
   await db.exec('reset role;set role anon');await assert.rejects(one('select personal_order_context()'),/permission denied/);
  });
  let first;
  await t.test('creation holds full goods + delivery once; lost reply returns the same order',async()=>{
   const q=await quote('marketer');const args=[id(301),q.revision,team,area,JSON.stringify(customer),items];
   first=await one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',args);
   assert.equal(await balance('marketer'),773);
   await as('marketer');assert.equal(await one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',args),first);
   await assert.rejects(one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[...args.slice(0,5),JSON.stringify([{product_id:id(1),qty:1}])]),/بيانات مختلفة/);
   assert.equal(await balance('marketer'),773);
   await as('supervisor');assert.deepEqual(await one('select personal_order_list()'),[],'cannot read another buyer');
   await assert.rejects(one('select personal_order_cancel($1)',[first]),/غير متاح/);
  });
  await t.test('delivery pays others and settles captain fee; no cash collection and no second buyer debit',async()=>{
   await deliver(first);
   assert.deepEqual(await Promise.all(['marketer','supervisor','manager','deputy'].map(balance)),[773,1020,1004,1002]);
   await db.exec('reset role');
   assert.equal(Number(await one('select balance from captain_balances where captain_id=$1',[id(2)])),-7);
   assert.equal(Number(await one('select naturecare_private.custody_balance($1)',[id(2)])),-7);
   assert.equal(Number(await one('select owed_amount from orders where id=$1',[first])),0);
   assert.equal(Number(await one("select count(*) from naturecare_private.custody_entries where kind='collection' and order_id=$1",[first])),0);
   const entry=(await db.query("select * from naturecare_private.custody_entries where order_id=$1",[first])).rows[0];assert.equal(entry.kind,'wallet_delivery_fee');assert.equal(Number(entry.amount),-7);
   await assert.rejects(db.query('update orders set fulfillment_warehouse_id=$1 where id=$2',[id(999),first]),/مصدر مخزون/);
   await as('captain');const overview=await one('select captain_account_overview()');assert.equal(Number(overview.payments.total),0,'fee is not an admin cash receipt');
   await assert.rejects(one('select deliver_order($1,null)',[first]),/جاهز/);
   await db.exec('reset role');assert.equal(Number(await one("select count(*) from captain_payments where wallet_order_id=$1",[first])),1);
  });
  await t.test('supervisor personal order retains manager/deputy shares without own commission',async()=>{
   const before=await Promise.all(['supervisor','manager','deputy'].map(balance));const order=await place('supervisor',302);await deliver(order);
   const after=await Promise.all(['supervisor','manager','deputy'].map(balance));assert.deepEqual(after.map((x,i)=>x-before[i]),[-207,4,2]);
  });
  await t.test('manager/deputy personal orders exclude only the buyer and keep other saved leadership shares',async()=>{
   for(const r of ['manager','deputy']){
    const other=r==='manager'?'deputy':'manager',before=await balance(other),own=await balance(r);const order=await place(r,r==='manager'?303:304);await deliver(order);
    assert.equal(await balance(r),own-207);assert.equal(await balance(other),before+(other==='manager'?4:2));
   }
  });
  await t.test('console breakdown, wallet statement and round closing preserve payment meaning',async()=>{
   await as('admin');const d=await one('select admin_order_details($1)',[first]);
   assert.equal(d.buyer_role,'marketer');assert.equal(d.payment_method,'wallet');assert.equal(Number(d.cash_to_collect),0);
   assert.deepEqual([Number(d.breakdown.supervisor),Number(d.breakdown.manager),Number(d.breakdown.deputy),Number(d.breakdown.company_net)],[20,4,2,114]);
   assert.equal(d.can.edit,false);
   const directory=await one('select admin_order_directory($1::jsonb)',[JSON.stringify({source:'personal_wallet'})]);assert.equal(Number(directory.total),4);
   await as('marketer');const statement=await one('select earnings_my_statement()');assert.equal(statement.entries.find(e=>e.order_no===d.order_no).kind,'personal_order_purchase');
   await as('captain');const r=await one('select captain_round_preview()');assert.equal(Number(r.money.wallet_fees),28);
   const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Damascus'}).format(new Date()),wages=await one("select captain_issue_statement($1,$1,'wages')",[today]);assert.equal(Number(wages.total_in),28);
   await db.exec('reset role');const before=Number(await one('select naturecare_private.custody_balance($1)',[id(2)]));await one('select naturecare_private.rebuild_custody()');assert.equal(Number(await one('select naturecare_private.custody_balance($1)',[id(2)])),before);
   await one('select naturecare_private.personal_restore_validate()');
   assert.equal(Number(await one("select count(*) from naturecare_private.custody_entries where kind='wallet_delivery_fee'")),4);
  });
  await t.test('wallet hold competes with withdrawals and rejects overspend with no orphan order',async()=>{
   await as('marketer');await one('select earnings_request_withdrawal($1,700)',[id(401)]);
   assert.equal(await balance('marketer'),73);
   await assert.rejects(place('marketer',305),/لا يكفي/);
   await db.exec('reset role');assert.equal(Number(await one('select count(*) from order_submissions where actor_id=$1 and request_id=$2',[uid('marketer'),id(305)])),0);
   await as('admin');await one('select earnings_admin_withdrawal($1,false,$2)',[id(401),'إلغاء قبول']);
  });
  await t.test('buyer cancellation releases full hold once and blocks edits from legacy clients',async()=>{
   const before=await balance('marketer'),order=await place('marketer',306);
   await db.exec('reset role');await assert.rejects(db.query('update order_items set qty=3 where order_id=$1',[order]),/محفوظة/);
   await assert.rejects(db.query("update orders set order_source='operations' where id=$1",[order]),/طريقة دفع|محفوظة/);
   await assert.rejects(db.query('update orders set total=1 where id=$1',[order]),/محفوظة/);
   await as('marketer');await one('select personal_order_cancel($1)',[order]);await one('select personal_order_cancel($1)',[order]);
   assert.equal(await balance('marketer'),before);
  });
  await t.test('price/commission changes invalidate an old quote; delivered return reverses saved shares and refunds goods',async()=>{
   const q=await quote('marketer');await db.exec('reset role');await db.query('update commerce_settings set manager_rate=3 where id');
   await as('marketer');await assert.rejects(one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(307),q.revision,team,area,JSON.stringify(customer),items]),/تغيّر/);
   const b=await balance('marketer'),s=await balance('supervisor'),m=await balance('manager');
   await as('admin');await one('select return_order($1,true,$2)',[first,'مرتجع قبول']);
   assert.equal(await balance('marketer'),b+220,'performed delivery fee is retained');assert.equal(await balance('supervisor'),s-20);assert.equal(await balance('manager'),m-4,'saved 2%, not the new 3%');
   await db.exec('reset role');assert.equal(Number(await one('select balance from captain_balances where captain_id=$1',[id(2)])),-28,'earned delivery fees remain settled');
  });
  await t.test('partial returns preserve the original multi-product invoice, saved shares, captain fee and historical warehouse',async()=>{
   await db.exec('reset role');await db.query('insert into products(id,name,price,cost,category_id,app_published) select $1,$2,50,20,category_id,true from products where id=$3',[id(10),'Second',id(1)]);
   await db.query('insert into stock(warehouse_id,product_id,qty) values($1,$2,100)',[id(3),id(10)]);
   await as('admin');await one("select earnings_admin_adjust($1,$2,'reward',1000,'رصيد مرتجع جزئي')",[id(400),uid('marketer')]);
   const mixed=JSON.stringify([{product_id:id(1),qty:2},{product_id:id(10),qty:3}]);
   await as('marketer');const q=await one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,mixed]);
   const order=await one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(401),q.revision,team,area,JSON.stringify(customer),mixed]);await deliver(order);
   const before=await Promise.all(['marketer','supervisor','manager','deputy'].map(balance));
   await db.exec('reset role');await db.query('insert into warehouses(id,name) values($1,$2)',[id(11),'New captain warehouse']);await db.query('update captains set warehouse_id=$1 where id=$2',[id(11),id(2)]);
   await as('admin');let ctx=await one('select personal_return_context($1)',[order]);
   const rose=ctx.items.find(x=>x.name==='Rose'),second=ctx.items.find(x=>x.name==='Second');
   const packet=[id(402),order,ctx.revision,JSON.stringify([{item_id:rose.item_id,qty:1},{item_id:second.item_id,qty:1}]),'قطعتان مرتجعتان',true];
   const receipt=await one('select personal_return_submit($1,$2,$3,$4::jsonb,$5,$6)',packet);assert.equal(Number(receipt.amount),165);assert.equal(receipt.all_returned,false);
   await as('admin');const replay=await one('select personal_return_submit($1,$2,$3,$4::jsonb,$5,$6)',packet);assert.equal(replay.id,receipt.id);assert.equal(replay.replayed,true);
   await assert.rejects(one('select personal_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[...packet.slice(0,4),'سبب مختلف',true]),/بيانات مختلفة/);
   await assert.rejects(one('select personal_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[id(403),...packet.slice(1)]),/تغيّرت كميات/);
   const after=await Promise.all(['marketer','supervisor','manager','deputy'].map(balance));assert.deepEqual(after.map((n,i)=>n-before[i]),[165,-15,-4.5,-1.5]);
   await db.exec('reset role');assert.equal(await one('select status from orders where id=$1',[order]),'delivered');assert.equal(Number(await one('select total from orders where id=$1',[order])),392);assert.equal(Number(await one('select items_total from orders where id=$1',[order])),385);
   assert.equal(Number(await one('select sum(qty) from order_items where order_id=$1',[order])),5);assert.equal(Number(await one('select sum(wallet_returned_qty) from order_items where order_id=$1',[order])),2);
   assert.equal(Number(await one('select count(*) from captain_payments where wallet_order_id=$1',[order])),1);assert.equal(Number(await one('select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(10)])),98);
   assert.equal(Number(await one('select count(*) from stock where warehouse_id=$1',[id(11)])),0,'return never follows the captain to a new warehouse');
   await one('select naturecare_private.personal_restore_validate()');
   await as('admin');const detail=await one('select admin_order_details($1)',[order]);assert.equal(detail.returns.partial,true);assert.equal(Number(detail.returns.net_products),220);assert.equal(detail.return_context.items.find(i=>i.item_id===rose.item_id).remaining_qty,1);
   const report=await one('select commerce_sales_results()');assert.equal(Number(report.margins.find(p=>p.id===id(10)).qty),2,'product report counts unreturned pieces only');
   await as('marketer');const own=(await one('select personal_order_list()')).find(o=>o.id===order);assert.equal(own.state,'partially_refunded');assert.equal(own.returns.history.length,1);assert.equal(Number(own.returns.refunded),165);
   await assert.rejects(one('select personal_return_context($1)',[order]),/الإدارة/);await assert.rejects(one('select personal_return_submit($1,$2,$3,$4::jsonb,$5,$6)',packet),/الإدارة/);
   await as('admin');ctx=await one('select personal_return_context($1)',[order]);
   for(const qty of [0,-1,1.5,2])await assert.rejects(one('select personal_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[id(404),order,ctx.revision,JSON.stringify([{item_id:rose.item_id,qty}]),'كمية غير صالحة',true]),/كمية|المتبقي/);
   await assert.rejects(one('select personal_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[id(405),order,ctx.revision,JSON.stringify([{item_id:rose.item_id,qty:1},{item_id:rose.item_id,qty:1}]),'بند مكرر',true]),/تكرر/);
   await db.exec('reset role');await assert.rejects(db.query('update order_items set wallet_returned_qty=qty where id=$1',[rose.item_id]),/محفوظة|مسار/);await assert.rejects(db.query("update orders set status='returned' where id=$1",[order]),/مسار/);
   await as('admin');const rest=await one('select personal_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[id(406),order,ctx.revision,JSON.stringify([{item_id:second.item_id,qty:1}]),'مرتجع دون جرد',false]);assert.equal(Number(rest.amount),55);
   await one('select return_order($1,true,$2)',[order,'إعادة جميع القطع الباقية']);
   await db.exec('reset role');assert.equal(Number(await one('select sum(amount) from naturecare_private.personal_returns where order_id=$1',[order])),385);
   assert.equal(Number(await one("select sum(amount) from naturecare_private.ledger_entries where order_id=$1 and kind in ('order_profit','order_return')",[order])),0,'all saved shares reversed exactly once after partial then full');
   assert.equal(Number(await one('select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(10)])),99,'non-restocked piece stays outside inventory');
   assert.equal(Number(await one('select sum(amount) from captain_payments where wallet_order_id=$1',[order])),7);await one('select naturecare_private.personal_restore_validate()');
   await as('admin');assert.equal((await one('select personal_return_context($1)',[order])).eligible,false);
   await db.exec('reset role');await db.query('update captains set warehouse_id=$1 where id=$2',[id(3),id(2)]);
  });
  const custodyParity=async()=>{
   await db.exec('reset role');
   const row=(await db.query('select * from captain_balances where captain_id=$1',[id(2)])).rows[0];
   assert.equal(Number(row.balance),Number(await one('select naturecare_private.custody_balance($1)',[id(2)])),'captain balance is the 3.4 custody ledger');
   assert.equal(Number(row.paid_total),Number(await one("select coalesce(sum(amount),0) from captain_payments where captain_id=$1 and kind<>'wallet_fee'",[id(2)])),'wallet fees are not cash payments');
   assert.equal(Number(row.wallet_fees_total),Number(await one("select coalesce(sum(amount),0) from captain_payments where captain_id=$1 and kind='wallet_fee'",[id(2)])));
   assert.equal(Number(row.balance),Number(row.delivered_total)-Number(row.paid_total)-Number(row.wallet_fees_total));
   // Same list total and variance as the unrestricted 004000 expressions.
   const old=(await db.query(`select coalesce((select sum(list_total-coalesce((select sum(i.wallet_returned_qty*i.list_price) from order_items i where i.order_id=o.id),0)) from orders o where o.captain_id=$1 and o.status='delivered'),0) list_total,
    coalesce((select sum(items_total-wallet_refunded_total-list_total+coalesce((select sum(i.wallet_returned_qty*i.list_price) from order_items i where i.order_id=o.id),0)) from orders o where o.captain_id=$1 and o.status='delivered'),0) variance`,[id(2)])).rows[0];
   assert.deepEqual([Number(row.list_total),Number(row.variance)],[Number(old.list_total),Number(old.variance)]);
   return row;
  };
  await t.test('review fixes: 500-character return note, statement label, blank-note full return and wallet fee presentation',async()=>{
   await as('admin');await one("select earnings_admin_adjust($1,$2,'reward',2000,'رصيد مراجعة')",[id(500),uid('marketer')]);
   const mixed=JSON.stringify([{product_id:id(1),qty:2},{product_id:id(10),qty:2}]);
   await as('marketer');const q=await one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,mixed]);
   const order=await one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(501),q.revision,team,area,JSON.stringify(customer),mixed]);await deliver(order);
   await db.exec('reset role');const no=await one('select order_no from orders where id=$1',[order]);
   await db.query("insert into captain_payments(captain_id,amount,note) values($1,3,'دفعة نقدية للاختبار')",[id(2)]);
   await as('admin');const ctx=await one('select personal_return_context($1)',[order]);const rose=ctx.items.find(x=>x.name==='Rose');
   const note='سبب '+'ط'.repeat(496);assert.equal(note.length,500);
   const receipt=await one('select personal_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[id(502),order,ctx.revision,JSON.stringify([{item_id:rose.item_id,qty:1}]),note,true]);
   assert.equal(Number(receipt.amount),110);
   await db.exec('reset role');assert.equal(await one('select note from naturecare_private.personal_returns where id=$1',[receipt.id]),note,'the receipt keeps the full note');
   const reasons=(await db.query('select kind,reason from naturecare_private.ledger_entries where ref_id=$1 order by kind',[receipt.id])).rows;
   assert.deepEqual([...new Set(reasons.map(r=>r.kind))],['order_return','personal_order_refund']);
   for(const r of reasons){assert.ok(r.reason.length<=300,r.reason.length);assert.ok(r.reason.includes('#'+no)&&r.reason.includes(receipt.id),r.reason);}
   const row=await custodyParity();assert.ok(Number(row.paid_total)>=3);assert.ok(Number(row.wallet_fees_total)>0);
   await as('marketer');const st=await one('select earnings_my_statement()');const own=st.entries.filter(e=>e.order_no===no);
   assert.ok(own.some(e=>e.kind==='personal_order_purchase'),'a partially refunded purchase keeps its purchase label');assert.ok(!own.some(e=>e.kind==='personal_order_hold'));
   await as('admin');await one('select return_order($1,true,null)',[order]);
   await db.exec('reset role');assert.equal(await one('select status from orders where id=$1',[order]),'returned');
   assert.deepEqual((await db.query('select note from naturecare_private.personal_returns where order_id=$1 order by created_at',[order])).rows.map(r=>r.note),[note,'مرتجع كامل للكميات المتبقية من لوحة الإدارة']);
   await custodyParity();
   await as('admin');const details=await one("select admin_user_details('captain',$1)",[id(2)]);
   assert.equal(Number(details.account.paid_total),Number(row.paid_total));assert.equal(Number(details.account.wallet_fees_total),Number(row.wallet_fees_total));
   assert.ok(details.payments.some(p=>p.kind==='wallet_fee')&&details.payments.some(p=>p.kind==='payment'));
   const trace=await one('select admin_order_trace($1)',[order]);
   await db.exec('reset role');assert.equal(new Date(trace.collection.last_payment_at).getTime(),new Date(await one("select max(created_at) from captain_payments where captain_id=$1 and kind<>'wallet_fee'",[id(2)])).getTime());
   await one('select naturecare_private.personal_restore_validate()');
  });
  await t.test('review fixes: an order placed while its area has no captain waits, is assigned with its saved fee and settles once',async()=>{
   await as('admin');const quiet=await save('area',null,{name:'Kafr Souseh',province_id:await one('select province_id from delivery_areas where id=$1',[area]),delivery_fee:9});
   await as('marketer');const q=await one('select personal_order_quote($1,$2,$3::jsonb)',[team,quiet,items]);assert.equal(Number(q.total),229);
   const order=await one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(520),q.revision,team,quiet,JSON.stringify(customer),items]);
   await db.exec('reset role');assert.deepEqual(Object.values((await db.query('select status,captain_id from orders where id=$1',[order])).rows[0]),['new',null]);
   await as('admin');const ops=await one('select commerce_operations_summary()');assert.ok(ops.waiting.some(w=>w.id===order));assert.ok(Number(ops.waiting_count)>=1);
   await assert.rejects(one('select assign_order($1,$2)',[order,id(2)]),/كابتن المنطقة/,'only the area captain');
   await one('select save_captain_areas($1,$2,$3)',[id(2),[quiet],[]]);
   await one('select assign_order($1,$2)',[order,id(2)]);
   await db.exec('reset role');const assigned=(await db.query('select status,captain_id,delivery_fee,total from orders where id=$1',[order])).rows[0];
   assert.deepEqual([assigned.status,assigned.captain_id,Number(assigned.delivery_fee),Number(assigned.total)],['assigned',id(2),9,229],'the saved fee and wallet total are kept');
   await as('admin');assert.ok(!(await one('select commerce_operations_summary()')).waiting.some(w=>w.id===order));
   await db.exec('reset role');const before=Number(await one('select naturecare_private.custody_balance($1)',[id(2)]));
   await deliver(order);
   await db.exec('reset role');assert.equal(Number(await one('select sum(amount) from captain_payments where wallet_order_id=$1',[order])),9);
   assert.equal(Number(await one('select naturecare_private.custody_balance($1)',[id(2)])),before-9,'only the fee settles; no cash collection');
   assert.equal(Number(await one("select count(*) from naturecare_private.custody_entries where order_id=$1 and kind='collection'",[order])),0);
   await custodyParity();
  });
  await t.test('review fixes: price requests and reassignment after reservation are refused up front; receipts are append-only; a lost-reply retry survives the account check',async()=>{
   await db.exec('reset role');await db.query("insert into captains(id,name,email,warehouse_id,delivery_fee) values($1,'Second captain','second-captain@test',$2,0)",[id(21),id(3)]);
   const order=await place('marketer',530);
   await as('captain');await assert.rejects(one("select request_price_change($1,100,'تعديل')",[order]),/مدفوع من الرصيد/);
   await one("select set_order_status($1,'in_delivery',null)",[order]);
   await as('admin');await assert.rejects(one("select admin_order_reassign($1,$2,'تحويل الطلب')",[order,id(21)]),/بدأ توصيل الطلب الشخصي/);
   await assert.rejects(one('select assign_order($1,$2)',[order,id(2)]),/حجز مخزونه/);
   await db.exec('reset role');assert.equal(Number(await one('select count(*) from price_requests where order_id=$1',[order])),0);
   const balanceBefore=await balance('marketer');await as('admin');await one('select cancel_order($1,$2)',[order,'إلغاء مراجعة']);
   assert.equal(await balance('marketer'),balanceBefore+227,'cancelling releases the full hold');
   await db.exec('reset role');
   await assert.rejects(db.query("update naturecare_private.personal_returns set note='تعديل' where true"),/لا تُعدَّل/);
   await assert.rejects(db.query('delete from naturecare_private.personal_return_items where true'),/لا تُعدَّل/);
   assert.equal(Number(await one("select count(*) from pg_indexes where schemaname='naturecare_private' and indexname='personal_return_items_item'")),1);
   // The restore check still refuses a line whose returned quantity no longer matches its receipts.
   await db.exec("begin;set local session_replication_role='replica'");
   try{await db.query('update order_items set wallet_returned_qty=0 where id=(select item_id from naturecare_private.personal_return_items limit 1)');
    await db.exec("set local session_replication_role='origin'");await assert.rejects(one('select naturecare_private.personal_restore_validate()'),/لا تطابق/);
   }finally{await db.exec('rollback');}
   await one('select naturecare_private.personal_restore_validate()');
   const q=await quote('marketer');const args=[id(531),q.revision,team,area,JSON.stringify(customer),items];
   const placed=await one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',args);
   await db.exec('reset role');await db.query("update marketer_memberships set status='suspended' where auth_user_id=$1",[uid('marketer')]);
   try{
    await as('marketer');assert.equal(await one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',args),placed,'a lost-reply retry returns the accepted order');
    await assert.rejects(one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[...args.slice(0,5),JSON.stringify([{product_id:id(1),qty:1}])]),/بيانات مختلفة/);
    await assert.rejects(one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(532),...args.slice(1)]),/حساب مبيعات/,'a new submission still needs an active account');
   }finally{await db.exec('reset role');await db.query("update marketer_memberships set status='approved' where auth_user_id=$1",[uid('marketer')]);}
   await as('marketer');await one('select personal_order_cancel($1)',[placed]);
  });
  await t.test('turning purchases off blocks new spending but permits cancellation and resolving accepted submissions',async()=>{
   const order=await place('marketer',308),q=await quote('marketer');
   await as('admin');await one('select earnings_save_settings($1::jsonb)',[JSON.stringify({personal_orders_enabled:false})]);
   await as('marketer');assert.equal((await one('select personal_order_context($1)',[team])).enabled,false);
   await assert.rejects(one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,items]),/غير مفعل/);
   await one('select personal_order_cancel($1)',[order]);
   await assert.rejects(one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(309),q.revision,team,area,JSON.stringify(customer),items]),/غير مفعل/);
  });
 }finally{await db.close();}
});
