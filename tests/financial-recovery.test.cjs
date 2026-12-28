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
test('legacy pickups open review without a new write or success, even outside the recent statement',async()=>{
 const source=pickup+body('screens/WithdrawalForm.tsx','async function send()', '  const steps =')
  +body('screens/Wallet.tsx','function finishPickup(', '  const header =');
 for(const edit of [undefined,{operation:'edit-id',revision:0,heldAmount:20000}]){
  const existing={id:'original',amount:15000,recipient:{name:'ميس'},edit};
  const marker={id:existing.id,kind:edit?'edit':'create',operation:edit?.operation};
  const item={id:existing.id,request_no:12,amount:19000};
  const statement={balance:10000,withdrawals:edit?[item]:[]};
  let answer,writes=0,kept=true,pending=existing,visible=true,success=false,notice,submitted,review,selected,opened=false,scrolled=false;
  const ctx={existing,running:{current:false},sent:{current:false},canSend:true,amount:existing.amount,
   Keyboard:{dismiss(){}},setChecking(){},setError(){},setBusy(){},setMissing(){},requirePayout:false,
   rpc:async()=>answer,submitPickup:async()=>{writes++;return statement;},forgetDraft(){},draftKey:'d',storageKey:'k',
   vault:{remove:async()=>{kept=false;}},onPending:p=>{pending=p;},finished:{},exit:{},ServerError:class extends Error{},
   setSuccess:s=>{success=s;},setVisible:s=>{visible=s;},setTimeout(){},
   setStatement:s=>assert.equal('pickup_legacy_review' in s,false),setNotice:n=>{notice=n;},setSubmittedId:id=>{submitted=id;},
   setLegacyReview:r=>{review=r;},showEverything(){},pickups:false,openPickups(){opened=true;},pickupRecords:items=>items,
   setSelected:r=>{selected=r;},restore:{current:{}},lists:{current:{pickups:{scrollToOffset(){scrolled=true;}}}},
   setWithdraw(){},setEditing(){},onChange(){}
  };
  const {send,finishPickup}=vm.runInNewContext(source+';({send,finishPickup})',ctx);
  for(const invalid of [null,{}, {...marker,id:'different'}, {...marker,kind:edit?'create':'edit'}, {...marker,operation:'other'}]){
   answer={...statement,pickup_legacy_review:invalid};await send();
   assert.ok(kept&&visible);assert.equal(pending,existing);assert.equal(ctx.finished.current,undefined);
  }
  answer={...statement,pickup_legacy_review:marker};await Promise.all([send(),send()]);
  assert.equal(writes,0);assert.equal(kept,false);assert.equal(pending,null);assert.equal(visible,false);assert.equal(success,false);
  const {next,item:found,outcome}=ctx.finished.current;
  assert.equal(ctx.exit.current,'done');assert.equal(outcome,'legacy-review');finishPickup(next,found,outcome);
  assert.ok(opened);assert.equal(notice,'');assert.equal(submitted,undefined);assert.equal(review,edit?'details':'history');
  assert.equal(selected,edit?item:undefined);assert.equal(scrolled,!edit);
 }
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
