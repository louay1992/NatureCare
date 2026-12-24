// The customer-push function's loop (supabase/functions/_shared/customer-push.ts): it claims the due pushes, sends each
// to her browsers with the generic text, and reports back with the same claim: sent when any browser took it, a
// failure otherwise (retried by the database), and the browsers the push service no longer knows. It stops when nothing
// is left or after a bounded number of rounds, and a claim error sends nothing.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=()=>import('../supabase/functions/_shared/customer-push.ts');

const target=(n,host='fcm.googleapis.com')=>({id:'s'+n,endpoint:`https://${host}/fcm/send/${n}`,p256dh:'k'+n,auth:'a'+n});
const message=(id,targets,claim='c1')=>({id,claim,kind:'missed',title:'NatureCare',body:'تحديث على طلبك',url:'/orders/o'+id,tag:'nc-abcdefabcdefabcd',targets});

test('customer push delivery | claims, sends the generic text to her browsers, and reports with the claim',async()=>{
 const {drainCustomerPush}=await load();
 const batches=[[message(1,[target(1),target(2)]),message(2,[target(3)])],[]];
 const sent=[],reports=[];
 const result=await drainCustomerPush({
  claim:async()=>batches.shift()??[],
  send:async(t,payload)=>{sent.push([t.id,JSON.parse(payload)]);return t.id==='s3'?'expired':t.id==='s2'?'failed':'sent';},
  settle:async r=>{reports.push(r);return {sent:1,retry:1,failed:0,removed:1};},
 });
 assert.deepEqual(sent.map(([id])=>id),['s1','s2','s3']);
 assert.deepEqual(sent[0][1],{title:'NatureCare',body:'تحديث على طلبك',tag:'nc-abcdefabcdefabcd',url:'/orders/o1'},'only the generic text, the opaque tag and the link');
 assert.deepEqual(reports,[{claim:'c1',results:[{id:1,sent:true},{id:2,sent:false,error:'NO_BROWSER_TOOK_IT'}],expired:[target(3)]}]);
 assert.deepEqual(result,{rounds:1,messages:2,sent:1,retry:1,failed:0,removed:1});
});

test('customer push delivery | nothing due costs one claim; a claim error sends nothing; rounds are bounded',async()=>{
 const {drainCustomerPush}=await load();
 let claims=0;
 assert.deepEqual(await drainCustomerPush({claim:async()=>{claims++;return [];},send:async()=>{throw Error('no send');},settle:async()=>{throw Error('no settle');}}),
  {rounds:0,messages:0,sent:0,retry:0,failed:0,removed:0});
 assert.equal(claims,1);
 await assert.rejects(drainCustomerPush({claim:async()=>{throw Error('CLAIM_FAILED');},send:async()=>'sent',settle:async()=>({})}),/CLAIM_FAILED/);
 let rounds=0;
 const endless=await drainCustomerPush({claim:async()=>[message(++rounds,[target(rounds)],'c'+rounds)],send:async()=>'sent',
  settle:async()=>({sent:1,retry:0,failed:0,removed:0})},{maxRounds:3});
 assert.equal(endless.rounds,3);
});

test('customer push delivery | a browser that refuses or throws never stops the others',async()=>{
 const {drainCustomerPush}=await load();
 const reports=[];
 const batches=[[message(7,[target(1),target(2,'push.example.test'),target(3)])],[]];
 await drainCustomerPush({
  claim:async()=>batches.shift()??[],
  send:async t=>{if(t.id==='s1')throw Error('network');return t.id==='s2'?'unsupported':'sent';},
  settle:async r=>{reports.push(r);return {sent:1,retry:0,failed:0,removed:0};},
 });
 assert.deepEqual(reports[0].results,[{id:7,sent:true}]);
 assert.deepEqual(reports[0].expired,[]);
});
