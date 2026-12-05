const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {bootstrap,seedAccount,userId,claims}=require('./database-fixture.cjs');
(async()=>{
 const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();await bootstrap(db);const email='browser-owner@test';await seedAccount(db,email);await db.query('insert into subscription_owners(user_id) values($1)',[userId(email)]);
 await db.query("update auth.sessions set aal='aal1' where id=$1",[userId(email)]);
 const {diagnosticsHandler}=await import('../supabase/functions/_shared/app-diagnostics.ts');
 const handler=diagnosticsHandler({authenticate:async token=>token==='browser-session'?userId(email):null,sourceSecret:'browser-test-secret',ingest:async(event,actor,source)=>{await db.exec('reset role;set role service_role');return (await db.query('select diagnostics_ingest($1,$2,$3) result',[event,actor,source])).rows[0].result;}});
 let origin;const root=path.resolve(__dirname,'..','dist');
 const calls=[];
 const server=http.createServer(async(req,res)=>{try{
  const url=new URL(req.url,'http://localhost');const chunks=[];for await(const c of req)chunks.push(c);const body=Buffer.concat(chunks);
  if(url.pathname==='/functions/v1/app-diagnostics'){const r=await handler(new Request(origin+req.url,{method:'POST',headers:Object.fromEntries(Object.entries(req.headers).filter(([k])=>k!=='origin')),body}));res.writeHead(r.status,{'content-type':'application/json'});return res.end(await r.text());}
  if(url.pathname==='/fixture/mfa'){
   assert.equal(JSON.parse(body).code,'123456');
   await db.exec('reset role');
   await db.query("update auth.sessions set aal='aal2' where id=$1",[userId(email)]);
   res.writeHead(200,{'content-type':'application/json'});return res.end('{"error":null}');
  }
  if(url.pathname.startsWith('/rpc/')){
   const name=url.pathname.split('/').pop();
   assert(['diagnostics_permission','diagnostics_directory','diagnostics_details','diagnostics_update','is_subscription_owner','owner_has_strong_session'].includes(name));
   calls.push(name);
   await db.exec('reset role;set role authenticated');
   const aal=req.headers['x-fixture-aal']==='aal2'?'aal2':'aal1';
   await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email,userId(email),{aal})]);
   const args=JSON.parse(body||'{}');const keys=Object.keys(args);const sql='select '+name+'('+keys.map((k,i)=>k+'=>$'+(i+1)).join(',')+') result';
   const data=(await db.query(sql,Object.values(args))).rows[0].result;
   res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify({data,error:null}));
  }
  if(url.pathname==='/test-crash.js'){res.writeHead(200,{'content-type':'text/javascript'});return res.end("setTimeout(function savingAppearance(){throw new TypeError('Customer Alice 0999123456 SECRET');},0);");}
  if(url.pathname==='/app-config.js'){res.writeHead(200,{'content-type':'text/javascript'});return res.end('globalThis.DELIVERY_CONFIG='+JSON.stringify({supabaseUrl:origin,supabaseAnonKey:'public-test'}));}
  if(url.pathname==='/vendor/supabase.js'){
   res.writeHead(200,{'content-type':'text/javascript'});
   return res.end(`
    let aal='aal1';
    globalThis.supabase={createClient:()=>({
     auth:{
      getSession:async()=>({data:{session:{user:{id:${JSON.stringify(userId(email))}},access_token:'browser-session'}}}),
      onAuthStateChange:callback=>{
       (globalThis.fixtureAuthListeners||=[]).push(callback);
       return {data:{subscription:{unsubscribe(){}}}};
      },
      mfa:{
       listFactors:async()=>({data:{totp:[{id:'owner-factor',status:'verified'}]}}),
       challengeAndVerify:async({code})=>{
        const response=await fetch('/fixture/mfa',{method:'POST',body:JSON.stringify({code})});
        if(response.ok)aal='aal2';
        return response.json();
       }
      }
     },
     rpc:async(name,args)=>{
      if(name==='simulate_denied')return {data:null,status:403,error:{code:'42501',message:'غير مسموح'}};
      if(name==='simulate_failure')return {data:null,status:400,error:{code:'22P02',message:'Customer Alice SECRET'}};
      const response=await fetch('/rpc/'+name,{method:'POST',headers:{'x-fixture-aal':aal},body:JSON.stringify(args||{})});
      return response.json();
     }
    })};
   `);
  }
  const p=path.join(root,url.pathname==='/'?'diagnostics.html':url.pathname);if(!p.startsWith(root)||!fs.existsSync(p)){res.writeHead(404);return res.end();}res.writeHead(200,{'content-type':p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html'});res.end(fs.readFileSync(p));
 }catch(error){res.writeHead(500,{'content-type':'application/json'});res.end(JSON.stringify({error:error.message}));}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 const {chromium}=require('playwright');
 let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
  const page=await browser.newPage({viewport:{width:375,height:432},reducedMotion:'reduce'});
  await page.goto(origin+'/diagnostics.html?owner=1');
  const verify=page.getByRole('button',{name:'تحقّق واعرض التقارير'});
  await verify.waitFor({timeout:5000});
  assert.ok((await verify.boundingBox()).height>=44);
  assert.equal(await page.locator('.diagnostic-empty,.diagnostic-metrics').count(),0);
  assert.ok(!calls.includes('diagnostics_directory'),'a weak session does not request the directory');
  await verify.focus();await page.keyboard.press('Enter');
  const mfa=page.getByRole('dialog',{name:'تأكيد هوية المالك'});
  const confirm=mfa.getByRole('button',{name:'تحقق ومتابعة'});
  await confirm.waitFor();
  assert.equal(await mfa.evaluate(dialog=>getComputedStyle(dialog).animationName),'none');
  assert.ok((await confirm.boundingBox()).y+(await confirm.boundingBox()).height<=432);
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>document.activeElement?.dataset.diagnosticAction==='verify');
  assert.ok(!calls.includes('diagnostics_directory'),'cancelling verification leaves reports locked');
  await verify.click();
  await mfa.getByLabel('رمز المصادقة').fill('١٢٣٤٥٦');
  await confirm.click();
  await page.waitForSelector('.diagnostic-empty');
  assert.equal(await page.locator('.diagnostic-pagination').count(),0,'an empty result has no page range');
  await page.setViewportSize({width:1440,height:1000});
  await page.waitForFunction(()=>!!globalThis.NatureCareDiagnostics?.reporter); // No click to send; a real browser exception triggers the installed global hook.
  const sent=page.waitForResponse(r=>r.url().includes('/functions/v1/app-diagnostics')&&r.status()===202);
  await page.evaluate(()=>globalThis.NatureCareDiagnostics.reporter.context({route:'appearance',operation:'appearance.save'}));await page.addScriptTag({url:origin+'/test-crash.js'});await sent;
  await page.getByRole('button',{name:'تحديث التقارير'}).click();await page.waitForSelector('.diagnostic-row');await page.locator('.diagnostic-row').first().click();await page.waitForSelector('.diagnostic-event');
  const body=await page.locator('#diagnostics-center').innerText();assert(body.includes('TypeError'));assert(body.includes('test-crash.js:1:'));assert(body.includes('appearance.save'));assert(!body.includes('Alice'));assert(!body.includes('SECRET'));assert(body.includes('حساب موثّق'));
  const rpcSent=page.waitForResponse(r=>r.url().includes('/functions/v1/app-diagnostics')&&r.status()===202);
  await page.evaluate(async()=>{const c=supabase.createClient('https://example.test','public');await c.rpc('simulate_denied');const result=await c.rpc('simulate_failure');if(result.error.code!=='22P02')throw Error('RPC contract changed');});
  await rpcSent;
  await db.exec('reset role');
  const rpcEvent=(await db.query("select payload from naturecare_private.diagnostics_events where payload->>'operation'='simulate_failure'")).rows[0].payload;
  assert.equal(rpcEvent.error_code,'22P02');
  // Expected refusals (permission, business rules, missing optional functions) are not reported as defects.
  assert.equal((await db.query("select count(*) n from naturecare_private.diagnostics_events where payload->>'operation'='simulate_denied'")).rows[0].n,0);assert(!JSON.stringify(rpcEvent).includes('Alice'));
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false);
  await page.setViewportSize({width:375,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await page.locator('.diagnostic-detail').evaluate(e=>getComputedStyle(e).animationName),'none');
  await page.screenshot({path:'/tmp/nc-diagnostics-mobile.png',fullPage:true});
  await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:'/tmp/nc-diagnostics-desktop.png',fullPage:true});
  await page.evaluate(()=>globalThis.fixtureAuthListeners.forEach(callback=>callback('SIGNED_OUT')));
  await page.getByText('سجّل الدخول إلى اللوحة لعرض تقارير التطبيقات.').waitFor();
  assert.equal(await page.locator('.diagnostic-event,.diagnostic-row').count(),0);
  console.log('PASS owner verification, automatic browser exception → HTTP → actual migrations → owner dashboard, sign-out, privacy, desktop/mobile, reduced motion');
 }finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));await db.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
