// A12: home attention for peer operations. Optional reads must never turn unavailable counts into zero.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');
let fixture=require('./console-peer-browser-fixture.cjs');
fixture=fixture.replace("status:'pending',revision:1,amount:[", "overdue:i===0,status:'pending',revision:1,amount:[");
fixture=fixture.replace("window.calls=[];", "window.peerSummaryMode=new URL(location.href).searchParams.get('summary')||'ok';window.calls=[];");
fixture=fixture.replace("onAuthStateChange:()=>({})", "onAuthStateChange:fn=>{window.authEvent=fn;return{};},signInWithPassword:async()=>{session.user={id:'second-admin',email:'second-admin@example.test'};return{data:{session},error:null};}");
fixture=fixture.replace("window.calls.push([name,args]);", `window.calls.push([name,args]);
 if(name==='peer_transfer_attention'){
 if(window.peerSummaryMode==='missing')return Promise.resolve({data:null,error:{code:'PGRST202',message:'Could not find the function public.peer_transfer_attention without parameters in the schema cache'}});
 if(window.peerSummaryMode==='error')return Promise.resolve({data:null,error:{message:'Network timeout'}});
 if(window.peerSummaryMode==='held')return new Promise(resolve=>window.releasePeerSummary=()=>resolve({data:{pending:999,disputed:999,overdue:999},error:null}));
 if(window.peerSummaryMode==='zero')return answer({pending:0,disputed:0,overdue:0});
 }`);

// Measure at the client boundary so that reads bypassing ConsoleBackend are counted too.
fixture+=`
if(new URL(location.href).searchParams.has('budget')){
 const create=window.supabase.createClient;
 const budget=window.budget={active:0,peak:0,started:[]};
 async function read(name,work){
  budget.started.push(name);
  budget.peak=Math.max(budget.peak,++budget.active);
  try{await new Promise(r=>setTimeout(r,60));return await work();}
  finally{--budget.active;}
 }
 window.supabase.createClient=(...args)=>{
  const client=create(...args),{rpc,from}=client;
  client.rpc=(name,args)=>['my_access','subscription_access'].includes(name)?rpc(name,args):read(name,()=>rpc(name,args));
  client.from=table=>{
   const query=from(table),send=query.then.bind(query);
   query.then=(resolve,reject)=>read(table,()=>new Promise(send)).then(resolve,reject);
   return query;
  };
  return client;
 };
}
`;

