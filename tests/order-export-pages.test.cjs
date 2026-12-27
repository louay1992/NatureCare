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
  // Since 20261231031000 an order says when its new appointment is; none of these is postponed. Every other field is as it was.
  for(const o of whole.orders){assert.ok(!('postponed' in o));o.postponed=null;}
  assert.deepEqual(await one("select admin_order_export('{}',5000)"),whole,'a console open since before asks as it did');
  const page=(filters,last)=>one('select admin_order_export($1,60,$2,$3)',[filters,last?.created_at??null,last?.id??null]);
  const pages=[];for(let i=0;i<3;i++)pages.push(await page('{}',pages.at(-1)?.orders.at(-1)));
  assert.deepEqual(pages.flatMap(p=>p.orders),whole.orders);
  assert.deepEqual(pages.flatMap(p=>p.items),whole.items);
  assert.deepEqual(pages.map(p=>[p.total,p.truncated]),[[150,true],[150,true],[150,false]]);

  // Work goes on between two pages: the last order of the first page, and one before it, leave the filter.
  const open='{"captain":"none"}',all=(await one('select admin_order_export($1,5000)',[open])).orders;
  const first=await one('select admin_order_export($1,10,null,null)',[open]);
  await db.exec('set session_replication_role=replica');   // the assignment itself is not under test
  await db.query('update orders set captain_id=(select id from captains limit 1) where id=any($1)',[[all[3].id,all[9].id]]);
  await db.exec('set session_replication_role=origin');
  const next=await one('select admin_order_export($1,10,$2,$3)',[open,all[9].created_at,all[9].id]);
  assert.deepEqual([...first.orders,...next.orders].map(o=>o.id),all.slice(0,20).map(o=>o.id));

  await db.exec('set role anon');
  await assert.rejects(one("select admin_order_export('{}',60,null,null)"),{code:'42501'});
 }finally{await db.close();}
});
