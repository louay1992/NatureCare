const test=require('node:test');
const assert=require('node:assert/strict');
const {candidate}=require('../scripts/preview-branch.cjs');
const repo={full_name:'louay1992/NatureCare'};
const pr={number:422,head:{ref:'chatgpt/telecom-bills-rejection',repo},base:{ref:'main',repo},
  state:'closed',merged_at:'2026-12-16T11:47:21Z',merge_commit_sha:'f94d5fa'};
const ok=[{context:'netlify/naturecare-operations/deploy-preview',state:'success'}];
test('a preview slot is scoped to the agent and a confirmed merged main PR',()=>{
  assert.equal(candidate('chatgpt',pr,[pr],ok),pr.head.ref);
  assert.throws(()=>candidate('claude',pr,[pr],ok));
  for (const patch of [{merged_at:null},{state:'open'},{head:{...pr.head,repo:null}},{base:{repo,ref:'preview'}}]) {
    assert.throws(()=>candidate('chatgpt',{...pr,...patch},[pr],ok));
  }
});
test('refuse any open, newer, missing or failed preview',()=>{
  for (const history of [[],[{...pr,number:444},pr],[pr,{...pr,state:'open'}]]) {
    assert.throws(()=>candidate('chatgpt',pr,history,ok));
  }
  for(const status of [[],[{...ok[0],state:'failure'}],[{...ok[0],context:'another site'}]]) {
    assert.throws(()=>candidate('chatgpt',pr,[pr],status));
  }
});
