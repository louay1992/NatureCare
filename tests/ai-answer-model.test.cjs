// A kept answer of the catalogue companion belongs to the model that gave it (20261224020000).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap}=require('./database-fixture.cjs');

test('an answer of another model is not given',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite(),key='a'.repeat(64);
 try{
  await bootstrap(db);
  await db.query('select ai_answer_keep($1,$2)',[key,{choice:'skin'}]);
  await db.exec(`update naturecare_private.admin_ai_model_config set model=(select id from naturecare_private.admin_ai_models m where m.id<>model limit 1)`);
  assert.equal((await db.query('select ai_answer_read($1) r',[key])).rows[0].r,null);
 }finally{await db.close();}
});
