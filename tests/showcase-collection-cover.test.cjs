// The cover of a collection (owner's brief, 25 December 2026): the photo of one of its own products, on the real chain.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1), OIL=id(4);

test('a collection keeps the product she chose as its cover, and her customers get it with the collection',async t=>{
 const c=await company('scc');
 t.after(()=>c.db.close());
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 const mine=(sql,args)=>c.call('Mira',sql,args);
 const save=async collections=>{const s=await mine('select showcase_open()');
  return mine('select showcase_save($1::jsonb,$2)',[JSON.stringify({...s.draft,collections}),s.draft_revision]);};
 const guest=async code=>{await c.db.exec('reset role;set role anon');
  try{return (await c.db.query('select customer_store($1) r',[code])).rows[0].r.collections;}finally{await c.db.exec('reset role');}};
 await mine('select marketer_save_profit($1,20)',[ROSE]);await mine('select marketer_save_profit($1,5)',[OIL]);
 const night={id:'night',name:'للمساء',product_ids:[ROSE,OIL]};

 // An app from before covers sends none, and gets the collection as it was.
 assert.deepEqual((await save([night])).draft.collections,[night]);
 const s=await save([{...night,cover:OIL}]);
 assert.deepEqual(s.draft.collections,[{...night,cover:OIL}]);
 const {state}=await mine('select showcase_publish($1)',[s.draft_revision]);
 assert.deepEqual(await guest(state.store.code),[{...night,cover:OIL}]);

 // A cover her customers do not see is not named to them; the collection stays.
 await mine('select marketer_save_profit($1,0)',[OIL]);
 assert.deepEqual(await guest(state.store.code),[{...night,product_ids:[ROSE]}]);

 // A product that left the collection is no longer its cover: nothing for her to fix.
 assert.deepEqual((await save([{...night,product_ids:[ROSE],cover:OIL}])).draft.collections,[{...night,product_ids:[ROSE]}]);
 assert.deepEqual((await save(null)).draft.collections,[]);
 await assert.rejects(save([{...night,cover:7}]),/غلاف المجموعة/);
});
