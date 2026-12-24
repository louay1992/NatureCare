// The catalogue companion does not keep an answer that settles nothing: asking again asks the model again.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {remembered}=require('../supabase/functions/catalogue-companion/policy.js');

test('«other» is not kept',async()=>{
 const kept=[];
 const account=async(name,args)=>name==='ai_answer_read'?null:kept.push(args.p_answer);
 await remembered('need',{input:'x'},account,async()=>({choice:'other'}));
 assert.deepEqual(kept,[]);
});
