const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {stripTypeScriptTypes}=require('node:module');

function body(path,from,to){
 const source=readFileSync('apps/marketer/src/live/'+path,'utf8');
 const at=source.indexOf(from),end=to?source.indexOf(to,at):source.length;
 assert.ok(at>=0&&end>at);
 return stripTypeScriptTypes(source.slice(at,end));
}
const pickup=body('pickupApi.ts','async function pickupResult');
test('reopening a pickup checks the original before it permits one manual retry',async()=>{
 let answer,missing=null,writes=0,kept=true;
 const draft={id:'original',amount:15000,recipient:{name:'ميس'}};
 const statement={balance:10000,withdrawals:[{id:draft.id}]};
 const ctx={running:{current:false},sent:{current:false},canSend:true,amount:draft.amount,Keyboard:{dismiss(){}},
  setChecking(){},setError(){},setBusy(){},existing:draft,requirePayout:false,setMissing:value=>{missing=value;},
  get missing(){return missing;},rpc:async(name,{p_packet})=>{
   assert.equal(name,'pickup_submission_result');assert.strictEqual(p_packet,draft);if(answer instanceof Error)throw answer;
   return answer;
  },submitPickup:async d=>{assert.strictEqual(d,draft);writes++;return statement;},
  forgetDraft(){},draftKey:'d',storageKey:'k',vault:{remove:async()=>{kept=false;}},onPending(){},
  finished:{},exit:{},setSuccess(){},setTimeout(){},ServerError:class extends Error{}
 };
 const send=vm.runInNewContext(pickup+body('screens/WithdrawalForm.tsx','async function send()', '  const steps =')+';send',ctx);
 for(answer of [Error('read lost'),undefined,{},null]){
  await send();assert.equal(kept,true);assert.equal(writes,0);
 }
 assert.equal(missing,draft);
 answer=statement;await send();
 assert.equal(writes,0);assert.equal(kept,false);assert.equal(ctx.finished.current.item.id,draft.id);
 ctx.sent.current=false;missing=null;kept=true;answer=null;
 await send();assert.equal(writes,0);assert.equal(kept,true);
 await Promise.all([send(),send()]);assert.equal(writes,1);assert.equal(kept,false);
});
test('overlapping taps before device verification produce one internal transfer',async()=>{
 const unlock=Promise.withResolvers(),transferring={current:false};let saved,submitted=0,verified=0;
 const ctx={transferring,busy:false,done:false,readFailed:false,pending:null,amount:100,allowed:true,direction:'to_invest',
  randomUUID:()=> 'one',Keyboard:{dismiss(){}},setError(){},setBusy(){},requireVerification:true,alive:{current:true},
  confirmOnDevice:()=>{verified++;return unlock.promise;},key:'draft',vault:{set:async(_,d)=>{saved=d;},remove:async()=>{}},
  investApi:{transfer:async(id,direction,amount)=>{submitted++;assert.equal(id,saved.id);return {id,direction,amount};}},
  notify(){},finish(){},ServerError:class extends Error{}
 };
 const send=vm.runInNewContext(body('invest/Transfer.tsx','async function send(existing?', '/** The read-only check')+';send',ctx);
 const calls=[send(),send()];unlock.resolve(true);await Promise.all(calls);
 assert.equal(verified,1);assert.equal(submitted,1);assert.equal(transferring.current,false);
});
