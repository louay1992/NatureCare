const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {company,id}=require('./goals-fixture.cjs');
const {seedAccount,claims}=require('./database-fixture.cjs');

async function instrument(t,surface='sales',version='1.2.3') {
 const {createAppTiming}=await import('../packages/naturecare-ui/src/app-timing.js');
 t.mock.timers.enable({apis:['setTimeout','Date']});
 const calls=[];
 let session=null,listen;
 const client={
  auth:{onAuthStateChange(fn){listen=fn;},async getSession(){return {data:{session}};}},
  rpc(name,args){return {abortSignal(signal){calls.push({name,args,signal});return Promise.reject(Error('offline'));}};}
 };
 function signIn(id){session=id?{user:{id},access_token:'not for reporting'}:null;listen(id?'SIGNED_IN':'SIGNED_OUT',session);}
 const timing=createAppTiming(surface,'web',version);
 timing.bind(client);
 return {client,calls,signIn,timing,async flush(){t.mock.timers.tick(120000);await new Promise(resolve=>setImmediate(resolve));}};
}

test('one delayed bounded batch; never includes request data, errors, sessions, repeated opens or cancelled work',async t=>{
 const {calls,signIn,timing,flush}=await instrument(t);
 const work=()=>Promise.resolve({name:'private'});
 await timing.measure('open',work);
 signIn('Alice');
 assert.deepEqual(await timing.measure('open',work),{name:'private'});
 await timing.measure('open',work);
 await timing.measure('catalogue',work);
 const error=Error('private details, https://private.invalid');
 await assert.rejects(timing.measure('submit',()=>Promise.reject(error)),e=>e===error);
 await assert.rejects(timing.measure('catalogue',()=>Promise.reject(new DOMException('cancel','AbortError'))));
 assert.equal(calls.length,0);
 await flush();
 assert.equal(calls.length,1);
 const {name,args}=calls[0];
 assert.equal(name,'record_app_timings');
 assert.deepEqual(args,{p_surface:'sales',p_version:'1.2.3',p_platform:'web',p_samples:[
  {operation:'open',ms:args.p_samples[0].ms,failed:false},
  {operation:'catalogue',ms:args.p_samples[1].ms,failed:false},
  {operation:'submit',ms:args.p_samples[2].ms,failed:true}
 ]});
 for(const row of args.p_samples)assert.ok(Number.isInteger(row.ms)&&row.ms>=0);
 await flush();
 assert.equal(calls.length,1,'no polling or retry');
 for(let i=0;i<30;i++)await timing.measure('catalogue',work);
 await flush();
 assert.equal(calls.length,2);
 assert.equal(calls[1].args.p_samples.length,12);
});

test('guest, logout and account switches discard pending and unfinished samples; customer uses only its own RPC',async t=>{
 const {calls,signIn,timing,flush,client}=await instrument(t,'customer','private');
 const work=async()=>42;
 await timing.measure('open',work);
 await flush();
 signIn('A');
 await timing.measure('open',work);
 let finish;
 const late=timing.measure('catalogue',()=>new Promise(resolve=>{finish=resolve;}));
 signIn(null);
 signIn('B');
 finish();
 await late;
 await flush();
 assert.deepEqual(calls,[]);
 await timing.measure('open',work);
 await flush();
 assert.equal(calls.length,1);
 assert.equal(calls[0].name,'customer_record_app_timings');
 assert.equal(calls[0].args.p_version,'unknown');
 assert.equal(calls[0].args.p_surface,undefined);
 await timing.measure('submit',work);
 client.auth.getSession=async()=>({data:{session:{user:{id:'C'}}}});
 await flush();
 assert.equal(calls.length,1);
});

