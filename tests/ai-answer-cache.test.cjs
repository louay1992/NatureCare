// The kept answers of the catalogue companion (20261224020000): only the Edge Functions' own key reaches them.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap}=require('./database-fixture.cjs');

test('an answer is kept for a week, for the server alone, and the expired ones go',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const as=async(role,sql,args)=>{await db.exec('reset role;set role '+role);try{return (await db.query(sql,args)).rows[0]?.r;}finally{await db.exec('reset role');}};
 const key='a'.repeat(64),old='b'.repeat(64);
 try{
  await bootstrap(db);
  assert.equal(await as('service_role','select ai_answer_read($1) r',[key]),null);
  await as('service_role','select ai_answer_keep($1,$2) r',[old,{choice:'hair'}]);
  await db.exec("update naturecare_private.ai_answers set until=now()-interval '1 minute'");
  assert.equal(await as('service_role','select ai_answer_read($1) r',[old]),null,'an old answer is not given');
  await as('service_role','select ai_answer_keep($1,$2) r',[key,{choice:'skin'}]);
  assert.deepEqual(await as('service_role','select ai_answer_read($1) r',[key]),{choice:'skin'});
  assert.equal((await db.query('select count(*)::int n from naturecare_private.ai_answers')).rows[0].n,1,'the expired one is gone');
  for(const role of ['anon','authenticated'])await assert.rejects(as(role,'select ai_answer_read($1) r',[key]),{code:'42501'});
 }finally{await db.close();}
});
