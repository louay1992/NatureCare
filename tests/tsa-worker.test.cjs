const test=require('node:test');
const assert=require('node:assert/strict');
const {handler}=require('../supabase/functions/tsa-incoming/handler.js');
const wallet='TEST-ONLY-RECEIVING-WALLET';
const txn={tran_id:'7610042',note:'NC-0000EXAMPLE',account:'TEST-ONLY-SENDING-WALLET',amount:'1275.25',currency:'SYP',
 datetime:'2026-12-25 16:00:00',direction:'incoming'};
const log={account_address:wallet,log_type:'incoming',items:[txn]};
const ticket=crypto.randomUUID();
const ok=data=>Response.json({success:true,data});
function scenario({claims=[],direct=false,read=()=>ok(log),config={},grant=true}={}){
 const calls=[],writes=[];
 const key=crypto.randomUUID();
 const worker=handler({
  env:keyName=>({TSA_API_KEY:key,TSA_TIME_OFFSET:'+03:00',TSA_ACCOUNT_ADDRESS:wallet,...config}[keyName]),
  async rpc(name,input){
   if(name==='tsa_take')return grant&&input.p_ticket===ticket?{claims,wallet,lease:'one',lookup_only:direct}:null;
   assert.equal(name,'tsa_finish');assert.equal(input.p_lease,'one');writes.push(input.p_data);return true;
  },
  async request(url,options){
   calls.push(url.searchParams.get('action'));
   assert.equal(url.origin+url.pathname,'https://tsa-api.com/api/v1');
   assert.equal(url.searchParams.get('resource'),'shamcash');
   assert.equal(url.searchParams.get('account_address'),wallet);
   assert.equal(url.href.includes(key),false);
   assert.equal(options.headers['X-Api-Key'],key);
   assert.equal(options.redirect,'error');
   return read(url.searchParams.get('tx'));
  }
 });
 return {writes,calls,run:(nonce=ticket,method='POST')=>worker(new Request('https://worker.test/',{method,headers:{[direct?'x-tsa-lookup':'x-tsa-ticket']:nonce}}))};
}
test('no work for public, malformed, expired or replayed tickets',async()=>{
 const x=scenario({grant:false});
 assert.equal((await x.run(ticket,'GET')).status,405);
 for(const token of ['test',ticket,crypto.randomUUID()])assert.equal((await x.run(token)).status,403);
 assert.deepEqual(x.calls,[]);assert.deepEqual(x.writes,[]);
});
test('one logs read for a coded incoming transfer even if the same tx was claimed elsewhere',async()=>{
 const x=scenario({claims:[txn.tran_id]});
 assert.equal((await x.run()).status,204);
 assert.deepEqual(x.calls,['logs']);
 const expected={tx:txn.tran_id,note:txn.note,amount:txn.amount,sender:txn.account,currency:'SYP',at:'2026-12-25T13:00:00.000Z'};
 assert.deepEqual(x.writes,[{wallet,rows:[expected],lookups:[{tx:txn.tran_id,row:expected}]}]);
});
test('forgotten reference uses find_tx in the same wallet, retaining a miss for retry',async()=>{
 const blank={...txn,note:null};
 const x=scenario({claims:[txn.tran_id,'19'],read:tx=>!tx?ok({...log,items:[blank]}):tx==='19'?ok({found:false}):
  ok({found:true,account:{account_address:wallet},transaction:{...blank,direction:undefined}})});
 assert.equal((await x.run()).status,204);
 assert.deepEqual(x.calls,['logs','find_tx','find_tx']);
 assert.equal(x.writes[0].lookups[0].row.note,'');
 assert.equal(x.writes[0].lookups[1].row,null);
});
test('an unexpected direction, wallet, status, date, sender, identifier or precision cannot post',async()=>{
 const wrong=[{...log,account_address:'other'},{...log,log_type:'outgoing'},{...log,items:[txn,txn]},
 ...[{direction:'outgoing'},{status:'pending'},{amount:'-1'},{amount:'1.123'},{datetime:'2026-02-31 16:05:28'},
  {account:''},{tran_id:Number.MAX_SAFE_INTEGER+1},{tran_id:'1e2'},{note:undefined}].map(m=>({...log,items:[{...txn,...m}]}))];
 for(const row of wrong){
  const x=scenario({read:()=>ok(row)});
  assert.equal((await x.run()).status,503);
  assert.deepEqual(x.writes,[{error:'shape',retry:30}]);
 }
});
test('find_tx must return the requested identifier and agree with the log',async()=>{
 for(const patch of [{amount:'2'},{tran_id:'8'},{direction:'outgoing'}]){
  const blank={...txn,note:''};
  const x=scenario({claims:[txn.tran_id],read:tx=>tx?ok({found:true,account:{account_address:wallet},transaction:{...blank,...patch}}):ok({...log,items:[blank]})});
  assert.equal((await x.run()).status,503);assert.equal(x.writes[0].error,'shape');
 }
});
test('configuration and upstream failures disclose neither provider messages nor secrets',async()=>{
 for(const [opts,error,retry=30] of [
  [{config:{TSA_ACCOUNT_ADDRESS:'other'}},'config'],[{config:{TSA_TIME_OFFSET:''}},'config'],
  [{read:()=>Response.json({retry_after:85,error:'sensitive'},{status:429})},'limited',85],
  [{read:()=>{throw new DOMException('sensitive','TimeoutError')}},'timeout'],
  [{read:()=>new Response('sensitive',{status:502})},'provider']]){
  const x=scenario(opts),r=await x.run();
  assert.equal(r.status,503);assert.equal(await r.text(),'');assert.deepEqual(x.writes,[{error,retry}]);
  if(error==='config')assert.equal(x.calls.length,0);
 }
});
test('direct claim uses one server-selected transaction, no logs and no refresh of history',async()=>{
 const x=scenario({direct:true,claims:[txn.tran_id],read:tx=>{
  assert.equal(tx,txn.tran_id);
  return ok({found:true,account:{account_address:wallet},transaction:{...txn,note:'',direction:undefined}});
 }});
 assert.equal((await x.run()).status,204);
 assert.deepEqual(x.calls,['find_tx']);
 assert.deepEqual(x.writes[0].rows,[]);
 assert.equal(x.writes[0].lookup_only,true);
 assert.equal(x.writes[0].lookups[0].row.tx,txn.tran_id);
 for(const data of [{...txn,tran_id:8},{...txn,direction:'outgoing'},{...txn,status:'pending'}]){
  const y=scenario({direct:true,claims:[txn.tran_id],read:()=>ok({found:true,account:{account_address:wallet},transaction:data})});
  assert.equal((await y.run()).status,503);assert.equal(y.writes[0].error,'shape');
 }
 const limited=scenario({direct:true,claims:['1'],read:()=>Response.json({retry_after:70},{status:429})});
 assert.equal((await limited.run()).status,503);
 assert.deepEqual(limited.writes,[{error:'limited',retry:70}]);
});
