// One rule for low stock (console finding 36) on the real migration chain: the home alert, the warehouse header, the
// list filter, the transfer draft and «ينفد قريبًا» across all warehouses read the same positions, and a product no
// warehouse ever received is its own class. The days left are the catalogue forecast's own (catalogue-planning.js).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('one low-stock rule for the home, the warehouse header, the list and the run-out page',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const admin='rule-admin@test',stock='rule-stock@test',orders='rule-orders@test',stranger='rule-stranger@test';
 const as=async(email,rpc='')=>{
  await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path',$2,false),set_config('request.method','POST',false)",[claims(email),rpc?'/rpc/'+rpc:'']);
 };
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const sql=async(q,a)=>{await db.exec('reset role');return db.query(q,a);};
 const page=(warehouse,state,rest={})=>one('select admin_inventory_page($1,$2,$3,$4,$5,$6,$7)',[warehouse,rest.search||'',rest.category||null,state,rest.sort||'name',rest.offset||0,rest.limit||50]);
 const runout=(args={})=>one('select admin_stock_runout($1,$2,$3,$4,$5,$6,$7)',[args.warehouse||null,args.search||'',args.category||null,args.state||'short',args.sort||'urgent',args.offset||0,args.limit||50]);
 const names=r=>r.rows.map(x=>x.name);
 try{
  const definitions=async()=>(await db.query(`select p.oid::regprocedure::text name,pg_get_functiondef(p.oid) body,p.proacl::text acl
    from pg_proc p where p.proname in ('attention_base','admin_inventory_page_before_packs')
      or p.oid = 'public.admin_inventory_warehouses()'::regprocedure order by 1`)).rows;
  let before;
  await bootstrap(db,{beforeMigration:async file=>{if(file.endsWith('_stock_low_rule.sql'))before=await definitions();}});
  for(const email of [admin,stock,orders,stranger])await seedAccount(db,email);
  const main=await one('select id from warehouses where is_main');
  const W1=id(3),W2=id(5),cat=id(9),P=n=>id(20+n);
  await db.exec(`insert into admins(email,auth_user_id,perms) values('${admin}','${userId(admin)}',null),
    ('${stock}','${userId(stock)}',array['console:stock:read']),('${orders}','${userId(orders)}',array['console:orders:read']);
   insert into warehouses(id,name,is_main) values('${W1}','مستودع سامي',false),('${W2}','مستودع نور',false);
   insert into commerce_settings(id,supervisor_min,supervisor_max) values(true,0,0) on conflict do nothing;
   insert into product_categories(id,name) values('${cat}','العناية');
   insert into products(id,name,price,active,app_published,category_id) values
    ('${P(1)}','زيت',1,true,true,'${cat}'),('${P(2)}','صابون',1,true,true,null),('${P(3)}','كريم',1,true,true,null),
    ('${P(4)}','موقوف',1,false,false,null),('${P(5)}','جديد',1,true,true,null),('${P(6)}','نافد',1,true,true,null),
    ('${P(7)}','مسودة',1,true,false,null),('${P(8)}','مؤرشف',1,true,false,null);
   update products set archived_at=now() where id='${P(8)}';
   insert into stock(warehouse_id,product_id,qty) values
    ('${main}','${P(1)}',40),('${W1}','${P(1)}',0),
    ('${main}','${P(2)}',30),('${W1}','${P(2)}',6),('${W2}','${P(2)}',20),
    ('${main}','${P(3)}',9),('${W1}','${P(3)}',9),
    ('${W1}','${P(4)}',0),('${main}','${P(6)}',0),('${W2}','${P(6)}',0),
    ('${W1}','${P(7)}',2),('${W1}','${P(8)}',0);`);
  // Fixture rows only: a reservation, sales and a transfer on the way, without replaying their whole journeys.
  let n=5000;
  const sale=(product,warehouse,qty,daysAgo)=>{const o=id(n++),i=id(n++);return `
   insert into orders(id,customer_name,customer_phone,status,created_at,delivered_at,fulfillment_warehouse_id) values('${o}','ع','0933000900','delivered',
     now()-make_interval(days=>${daysAgo}),(((now() at time zone 'Asia/Damascus')::date-${daysAgo})::timestamp+interval '1 minute') at time zone 'Asia/Damascus',${warehouse?`'${warehouse}'`:'null'});
   insert into order_items(id,order_id,product_id,qty,unit_price,list_price) values('${i}','${o}','${product}',${qty},1,1);`;};
  const held=id(n++);
  await db.exec(`set session_replication_role=replica;
   insert into orders(id,customer_name,customer_phone,status) values('${held}','ع','0933000901','assigned');
   insert into stock_reservations(order_id,warehouse_id,product_id,qty) values('${held}','${W1}','${P(2)}',4);
   ${[30,20,10,6,3].map(d=>sale(P(2),W1,3,d)).join('')}${sale(P(2),W1,2,0)}${[25,5].map(d=>sale(P(1),main,4,d)).join('')}
   insert into naturecare_private.order_return_items(return_id,item_id,qty,unit_price)
     select '${id(4999)}',id,1,1 from order_items where product_id='${P(2)}' order by id limit 1;
   insert into stock_transfers(id,source_id,destination_id,source_name,destination_name,captain_name,note,revision,status,shipping_reference,dispatched_at,dispatched_by)
     values('${id(4900)}','${main}','${W1}','المستودع الرئيسي','مستودع سامي','سامي','',1,'in_transit','س 1',now(),'${userId(admin)}');
   insert into stock_transfer_items(transfer_id,product_id,name,requested,prepared,shipped) values('${id(4900)}','${P(1)}','زيت',7,7,7);
   set session_replication_role=origin;`);
  // Positions at or under the limit of 3, products the rule covers only: W1 holds oil 0, soap 6-4=2, draft 2.
  const SHORT={[main]:['نافد'],[W1]:['زيت','صابون','مسودة'],[W2]:['نافد']};

  await t.test('the warehouse header, its list filter and the transfer draft show the same products',async()=>{
   await as(admin);
   const directory=await one('select admin_inventory_warehouses()');
   for(const w of [main,W1,W2]){
    const row=directory.find(x=>x.id===w),list=await page(w,'short');
    assert.deepEqual(names(list),SHORT[w]);
    assert.deepEqual([row.low,list.total],[SHORT[w].length,SHORT[w].length],'the header number is the number of rows its filter opens');
    const out=await page(w,'out'),low=await page(w,'low'),none=await page(w,'none');
    assert.deepEqual([row.out,row.none],[out.total,none.total]);
    assert.equal(out.total+low.total,list.total,'out and low together are the header number');
    assert.ok(out.rows.every(r=>r.state==='out'&&r.available<=0)&&low.rows.every(r=>r.state==='low'&&r.available>0));
    assert.ok(none.rows.every(r=>r.state==='none'));
   }
   assert.deepEqual(names(await page(main,'none')),['جديد','مسودة'],'never stocked here: neither out nor low');
   const draft=await one('select admin_low_stock_draft($1)',[W1]);
   assert.deepEqual(draft.items.map(i=>i.name).sort(),SHORT[W1].slice().sort());
  });

  await t.test('«ينفد قريبًا» lists every product short somewhere, with its warehouses, sales and an honest days-left',async()=>{
   await as(admin);
   const r=await runout();
   assert.deepEqual(names(r),['نافد','صابون','زيت','مسودة'],'nowhere available first, then the nearest day, then what sells most');
   assert.deepEqual([r.threshold,r.total,r.counts],[3,4,{all:6,short:4,out:1,low:3,none:1,ok:1}]);
   const by=Object.fromEntries(r.rows.map(x=>[x.name,x])),cell=(row,w)=>row.warehouses.find(x=>x.id===w);
   assert.deepEqual([by['نافد'].state,by['نافد'].available,by['نافد'].out_in,by['نافد'].days_left,by['نافد'].days_reason],['out',0,2,null,'no_sales']);
   const soap=by['صابون'];
   assert.deepEqual([soap.state,soap.available,soap.short_in,soap.out_in,soap.sold_7,soap.sold_28],['low',52,1,0,8,14],'today is part of the 7 and 28 days');
   assert.deepEqual(r.warehouses,[{id:main,name:'المستودع الرئيسي',main:true},{id:W1,name:'مستودع سامي',main:false},{id:W2,name:'مستودع نور',main:false}]);
   assert.deepEqual(soap.warehouses.map(x=>[x.id,x.available,x.reserved,x.state]),[[main,30,0,'ok'],[W1,2,4,'low'],[W2,20,0,'ok']]);
   assert.deepEqual([cell(soap,W1).days_left,soap.nearest_days,soap.days_left,soap.days_reason],[4,4,111,null]);
   const oil=by['زيت'];
   assert.deepEqual([oil.state,oil.available,oil.out_in,oil.incoming,cell(oil,W1).incoming,oil.sold_7,oil.sold_28],['low',40,1,7,7,4,8]);
   assert.deepEqual([oil.days_left,oil.days_reason],[null,'few_orders'],'two orders are not enough to name a day');
   assert.deepEqual([oil.category,oil.published,by['مسودة'].published],['العناية',true,false]);
   const none=await runout({state:'none'});
   assert.deepEqual(none.rows.map(x=>[x.name,x.state,x.available,x.warehouses,x.days_reason]),[['جديد','none',0,[],'no_sales']]);
   assert.deepEqual(names(await runout({state:'all',sort:'name'})),['جديد','زيت','صابون','كريم','مسودة','نافد']);
   assert.deepEqual(names(await runout({state:'all',sort:'sold'})).slice(0,2),['صابون','زيت']);
  });

  await t.test('the days left are exactly the catalogue forecast of each warehouse',async()=>{
   await as(admin);
   const {forecast}=await import('../catalogue-planning.js');
   const launch=await one('select admin_catalogue_launch()'),r=await runout({state:'all'});
   let known=0;
   for(const row of r.rows)for(const c of row.warehouses){
    const m=launch.metrics.find(x=>x.pid===row.product_id&&x.wid===c.id)||{pid:row.product_id,wid:c.id,qty:0,reserved:0,orders:0,units:0,first_sale:null};
    assert.equal(c.days_left,forecast({},m,launch).days,row.name+' '+c.id);
    if(c.days_left!=null)known++;
   }
   assert.equal(known,1,'the comparison covers a warehouse with a day');
  });

  await t.test('one warehouse, search, category, pages and an unknown state',async()=>{
   await as(admin);
   for(const w of [main,W1,W2]){
    const r=await runout({warehouse:w,sort:'name'}),row=(await one('select admin_inventory_warehouses()')).find(x=>x.id===w);
    assert.deepEqual(names(r),SHORT[w]);
    assert.deepEqual([r.counts.short,r.counts.out,r.counts.none],[row.low,row.out,row.none],'the page of one warehouse is its header');
    assert.ok(r.rows.every(x=>x.warehouses.length===1&&x.warehouses[0].id===w));
   }
   assert.deepEqual(names(await runout({search:' صابو '})),['صابون']);
   const c=await runout({category:cat});
   assert.deepEqual([names(c),c.counts.short,c.counts.all],[['زيت'],1,1],'the counts follow the search and the category');
   const first=await runout({limit:3}),rest=await runout({limit:3,offset:3});
   assert.deepEqual([first.total,...names(first),...names(rest)],[4,'نافد','صابون','زيت','مسودة']);
   await assert.rejects(runout({state:'nothing'}),/حالة المخزون غير معروفة/);
   await assert.rejects(runout({warehouse:id(99)}),/المستودع غير موجود/);
  });

  // Red step, run in a scratch copy against 243f9ebb, before both compared names with the helpers of
  // 20261231030000_console_search.sql: «مسوده» found nothing.
  await t.test('the run-out page and the warehouse list find a product however its name is typed',async()=>{
   await as(admin);
   for(const [typed,found] of [['مسوده','مسودة'],['مُسْوَدَّة','مسودة'],['صـابون','صابون'],['\u200fزيت ','زيت'],[P(2),'صابون']]){
    assert.deepEqual(names(await runout({search:typed})),[found],typed);
    assert.deepEqual(names(await page(W1,'short',{search:typed})),[found],typed);
   }
   for(const signs of ['%','_','.*','(','لا شيء'])assert.deepEqual([(await runout({search:signs,state:'all'})).total,(await page(W1,'all',{search:signs})).total],[0,0],signs);
  });

  await t.test('the home alert is the number the page opens on, and follows the setting',async()=>{
   const low=async()=>{await as(admin);return (await one('select admin_attention()')).items.find(x=>x.id==='low_stock');};
   let item=await low();
   assert.deepEqual([item.count,item.out,item.never,item.threshold,item.route,item.filter],[4,1,1,3,'stock',{page:'runout',state:'short'}]);
   assert.equal(item.names,'نافد، مسودة، زيت، صابون','the emptiest first');
   assert.ok(!item.names.includes('جديد'),'a product no warehouse received is not running out');
   await sql("update settings set value='9' where key='low_stock'");
   item=await low();
   const r=await runout(),directory=await one('select admin_inventory_warehouses()');
   assert.deepEqual([item.count,item.threshold,r.counts.short,r.threshold],[5,9,5,9],'raising the limit moves the alert and the page together');
   assert.equal(directory.find(x=>x.id===W1).low,(await page(W1,'short')).total);
   await sql("update settings set value='3' where key='low_stock'");
  });

  await t.test('only the stock section reads it',async()=>{
   await as(stock,'admin_stock_runout');
   assert.equal((await runout()).total,4);
   await as(orders,'admin_stock_runout');await assert.rejects(runout(),/لا صلاحية لقراءة المستودعات/);
   await as(stranger,'admin_stock_runout');await assert.rejects(runout(),/لا صلاحية لقراءة المستودعات/);
   await db.exec('reset role;set role anon');await assert.rejects(runout(),/permission denied/);
  });

  // Red step, run against 9bf7526c before the fix: nearest_days was [null, 1, 12] instead of [1, 1, 12], because only the
  // short warehouses were read, and «بطيء» (12 days) stood before «سريع» (1 day).
  await t.test('the product that runs out first comes first, whichever warehouse sells it',async()=>{
   // «سريع» sells five a day from a warehouse still above the limit; its short warehouse sells nothing. «معلّق» has nothing
   // free in one warehouse (more held than it has) and one piece in another.
   await db.exec(`reset role;set session_replication_role=replica;
    insert into products(id,name,price,active,app_published) values('${P(11)}','سريع',1,true,true),('${P(12)}','بطيء',1,true,true),('${P(13)}','معلّق',1,true,true);
    insert into stock(warehouse_id,product_id,qty) values('${W1}','${P(11)}',2),('${W2}','${P(11)}',5),('${W1}','${P(12)}',2),('${main}','${P(12)}',50),('${W1}','${P(13)}',1),('${W2}','${P(13)}',1);
    insert into stock_reservations(order_id,warehouse_id,product_id,qty) values('${held}','${W1}','${P(13)}',4);
    ${[30,20,10].map(d=>sale(P(11),W2,50,d)).join('')}${[[30,2],[20,2],[10,1]].map(([d,q])=>sale(P(12),W1,q,d)).join('')}
    set session_replication_role=origin;`);
   await as(admin);
   const r=await runout(),by=Object.fromEntries(r.rows.map(x=>[x.name,x]));
   assert.deepEqual([by['سريع'].nearest_days,by['سريع'].days_left,by['بطيء'].nearest_days],[1,1,12],'the soonest of all its warehouses');
   assert.deepEqual(names(r).slice(0,4),['نافد','سريع','صابون','بطيء']);
   assert.deepEqual([by['معلّق'].state,by['معلّق'].out_in],['low',1],'one warehouse still has a piece to give');
  });

  // Characterization: both count the free pieces of each warehouse and never the sum. With the sum in attention_base (tried
  // in a scratch copy) the alert said 2 out and the page 1.
  await t.test('the home alert and the run-out page agree when one warehouse holds more pieces than it has',async()=>{
   // «معلّق» above: -3 in one warehouse, 1 in another. The sum is below zero, but one warehouse still has a piece to give.
   await as(admin);
   const r=await runout(),home=(await one('select admin_attention()')).items.find(x=>x.id==='low_stock'),held=r.rows.find(x=>x.name==='معلّق');
   assert.deepEqual([held.available,held.warehouses.map(w=>w.available).sort((a,b)=>a-b)],[-2,[-3,1]]);
   assert.deepEqual([home.count,home.out],[r.counts.short,r.counts.out]);
   assert.equal(home.out,1,'only «نافد» is nowhere');
  });

  await t.test('the home alert names the five emptiest, however many are short',async()=>{
   await as(admin);
   const home=(await one('select admin_attention()')).items.find(x=>x.id==='low_stock');
   assert.deepEqual([home.count,home.names],[7,'معلّق، نافد، مسودة، سريع، زيت']);
  });

  await t.test('the way back restores the three functions as they were',async()=>{
   await db.exec('reset role');
   const back=name=>db.exec(fs.readFileSync(path.join(__dirname,'../docs/verification',name),'utf8'));
   // Postgres does not say that a function still reads what this drops, so it stops while the transfer draft does.
   await assert.rejects(back('stock-low-rule-rollback.sql'),/transfer-draft-days-rollback\.sql/);
   await back('transfer-draft-days-rollback.sql');await back('stock-low-rule-rollback.sql');
   assert.deepEqual(await definitions(),before);
   assert.equal(await one("select count(*)::int from pg_proc where proname in ('admin_stock_runout','stock_demand','stock_days_left')"),0);
  });
 }finally{await db.close();}
});
