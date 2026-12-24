// Console read models on the real migration chain (owner batch, console items 1, 2 and 5): pickup requests filtered
// by captain, province and status on the server; the home trends per Damascus day; and the low-stock transfer draft.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('console insights: pickup filters, home trends and low-stock transfer draft',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const admin='insights-admin@test',member='insights-member@test',stranger='insights-other@test';
 const as=async email=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email)]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 // Yesterday's Damascus midnight: the start of the "yesterday up to this time" window at any time of day.
 const yesterdayStart="(((now() at time zone 'Asia/Damascus')::date-1)::timestamp at time zone 'Asia/Damascus')";
 // PGlite takes the time from Date.now, so a step can run at a chosen Damascus time of day on today's date.
 const atDamascus=async(clock,step)=>{
  const target=Number(await one(`select extract(epoch from ((now() at time zone 'Asia/Damascus')::date+$1::time) at time zone 'Asia/Damascus')*1000`,[clock]));
  const real=Date.now,shift=target-real();
  Date.now=()=>real()+shift;
  try{return await step();}finally{Date.now=real;}
 };
 try{
  await bootstrap(db);
  for(const email of [admin,member,stranger])await seedAccount(db,email);
  await db.exec(`insert into admins(email,auth_user_id) values('${admin}','${userId(admin)}');
   insert into warehouses(id,name,is_main) values('${id(3)}','مستودع سامي',false),('${id(5)}','مستودع نور',false);
   insert into captains(id,name,phone,email,warehouse_id,delivery_fee) values
    ('${id(2)}','سامي','0944000001','cap1@test','${id(3)}',0),('${id(6)}','نور','0944000002','cap2@test','${id(5)}',0);
   insert into delivery_provinces(id,name) values('${id(10)}','دمشق'),('${id(11)}','حلب');
   insert into delivery_areas(id,name,province_id,captain_id,delivery_fee) values('${id(12)}','المزة','${id(10)}','${id(2)}',0),('${id(13)}','الشهباء','${id(11)}','${id(6)}',0);`);
  // The migration chain seeds the one main warehouse.
  const main=(await db.query('select id from warehouses where is_main')).rows[0].id;
  // Pickups written directly: the request flow itself is covered by withdrawal-delivery.test.cjs.
  const pickup=(n,{captain=null,area=null,status='pending',cancelled=false,amount=50000,days=0}={})=>db.query(
   `insert into naturecare_private.withdrawals(id,user_id,amount,fee,status,area_id,captain_id,cancelled_by_owner,requested_at,decided_at)
    values($1,$2,$3,5000,$4,$5,$6,$7,now()-make_interval(days=>$8),case when $4='pending' then null else now() end)`,
   [id(n),userId(member),amount,status,area,captain,cancelled,days]);
  await pickup(401,{captain:id(2),area:id(12)});
  await pickup(402,{area:id(12),amount:20000});
  await pickup(403,{captain:id(6),area:id(13),status:'paid',days:400});
  await pickup(404,{captain:id(6),area:id(13),status:'rejected'});
  await pickup(405,{area:id(13),status:'rejected',cancelled:true});

  await t.test('pickups filter on the server and the call without arguments still returns all history',async()=>{
   await as(admin);
   const all=await one('select earnings_admin_pickups()');
   assert.equal(all.requests.length,5);assert.equal(all.total,5);
   assert.deepEqual([all.counts.all,all.counts.pending,all.counts.unassigned,all.counts.paid,all.counts.rejected,all.counts.cancelled],[5,2,1,1,1,1]);
   assert.deepEqual([Number(all.counts.pending_amount),Number(all.counts.pending_net)],[70000,60000]);
   const ids=r=>r.requests.map(x=>x.id).sort();
   const call=(captain,province,status)=>one('select earnings_admin_pickups($1,$2,$3)',[captain,province,status]);
   assert.deepEqual(ids(await call(id(6),null,null)),[id(403),id(404)],'by the captain who has or delivered it');
   const aleppo=await call(null,id(11),null);
   assert.deepEqual(ids(aleppo),[id(403),id(404),id(405)],'by the province of the request area');
   assert.equal(aleppo.counts.all,3,'counts follow captain and province');
   assert.deepEqual(ids(await call(null,null,'unassigned')),[id(402)]);
   assert.deepEqual(ids(await call(null,null,'cancelled')),[id(405)]);
   assert.deepEqual(ids(await call(null,null,'rejected')),[id(404)],'an owner cancellation is not a rejection');
   const old=await call(id(6),id(11),'paid');
   assert.deepEqual(ids(old),[id(403)],'a request older than any loaded page is still found');
   assert.equal(old.counts.all,2,'status tabs count the captain and province set, not the status');
   assert.deepEqual(old.filters,{captain:id(6),province:id(11),status:'paid'});
   assert.ok(old.filter_captains.some(c=>c.id===id(6)));
   await assert.rejects(call(null,null,'lost'),/حالة طلب القبض غير معروفة/);
   await as(stranger);
   await assert.rejects(one('select earnings_admin_pickups()'),/يلزم حساب الإدارة/);
   await assert.rejects(call(null,null,'paid'),/يلزم حساب الإدارة/);
  });

  await t.test('home trends count orders and captain cash per Damascus day',async()=>{
   await db.exec('reset role');
   await db.exec(`insert into orders(customer_name,customer_phone,status,created_at,delivered_at) values
    ('أ','0933000001','delivered',now()-interval '2 days',now()-interval '1 day'),
    ('ب','0933000002','new',now(),null),('ج','0933000003','new',now()-interval '40 days',null);
    insert into captain_payments(captain_id,amount,kind,created_at) values('${id(2)}',30000,'payment',now()),('${id(2)}',20000,'payment',now()-interval '3 days');`);
   await as(admin);
   const trend=await one('select admin_home_trends(14)');
   assert.equal(trend.series.length,14);
   assert.equal(trend.series.at(-1).day,trend.to);
   const sum=key=>trend.series.reduce((total,row)=>total+Number(row[key]),0);
   assert.deepEqual([sum('created'),sum('delivered'),sum('collected'),sum('payments')],[2,1,50000,2],'only payments from the last 14 days count; older orders stay out');
   assert.deepEqual([Number(trend.totals.created),Number(trend.totals.created_delivered),Number(trend.totals.collected)],[2,1,50000]);
   assert.equal((await one('select admin_home_trends(500)')).series.length,60,'the span is bounded');
   await as(stranger);await assert.rejects(one('select admin_home_trends()'),/غير مسموح/);
  });

  await t.test('home trends split the period by where each order stands, each part matching the orders list it opens',async()=>{
   await db.exec('reset role');
   const o=n=>id(700+n);
   await db.exec(`insert into orders(id,customer_name,customer_phone,status,created_at,delivered_at) values
    ('${o(1)}','د','0933000004','assigned',now(),null),('${o(2)}','ه','0933000005','in_delivery',now()-interval '1 hour',null),
    ('${o(3)}','و','0933000006','other',now()-interval '3 days',null),('${o(4)}','ز','0933000007','no_answer',now()-interval '4 days',null),
    ('${o(5)}','ح','0933000008','cancelled',now()-interval '5 days',null),('${o(6)}','ط','0933000009','returned',now()-interval '6 days',null),
    ('${o(7)}','ي','0933000010','new',${yesterdayStart},null),('${o(8)}','ك','0933000011','new',now()-interval '23 hours',null),
    ('${o(9)}','ل','0933000012','delivered',now()-interval '3 days',${yesterdayStart}),
    ('${o(10)}','م','0933000013','delivered',now()-interval '3 days',now()-interval '23 hours'),('${o(11)}','ن','0933000014','closed',now()-interval '2 days',null);
    insert into naturecare_private.order_followups(order_id,captain_id,kind,status,due_at,deliver_from,deliver_to) values
     ('${o(2)}','${id(2)}','postpone','open',now(),now()+interval '1 day',now()+interval '2 days'),
     ('${o(4)}','${id(2)}','postpone','open',now(),now()+interval '1 day',now()+interval '2 days'),
     ('${o(1)}','${id(2)}','postpone','done',now(),now()+interval '1 day',now()+interval '2 days'),
     ('${o(5)}','${id(2)}','postpone','open',now(),now()+interval '1 day',now()+interval '2 days'),
     ('${o(7)}','${id(2)}','call','open',now(),null,null);
    insert into captain_payments(captain_id,amount,kind,created_at) values('${id(2)}',15000,'payment',${yesterdayStart}),('${id(2)}',7000,'payment',now()-interval '23 hours');`);
   await as(admin);
   const trend=await one('select admin_home_trends(14)');
   // «closed» is the customer's phone off: the order is still in hand, so it is moving, never ended.
   assert.deepEqual(trend.split,{delivered:3,moving:6,postponed:2,ended:2},'orders created in the period, by where each stands now; a closed follow-up or a call is not a postponement, and a phone off has not ended the order');
   assert.equal(trend.split.delivered+trend.split.moving+trend.split.postponed+trend.split.ended,Number(trend.totals.created));
   for(const part of ['delivered','moving','postponed','ended']){
    const list=await one('select admin_order_directory($1::jsonb,50,0)',[JSON.stringify({statuses:[part],from:trend.from})]);
    assert.equal(Number(list.total),trend.split[part],part+': the bar and the orders list it opens agree');
   }
   assert.deepEqual(trend.yesterday,{created:1,delivered:2,collected:15000},'yesterday up to this hour, not the whole day');
  });

  await t.test('yesterday is cut at this time of day whatever the hour, just after midnight included',async()=>{
   // At each time, rows at the window's edges are added and the figures must move by the rows inside it only.
   const figures=async()=>{await as(admin);return (await one('select admin_home_trends(14)')).yesterday;};
   let n=800;
   for(const clock of ['00:00:20','12:00:00','23:59:40'])await atDamascus(clock,async()=>{
    const before=await figures();
    const inside=[yesterdayStart,`${yesterdayStart}+(now()-interval '1 day'-${yesterdayStart})/2`,"now()-interval '1 day'"];
    // A minute after this time yesterday: still outside when the query comes a few seconds later on a slow machine.
    const outside=[`${yesterdayStart}-interval '1 second'`,"now()-interval '1 day'+interval '1 minute'"];
    const order=at=>`('${id(n)}','ع','09330009${String(n++).slice(-2)}','delivered',${at},${at})`;
    // Each payment has its own amount: the same captain paying the same amount twice within seconds is refused.
    const paid=(at,amount)=>`('${id(2)}',${amount},'payment',${at})`,amounts=inside.map((_,i)=>1000*n+i);
    await db.exec('reset role');
    await db.exec(`insert into orders(id,customer_name,customer_phone,status,created_at,delivered_at) values ${[...inside,...outside].map(order).join(',')};
     insert into captain_payments(captain_id,amount,kind,created_at) values ${[...inside.map((at,i)=>paid(at,amounts[i])),...outside.map((at,i)=>paid(at,500000+n+i))].join(',')};`);
    const after=await figures();
    assert.deepEqual([after.created-before.created,after.delivered-before.delivered,Number(after.collected)-Number(before.collected)],[3,3,amounts.reduce((a,b)=>a+b)],
     clock+' in Damascus: from yesterday\'s midnight up to this time yesterday, nothing before or after');
   });
  });

  await t.test('low-stock draft lists the warehouse products at or under the threshold with a restoring quantity',async()=>{
   await db.exec('reset role');
   await db.exec(`insert into products(id,name,price,active) values('${id(21)}','زيت',1,true),('${id(22)}','صابون',1,true),('${id(23)}','كريم',1,true),('${id(24)}','قديم',1,false);
    insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(21)}',0),('${id(3)}','${id(22)}',2),('${id(3)}','${id(23)}',9),('${id(3)}','${id(24)}',0),
     ('${main}','${id(21)}',40),('${main}','${id(22)}',1);`);
   await as(admin);
   const draft=await one('select admin_low_stock_draft($1)',[id(3)]);
   assert.equal(draft.threshold,3);
   assert.deepEqual([draft.source_id,draft.warehouse_id,draft.total],[main,id(3),2]);
   assert.deepEqual(draft.captains.map(c=>c.id),[id(2)]);
   assert.deepEqual(draft.items.map(i=>[i.name,i.available,i.source_available,i.suggested]),[['زيت',0,40,4],['صابون',2,1,2]],
    'inactive products stay out; each suggestion lifts the product above the threshold');
   const directory=await one('select admin_inventory_warehouses()');
   assert.equal(directory.find(w=>w.id===id(3)).low,draft.total,'the draft matches the low count the directory shows');
   await assert.rejects(one('select admin_low_stock_draft($1)',[main]),/مصدر المناقلات/);
   await assert.rejects(one('select admin_low_stock_draft($1)',[id(99)]),/غير موجود/);
   await as(stranger);await assert.rejects(one('select admin_low_stock_draft($1)',[id(3)]),/غير مسموح/);
  });
 }finally{await db.close();}
});
