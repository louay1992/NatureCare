// Real settings console against an isolated, in-memory permission and settings fixture.
// Usage: node scripts/build-web.cjs && node tests/console-supervisor-pricing-browser.cjs [screenshots directory]
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];window.level=new URL(location.href).searchParams.get('level')||'write';
const settings={supervisor_min:5,supervisor_max:15,supervisor_price_presets:{
 high:[14,12,11,10,9,8],balanced:[12,10,9,8,7,6],smart:[10,8,7,6.5,6,5]
}};
const answer=data=>Promise.resolve({data,error:null});
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:()=>{const q={then:(ok,fail)=>answer([]).then(ok,fail)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 rpc:(name,args)=>{
  window.calls.push([name,args]);
  if(name==='my_access')return answer(window.level==='full'?{role:'full',perms:[]}:{role:'staff',perms:['console:settings:'+window.level]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data'||name==='console_section_data')return answer({settings:structuredClone(settings)});
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='commerce_save'){
   if(window.level==='read'||args.p_kind!=='limits')throw Error('unauthorized write');
   if(window.fail)return Promise.resolve({data:null,error:{message:'تعذّر حفظ الاقتراحات'}});
   Object.assign(settings,{supervisor_min:args.p_data.min,supervisor_max:args.p_data.max,supervisor_price_presets:args.p_data.supervisor_price_presets});
   return answer(null);
  }
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;
(async()=>{
 const root=path.resolve('dist'),out=process.argv[2];
 if(out)await fs.mkdir(out,{recursive:true});
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'/console.html':pathname);
  try{
   const bytes=await fs.readFile(file);
   res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.json')?'application/json':'text/html; charset=utf-8');
   res.end(bytes);
  }catch{res.statusCode=404;res.end('not found');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1366,height:960}});
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(7500);
  page.on('pageerror',e=>errors.push(e.message));
  const shot=async label=>{if(out){await page.waitForTimeout(500);await page.screenshot({path:path.join(out,label+'.png')});}};
  const open=page.locator('[data-action="edit"][data-value="limits"]').first(),sheet=page.locator('#editor[data-kind="limits"]');
  const field=name=>sheet.locator('[name="'+name+'"]');
  const saves=()=>page.evaluate(()=>window.calls.filter(([name])=>name==='commerce_save').map(([,args])=>args));
  const submit=()=>sheet.locator('button[type="submit"]').click();
  const status=sheet.locator('#sp-status'),preview=sheet.locator('[data-sp-example]');

  await page.goto(origin+'/console?level=read#settings');
  await page.locator('.sp-summary summary').click();
  assert.equal(await page.locator('.sp-summary tbody td').count(),18);
  assert.equal(await open.isVisible(),false);
  assert.deepEqual(await saves(),[]);

  await page.goto(origin+'/console?level=write#settings');
  await open.click();await sheet.waitFor();
  assert.equal(await sheet.locator('.sp-grid input').count(),18);
  assert.equal(await field('band-smart-3').inputValue(),'6.5');
  for(const name of ['عالي','متوازن','ذكي'])assert.equal(await sheet.getByRole('columnheader',{name,exact:true}).count(),1);
  await field('band-smart-1').fill('٦٫٥');
  assert.match(await preview.innerText(),/1,864 ل\.س/);
  assert.match(await preview.innerText(),/الربح 114 ل\.س/);
  await shot('01-edit');
  const base=sheet.locator('[data-sp-base]');
  for(const [amount,i] of [['0.01',0],['1000',0],['1000.01',1],['2000',1],['3000',2],['4000',3],['5000',4],['6001',5]]){
   await base.fill(amount);
   assert.equal(await sheet.locator('.sp-current').getAttribute('data-sp-band'),String(i));
   if(amount==='0.01')assert.match(await preview.innerText(),/السعر موقوف/);
  }
  await base.fill('1750');
  await field('band-high-0').fill('14.125');await submit();
  assert.match(await status.textContent(),/منزلتين/);
  assert.deepEqual(await saves(),[]);
  await field('band-high-0').fill('14.25');await field('max').fill('13');
  await submit();assert.equal(await field('band-high-0').inputValue(),'14.25');
  assert.equal(await field('band-high-0').getAttribute('aria-invalid'),'true');
  await sheet.locator('[data-sp-fit]').click();
  assert.equal(await field('band-high-0').inputValue(),'13');
  assert.deepEqual(await saves(),[],'fitting a suggestion must not save it');
  await page.setViewportSize({width:360,height:800});
  await sheet.locator('.sp-grid').scrollIntoViewIfNeeded();
  await shot('02-mobile');
  assert.equal(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await page.evaluate(()=>{window.fail=true;});
  await submit();await sheet.getByText('تعذّر حفظ الاقتراحات',{exact:true}).waitFor();
  assert.equal(await field('band-high-0').inputValue(),'13');
  await page.evaluate(()=>{window.fail=false;});
  // The administration's threshold for warning a supervisor of a customer price rise (20261216050000).
  assert.equal(await field('rise_warn').inputValue(),'10');
  await field('rise_warn').fill('8');
  await submit();await sheet.waitFor({state:'hidden'});
  const writes=await saves();
  assert.equal(writes.length,2);
  assert.deepEqual(writes[1],{p_kind:'limits',p_id:null,p_data:{min:5,max:13,customer_rise_warn:8,supervisor_price_presets:{
   high:[13,12,11,10,9,8],balanced:[12,10,9,8,7,6],smart:[10,6.5,7,6.5,6,5],
  }}});
  await page.locator('.sp-summary tbody tr:nth-child(2) td:last-child').filter({hasText:'6.5%'}).waitFor({state:'attached'});
  await open.click();await sheet.waitFor();
  assert.equal(await field('band-smart-1').inputValue(),'6.5');
  await page.evaluate(()=>{window.level='read';});
  await submit();await sheet.waitFor({state:'hidden'});
  assert.equal((await saves()).length,2,'losing write permission must block an open editor');

  // The revoked editor may still have its unsaved-changes guard as the
  // access refresh finishes. Open the independent owner session in a new tab.
  await page.close();
  const owner=await context.newPage();
  owner.setDefaultTimeout(7500);
  owner.on('pageerror',e=>errors.push(e.message));
  await owner.goto(origin+'/console?level=full#settings');
  await owner.locator('[data-action="edit"][data-value="limits"]').first().click();
  const ownerSheet=owner.locator('#editor[data-kind="limits"]');
  await ownerSheet.waitFor();
  assert.equal(await ownerSheet.locator('[name="band-smart-5"]').inputValue(),'5');
  assert.deepEqual(errors,[]);
  console.log('PASS supervisor pricing settings, roles and revoked access, bands, rounding, validation, explicit fitting, server error and saved values');
 }finally{await browser?.close();server.closeAllConnections();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
