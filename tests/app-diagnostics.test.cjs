const {test}=require('node:test');const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');
const base=()=>({schema:1,severity:'error',category:'api_failure',event_id:crypto.randomUUID(),installation:crypto.randomUUID(),app:'marketer',platform:'android',environment:'acceptance',version:'1.2.10',build:10210,error_type:'TypeError',error_code:'UNEXPECTED',operation:'api.submit',route:'settings',stack:'render (screen.tsx:12:4)',occurred_at:new Date().toISOString()});

test('Android crash acceptance expects the preview APK build even outside its build-step environment',()=>{
 const {execFileSync}=require('node:child_process'),path=require('node:path');
 const root=path.resolve(__dirname,'..');
 const env={...process.env,CAPTAIN_REQUIRE_FIREBASE:'0',EXPO_PUBLIC_ACCEPTANCE_LOCAL:'0',CAPTAIN_ACCEPTANCE_API_URL:''};
 const preview=JSON.parse(execFileSync(process.execPath,['-e',
  "const e=require('./apps/captain/app.config.js').expo;console.log(JSON.stringify({package:e.android.package,build:e.android.versionCode}))"],
  {cwd:root,env:{...env,CAPTAIN_PREVIEW:'1'},encoding:'utf8'}));
 assert.equal(preview.package,'net.naturecare.delivery.captain.preview');
 // Execute the actual helper without installing an APK or initializing the acceptance stack.
 const script=`import ast,json,os,pathlib,subprocess,sys
file=pathlib.Path(sys.argv[1])
function=next(n for n in ast.parse(file.read_text()).body if isinstance(n,ast.FunctionDef) and n.name=='captain_build')
namespace={'__file__':str(file),'pathlib':pathlib,'subprocess':subprocess,'os':os}
exec(compile(ast.Module(body=[function],type_ignores=[]),str(file),'exec'),namespace)
builds=[]
for inherited in (None,'0','1'):
 if inherited is None: os.environ.pop('CAPTAIN_PREVIEW',None)
 else: os.environ['CAPTAIN_PREVIEW']=inherited
 builds.append(namespace['captain_build']())
print(json.dumps(builds))`;
 const actual=JSON.parse(execFileSync('python3',['-c',script,path.join(root,'tests/acceptance/android_diagnostics.py')],
  {cwd:root,env,encoding:'utf8'}));
 assert.deepEqual(actual,[preview.build,preview.build,preview.build]);
});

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
 const handler=diagnosticsHandler({authenticate:async token=>token==='valid-session'?userId(other):null,ingest,sourceSecret:'test-secret'});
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
  // An anonymous report of the fixed build cannot reopen the issue or move its latest version.
  await ingest({...e,event_id:crypto.randomUUID(),build:99999999,version:'9.9.9'},null,'test');await as(owner);
  let issue=(await call('select diagnostics_details($1)',[i.id])).issue;assert.equal(issue.state,'resolved');assert.equal(Number(issue.latest_build),10210);
  await ingest({...e,event_id:crypto.randomUUID(),build:10211,version:'1.2.11'},userId(other),'test');await as(owner);
  issue=(await call('select diagnostics_details($1)',[i.id])).issue;assert.equal(issue.state,'new');assert.equal(Number(issue.latest_build),10211);assert.equal(issue.latest_version,'1.2.11');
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

 await t.test('only the service edge wrapper may report app=server; the public endpoint refuses it',async()=>{
  await assert.rejects(ingest({...base(),app:'server'},null,'anon-source'),/INVALID_DIAGNOSTIC/);
  await assert.rejects(ingest({...base(),app:'captain'},null,'edge:staff-create'),/INVALID_DIAGNOSTIC/);
  const r=await handler(new Request('https://diagnostics.test',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...base(),app:'server'})}));
  assert.equal(r.status,400);
 });
 await t.test('stored events are capped per issue per hour; counters keep moving without storing',async()=>{
  const e={...base(),operation:'cap.issue',installation:undefined};let sampled=0;
  for(let n=0;n<55;n++){const r=await ingest({...e,event_id:crypto.randomUUID(),installation:crypto.randomUUID()},null,'cap-source-'+n);assert.equal(r.accepted,true);if(r.sampled)sampled++;}
  await db.exec('reset role');const i=(await db.query('select id,occurrences from naturecare_private.diagnostics_issues where operation=$1',['cap.issue'])).rows[0];
  assert.equal(Number(i.occurrences),55);assert.equal(sampled,5);
  assert.equal(Number((await db.query('select count(*) n from naturecare_private.diagnostics_events where issue_id=$1',[i.id])).rows[0].n),50);
 });
 await t.test('new anonymous issues are capped per hour, and staff and server reports keep their own ceilings',async()=>{
  let limited=0;
  const seen=[];for(let n=0;n<35;n++){const r=await ingest({...base(),operation:'flood.op'+n},null,'flood-'+n);seen.push(r);if(r.limited)limited++;}
  assert(limited>=5,'anonymous new issues beyond the hourly cap are refused: '+limited+' '+JSON.stringify(seen));
  await db.exec('reset role');assert(Number((await db.query("select count(*) n from naturecare_private.diagnostics_issues where operation like 'flood.op%'")).rows[0].n)<=30);
  // Exhaust the anonymous minute ceiling entirely: staff and server still get through.
  await db.exec("reset role;update naturecare_private.diagnostics_rate set amount=100000 where key='m:anonymous'");
  assert.equal((await ingest({...base(),operation:'flood.blocked'},null,'another')).limited,true);
  assert.equal((await ingest({...base(),operation:'staff.ok'},userId(other),'another')).accepted,true);
  assert.equal((await ingest({...base(),app:'server',platform:'edge',operation:'staff-create',route:'staff-create'},null,'edge:staff-create')).accepted,true);
  await db.exec("reset role;delete from naturecare_private.diagnostics_rate where key='m:anonymous'");
 });
 await t.test('a resolved server issue reopens when it recurs after resolution, whatever its build',async()=>{
  const s={...base(),app:'server',platform:'edge',version:'1.0.0',build:1,operation:'send-push',route:'send-push',error_code:'HTTP_500',category:'server_failure'};
  await ingest(s,null,'edge:send-push');await db.exec('reset role');
  const id=(await db.query("select id from naturecare_private.diagnostics_issues where app='server' and operation='send-push'")).rows[0].id;
  await as(owner);await call('select diagnostics_update($1,$2,35004)',[id,'resolved']);
  let issue=(await call('select diagnostics_details($1)',[id])).issue;assert.equal(issue.state,'resolved');assert(issue.resolved_at);
  await ingest({...s,event_id:crypto.randomUUID()},null,'edge:send-push');await as(owner);
  issue=(await call('select diagnostics_details($1)',[id])).issue;assert.equal(issue.state,'new');assert.equal(issue.resolved_at,null);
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
 const {diagnosticsHandler}=await import('../supabase/functions/_shared/app-diagnostics.ts');const handler=diagnosticsHandler({authenticate:async()=>null,ingest:async()=>{throw Error('temporary database failure');},sourceSecret:'test-secret'});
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
 const handler=diagnosticsHandler({authenticate:async()=>null,ingest:async()=>{called++;return {accepted:true};},sourceSecret:'test-secret'});
 for(const field of ['event_id','installation']){
  const event={...base(),[field]:'-'.repeat(36)};
  const response=await handler(new Request('https://diagnostics.test',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(event)}));
  assert.equal(response.status,400);
 }
 assert.equal(called,0);
});

