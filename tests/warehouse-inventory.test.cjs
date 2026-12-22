const {test}=require('node:test');
const assert=require('node:assert/strict');
const Excel=require('exceljs');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');
test('Excel round trip, count changes, warehouse and reservation validation',async()=>{
 const {buildInventoryFile,inventoryChanges}=await import('../console-inventory.js');
 const warehouse={id:id(3),name:'دمشق'};
 const rows=[{product_id:id(1),name:'منتج',qty:12,reserved:4},{product_id:id(2),name:'منتج آخر',qty:0,reserved:0}];
 const bytes=await buildInventoryFile(Excel,warehouse,rows);
 assert.deepEqual(await inventoryChanges(Excel,bytes,warehouse.id,rows),[]);
 const book=new Excel.Workbook();await book.xlsx.load(bytes);
 const cell=book.worksheets[0].getCell('H2');
 cell.value=8;
 const modified=await book.xlsx.writeBuffer();
 assert.deepEqual(await inventoryChanges(Excel,modified,warehouse.id,rows),[{product_id:id(1),expected:12,qty:8,name:'منتج'}]);
 await assert.rejects(inventoryChanges(Excel,modified,id(7),rows),/مستودعاً آخر/);
 await assert.rejects(inventoryChanges(Excel,modified,warehouse.id,[{...rows[0],qty:11},rows[1]]),/منذ التصدير/);
 cell.value=3;await assert.rejects(inventoryChanges(Excel,await book.xlsx.writeBuffer(),warehouse.id,rows),/المحجوز/);
 cell.value=null;await assert.rejects(inventoryChanges(Excel,await book.xlsx.writeBuffer(),warehouse.id,rows),/عدد صحيح/);
});
test('warehouse creation, zero stock, atomic count reconciliation and access',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();
 try{
  await bootstrap(db);const email='warehouse-admin@test';
  await seedAccount(db,email);
  await db.exec(`insert into admins(email,auth_user_id) values('${email}','${userId(email)}');
   insert into products(id,name,price) values('${id(1)}','أ',1),('${id(2)}','ب',2);
   insert into delivery_provinces(id,name) values('${id(3)}','دمشق');
   insert into captains(id,name) values('${id(4)}','كابتن');
   set role authenticated;`);
  const as=email=>db.query("select set_config('request.jwt.claims',$1,false)",[claims(email)]);
  await as(email);
  const create=()=>db.query('select create_console_warehouse($1,$2,$3,$4,null)',[id(5),'مستودع دمشق',id(3),id(4)]);
  await create();await create();
  assert.equal((await db.query('select warehouse_id from captains where id=$1',[id(4)])).rows[0].warehouse_id,id(5));
  const stock=async()=>(await db.query('select qty from warehouse_inventory($1) order by product_id',[id(5)])).rows.map(x=>x.qty);
  assert.deepEqual(await stock(),[0,0]);
  const apply=rows=>db.query('select import_warehouse_stock($1,$2::jsonb)',[id(5),JSON.stringify(rows)]);
  const item=(n,expected,qty)=>({product_id:id(n),expected,qty});
  await apply([item(1,0,9),item(2,0,7)]);
  await assert.rejects(apply([item(1,9,1),item(2,8,0)]),/تغيّر/);
  assert.deepEqual(await stock(),[9,7]);
  await assert.rejects(apply([item(1,9,2),item(1,9,3)]),/مكرر/);
  await apply([item(1,9,0)]);
  assert.deepEqual(await stock(),[0,7]);
  await as('other@test');await assert.rejects(create(),/غير مسموح/);
  await assert.rejects(apply([item(1,0,5)]),/غير مسموح/);
 }finally{await db.close();}
});

