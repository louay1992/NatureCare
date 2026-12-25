// «معرض الزبائن», phase 3 (decisions ق16, ق20): what each of her offers leaves her. A discount comes out of her profit
// only; a free piece costs her its company price out of her profit in the same order.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1), OIL=id(4);
const day=86400000, iso=ms=>new Date(Date.now()+ms).toISOString();
const discount=(extra={})=>({id:'rose-off',kind:'discount',product_id:ROSE,discount_type:'amount',discount_value:5,ends_at:null,...extra});

test('customer showcase | what her offers leave her',async t=>{
 const c=await company('shoc');
 try{
  await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
  await c.call('Mira','select marketer_save_profit($1,$2)',[ROSE,10]);
  const save=async offers=>{const s=await c.call('Mira','select showcase_open()');
   return c.call('Mira','select showcase_save($1::jsonb,$2)',[JSON.stringify({...s.draft,offers}),s.draft_revision]);};
  const check=(state,offer)=>state.offer_checks.find(x=>x.id===offer);

  await t.test('a discount within her profit leaves her the rest of it',async()=>{
   const rose=check(await save([discount()]),'rose-off');
   assert.deepEqual([rose.status,rose.customer_price,rose.offer_price,rose.profit,rose.profit_after],['ok',120,115,10,5]);
  });

  await t.test('a discount deeper than her profit would sell below her own price',async()=>{
   assert.equal(check(await save([discount({discount_value:15})]),'rose-off').status,'too_deep');
  });

  await t.test('a percent discount is taken off the customer price',async()=>{
   const rose=check(await save([discount({discount_type:'percent',discount_value:5})]),'rose-off');
   assert.deepEqual([rose.status,rose.offer_price,rose.profit_after],['ok',114,4]);
  });

  await t.test('1+1 whose free piece costs more than her profit on the paid piece is never offered (the owner, 17 December 2026)',async()=>{
   const deal=check(await save([{id:'rose-1-1',kind:'bundle',product_id:ROSE,buy_qty:1,ends_at:null}]),'rose-1-1');
   assert.deepEqual([deal.status,deal.pieces,deal.offer_price,deal.profit,deal.free_cost,deal.profit_after],
    ['free_over_profit',2,120,10,110,-100]);
  });

  await t.test('a gift costs her its company price after NatureCare\'s own offer on it',async()=>{
   await c.call('admin','select admin_save_offer(null,$1::jsonb)',[JSON.stringify({title:'خصم الزيت',description:'',kind:'discount',
    scope:'products',product_ids:[OIL],discount_type:'percent',discount_value:20,starts_at:iso(-day),ends_at:iso(5*day),active:true})]);
   const deal=check(await save([{id:'rose-gift',kind:'gift',product_id:ROSE,buy_qty:2,gift_product_id:OIL,ends_at:null}]),'rose-gift');
   // The owner (17 December 2026): a gift dearer than her profit on the paid pieces is never offered; it waits, unpublished.
   assert.deepEqual([deal.status,deal.pieces,deal.offer_price,deal.free_cost,deal.profit_after],['gift_over_profit',3,240,44,-24]);
   // At a profit of 22 on each rose, two cover the oil (44). Her customers must see the oil in her store to be given it.
   await c.call('Mira','select marketer_save_profit($1,$2)',[ROSE,22]);
   const unpriced=check(await save([{id:'rose-gift',kind:'gift',product_id:ROSE,buy_qty:2,gift_product_id:OIL,ends_at:null}]),'rose-gift');
   assert.deepEqual([unpriced.status,unpriced.reason],['not_visible','gift_not_visible']);
   await c.call('Mira','select marketer_save_profit($1,$2)',[OIL,2]);
   const covered=check(await save([{id:'rose-gift',kind:'gift',product_id:ROSE,buy_qty:2,gift_product_id:OIL,ends_at:null}]),'rose-gift');
   assert.deepEqual([covered.status,covered.profit_after],['ok',0]);
   await c.call('Mira','select marketer_save_profit($1,null)',[OIL]);
   await c.call('Mira','select marketer_save_profit($1,$2)',[ROSE,10]);
  });
  await t.test('an offer on a product her customers do not see waits until they see it',async()=>{
   const oil=check(await save([discount({id:'oil-off',product_id:OIL})]),'oil-off');
   assert.equal(oil.status,'not_visible');
  });

  await t.test('an offer past its end is over',async()=>{
   assert.equal(check(await save([discount({ends_at:iso(-day)})]),'rose-off').status,'ended');
  });
 }finally{await c.db.close();}
});
