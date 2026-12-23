// The profit report of a period reads that period only (20261224022000), and gives the figures it gave before.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {ordersBefore}=require('./support/scale-orders-fixture.cjs');

test('the report of a day reads the orders of that day, with the figures of the report it replaces',async()=>{
 const {db,id,one,apply}=await ordersBefore(/_profit_report_range\.sql$/);
 const day=n=>new Date(Date.now()-n*864e5).toISOString().slice(0,10);
 const asked=[{},{from:day(20),to:day(2)},{from:day(9),to:day(9)},{from:day(30),date_basis:'created',sort:'name'},{to:day(12),quality:'complete',sort:'margin_desc'},
  {product:id(2)},{category:id(91),offer:'with'},{returns:'with',limit:1,offset:1},{source:'operations'},{search:'oil',profit:'positive',quality:'complete'},{team:id(31),captain:id(21)}];
 const answers=async()=>{const out=[];for(const p of asked){const r=await one('select admin_profitability_report($1::jsonb)',[JSON.stringify(p)]);delete r.as_of;out.push(r);}return out;};
 try{
  const before=await answers();
  assert.ok(before.filter(r=>r.total>0).length>8&&before.some(r=>r.totals.profit>0),'the questions find orders');
  await apply();
  assert.deepEqual(await answers(),before);
  const plan=(await db.query("explain select * from naturecare_private.profitability_lines where delivered_at>now()-interval '1 day'")).rows.map(r=>r['QUERY PLAN']).join('\n');
  assert.match(plan,/on orders o .*\n(?:.*\n){0,2}.*delivered_at > /,'the filter reaches the orders before the windows');
 }finally{await db.close();}
});