test('server finds products past page ten and posts scoped invoices and corrections once', async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const admin='inventory-admin@test',captain='inventory-captain@test',other='inventory-other@test';
 const row=(product,qty)=>({product_id:id(product),qty});
 try {
  await bootstrap(db);
  for(const email of [admin,captain,other])await seedAccount(db,email);
  await db.exec(`
    insert into admins(email,auth_user_id) values('${admin}','${userId(admin)}');
    insert into delivery_provinces(id,name) values('${id(1)}','دمشق');
    insert into warehouses(id,name,province_id) values('${id(2)}','المزة','${id(1)}'),('${id(3)}','القصاع','${id(1)}');
    insert into captains(id,name,email,warehouse_id,auth_user_id)
      values('${id(4)}','كابتن الاختبار','${captain}','${id(2)}','${userId(captain)}'),
            ('${id(5)}','كابتن آخر','${other}','${id(3)}','${userId(other)}');
    insert into product_categories(id,name) values('${id(6)}','العناية');
    insert into products(id,name,price,cost,category_id)
      select ('00000000-0000-4000-8000-' || lpad((1000+g)::text,12,'0'))::uuid,
        'منتج ' || lpad(g::text,3,'0'),10,4,case when g>500 then '${id(6)}'::uuid end
      from generate_series(1,521) g;
    insert into stock(warehouse_id,product_id,qty) values('${id(2)}','${id(1521)}',10);
    insert into stock_invoices(id,warehouse_id,note) values('${id(40)}','${id(3)}','قديم');
    insert into stock_invoice_items(invoice_id,product_id,qty) values('${id(40)}','${id(1001)}',2);
    set role authenticated;
  `);
  const as=email=>db.query("select set_config('request.jwt.claims',$1,false)",[claims(email)]);
  const one=async(sql,args)=> (await db.query('select '+sql+' result',args)).rows[0].result;
  const inventory=(search='',offset=0,category=null,state='all')=>one(
    "admin_inventory_page($1,$2,$3,$4,'name',$5,50)",[id(2),search,category,state,offset]);
  const receive=(n,warehouse,items,corrects=null,reference='Receipt-'+n,note='')=>one(
    "inventory_submit_invoice($1,$2,$3,'المورد',current_date,$4,$5::jsonb,$6)",
    [id(n),id(warehouse),reference,note,JSON.stringify(items),corrects]);
  const inspect=n=>one('inventory_invoice_details($1)',[id(n)]);
  const decide=(n,approve,expected=null,reason='')=>one('admin_decide_inventory_invoice($1,$2,$3,$4::jsonb)',
    [id(n),approve,reason,JSON.stringify(expected)]);

  await as(admin);
  const first=await inventory(),last=await inventory('',500);
  assert.equal(first.total,521);
  assert.equal(first.rows.length,50);
  assert.equal(last.rows.length,21);
  assert.equal((await inventory('521')).rows[0].product_id,id(1521));
  assert.equal((await inventory('',0,id(6))).total,21);
  assert.equal((await inventory('',0,null,'available')).total,1);
  assert.ok((await one('inventory_invoice_page()')).rows.some(i=>i.id===id(40)&&i.legacy));

  await as(captain);
  await assert.rejects(inventory(),/غير مسموح/);
  await assert.rejects(receive(30,3,[row(1521,5)]),/تغيّر مستودع/);
  assert.deepEqual(await one('inventory_invoice_products($1)',['']),[]);
  assert.deepEqual(await one('inventory_invoice_products($1)',['5']),[]);
  assert.equal((await one('inventory_invoice_products($1)',['منتج'])).length,8);
  assert.equal((await one('inventory_invoice_products($1)',['521']))[0].id,id(1521));
  assert.equal(await receive(30,2,[row(1521,5),row(1003,1)]),id(30));
  const history=(aspect,status='all')=>one('captain_product_history($1,$2::jsonb,0)',[id(1521),JSON.stringify({mode:'invoices',aspect,status})]);
  assert.deepEqual((await history('self','pending')).rows.map(i=>[i.id,i.qty]),[[id(30),5]]);
  assert.equal((await history('admin')).total,0);
  assert.equal(await receive(30,2,[row(1003,1),row(1521,5)]),id(30),'retries can reorder the lines');
  await assert.rejects(receive(31,2,[row(1521,5)],null,'Receipt-30'),/توجد فاتورة/);
  await assert.rejects(receive(30,2,[row(1521,6),row(1003,1)]),/مرجع العملية مستخدم/);
  await assert.rejects(decide(30,true,{[id(1521)]:10,[id(1003)]:0}),/غير مسموح/);
  assert.equal((await inspect(30)).items[1].qty_before,null,'pending stock is not exposed to the submitter');
  assert.equal((await db.query('select qty from stock where warehouse_id=$1 and product_id=$2',[id(2),id(1521)])).rows[0].qty,10);

  await as(other);
  assert.deepEqual((await one('inventory_invoice_page()')).rows,[]);
  await assert.rejects(inspect(30),/غير موجودة أو غير متاحة/);
  assert.equal((await history('all')).total,0);

  await as(admin);
  const pending=await inspect(30);
  assert.equal(pending.status,'pending');
  const expected=Object.fromEntries(pending.items.map(i=>[i.product_id,i.qty_before]));
  assert.deepEqual(expected,{[id(1521)]:10,[id(1003)]:0});
  await db.query("select import_warehouse_stock($1,$2::jsonb)",[id(2),JSON.stringify([{product_id:id(1521),qty:11,expected:10}])]);
  await assert.rejects(decide(30,true,expected),/تغيّر المخزون منذ المعاينة/);
  assert.equal((await inventory('003')).rows[0].qty,0,'a stale multi-line invoice posts nothing');
  expected[id(1521)]=11;
  assert.equal(await decide(30,true,expected),'approved');
  assert.equal(await decide(30,true,expected),'approved');
  assert.equal((await inventory('521')).rows[0].qty,16);
  const movements=await one('admin_inventory_movements($1,$2,0)',[id(2),id(1521)]);
  assert.equal(movements.total,2);
  assert.deepEqual(movements.rows.map(r=>[r.qty_before,r.qty_after,r.inventory_invoice_id]),
    [[11,16,id(30)],[10,11,null]]);

  await receive(32,2,[row(1521,-2)],id(30),undefined,'قطعتان بالزيادة');
  await decide(32,true,{[id(1521)]:16});
  assert.equal((await inventory('521')).rows[0].qty,14);
  assert.equal((await inspect(32)).corrects_reference,'Receipt-30');
  assert.equal((await inspect(30)).items.find(i=>i.product_id===id(1521)).qty_after,16);
  await receive(33,2,[row(1521,-40)],id(30),undefined,'اختبار كمية سالبة');
  await assert.rejects(decide(33,true,{[id(1521)]:14}),/الكمية النهائية غير صالحة/);
  await assert.rejects(decide(33,false),/سبب الرفض/);
  assert.equal(await decide(33,false,null,'تتجاوز الموجود'),'rejected');
  assert.equal((await inventory('521')).rows[0].qty,14);
  assert.equal((await inspect(33)).decision_note,'تتجاوز الموجود');
  const warehouses=await one('admin_inventory_warehouses()');
  assert.equal(warehouses.find(w=>w.id===id(2)).products,2);
  assert.equal(warehouses.find(w=>w.id===id(2)).low,1);
 } finally { await db.close(); }
});

