// «معرض الزبائن», «روتيني» (docs/customer-app-plan.ar.md §5.2.1): her routines, numbered steps of products from her
// catalogue that a customer adds whole, as a section she orders with the others, on the real migration chain.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1), OIL=id(4);
const step=(product_id,label='')=>({product_id,label});
const morning=(extra={})=>({id:'morning',name:'روتين الصباح',note:'',steps:[step(ROSE,'غسول'),step(OIL,'زيت')],...extra});

test('customer showcase | her routines',async t=>{
 const c=await company('shor');
 try{
  await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
  const save=async patch=>{const s=await c.call('Mira','select showcase_open()');
   return c.call('Mira','select showcase_save($1::jsonb,$2)',[JSON.stringify({...s.draft,...patch}),s.draft_revision]);};

  await t.test('a showcase starts with no routines, their section after her picks',async()=>{
   const s=await c.call('Mira','select showcase_open()');
   assert.deepEqual(s.draft.routines,[]);
   assert.deepEqual(s.draft.sections,['picks','routines','collections','offers','categories']);
  });

  await t.test('she saves a routine: its name, note and step labels trimmed',async()=>{
   const s=await save({routines:[morning({name:'  روتين الصباح ',note:' لبشرة جافة ',steps:[step(ROSE,' غسول '),step(OIL)]})]});
   assert.deepEqual(s.draft.routines,[{id:'morning',name:'روتين الصباح',note:'لبشرة جافة',steps:[step(ROSE,'غسول'),step(OIL,'')]}]);
  });

  await t.test('she orders the routines with the other sections; a list without them keeps them after her picks',async()=>{
   assert.deepEqual((await save({sections:['routines','categories','picks','collections','offers']})).draft.sections,
    ['routines','categories','picks','collections','offers']);
   assert.deepEqual((await save({sections:['collections','picks','categories','offers']})).draft.sections,
    ['collections','picks','routines','categories','offers']);
   await assert.rejects(save({sections:['picks','routines','routines']}),/الأقسام/);
  });

  await t.test('a routine keeps to its rules',async()=>{
   await assert.rejects(save({routines:[morning({steps:[step(ROSE)]})]}),/خطوتين/);
   await assert.rejects(save({routines:[morning({steps:[step(ROSE),step(ROSE)]})]}),/مرة واحدة/);
   await assert.rejects(save({routines:[morning({steps:[step(ROSE),step(id(999))]})]}),/كتالوجكِ/);
   await assert.rejects(save({routines:[morning({name:'ر'})]}),/اسم الروتين/);
   await assert.rejects(save({routines:[morning({note:'ن'.repeat(141)})]}),/140/);
   await assert.rejects(save({routines:[morning({steps:[step(ROSE,'خ'.repeat(25)),step(OIL)]})]}),/24/);
   await assert.rejects(save({routines:[morning(),morning()]}),/معرّف الروتين/);
   await assert.rejects(save({routines:['a','b','c','d'].map(k=>morning({id:k}))}),/ثلاثة/);
  });

  await t.test('publishing carries her routines, and nothing is left to publish after it',async()=>{
   const saved=await save({routines:[morning()]});
   const {state}=await c.call('Mira','select showcase_publish($1)',[saved.draft_revision]);
   assert.deepEqual(state.published.routines,[morning()]);
   assert.equal((await c.call('Mira','select showcase_open()')).changes.arrangement,false);
  });
 }finally{await c.db.close();}
});
