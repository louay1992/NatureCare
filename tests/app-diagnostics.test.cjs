const {test}=require('node:test');const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');
const base=()=>({schema:1,severity:'error',category:'api_failure',event_id:crypto.randomUUID(),installation:crypto.randomUUID(),app:'marketer',platform:'android',environment:'acceptance',version:'1.2.10',build:10210,error_type:'TypeError',error_code:'UNEXPECTED',operation:'api.submit',route:'settings',stack:'render (screen.tsx:12:4)',occurred_at:new Date().toISOString()});

test('automatic reporting traverses capture → HTTP ingestion → real SQL → dashboard without a send action',async t=>{
 const {createReporter,normalizeDiagnostic,observeGlobals}=await import('../diagnostics-core.js');
 const {diagnosticsHandler}=await import('../supabase/functions/_shared/app-diagnostics.ts');
 const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();await bootstrap(db);
 const admin='diagnostics-admin@test',owner='diagnostics-owner@test',other='diagnostics-other@test';
 for(const email of [admin,owner,other])await seedAccount(db,email);
 await db.query('insert into admins(email,auth_user_id) values($1,$2)',[admin,userId(admin)]);
 await db.query('insert into subscription_owners(user_id) values($1)',[userId(owner)]);
 const call=async(name,args=[])=>Object.values((await db.query(name,args)).rows[0]||{})[0];
 const as=async email=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email)]);};
 const ingest=async(e,actor,source)=>{await db.exec('reset role;set role service_role');return call('select diagnostics_ingest($1,$2,$3)',[e,actor,source]);};
 const handler=diagnosticsHandler({authenticate:async token=>token==='valid-session'?userId(other):null,ingest});
 const http=require('node:http');const server=http.createServer(async(req,res)=>{const chunks=[];for await(const c of req)chunks.push(c);const result=await handler(new Request('https://diagnostics.test',{method:req.method,headers:req.headers,body:Buffer.concat(chunks)}));res.writeHead(result.status,Object.fromEntries(result.headers));res.end(await result.text());});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+server.address().port;
 let stored=null,sendCount=0,offline=true;const source=base();
 const send=async(event,actor)=>{sendCount++;if(offline)throw Error('offline');const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(actor?{Authorization:'Bearer valid-session'}:{})},body:JSON.stringify(event)});assert.equal(r.status,202);};
 const storage={getItem:async()=>stored,setItem:async(k,v)=>{stored=v;}};
 const reporter=createReporter({info:source,storage,send});await reporter.ready;
 try {
 await t.test('no-user-action capture survives offline, redacts the input and sends on restart',async()=>{
  const target=new EventTarget();observeGlobals(reporter,target);reporter.identify(userId(other));reporter.context({route:'appearance',operation:'appearance.save'});
  const event=new Event('error');event.error=Object.assign(new TypeError('Customer Alice 0999123456 password=SECRET'),{stack:'TypeError: Customer Alice 0999123456\n at render (https://example.test/secret/screen.tsx:12:4)'});target.dispatchEvent(event);
  await new Promise(r=>setTimeout(r,25));reporter.stop();assert.equal(reporter.status().pending,1);assert(!stored.includes('Alice'));assert(!stored.includes('0999123456'));assert(!stored.includes('SECRET'));assert(!stored.includes('secret/'));
  offline=false;const restarted=createReporter({info:source,storage,send});await restarted.ready;await restarted.flush();restarted.stop();
  await db.exec('reset role');assert.equal((await db.query('select count(*) n from naturecare_private.diagnostics_events')).rows[0].n,1);
 });
 await t.test('private details require owner or explicit delegation; full admin alone is insufficient',async()=>{
  await as(admin);await assert.rejects(call('select diagnostics_directory()'),/تفويض/);
  await as(other);await assert.rejects(call('select diagnostics_directory()'),/تفويض/);
  await as(owner);const d=await call('select diagnostics_directory($1,0)',[{environment:'acceptance'}]);assert.equal(d.total,1);assert.equal(d.rows[0].operation,'appearance.save');assert.equal(d.can_write,true);
  await call('select diagnostics_grant($1,false,false)',[userId(admin)]);await as(admin);assert.equal((await call('select diagnostics_directory()')).total,1);await assert.rejects(call('select diagnostics_update($1,$2,10211)',[d.rows[0].id,'resolved']),/مسموح/);
 });
 await t.test('retry IDs do not inflate counts and distinct occurrences aggregate',async()=>{
  const e=base();await ingest(e,null,'test');await ingest(e,null,'test');await ingest({...e,event_id:crypto.randomUUID()},null,'test');
  await db.exec('reset role');const i=(await db.query('select * from naturecare_private.diagnostics_issues where operation=$1',[e.operation])).rows[0];assert.equal(i.occurrences,2);
  await as(owner);const d=await call('select diagnostics_details($1)',[i.id]);assert.equal(d.events.length,2);assert.equal(d.devices,1);assert.equal(d.accounts,0);
  await call('select diagnostics_update($1,$2,10211)',[i.id,'resolved']);await ingest({...e,event_id:crypto.randomUUID()},null,'test');
  await as(owner);assert.equal((await call('select diagnostics_details($1)',[i.id])).issue.state,'resolved');
  await ingest({...e,event_id:crypto.randomUUID(),build:10211,version:'1.2.11'},null,'test');await as(owner);assert.equal((await call('select diagnostics_details($1)',[i.id])).issue.state,'new');
 });
 await t.test('forged actor is ignored; oversized and wrong-origin payloads are refused',async()=>{
  await db.exec('reset role');const e={...base(),actor:userId(owner),password:'SECRET',stack:'password: SECRET\n at render (screen.tsx:12:4)'};
  const r=await handler(new Request('https://diagnostics.test',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(e)}));assert.equal(r.status,202);
  await db.exec('reset role');const row=(await db.query('select actor,payload from naturecare_private.diagnostics_events where id=$1',[e.event_id])).rows[0];assert.equal(row.actor,null);assert(!JSON.stringify(row.payload).includes('SECRET'));
  assert.equal((await handler(new Request('https://diagnostics.test',{method:'POST',headers:{origin:'https://evil.test','content-type':'application/json'},body:'{}'}))).status,403);
  assert.equal((await handler(new Request('https://diagnostics.test',{method:'POST',headers:{'content-type':'application/json'},body:'x'.repeat(25000)}))).status,413);
 });
 await t.test('native events use the same contract; malformed and flooding input cannot read or overflow data',async()=>{
  const e={...base(),app:'captain',category:'native_crash',severity:'fatal',error_type:'Resources.NotFoundException',stack:'draw (TrackingWidget.kt:97:0)'};
  for(let n=0;n<31;n++){const r=await ingest({...e,event_id:crypto.randomUUID()},null,'native-test');if(n===30)assert.equal(r.limited,true);}
  await as(other);await assert.rejects(db.query('select * from naturecare_private.diagnostics_events'),/permission/);
 });
 }finally{reporter.stop();await new Promise(r=>server.close(r));await db.close();}
});