test('existing and new management receipts have fixed numbers and warehouse-scoped visibility', async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const fs=require('node:fs');
 const migration='20261130000400_inventory_invoice_access_and_numbers.sql';
 const stop=Symbol('pre-upgrade invoice schema');
 const admin='receipt-admin@test',captain='receipt-captain@test',same='receipt-same-warehouse@test',other='receipt-other-warehouse@test';
 try{
  try{await bootstrap(db,{beforeMigration:file=>{if(file===migration)throw stop;}});}
  catch(e){if(e!==stop)throw e;}
  for(const email of [admin,captain,same,other])await seedAccount(db,email);
  await db.exec(`
   insert into admins(email,auth_user_id) values('${admin}','${userId(admin)}');
   update warehouses set is_main=false where is_main;
   insert into warehouses(id,name,is_main) values('${id(2)}','مستودع الكابتن',true),('${id(3)}','مستودع آخر',false);
   insert into captains(id,name,email,warehouse_id,auth_user_id) values
     ('${id(4)}','كابتن','${captain}','${id(2)}','${userId(captain)}'),
     ('${id(5)}','كابتن بنفس المستودع','${same}','${id(2)}','${userId(same)}'),
     ('${id(6)}','كابتن مستودع آخر','${other}','${id(3)}','${userId(other)}');
   insert into products(id,name,price) values('${id(10)}','منتج اختبار',1);
   insert into public.stock_invoices(id,warehouse_id) values('${id(20)}','${id(2)}');
   set role authenticated;`);
  const as=email=>db.query("select set_config('request.jwt.claims',$1,false)",[claims(email)]);
  const sql=async(query,args)=> (await db.query('select '+query+' result',args)).rows[0].result;
  const submit=(number,warehouse)=>sql(
   "inventory_submit_invoice($1,$2,$3,'المورد',current_date,'',$4::jsonb)",
   [id(number),id(warehouse),'Receipt-'+number,JSON.stringify([{product_id:id(10),qty:2}])]);
  const view=number=>sql('inventory_invoice_details($1)',[id(number)]);
  const list=async()=> (await sql('inventory_invoice_page()')).rows;
  await as(admin);
  await submit(21,2);
  await submit(22,3);
  await db.exec('reset role');
  await db.exec(`
    update naturecare_private.inventory_invoices set attachment_name='admin-reference.pdf' where id='${id(21)}';
    insert into naturecare_private.inventory_invoices(id,warehouse_id,warehouse_name,reference,source,received_on,note,items,submitted_by,submitter_name)
      values('${id(23)}','${id(2)}','مستودع الكابتن','Deleted-Captain','المورد',current_date,'','[]'::jsonb,'${id(99)}','كابتن محذوف');`);
  await db.exec(fs.readFileSync('supabase/migrations/'+migration,'utf8'));
  await db.exec('set role authenticated');
  await as(captain);
  assert.deepEqual((await list()).map(row=>[row.id,row.submitted_by_admin]),[[id(21),true]]);
  const management=await view(21);
  assert.ok(management.invoice_no>0);
  assert.equal(management.attachment_name,null);
  assert.equal(management.attachment_path,null);
  await assert.rejects(view(22),/غير متاحة/);
  await assert.rejects(view(23),/غير متاحة/);
  await submit(24,2);
  await submit(24,2);
  const personal=(await list()).find(row=>row.id===id(24));
  assert.equal(personal.submitted_by_admin,false);
  assert.equal(personal.invoice_no,(await view(24)).invoice_no);
  await as(same);
  assert.deepEqual((await list()).map(row=>row.id),[id(21)]);
  await assert.rejects(view(24),/غير متاحة/);
  await as(other);
  assert.deepEqual((await list()).map(row=>row.id),[id(22)]);
  await as(admin);
  await submit(25,2);
  const rows=await list();
  assert.equal(rows.find(row=>row.id===id(25)).submitted_by_admin,true);
  assert.equal(new Set(rows.map(row=>row.invoice_no)).size,rows.length);
  assert.equal((await view(20)).invoice_no,rows.find(row=>row.id===id(20)).invoice_no);
  assert.equal((await view(21)).attachment_name,'admin-reference.pdf');
  assert.equal((await sql("inventory_invoice_page(null,$1)",['#'+management.invoice_no])).rows[0].id,id(21));
  await sql("admin_decide_inventory_invoice($1,false,'فاتورة ملغاة')",[id(21)]);
  assert.equal((await view(21)).invoice_no,management.invoice_no);
  await db.query("update stock_invoices set invoice_no=9999 where id=$1",[id(20)]);
  assert.equal((await view(20)).invoice_no,rows.find(row=>row.id===id(20)).invoice_no);
  assert.ok((await db.query("insert into stock_invoices(warehouse_id) values($1) returning invoice_no",[id(2)])).rows[0].invoice_no>management.invoice_no);
 }finally{await db.close();}
});

