const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const {launchChromium}=require('./browser-launch.cjs');
const fixture=`
window.calls=[];window.configured=true;window.write=false;window.failRequest=true;window.queued=false;
const at='2026-12-11T01:00:00Z';
const run={id:'saved',report_no:32,status:'completed',trigger:'scheduled',attempt:1,requested_at:at,scheduled_for:at,as_of:at,completed_at:at,version:1,summary:{captains:2,accounts:2,matched:1,difference:1,review:0,issues:1}};
const row={captain_id:'captain-one',name:'كابتن دمشق',active:true,currency:'ل.س',state:'difference',source_total:'139290',ledger_total:'139190',operational_total:'139290',ledger_gap:'-100',operational_gap:'100',issue_count:1,entry_count:40,sources:[{family:'order',expected:'139290',actual:'139190',sources:2,entries:40}]};
const issue={key:'order:source-one',family:'order',ref:'source-one',reason:'amount_mismatch',expected:'139290',actual:'139190',gap:'-100',entry_count:1,facts:{order_no:34,status:'delivered',note:'<img src=x onerror=alert(1)>'}};
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'auditor',email:'audit@example.test'},access_token:'fixture'}}}),onAuthStateChange:fn=>(window.authChange=fn,{})},
 rpc:async(name,args={})=>{window.calls.push([name,args]);let data=[];
 if(name==='my_access')data={role:'staff',perms:['console:custody-reconciliation:'+(window.write?'write':'read')]};
 if(name==='subscription_access')data={schema:1,allowed:true,configured:false};
 if(name==='console_section_data')data={};
 if(name==='admin_custody_audit_status')data={configured:window.configured,delayed:false,time:'04:00',timezone:'Asia/Damascus',last_tick_at:at,daily:window.daily||{scheduled_for:at,status:'completed',attempt:1,late:false},next_at:'2026-12-12T01:00:00Z'};
 if(name==='admin_custody_audit_runs')data={rows:[run],has_more:false};
 if(name==='admin_custody_export_page'){
  if(window.holdReport)return new Promise(resolve=>window.releaseReport=()=>resolve({data:{...data,run,rows:[],total:0,has_more:false},error:null}));
  data={run,rows:[{...row,issues:[{...issue,postings:[{seq:'440',at,kind:'collection',amount:'139190',currency:'ل.س',note:'قيد تجريبي',source:'live'}]}]}],total:1,has_more:false};
 }
 if(name==='admin_custody_audit_report'){
  const shown=window.viewOnly?{...row,source_total:'139190',ledger_gap:'0',issue_count:0}:row;
  const r={...run,id:args.p_report,status:window.queued&&args.p_report!=='saved'?'queued':'completed'};
  data={run:r,rows:r.status==='queued'||args.p_search==='زز'?[]:args.p_state==='matched'?[{...row,captain_id:'captain-two',name:'كابتن ثانٍ',state:'matched',issue_count:0}]:[shown],total:1,has_more:false};
  if(window.holdReport)return new Promise(resolve=>window.releaseReport=()=>resolve({data,error:null}));
 }
 if(name==='admin_custody_audit_issues')data={person:window.viewOnly?{...row,source_total:'139190',ledger_gap:'0',operational_total:window.noOperational?null:'139290',operational_gap:window.noOperational?null:'100',state:window.noOperational?'review':'difference',issue_count:0}:row,rows:window.viewOnly?[]:[issue],has_more:false};
 if(name==='admin_custody_audit_evidence')data={issue,postings:[{seq:'440',at,kind:'collection',amount:'139190',currency:'ل.س',note:'قيد تجريبي',source:'live'}],has_more:false};
 if(name==='admin_custody_audit_request'){
  if(window.failRequest){window.failRequest=false;return {data:null,error:{message:'انقطع الاتصال بعد الطلب'}};}
  window.queued=true;data={...run,id:args.p_request,status:'queued'};
 }
 return {data,error:null};},channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}})};`;