(async()=>{
 const root=path.resolve('dist'),server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname,file=path.join(root,pathname==='/console'?'/console.html':pathname);
  if(!file.startsWith(root+path.sep)){res.writeHead(404).end();return;}
  const types={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml'};
  try{const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(bytes);}catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port,context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:900}});
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const panel=page.locator('[data-peer-alerts-slot]'),main=page.locator('#main'),sheet=page.locator('#sheet');
  for(const width of [375,1280]){
   await page.setViewportSize({width,height:900});
   await page.goto(origin+'/console?budget=1#home');
   await panel.getByText('عملية واحدة بحاجة للمطابقة',{exact:true}).waitFor();
   await page.waitForFunction(()=>window.budget.active===0);
   const {started,peak}=await page.evaluate(()=>window.budget);
   for(const name of ['peer_transfer_attention','admin_products','captains','admin_home_trends'])assert.ok(started.includes(name),name);
   assert.equal(peak,6,'all home reads must share six slots at '+width+'px');
  }
  await panel.getByText('عملية واحدة بحاجة للمطابقة',{exact:true}).waitFor();
  await panel.getByText('عملية متأخرة واحدة',{exact:true}).waitFor();
  await panel.getByText('عمليتان بانتظار الاستلام',{exact:true}).waitFor();
  assert.doesNotMatch(await panel.textContent(),/500,000|150,000|ل\.س/,'home attention contains counts only');
  if(process.env.PEER_MEDIA_DIR){await fs.mkdir(process.env.PEER_MEDIA_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.PEER_MEDIA_DIR,'console-peer-home-attention.png'),fullPage:true,animations:'disabled'});}

  // The aggregate home count opens the same state across stock and cash, rather than an empty stock-only list.
  await panel.getByRole('button',{name:'عرض المتأخرة',exact:true}).click();
  await main.locator('[data-peer-row="cash-83"]').waitFor();
  assert.equal(await main.locator('[data-peer-filter="status"]').inputValue(),'overdue');
  assert.equal(await main.getByRole('tab',{name:'كل العمليات',exact:true}).getAttribute('aria-selected'),'true');
  const overdue=await page.evaluate(()=>window.calls.filter(c=>c[0]==='peer_transfer_page').at(-1)[1].p_filters);
  assert.equal(overdue.kind,'all');assert.equal(overdue.status,'overdue');
  await main.getByRole('button',{name:'تفاصيل NC-CASH-83',exact:true}).click();
  await sheet.locator('[data-peer-detail="cash-83"]').waitFor();await sheet.getByRole('button',{name:'إغلاق',exact:true}).click();
  await page.locator('.nav-item[href="/console#home"]').click();
  await panel.getByRole('button',{name:'مراجعة الخلافات',exact:true}).click();
  await main.locator('[data-peer-row="cash-81"]').waitFor();
  assert.equal(await main.locator('[data-peer-filter="status"]').inputValue(),'disputed');
  await main.getByRole('button',{name:'تفاصيل NC-CASH-81',exact:true}).click();await sheet.locator('[data-peer-detail="cash-81"]').waitFor();
  await sheet.getByRole('button',{name:'إغلاق',exact:true}).click();
  // One kind alone restores its usual scope, and is a tab above the page then (finding 72).
  await main.getByRole('tab',{name:'التحويلات المالية',exact:true}).click();await main.locator('[data-peer-row="cash-81"]').waitFor();
  assert.equal(await page.locator('#section-tabs').getByRole('link',{name:'أموال بين الكباتن',exact:true}).getAttribute('aria-current'),'page');

  // An optional-read failure leaves the rest of home usable and shows unknown, not zero: one note at the top of the
  // page names what could not be read, and its retry reads it again.
  await page.goto(origin+'/console?summary=error#home');
  const faults=page.locator('[data-home-faults]');
  await faults.getByText('تنبيهات الكباتن').waitFor({timeout:8000});
  assert.equal(await page.locator('.error-panel').count(),0);
  assert.equal(await page.locator('#login-form').count(),0);
  assert.doesNotMatch(await panel.textContent(),/0 عملية|لا عمليات/);
  await main.getByRole('heading',{name:'يحتاج تدخلك',exact:true}).waitFor();
  await page.evaluate(()=>window.peerSummaryMode='ok');
  await faults.getByRole('button',{name:'إعادة المحاولة',exact:true}).click();await panel.getByText('عملية واحدة بحاجة للمطابقة',{exact:true}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('[data-home-faults]').textContent.includes('تنبيهات الكباتن'));
  // A server without the peer migrations hides the feature: no panel, no raw PostgREST text, no peer routes.
  await page.goto(origin+'/console?summary=missing#home');
  await page.waitForFunction(()=>window.calls.some(c=>c[0]==='peer_transfer_attention'));
  await page.waitForFunction(()=>[...document.querySelectorAll('.nav-item')].filter(a=>!a.hidden).every(a=>!/\bpeer-/.test(a.dataset.routes)));
  assert.equal(await panel.textContent(),'');
  assert.doesNotMatch(await page.locator('#main').textContent(),/Could not find|schema cache/);
  await main.getByRole('heading',{name:'يحتاج تدخلك',exact:true}).waitFor();
  await page.goto(origin+'/console?summary=zero#home');
  await page.waitForFunction(()=>window.calls.some(c=>c[0]==='peer_transfer_attention'));
  await page.waitForFunction(()=>document.querySelector('[data-peer-alerts-slot]').textContent==='');

  // A held response after logout and a new administrator sign-in cannot replace the new session's counts.
  await page.goto(origin+'/console?summary=held#home');
  await page.waitForFunction(()=>typeof window.releasePeerSummary==='function');
  await panel.getByText('جارٍ التحقق من عمليات الكباتن المعلّقة…',{exact:true}).waitFor();
  await page.evaluate(()=>window.authEvent('SIGNED_OUT'));await page.locator('#login-form').waitFor();
  await page.evaluate(()=>window.peerSummaryMode='ok');
  await page.locator('#login-form [name="email"]').fill('second-admin@example.test');
  await page.locator('#login-form [name="password"]').fill('synthetic-fixture');
  await page.locator('#login-form').getByRole('button',{name:'تسجيل الدخول',exact:false}).click();
  await panel.getByText('عملية واحدة بحاجة للمطابقة',{exact:true}).waitFor();
  await page.evaluate(()=>window.releasePeerSummary());
  await page.waitForFunction(()=>document.querySelector('[data-peer-alerts-slot]')?.textContent.includes('عملية واحدة بحاجة للمطابقة'));
  assert.doesNotMatch(await panel.textContent(),/999/);
  assert.deepEqual(errors,[]);
  console.log('Peer home A12: count-only dispute/overdue/pending attention, exact all-kind state links to details, optional failure/old-server recovery, verified zero and delayed reply/session guard passed.');
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