test('database derives sales role, limits by actor, protects customer scope and restricts summaries to MFA owners',async t=>{
 const c=await company('time');
 t.after(()=>c.db.close());
 const {db,raw,call,one}=c;
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await db.exec('reset role');
 for(const n of [801,802])await seedAccount(db,'timing'+n+'@example.test',id(n));
 await raw('insert into public.subscription_owners(user_id) values($1)',[id(801)]);
 await raw("insert into public.customer_accounts(user_id,phone,name) values($1,'0991000001','Customer')",[id(802)]);
 const as=async(n,aal='aal2')=>{
  await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims('timing'+n+'@example.test',id(n),{aal})]);
 };
 const read='select owner_app_timings()';
 const write='select record_app_timings($1,$2,$3,$4::jsonb)';
 const customer='select customer_record_app_timings($1,$2,$3::jsonb)';
 const data=[{operation:'open',ms:100,failed:false},{operation:'submit',ms:120,failed:true},{operation:'submit',ms:80,failed:false}];
 const args=['sales','web','1.2.3',JSON.stringify(data)];
 await db.exec('reset role;set role anon');
 for(const [sql,a] of [[write,args],[customer,args.slice(1)],[read,[]]])await assert.rejects(db.query(sql,a),/permission denied/);
 await as(801,'aal1');
 await assert.rejects(one(read),/OWNER_MFA_REQUIRED/);
 await as(801);
 assert.deepEqual((await one(read)).rows,[]);
 await assert.rejects(call('admin',read),/غير مسموح/);
 await assert.rejects(one('select * from naturecare_private.app_timing_bins'),/permission denied/);
 assert.equal(await call('admin',write,['console',...args.slice(1)]),true);
 assert.equal(await call('admin',customer,args.slice(1)),false);
 assert.equal(await call('cap1',write,args),false);
 assert.equal(await call('cap1',write,['captain','android',...args.slice(2)]),true);
 for(const sample of [{...data[0],url:'secret'},{...data[0],ms:-1},{...data[0],failed:'false'}, {ms:1,failed:false}, {operation:'unknown',ms:1,failed:false}])
  assert.equal(await call('sup',write,[...args.slice(0,3),JSON.stringify([sample])]),false);
 for(const packet of [['sales','secret',...args.slice(2)],['sales','web','https://secret',args[3]],[...args.slice(0,3),JSON.stringify(Array(13).fill(data[0]))]])
  assert.equal(await call('sup',write,packet),false);
 assert.equal(await call('sup',write,args),true);
 assert.equal(await call('m1',write,args),true);
 assert.equal(await call('m1',write,args),false);
 await as(802);
 await db.exec("set request.path='/rpc/record_app_timings'");
 await assert.rejects(one('select public.enforce_subscription_request()'),/CUSTOMER_SCOPE/);
 assert.equal(await one(write,args),false);
 await db.exec("set request.path='/rpc/customer_record_app_timings'");
 await one('select public.enforce_subscription_request()');
 assert.equal(await one(customer,args.slice(1)),true);
 await as(801);
 const report=await one(read);
 assert.ok(report.checkedAt&&report.since);
 assert.equal(report.rows.length,10);
 assert.deepEqual(report.rows.filter(row=>row.platform==='web'&&row.operation==='submit').map(row=>row.app).sort(),['console','customer','marketer','supervisor']);
 for(const row of report.rows.filter(row=>row.operation==='submit')){
  assert.deepEqual(row,{app:row.app,platform:row.platform,version:'1.2.3',operation:'submit',samples:2,failures:1,p95Ms:120,avgMs:100,lastAt:row.lastAt});
 }
 // The slowest of twenty samples does not set p95. Identical observations contribute their full count.
 await raw("update naturecare_private.app_timing_rate set accepted_at=accepted_at-interval '2 minutes'");
 for(const [who,n] of [['sup',6],['supB',12]])
  assert.equal(await call(who,write,[...args.slice(0,3),JSON.stringify(Array(n).fill(data[2]))]),true);
 await as(801);
 const group=(await one(read)).rows.find(row=>row.app==='supervisor'&&row.operation==='submit');
 assert.deepEqual([group.samples,group.failures,group.p95Ms,group.avgMs],[20,1,80,82]);
 await raw("update naturecare_private.app_timing_bins set bucket=bucket-interval '2 days'");
 await raw("update naturecare_private.app_timing_rate set accepted_at=accepted_at-interval '2 days'");
 await as(801);
 assert.deepEqual((await one(read)).rows,[]);
 assert.equal(await call('sup',write,args),true);
 assert.equal(await c.count("select count(*) n from naturecare_private.app_timing_bins where bucket<now()-interval '1 day'"),0);
 assert.equal(await c.count("select count(*) n from naturecare_private.app_timing_rate where accepted_at<now()-interval '1 day'"),0);
 await db.exec('reset role');
 await db.exec(readFileSync('docs/verification/20261231051100-rollback.sql','utf8'));
 assert.equal(await one("select to_regprocedure('public.owner_app_timings()')"),null);
});