test('Hermes rejected promises are observed in release mode and previous fatal handling still runs',async()=>{
 const {createReporter,observeGlobals}=await import('../diagnostics-core.js');let tracker,handler,previous=0;const deliveries=[];
 const reporter=createReporter({info:base(),storage:{getItem:async()=>null,setItem:async()=>{}},send:async event=>deliveries.push(event)});
 const target={HermesInternal:{enablePromiseRejectionTracker:value=>{tracker=value;}},ErrorUtils:{getGlobalHandler:()=>()=>{previous++;},setGlobalHandler:value=>{handler=value;}}};
 observeGlobals(reporter,target);tracker.onUnhandled(1,new TypeError('Customer Alice'));handler(new Error('SECRET'),true);
 await reporter.ready;await new Promise(r=>setTimeout(r,25));await reporter.flush();reporter.stop();assert.equal(previous,1);assert.equal(deliveries.length,2);assert(!JSON.stringify(deliveries).includes('Alice'));assert(!JSON.stringify(deliveries).includes('SECRET'));
});

test('temporary ingestion failures request a retry instead of discarding a valid report',async()=>{
 const {diagnosticsHandler}=await import('../supabase/functions/_shared/app-diagnostics.ts');const handler=diagnosticsHandler({authenticate:async()=>null,ingest:async()=>{throw Error('temporary database failure');}});
 assert.equal((await handler(new Request('https://diagnostics.test',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(base())}))).status,503);
 assert.equal((await handler(new Request('https://diagnostics.test',{method:'POST',headers:{'content-type':'application/json'},body:'{bad'}))).status,400);
});

test('SQLSTATE codes survive the allowlist without accepting personal numeric values',async()=>{
 const {normalizeDiagnostic}=await import('../diagnostics-core.js');
 assert.equal(normalizeDiagnostic({...base(),error_code:'42501'}).error_code,'42501');
 assert.equal(normalizeDiagnostic({...base(),error_code:'0999123456'}).error_code,'UNEXPECTED');
});

test('malformed UUIDs are rejected before reaching ingestion or consuming database resources',async()=>{
 const {diagnosticsHandler}=await import('../supabase/functions/_shared/app-diagnostics.ts');let called=0;
 const handler=diagnosticsHandler({authenticate:async()=>null,ingest:async()=>{called++;return {accepted:true};}});
 for(const field of ['event_id','installation']){
  const event={...base(),[field]:'-'.repeat(36)};
  const response=await handler(new Request('https://diagnostics.test',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(event)}));
  assert.equal(response.status,400);
 }
 assert.equal(called,0);
});
