// The supervisor settles a dispute knowing what it is about (follow-up to 20261223233000): her order detail carries the
// disputed amounts and items, and still no customer phone, note or link (contact goes through the marketer or captain).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {express}=require('./express-fixture.cjs');

test('supervisor | the disputed amounts and items, never the customer phone or note',async t=>{
 const x=await express(t);
 const oid=await x.create(644);
 const token=(await x.contract(oid)).token;
 const view=await x.track(token);
 await x.track(token,'dispute',1,{shown:view.amount,agreed:view.amount-10,note:'اتصلوا بي على 0933777777',
  issues:[{line:view.products[0].line,reason:'quantity'}]});
 await x.as('sup');
 const d=await x.one('select supervisor_order_detail($1,$2)',[x.team,oid]);
 assert.deepEqual([d.objection.shown,d.objection.agreed,d.objection.difference],[view.amount,view.amount-10,10]);
 assert.equal(d.objection.items[0].reason,'quantity');
 const text=JSON.stringify(d);
 assert.doesNotMatch(text,/0933/,'no phone, the customer\'s or one in her note');
 assert.equal('note' in d.objection,false);
});