(async()=>{
 const root=path.resolve('dist'),out=path.resolve('.impeccable/review');await fs.mkdir(out,{recursive:true});
 const server=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://127.0.0.1');try{const file=path.join(root,u.pathname==='/console'?'/console.html':u.pathname),b=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.png')?'image/png':file.endsWith('.woff2')?'font/woff2':'text/html;charset=utf-8');res.end(b);}catch{res.statusCode=404;res.end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await launchChromium({args:['--js-flags=--max-old-space-size=384']});
  const origin='http://127.0.0.1:'+server.address().port;
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:1000},timezoneId:'America/New_York',reducedMotion:'reduce'});
  await ctx.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/console#custody-reconciliation');const area=page.locator('.ca-workspace');
  await area.getByRole('heading',{name:'مطابقة العهدة',exact:true}).waitFor();await area.locator('[data-ca-result]').waitFor();
  assert.equal(await area.locator('[data-action=ca-new]').count(),0,'reader cannot request a report');
  assert.match(await area.locator('.ca-report-top').textContent(),/04:00/,'capture time uses Damascus despite New York browser');
  assert.match(await area.textContent(),/139,290/);assert.match(await area.textContent(),/-100/);
  await page.evaluate(()=>{window.daily={scheduled_for:'2026-12-11T01:00Z',status:'failed',attempt:3,late:false};});await area.locator('[data-action=ca-refresh]').click();await area.getByText(/فشلت المحاولات الثلاث/).waitFor();
  assert.equal(await area.locator('.ca-schedule-warning').count(),1);
  await page.evaluate(()=>{window.daily={scheduled_for:'2026-12-11T01:00Z',status:'queued',late:true};});await area.locator('[data-action=ca-refresh]').click();await area.getByText(/تأخر إنجاز التقرير/).waitFor();
  await page.evaluate(()=>{window.daily=null;window.viewOnly=true;});await area.locator('[data-action=ca-refresh]').click();await area.locator('[data-action=ca-person]').click();await area.locator('.ca-comparison').waitFor();assert.match(await area.locator('.ca-comparison').textContent(),/فرق العرض.*100/s);assert.match(await area.locator('.ca-detail').textContent(),/لا فروق مصدرية/);
  await page.evaluate(()=>{window.noOperational=true;});await area.locator('[data-action=ca-person]').click();await area.getByText(/الرصيد التشغيلي غير قابل للمقارنة/).waitFor();
  await page.evaluate(()=>{window.viewOnly=false;window.noOperational=false;});await area.locator('[data-action=ca-refresh]').click();await area.locator('[data-action=ca-detail-close]').click();
  await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:out+'/desktop.png',fullPage:true});
  await area.locator('[data-action=ca-person]').click();await area.locator('.ca-issues li').waitFor();
  await area.locator('.ca-issues summary').click();assert.match(await area.locator('.ca-facts').textContent(),/<img src=x/);assert.equal(await area.locator('.ca-facts img').count(),0);
  await area.locator('[data-action=ca-evidence]').click();await area.getByText('قيد تجريبي',{exact:false}).waitFor();assert.match(await area.locator('.ca-evidence').textContent(),/تحصيل طلب/);
  await page.setViewportSize({width:375,height:812});await page.evaluate(()=>scrollTo(0,0));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'375px contains table scrolling');
  await page.screenshot({path:out+'/mobile.png',fullPage:true});
  await page.setViewportSize({width:844,height:390});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:out+'/landscape.png',fullPage:true});
  await page.setViewportSize({width:1440,height:1000});
  const callsBefore=await page.evaluate(()=>window.calls.length);
  const download=page.waitForEvent('download');await area.locator('[data-action=ca-excel]').click();const file=await download;assert.match(file.suggestedFilename(),/NC-REC-000032.xlsx/);
  assert.deepEqual(await page.evaluate(n=>window.calls.slice(n).map(([k])=>k).filter(k=>k.startsWith('admin_custody_')),callsBefore),['admin_custody_export_page']);
  const Excel=require('exceljs'),book=new Excel.Workbook();await book.xlsx.readFile(await file.path());assert.equal(book.worksheets.length,5);assert.equal(book.getWorksheet('الفروق').getCell('E5').value,'طلب #34');assert.equal(book.getWorksheet('أدلة القيود').getCell('G5').value,'تحصيل طلب');
  // Rows that are asked for again end the file of the earlier ones, by the button of the empty list as well.
  await area.locator('[name=search]').fill('زز');await area.locator('[data-action=ca-filter]').click();await area.locator('[data-action=ca-clear]').waitFor();
  await page.evaluate(()=>{window.holdReport=true;});await area.locator('[data-action=ca-excel]').click();await area.locator('.ca-export-status').waitFor();
  await page.evaluate(()=>{window.holdReport=false;});await area.locator('[data-action=ca-clear]').click();await area.locator('[data-action=ca-person]').waitFor();
  await page.evaluate(()=>window.releaseReport());await page.waitForTimeout(150);
  assert.deepEqual([await area.locator('.ca-export-status').count(),await area.locator('[data-action=ca-excel]').isDisabled()],[0,false],'clearing the filters ends the export');
  await area.locator('[name=state]').selectOption('matched');await area.locator('[data-action=ca-filter]').click();await area.getByRole('button',{name:/كابتن ثانٍ/}).waitFor();assert.equal(await area.locator('.ca-detail').count(),0);
  await page.evaluate(()=>{window.configured=false;});await area.locator('[data-action=ca-refresh]').click();await area.getByText(/الجدولة غير متاحة/).waitFor();
  // New session with write permission: lost acknowledgement must reuse the same idempotency key.
  await page.reload();await page.evaluate(()=>{window.write=true;});await page.reload();
  // init script survives reload and runs before auth.
  await page.addInitScript(()=>{Object.defineProperty(window,'write',{get:()=>true,set:()=>{},configurable:true});});await page.reload();
  await area.locator('[data-action=ca-new]').waitFor();await area.locator('[data-action=ca-new]').click();await area.getByText('انقطع الاتصال بعد الطلب',{exact:false}).waitFor();
  await area.locator('[data-action=ca-new]').click();await area.getByRole('heading',{name:'التقرير في طابور التنفيذ'}).waitFor();
  const keys=await page.evaluate(()=>window.calls.filter(([n])=>n==='admin_custody_audit_request').map(([,a])=>a.p_request));assert.equal(keys.length,2);assert.equal(keys[0],keys[1]);
  await page.evaluate(()=>{window.queued=false;});await area.locator('[data-action=ca-refresh]').click();await area.locator('[data-ca-result]').waitFor();
  await page.evaluate(()=>{window.holdReport=true;});let downloads=0;page.on('download',()=>downloads++);
  await area.locator('[data-action=ca-excel]').click();await area.locator('[data-action=ca-export-cancel]').waitFor();
  await page.evaluate(()=>window.authChange('SIGNED_OUT',null));await page.evaluate(()=>window.releaseReport());
  await page.waitForTimeout(100);assert.equal(downloads,0);assert.equal(await page.locator('.ca-print-frame').count(),0);assert.deepEqual(errors,[]);
  console.log('Custody UI: scoped read/write, Damascus capture, source evidence, XSS, real XLSX, filters, scheduler failure, 375px/landscape, lost reply and logout cancellation passed.');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
