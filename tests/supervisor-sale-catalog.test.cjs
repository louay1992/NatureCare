// «طلب جديد» of «مشرفة NatureCare» (real migration chain, PGlite): her own sale reads its own catalogue. The marketer
// catalogue needs a membership, so on the device the sale screen opened with no products, provinces or areas (device
// run 49058287042, «زيادة كمية» not found).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('her sale catalogue lists products although the marketer catalogue refuses her', async()=>{
 const c=await company('ssc');
 await assert.rejects(c.call('sup','select commerce_catalog()'),/عضوية/,'the marketer catalogue refuses her (what the device showed)');
 const cat=await c.call('sup','select supervisor_sale_catalog()');
 assert.ok(cat.products.length>0,'products to sell');
});

test('each listed product quotes at its listed price, and one cent above its listed ceiling is refused', async()=>{
 const c=await company('ssd');
 const cat=await c.call('sup','select supervisor_sale_catalog()');
 assert.equal(cat.team_id,c.teams.A,'on her primary team');
 assert.ok(cat.areas.some(a=>a.id===c.area&&a.province_id===c.province),'her area under its province');
 const p=cat.products.find(x=>x.id===id(1));
 const row=(await c.raw('select price,marketer_profit_cap cap from products where id=$1',[id(1)]))[0];
 assert.deepEqual([Number(p.price),Number(p.max_profit)],[Number(row.price),Math.trunc(Number(row.price)*Number(row.cap))/100],'the administration price, no team margin, and her ceiling');
 for(const x of cat.products){
  const at=profit=>c.call('sup','select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify([{product_id:x.id,qty:1,profit}])]);
  assert.equal(Number((await at(Number(x.max_profit))).items[0].price),Number(x.price),`${x.name}: the quote keeps the listed price`);
  await assert.rejects(at(Number(x.max_profit)+0.01),/السقف/,`${x.name}: one cent above the listed ceiling is refused`);
 }
});

// Device run 49065829736: she reviewed a product whose only piece another order held, slid to send, and the server's
// availability gate refused it; the quote she reviewed had said nothing of it.
test('her quote says each line availability at the destination', async()=>{
 const c=await company('sse');
 await c.raw('update stock set qty=0 where product_id=$1',[id(4)]);
 const items=JSON.stringify([{product_id:id(1),qty:1,profit:0},{product_id:id(4),qty:1,profit:0}]);
 const quote=await c.call('sup','select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,c.area,items]);
 assert.ok(Array.isArray(quote.availability),'the quote carries the availability of its lines');
});
