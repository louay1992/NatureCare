// The orders' Excel file in pages (20261224023000): the pages together are the file it gave in one call, row for row.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {ordersBefore}=require('./support/scale-orders-fixture.cjs');

test('the pages of the export together are the one file it gave before',async()=>{
 const {db,one,apply}=await ordersBefore(/_order_export_pages\.sql$/);
 try{
  const whole=await one("select admin_order_export('{}',5000)");
  assert.equal(whole.orders.length,150);
  await apply();
  assert.deepEqual(await one("select admin_order_export('{}',5000)"),whole,'a console open since before asks as it did');
  const pages=[];for(const from of [0,60,120])pages.push(await one("select admin_order_export('{}',60,$1)",[from]));
  assert.deepEqual(pages.flatMap(p=>p.orders),whole.orders);
  assert.deepEqual(pages.flatMap(p=>p.items),whole.items);
  assert.deepEqual(pages.map(p=>[p.total,p.truncated]),[[150,true],[150,true],[150,false]]);
  await db.exec('set role anon');
  await assert.rejects(one("select admin_order_export('{}',60,0)"),{code:'42501'});
 }finally{await db.close();}
});
