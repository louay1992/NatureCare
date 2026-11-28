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
