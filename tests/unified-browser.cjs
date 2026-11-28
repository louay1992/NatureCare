// Exercise the published HTML and shared operational JS with synthetic server responses.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=role=>`
window.DELIVERY_CONFIG=window.DELIVERY_CONFIG||{};
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:()=>{const q={then:(ok,err)=>Promise.resolve({data:[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq','in','or','gte','lte','lt','gt','abortSignal','maybeSingle','neq','is','not'])q[k]=()=>q;return q;},
 rpc:(name)=>Promise.resolve({data:name==='my_access'?{role:'${role}',perms:['view_orders']}:name==='subscription_access'?{schema:1,allowed:true,configured:false}:name==='commerce_admin_data'?{categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[]}:name==='commerce_operations_summary'?{waiting:[],waiting_count:0,reservations:[]}:[],error:null}),
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;
(async()=>{
 const root=path.resolve('dist');
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'/console.html':pathname.startsWith('/console/work/')?'/console-work.html':pathname==='/console/practice'?'/console-training.html':pathname);
  try{const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.json')?'application/json':'text/html');res.end(bytes);}catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port;
  for(const role of ['full','staff']){
   const context=await browser.newContext({serviceWorkers:'block',viewport:{width:role==='full'?1280:390,height:840}});
   const errors=[];await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture(role)}):r.request().url().startsWith(origin)?r.continue():r.abort());
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/console');
   if(role==='full'){
    await page.locator('.nav-item[href="/console/work/new"]').click();
    await page.waitForSelector('#main input',{timeout:10000});
    assert.equal(await page.locator('#main').count(),1);
    await page.locator('.nav-item[href="/console/work/ship"]').click();
    await page.waitForSelector('#shbody',{timeout:10000});
    await page.locator('.nav-item[href="/console#catalogue"]').click();
    await page.waitForSelector('[data-action="new-product"],[data-value="new-product"]');
   }else{
    await page.waitForURL('**/console/work/orders');await page.waitForSelector('#splash.off',{state:'attached'});
    assert.equal(await page.locator('.nav-item[href="/console/work/captains"]').count(),0);
    assert.equal(await page.locator('.nav-item[href="/console/work/new"]').count(),0);
    assert.equal(await page.locator('.sidebar nav .nav-item').count(),2);
   }
   assert.deepEqual(errors,[]);await context.close();
  }
  console.log('Unified shell, fulfillment, shipping, catalogue and scoped staff navigation passed.');
 }finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
