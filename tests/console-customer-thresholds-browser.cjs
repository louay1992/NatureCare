// «عتبات الزبون» in the console's offers tab (server 20261217130000; docs/customer-app-plan.ar.md, ق5 and ق17): drives the
// real console from dist/ (npm run build) against a synthetic server for admin_customer_thresholds,
// admin_save_customer_threshold and admin_customer_threshold_action. The empty state and the rule, the editor's own checks,
// a save, pause, resume and delete, and the phone's width.
const {test,before,after}=require('node:test');
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const ROOT=path.join(__dirname,'..','dist');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];window.thresholds=window.__seed||[];let n=0;
const answer=data=>Promise.resolve({data,error:null}),failure=message=>Promise.resolve({data:null,error:{message}});
const json=t=>({...t,live:t.active});
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:()=>{const q={then:(ok,err)=>Promise.resolve({data:[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq','in','gte','lte','is','not'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:p=>({data:{publicUrl:'https://assets.example/'+p}})})},
 rpc:(name,args)=>{
  window.calls.push([name,JSON.parse(JSON.stringify(args??null))]);
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_catalogue')return answer({rankings:{new_days:30,popular_days:30,popular_count:12},collections:[],tags:[],products:[]});
  if(name==='admin_offers')return answer({offers:[],provinces:[]});
  if(name==='admin_customer_thresholds')return answer(window.thresholds.map(json));
  if(name==='admin_save_customer_threshold'){
   const save=()=>{const p=args.p;if(!p.discount_type&&!p.free_delivery)return failure('THRESHOLD: العتبة تحتاج فائدة');
    const t={id:'t'+(++n),starts_at:'2026-12-17T00:00:00Z',...p};window.thresholds=[...window.thresholds.filter(x=>x.id!==args.p_id),t];return answer(json(t));};
   // A test can hold the save (window.holdSave) to see the busy button.
   return window.holdSave?window.holdSave.then(save):save();
  }
  if(name==='admin_customer_threshold_action'){
   const t=window.thresholds.find(x=>x.id===args.p_id);if(!t)return failure('THRESHOLD: العتبة غير موجودة');
   if(args.p_action==='delete'){window.thresholds=window.thresholds.filter(x=>x!==t);return answer({id:t.id,deleted:true});}
   t.active=args.p_action==='resume';return answer(json(t));
  }
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;
let browser,server,origin;
before(async()=>{
 server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname,file=path.join(ROOT,pathname==='/console'?'/console.html':pathname);
  try{const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.json')?'application/json':'text/html; charset=utf-8');res.end(bytes);}
  catch{res.statusCode=404;res.end('not found');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
});
after(async()=>{await browser?.close();server?.close();});
async function open(viewport,seed=null){
 const context=await browser.newContext({serviceWorkers:'block',viewport,timezoneId:'Asia/Damascus',locale:'ar-SY'});
 await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
 if(seed)await context.addInitScript(s=>{window.__seed=s;},seed);
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push('a window of the browser: '+d.message());void d.dismiss();});
 await page.goto(origin+'/console#catalogue');
 await page.locator('#page [data-action="cat-tab"][data-value="offers"]').click();
 await page.locator('#page input[name="offer-view"][value="customer"]').check();
 return {page,context,errors};
}
const lastCall=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).pop()?.[1],name);

test('customer thresholds | the console states the rule, checks the editor, saves, pauses, resumes and deletes',async()=>{
 const {page,context,errors}=await open({width:1280,height:900});
 try{
  await page.locator('#page .offer-view[data-view="customer"] .offer-empty').waitFor();
  assert.match(await page.locator('#page .cth-rule').innerText(),/لا يحمل أيٌّ منها عرضاً/);
  await page.locator('#page [data-action="cth-new"]').first().click();
  const form=page.locator('#cth-form');await form.waitFor();
  await form.locator('[type=submit]').click();
  assert.match(await form.locator('.form-problem').innerText(),/اسماً/,'the editor names what is missing before calling the server');
  await form.locator('[name=title]').fill('خصم الزبائن');
  await form.locator('[name=min_total]').fill('200');
  await form.locator('[name=discount_value]').fill('10');
  await form.locator('[type=submit]').click();
  await page.locator('#page .cth-row').first().waitFor();
  assert.deepEqual(await lastCall(page,'admin_save_customer_threshold'),{p_id:null,p:{title:'خصم الزبائن',min_total:200,discount_type:'percent',discount_value:10,free_delivery:false,ends_at:null,active:true}});
  const row=page.locator('#page .cth-row').first();
  assert.match(await row.innerText(),/خصم الزبائن[\s\S]*200[\s\S]*خصم 10%[\s\S]*فعّالة/);
  await row.locator('[data-action="cth-pause"]').click();
  await page.locator('#page .cth-row .status-pill',{hasText:'موقوفة'}).waitFor();
  await page.locator('#page [data-action="cth-resume"]').click();
  await page.locator('#page .cth-row .status-pill',{hasText:'فعّالة'}).waitFor();
  // The question names the threshold, and a refused delete is written in it.
  await page.locator('#page [data-action="cth-delete"]').click();
  const ask=page.locator('#confirm');
  assert.match(await ask.locator('h2').textContent(),/حذف عتبة «خصم الزبائن»؟/);
  await ask.getByRole('button',{name:'رجوع'}).click();
  assert.equal(await page.locator('#page .cth-row').count(),1);
  await page.locator('#page [data-action="cth-delete"]').click();
  await ask.getByRole('button',{name:'حذف العتبة'}).click();
  await page.locator('#page .offer-view[data-view="customer"] .offer-empty').waitFor();
  assert.deepEqual(errors,[]);
 }finally{await context.close();}
});

test('customer thresholds | the view slides in like the other two, a save spins, and its row lights once',async()=>{
 const {page,context,errors}=await open({width:1280,height:900});
 try{
  await page.locator('#page .offer-view[data-view="customer"][data-swap="fwd"]').waitFor({state:'attached',timeout:2000});
  await page.locator('#page .offer-view[data-view="customer"] .offer-empty').waitFor();
  await page.evaluate(()=>{window.holdSave=new Promise(r=>{window.releaseSave=r;});});
  await page.locator('#page [data-action="cth-new"]').first().click();
  const form=page.locator('#cth-form');await form.waitFor();
  await form.locator('[name=title]').fill('خصم الزبائن');
  await form.locator('[name=min_total]').fill('200');
  await form.locator('[name=discount_value]').fill('10');
  const submit=form.locator('[type=submit]');
  await submit.click();
  assert.equal(await submit.evaluate(b=>b.classList.contains('is-busy')),true,'the save button is busy');
  assert.equal(await submit.locator('.icon').evaluate(i=>getComputedStyle(i).animationName),'rank-spin','its arrows turn');
  await page.evaluate(()=>window.releaseSave());
  const row=page.locator('#page .cth-row').first();await row.waitFor();
  assert.equal(await row.getAttribute('data-saved'),'','the saved row is marked');
  assert.equal(await row.evaluate(r=>getComputedStyle(r).animationName),'cth-saved');
  await page.waitForTimeout(1300);
  await page.locator('#page input[name="offer-view"][value="list"]').check();
  await page.locator('#page input[name="offer-view"][value="customer"]').check();
  await page.locator('#page .cth-row').first().waitFor();
  assert.equal(await page.locator('#page .cth-row[data-saved]').count(),0,'a later repaint does not light the row again');
  assert.deepEqual(errors,[]);
 }finally{await context.close();}
});

test('customer thresholds | on a 320 phone the list and the editor fit without sideways scrolling',async()=>{
 const {page,context,errors}=await open({width:320,height:720},[{id:'tlong',title:'خصم الزبائن الكبير في موسم الأعياد للعائلات',min_total:1500000,discount_type:'amount',discount_value:150000,free_delivery:true,active:true,ends_at:'2027-01-31T20:59:59Z'}]);
 try{
  await page.locator('#page .cth-row').waitFor();
  const width=await page.evaluate(()=>document.documentElement.scrollWidth);
  assert.ok(width<=320,`page width ${width}`);
  await page.locator('#page [data-action="cth-new"]').first().click();
  await page.locator('#cth-form').waitFor();
  assert.ok(await page.evaluate(()=>document.querySelector('#sheet').scrollWidth<=document.querySelector('#sheet').clientWidth+1),'the editor fits');
  assert.deepEqual(errors,[]);
 }finally{await context.close();}
});