test('Hermes, OTA, Metro, JavaScriptCore and JVM frames keep the function and file; values and directories never do',async()=>{
 const {technicalStack,normalizeDiagnostic,STACK_FRAMES,BREADCRUMBS}=await import('../diagnostics-core.js');
 const stack=['TypeError: Customer Alice 0999123456',
  '    at submitOrder (address at index.android.bundle:1:234567)',
  '    at anonymous (address at /data/user/0/net.naturecare.delivery.captain/files/.expo-internal/7f3a9c2e1b.hbc:1:2345)',
  '    at loadData (http://10.0.2.2:8081/index.bundle?platform=android&dev=true&minify=false:123:45)',
  'render@https://example.test/secret/admin-app.js:10:5',
  '    at net.naturecare.diagnostics.Foo.bar(Foo.kt:12)',
  '    at anonymous (native)'].join('\n');
 assert.equal(technicalStack(stack),['submitOrder (index.android.bundle:1:234567)','anonymous (7f3a9c2e1b.hbc:1:2345)','loadData (index.bundle:123:45)','render (admin-app.js:10:5)','net.naturecare.diagnostics.Foo.bar (Foo.kt:12:0)'].join('\n'));
 const long=Array.from({length:60},(_,n)=>`    at f${n} (index.android.bundle:1:${n})`).join('\n');
 assert.equal(technicalStack(long).split('\n').length,STACK_FRAMES);
 const crumbs=Array.from({length:30},(_,n)=>({route:'r'+n,operation:'o'+n}));
 assert.equal(normalizeDiagnostic({...base(),breadcrumbs:crumbs}).breadcrumbs.length,BREADCRUMBS);
});

test('identifiers shaped like secrets, keys or phone numbers never leave the device',async()=>{
 const {safeToken}=await import('../diagnostics-core.js');
 for(const v of ['phone:0944-123-456','0944 123 456','eyJhbGciOiJIUzI1NiJ9','apikey:sb_secret_abc','sb_publishable_xyz','user_token','reset_password','client_secret','key=abc','a@b','bearer'])assert.equal(safeToken(v),'unknown',v);
 for(const v of ['captain_custody_log','orders.list','club-rewards','finance-log','HTTP_500','keyboard','monkey_screen','api.submit'])assert.equal(safeToken(v),v,v);
});

test('the source key is a keyed HMAC of the platform client address, not an unsalted hash of a forgeable header',async()=>{
 const {clientAddress,sourceKey}=await import('../supabase/functions/_shared/app-diagnostics.ts');
 assert.equal(clientAddress(new Headers({'cf-connecting-ip':'203.0.113.7','x-forwarded-for':'1.1.1.1, 203.0.113.7'})),'203.0.113.7');
 assert.equal(clientAddress(new Headers({'x-real-ip':'203.0.113.8','x-forwarded-for':'1.1.1.1'})),'203.0.113.8');
 assert.equal(clientAddress(new Headers({'x-forwarded-for':'198.51.100.2, 10.0.0.1'})),'198.51.100.2');
 const a=await sourceKey('secret-a','2026-12-01','203.0.113.7'),b=await sourceKey('secret-b','2026-12-01','203.0.113.7');
 assert.match(a,/^[a-f0-9]{64}$/);assert.notEqual(a,b);
 const crypto=require('node:crypto');assert.notEqual(a,crypto.createHash('sha256').update('2026-12-01:203.0.113.7').digest('hex'));
 const {diagnosticsHandler}=await import('../supabase/functions/_shared/app-diagnostics.ts');
 const missing=diagnosticsHandler({authenticate:async()=>null,ingest:async()=>({accepted:true}),sourceSecret:''});
 assert.equal((await missing(new Request('https://diagnostics.test',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(base())}))).status,503);
});
