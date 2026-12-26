const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {company,id}=require('./goals-fixture.cjs');
test('personal item override and zero by actor, server recomputation, retries and pins',async t=>{
 const c=await company('ipx');t.after(()=>c.db.close());
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 for(const [who,price] of [['m1',110],['sup',100]]){
  const put=p=>c.call(who,'select seller_save_item_choice($1::jsonb)',[JSON.stringify(p)]);
  const sku=id(1), custom={id:sku,base:price,source:'custom',amount:5,version:null,op:randomUUID()};
  const first=await put(custom);
  assert.equal(first.prefs[sku][4],'custom');
  assert.equal((await put(custom)).replayed,true);
  assert.equal((await put({...custom,op:randomUUID()})).status,'changed');
  const save=(doc,source,amount)=>put({...custom,source,amount,version:doc.prefs[sku][2],op:randomUUID(),revision:doc.book.revision});
  const zero=await save(first,'zero',0);
  assert.equal(zero.prefs[sku][0],0);
  assert.equal(zero.prefs[sku][4],'zero');
  assert.equal((await save(zero,'1',1)).status,'changed');
  const balanced=await save(zero,'1',Math.round(price*zero.book.percent[1].values[0]/100));
  assert.equal(balanced.prefs[sku][4],'1');
  const locked=await c.call(who,'select seller_pin_prices($1,true)',[[sku]]);
  assert.equal((await save(locked,'custom',6)).status,'changed');
 }
});
