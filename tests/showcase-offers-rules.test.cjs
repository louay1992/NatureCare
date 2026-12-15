// «معرض الزبائن», phase 3: her own offers are checked when she saves them.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1), OIL=id(4);
const day=86400000, iso=ms=>new Date(Date.now()+ms).toISOString();
const discount=(extra={})=>({id:'rose-off',kind:'discount',product_id:ROSE,discount_type:'amount',discount_value:5,ends_at:null,...extra});

test('customer showcase | her offers are checked when she saves them',async t=>{
 const c=await company('shor');
 try{
  await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
  const save=async offers=>{const s=await c.call('Mira','select showcase_open()');
   return c.call('Mira','select showcase_save($1::jsonb,$2)',[JSON.stringify({...s.draft,offers}),s.draft_revision]);};

  await t.test('a discount and a gift are kept as she wrote them',async()=>{
   const state=await save([discount({discount_value:'5',ends_at:iso(3*day)}),
    {id:'oil-gift',kind:'gift',product_id:OIL,buy_qty:2,gift_product_id:ROSE,ends_at:null}]);
   assert.deepEqual(state.draft.offers.map(o=>[o.id,o.kind,o.product_id,o.discount_value??o.buy_qty]),
    [['rose-off','discount',ROSE,5],['oil-gift','gift',OIL,2]]);
   assert.ok(Date.parse(state.draft.offers[0].ends_at)>Date.now());
   assert.equal(state.draft.offers[1].gift_product_id,ROSE);
  });

  await t.test('an offer names a product of her catalogue',async()=>{
   await assert.rejects(save([discount({product_id:id(999)})]),/عروضكِ: منتج غير موجود في كتالوجكِ/);
  });

  await t.test('offers that are not a list are refused',async()=>{
   await assert.rejects(save({id:'x'}),/عروضكِ: صيغة غير صحيحة/);
  });

  await t.test('an offer without a proper id is refused',async()=>{
   await assert.rejects(save([discount({id:'Not An Id'})]),/عروضكِ: صيغة غير صحيحة/);
  });

  await t.test('an offer of an unknown kind is refused',async()=>{
   await assert.rejects(save([discount({kind:'lottery'})]),/نوع العرض غير معروف/);
  });

  await t.test('a percent discount is between 1 and 90',async()=>{
   await assert.rejects(save([discount({discount_type:'percent',discount_value:95})]),/نسبة الخصم بين 1 و90/);
  });

  await t.test('an amount discount is more than zero',async()=>{
   await assert.rejects(save([discount({discount_value:0})]),/مبلغ الخصم غير صحيح/);
  });

  await t.test('a discount is a percent or an amount',async()=>{
   await assert.rejects(save([discount({discount_type:'free'})]),/نوع الخصم: نسبة أو مبلغ/);
  });

  await t.test('a free-piece offer is 1+1, 2+1 or 3+1',async()=>{
   await assert.rejects(save([{id:'b',kind:'bundle',product_id:ROSE,buy_qty:4,ends_at:null}]),/1\+1 أو 2\+1 أو 3\+1/);
  });

  await t.test('a gift is another product',async()=>{
   await assert.rejects(save([{id:'g',kind:'gift',product_id:ROSE,buy_qty:1,gift_product_id:ROSE,ends_at:null}]),/الهدية منتج آخر/);
  });

  await t.test('a gift is a product of her catalogue',async()=>{
   await assert.rejects(save([{id:'g',kind:'gift',product_id:ROSE,buy_qty:1,gift_product_id:id(999),ends_at:null}]),/الهدية: منتج غير موجود/);
  });

  await t.test('an offer ends within 90 days',async()=>{
   await assert.rejects(save([discount({ends_at:iso(91*day)})]),/ينتهي العرض خلال 90 يوماً على الأكثر/);
  });

  await t.test('an end that is not a date is refused',async()=>{
   await assert.rejects(save([discount({ends_at:'tomorrow'})]),/موعد نهاية العرض غير صحيح/);
  });

  await t.test('she makes one offer per product',async()=>{
   await assert.rejects(save([discount(),discount({id:'again'})]),/عرض واحد منكِ لكل منتج/);
  });

  await t.test('she makes twelve offers at most',async()=>{
   await assert.rejects(save(Array.from({length:13},(_,i)=>discount({id:'o'+i}))),/عروضكِ 12 عرضاً على الأكثر/);
  });

  await t.test('each of her offers has its own id',async()=>{
   await assert.rejects(save([discount(),discount({product_id:OIL})]),/لكل عرض منكِ رقم مختلف/);
  });
 }finally{await c.db.close();}
});