test('a timing request cannot recheck or reopen blocked console access',async()=>{
 const {createAccessWatch}=await import('../console-access.js');
 let checks=0,sent=0;
 const access=createAccessWatch({recheck:async()=>{checks++;return false;},timers:{set:()=>1,clear(){}}});
 const send=access.gate(async()=>{sent++;throw new TypeError('offline');});
 const target='https://project.example/rest/v1/rpc/record_app_timings';
 await assert.rejects(send(target,{method:'POST'}));
 access.lost();
 await assert.rejects(send(target,{method:'POST'}));
 access.reset();
 assert.equal(sent,1);
 assert.equal(checks,0);
});

test('a broken timing adapter cannot interrupt or repeat a sale',async t=>{
 const {createAppTiming}=await import('../packages/naturecare-ui/src/app-timing.js');
 const unavailable=createAppTiming('captain','android');
 assert.doesNotThrow(()=>unavailable.bind({auth:{onAuthStateChange(){throw Error('unavailable');}}}));
 const timing=createAppTiming('captain','android');
 timing.bind({auth:{onAuthStateChange(fn){fn('SIGNED_IN',{user:{id:'A'}});}}});
 t.mock.method(globalThis,'setTimeout',()=>{throw Error('no timer');});
 let writes=0;
 assert.equal(await timing.measure('submit',async()=>++writes),1);
 const failure=Error('declined');
 await assert.rejects(timing.measure('submit',async()=>{++writes;throw failure;}),e=>e===failure);
 assert.equal(writes,2);
});

test('the actual console sale waits for its existing RPC only, and sends no order fields',async t=>{
 const {ConsoleBackend}=await import('../console-data.js');
 t.mock.timers.enable({apis:['setTimeout']});
 let auth;
 const calls=[];
 const backend=new ConsoleBackend({
  auth:{onAuthStateChange(fn){auth=fn;},async getSession(){return {data:{session:{user:{id:'A'}}}};}},
  rpc(name,args){
   calls.push({name,args});
   if(name==='record_app_timings')return {abortSignal(signal){calls.at(-1).signal=signal;return Promise.resolve({data:true});}};
   return Promise.resolve({data:'order-reference'});
  }
 });
 auth('SIGNED_IN',{user:{id:'A'}});
 assert.equal(await backend.submitAdminOrder('secret-key','revision',{mode:'member',customer:'secret-phone',member:'secret-member'}),'order-reference');
 assert.equal(calls.length,1);
 assert.equal(calls[0].name,'commerce_admin_submit_order');
 t.mock.timers.tick(50000);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(calls.length,2);
 assert.equal(calls[1].args.p_surface,'console');
 assert.equal(calls[1].args.p_samples[0].operation,'submit');
 assert.doesNotMatch(JSON.stringify(calls[1].args),/secret|revision|order-reference/);
 auth('SIGNED_OUT',null);
 assert.equal(calls[1].signal.aborted,true);
});