test('pending invoices reach the admin home and captain alerts follow the two invoice events once', async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const admin='invoice-alert-admin@test',sender='invoice-alert-sender@test';
 const colleague='invoice-alert-colleague@test',other='invoice-alert-other@test',inactive='invoice-alert-inactive@test';
 const captains=[
  [4,sender,2,true], [5,colleague,2,true], [6,other,3,true], [7,inactive,2,false]
 ];
 try{
  await bootstrap(db);
  for(const email of [admin,...captains.map(([,email])=>email)])await seedAccount(db,email);
  await db.exec(`insert into public.admins(email,auth_user_id) values('${admin}','${userId(admin)}');
    insert into public.warehouses(id,name) values('${id(2)}','المزة'),('${id(3)}','القصاع');
    insert into public.products(id,name,price) values('${id(10)}','صابون',1);
    insert into public.stock(warehouse_id,product_id,qty) values('${id(2)}','${id(10)}',10);
    insert into public.push_config(key,value) values('fn_url','https://push.example.test'),('push_secret','fixture')
      on conflict(key) do update set value=excluded.value;`);
  for(const [captain,email,warehouse,active] of captains){
   await db.query('insert into public.captains(id,name,email,warehouse_id,auth_user_id,active) values($1,$2,$2,$3,$4,$5)',
    [id(captain),email,id(warehouse),userId(email),active]);
   await db.query(`insert into public.native_push_devices(installation_id,app_scope,secret_hash,fcm_token,user_id,captain_id,binding_id,enabled)
    values($1,'captain',repeat('a',64),$2,$3,$4,$5,true)`,[id(captain+100),email,userId(email),id(captain),id(captain+200)]);
  }
  const as=email=>db.query("select set_config('request.jwt.claims',$1,false)",[claims(email)]);
  const one=async(sql,params)=> (await db.query('select '+sql+' as result',params)).rows[0].result;
  const submit=(number,warehouse)=>one("inventory_submit_invoice($1,$2,$3,'المورد',current_date,'',$4::jsonb)",
    [id(number),id(warehouse),'Invoice-'+number,JSON.stringify([{product_id:id(10),qty:2}])]);
  const review=(number,approve,expected)=>one("admin_decide_inventory_invoice($1,$2,'قرار تجريبي',$3::jsonb)",
    [id(number),approve,JSON.stringify(expected)]);
  const pending=(offset=0)=>one('admin_pending_inventory_invoices($1)',[offset]);
  const notices=async()=> (await db.query("select kind,title from public.notifications where kind in ('invoice_added','invoice_approved','invoice_rejected') order by created_at")).rows;
  await db.exec('set role authenticated');
  await as(sender);
  await submit(20,2);
  await submit(20,2);
  await submit(21,2);
  await submit(22,2);
  assert.deepEqual(await notices(),[]);
  await assert.rejects(pending(),/الإدارة الكامل/);
  await assert.rejects(review(20,true,{[id(10)]:10}),/غير مسموح/);
  assert.equal(await one('(select qty from stock where warehouse_id=$1 and product_id=$2)',[id(2),id(10)]),10);

  await as(other);
  await submit(23,3);
  await as(admin);
  const first=await pending(),last=await pending(3);
  assert.equal(first.total,4);
  assert.deepEqual(first.rows.map(row=>row.id),[id(20),id(21),id(22)]);
  assert.deepEqual(last.rows.map(row=>row.id),[id(23)]);
  assert.equal(first.rows[0].submitter_name,sender);
  assert.equal(first.rows[0].warehouse_name,'المزة');
  assert.ok(first.rows[0].invoice_no>0);
  await submit(24,2);
  await submit(24,2);
  const management=await one('inventory_invoice_details($1)',[id(24)]);
  assert.equal((await pending()).total,4,'management entries stay out of the incoming captain queue');

  await assert.rejects(review(20,true,{[id(10)]:9}),/تغيّر المخزون/);
  await review(20,true,{[id(10)]:10});
  await review(20,true,{[id(10)]:10});
  await review(21,false,null);
  await review(24,true,{[id(10)]:12});
  assert.equal((await pending()).total,2);
  assert.deepEqual((await pending()).rows.map(row=>row.id),[id(22),id(23)]);

  const added={kind:'invoice_added',title:'أضافت الإدارة فاتورة #'+management.invoice_no};
  const approved={kind:'invoice_approved',title:'اعتمدت الإدارة فاتورة #'+first.rows[0].invoice_no};
  const rejected={kind:'invoice_rejected',title:'رفضت الإدارة فاتورة #'+first.rows[1].invoice_no};
  await as(sender);
  assert.deepEqual(await notices(),[added,approved,rejected]);
  await as(colleague);
  assert.deepEqual(await notices(),[added]);
  await as(other);
  assert.deepEqual(await notices(),[]);
  await db.exec('reset role');
  const {rows}=await db.query("select payload->>'captain_id' as recipient,payload->>'title' as title from net.calls order by id");
  assert.deepEqual(rows.map(row=>[row.recipient,row.title]).sort(),
    [[id(4),added.title],[id(5),added.title],[id(4),approved.title],[id(4),rejected.title]].sort());
 }finally{await db.close();}
});
