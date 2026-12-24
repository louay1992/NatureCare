// The catalogue companion asks the paid model once for the same question (20261224020000_ai_answer_cache.sql).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {remembered}=require('../supabase/functions/catalogue-companion/policy.js');

test('the same question a second time is answered from the kept answer, without a paid call',async()=>{
 const kept=new Map();let paid=0;
 const account=async(name,args)=>name==='ai_answer_read'?kept.get(args.p_key)??null:!!kept.set(args.p_key,args.p_answer);
 const ask=question=>remembered('need',{input:question},account,async()=>{paid++;return {choice:'skin'};});
 assert.deepEqual(await ask('بشرة جافة'),{choice:'skin'});
 assert.deepEqual(await ask('بشرة جافة'),{choice:'skin'});
 assert.equal(paid,1);
 await ask('شعر متقصف');
 assert.equal(paid,2,'another question is another answer');
 assert.ok([...kept.keys()].every(key=>/^[0-9a-f]{64}$/.test(key)),'only a fingerprint of the question is kept, never its words');
});
