const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require('playwright');
const fixture=`
const session={user:{id:'profit-reader',email:'qa@example.test'},access_token:'fixture'};
const product={id:'p1',name:'منتج اختبار طويل الاسم للعناية بالبشرة <b>نصي</b>',qty:6,free_qty:1,returned_qty:1,orders:2,revenue:200000,cost:80000,unrecovered_cost:10000,leadership:6000,delivery_support:7000,investment:14000,investment_paid:7000,line_discount:5000,order_discount:10000,missing:0,disputes:0,expenses:3000,profit:80000,margin:40};
window.calls=[];window.reportError=false;window.hold=false;window.writer=false;
const answer=data=>Promise.resolve({data,error:null});
function payload(p){return {schema:1,as_of:'2026-12-10T22:00:00Z',currency:'ل.س',filters:p,offset:p.offset,limit:p.limit,total:1,has_more:false,rows:p.search==='empty'?[]:[product],totals:{...product,products:1},unallocated:5000,costs:[...(window.manual?[{key:'manual',manual_id:'m1',at:'2026-12-10T21:00:00Z',kind:'packaging',amount:8.25,currency:'ل.س',reference:'TEST-DOC-8',reason:'تغليف تجريبي'}]:[]),{key:'test',at:'2026-12-10T21:00:00Z',kind:'captain_expense',amount:5000,currency:'ل.س',reference:'EXP-1',reason:'ورق وتغليف <script>bad</script>'}],costs_total:1,orders:[{id:'o1',order_no:40,at:'2026-12-10T20:00:00Z',revenue:200000,cost:80000,investment:14000,profit:80000}],offers:[{id:'offer1',name:'عرض الاختبار',orders:1,line_discount:5000,order_discount:10000,delivery_support:7000,free_qty:1,free_cost:10000,revenue:200000,profit:80000}],investments:[{order_id:'o1',order_no:40,product_name:product.name,qty:6,returned_qty:1,investment:14000,investment_paid:7000,before_investment:94000,after_investment:80000,disputes:0}],coverage:{unrecovered_units:1,missing_dates:0,unknown_reward_cost:0,policy:'invoice-proportional-v1',status:'provisional',warnings:['النتيجة مؤقتة حتى اكتمال المطابقة']}};}
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({})},rpc:(name,args={})=>{
 window.calls.push([name,args]);if(name==='my_access')return answer({role:'staff',perms:['console:profitability:read']});
 if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});if(name==='console_section_data')return answer({});
 if(name==='admin_profitability_options')return answer({products:[{id:'p1',name:product.name}],categories:[{id:'cat1',name:'عناية'}],provinces:[{id:'prov1',name:'دمشق'},{id:'prov2',name:'ريف دمشق'}],areas:[{id:'area1',name:'المزة',province_id:'prov1'},{id:'area2',name:'قدسيا',province_id:'prov2'}],captains:[{id:'cap1',name:'كابتن التجربة'}],warehouses:[{id:'wh1',name:'المستودع'}],teams:[{id:'t1',name:'فريق التجربة'}],currency:'ل.س',can_write:window.writer});
 if(name==='admin_profitability_report'){if(window.reportError)return Promise.resolve({data:null,error:{message:'فشل التقرير التجريبي'}});const r=payload(args.p);if(window.hold)return new Promise(resolve=>window.releaseReport=()=>resolve({data:r,error:null}));return answer(r);}
 if(name==='admin_profitability_expense'){if(window.holdExpense)return new Promise(resolve=>window.releaseExpense=()=>{window.holdExpense=false;resolve({data:{id:args.p_id,reversed:args.p?.action==='reverse'},error:null});});if(window.loseExpense){window.loseExpense=false;return Promise.resolve({data:null,error:{message:'انقطع الرد بعد التوثيق'}});}return answer({id:args.p_id,reversed:args.p?.action==='reverse'});}return answer([]);
 },channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}})};`;
(async()=>{
 const root=path.resolve('dist'),server=http.createServer(async(req,res)=>{const pathname=new URL(req.url,'http://127.0.0.1').pathname,file=path.join(root,pathname==='/console'?'/console.html':pathname);try{const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.ttf')?'font/ttf':'text/html;charset=utf-8');res.end(bytes);}catch{res.statusCode=404;res.end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,args:JSON.parse(process.env.BROWSER_ARGS||'[]'),headless:true});const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:900},timezoneId:'America/New_York'});
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('pageerror:',e.message);});await page.goto(origin+'/console#profitability');
  const host=page.locator('[data-profitability-slot]');await host.getByText('بعد التكاليف المرتبطة',{exact:true}).waitFor();
  assert.equal(await host.locator('.console-permission-hidden[data-action="pf-tab"]').count(),0,'readers can use tabs');
  await host.getByText('فلاتر متقدمة',{exact:false}).click();const form=host.locator('[data-profit-filters]');
  await form.locator('[name=province]').selectOption('prov1');assert.equal(await form.locator('[name=area] option').count(),2);
  await form.locator('[name=area]').selectOption('area1');await form.locator('[name=source]').selectOption('personal_wallet');await form.locator('[name=funding]').selectOption('investment');await form.locator('[name=quality]').selectOption('complete');
  await form.getByRole('button',{name:'تطبيق الفلاتر'}).click();await host.getByText('بعد التكاليف المرتبطة',{exact:true}).waitFor();
  const args=await page.evaluate(()=>window.calls.filter(([n])=>n==='admin_profitability_report').at(-1)[1].p);
  assert.deepEqual([args.province,args.area,args.source,args.funding,args.quality],['prov1','area1','personal_wallet','investment','complete']);
  assert.equal(await form.locator('[name=province]').inputValue(),'prov1');
  await host.getByRole('button',{name:'حفظ الفلاتر',exact:true}).click();await host.getByRole('button',{name:'مسح الفلاتر',exact:true}).click();assert.equal(await form.locator('[name=province]').inputValue(),'');
  await host.getByRole('button',{name:'استعادة فلاتري',exact:true}).click();assert.equal(await form.locator('[name=province]').inputValue(),'prov1');
  await form.locator('[name=from]').fill('2026-12-11');await form.locator('[name=to]').fill('2026-12-01');await form.getByRole('button',{name:'تطبيق الفلاتر'}).click();await host.getByRole('alert').getByText('بداية الفترة بعد نهايتها').waitFor();
  await host.getByRole('button',{name:'مسح الفلاتر',exact:true}).click();
  await host.getByRole('button',{name:'مقارنة الفترة السابقة',exact:true}).click();await host.getByText('مقارنة بفترة مساوية سابقة',{exact:true}).waitFor();
  const comparisonCalls=await page.evaluate(()=>window.calls.filter(([n])=>n==='admin_profitability_report').slice(-2).map(([,a])=>a.p));
  const [current,previous]=comparisonCalls;assert.equal((Date.parse(current.to)-Date.parse(current.from)),(Date.parse(previous.to)-Date.parse(previous.from)));assert.equal(Date.parse(previous.to)+86400000,Date.parse(current.from));
  await host.getByRole('button',{name:'إيقاف المقارنة',exact:true}).click();
  for(const name of ['المنتجات','الطلبات','العروض','المصاريف','الاستثمار','المطابقة والمصادر']){await host.getByRole('button',{name,exact:true}).click();assert.ok(await host.locator('.profit-content').innerText());}
  await host.getByRole('button',{name:'المصاريف',exact:true}).click();assert.equal(await host.locator('[data-profit-expense]').count(),0);assert.equal(await host.locator('.profit-table-scroll script').count(),0);
  await host.getByRole('button',{name:'المنتجات',exact:true}).click();assert.equal(await host.locator('.profit-product b').count(),0,'untrusted names stay text');
  const few=host.locator('.profit-table-scroll tbody .nc-no-share').first();
  assert.equal(await few.textContent(),'—','six pieces are too few for a margin');assert.match(await few.getAttribute('title'),/6 قطع فقط.*10 قطع فأكثر/);
  const download=page.waitForEvent('download');await host.getByRole('button',{name:'Excel',exact:true}).click();const file=await download;const filePath=await file.path();
  const Excel=require('exceljs'),book=new Excel.Workbook();await book.xlsx.readFile(filePath);assert.equal(book.worksheets[0].views[0].rightToLeft,true);assert.equal(book.worksheets[0].getRow(4).getCell(1).value,'منتج اختبار طويل الاسم للعناية بالبشرة <b>نصي</b>');assert.equal(book.worksheets[0].getRow(4).getCell(6).value,80000);
  const popupPromise=page.waitForEvent('popup');await host.getByRole('button',{name:'PDF / طباعة',exact:true}).click();const popup=await popupPromise;await popup.waitForLoadState();assert.match(await popup.locator('body').innerText(),/نتيجة مؤقتة/);await popup.close();
  await page.evaluate(()=>window.hold=true);await host.getByRole('button',{name:'تحديث الربحية',exact:true}).click();await host.getByRole('status').getByText('جارٍ احتساب الربحية من مصادرها…').waitFor();
  await host.getByRole('button',{name:'مسح الفلاتر',exact:true}).click();await page.evaluate(()=>{window.hold=false;window.releaseReport();});await host.getByRole('button',{name:'تحديث الربحية',exact:true}).click();await host.locator('.profit-table-scroll').waitFor();
  await page.evaluate(()=>window.reportError=true);await host.getByRole('button',{name:'تحديث الربحية',exact:true}).click();await host.getByRole('alert').getByText('فشل التقرير التجريبي',{exact:false}).waitFor();assert.equal(await host.locator('.profit-table-scroll').count(),0,'failure never appears as old totals or zeros');await page.evaluate(()=>window.reportError=false);await host.getByRole('button',{name:'إعادة المحاولة',exact:true}).click();await host.locator('.profit-table-scroll').waitFor();
  await fs.mkdir('out/profitability',{recursive:true});
  for(const [width,height]of [[375,812],[740,390],[1280,900]]){await page.setViewportSize({width,height});await page.emulateMedia({reducedMotion:'reduce'});await page.locator('html').evaluate(el=>el.dataset.type='large');await host.getByRole('button',{name:'نظرة عامة',exact:true}).click();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'no page overflow at '+width);await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0);});await page.screenshot({path:'out/profitability/'+width+'.png',fullPage:true});}
  const writerContext=context;
  const writerFixture=fixture.replace('window.writer=false','window.writer=true').replace("perms:['console:profitability:read']","perms:['console:profitability:read','console:profitability:write']");
  const writer=await writerContext.newPage();await writer.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:writerFixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  await writer.goto(origin+'/console#profitability');const wh=writer.locator('[data-profitability-slot]');await wh.getByText('بعد التكاليف المرتبطة',{exact:true}).waitFor();
  await wh.getByRole('button',{name:'المصاريف',exact:true}).click();await wh.getByText('توثيق مصروف إضافي للربحية',{exact:true}).click();const expense=wh.locator('[data-profit-expense]');
  await expense.locator('[name=amount]').fill('8.25');await expense.locator('[name=category]').selectOption('packaging');await expense.locator('[name=reference]').fill('TEST-DOC-8');await expense.locator('[name=reason]').fill('تغليف تجريبي');
  await writer.evaluate(()=>window.loseExpense=true);await expense.getByRole('button',{name:'اعتماد توثيق المصروف'}).click();await wh.getByRole('alert').getByText('انقطع الرد بعد التوثيق',{exact:false}).waitFor();assert.equal(await expense.locator('[name=amount]').inputValue(),'8.25');
  await expense.getByRole('button',{name:'اعتماد توثيق المصروف'}).click();await wh.locator('.profit-table-scroll').waitFor();
  const attempts=await writer.evaluate(()=>window.calls.filter(([n])=>n==='admin_profitability_expense'));assert.equal(attempts.length,2);assert.equal(attempts[0][1].p_id,attempts[1][1].p_id,'retry keeps the same idempotency key after a lost reply');assert.equal(attempts[1][1].p.amount,'8.25');assert.equal(await expense.locator('[name=amount]').inputValue(),'','success clears the draft');
  await wh.getByText('توثيق مصروف إضافي للربحية',{exact:true}).click();await expense.locator('[name=amount]').fill('6.50');await expense.locator('[name=category]').selectOption('packaging');await expense.locator('[name=reference]').fill('TEST-DOC-9');await expense.locator('[name=reason]').fill('مصروف تجريبي ثان');
  await writer.evaluate(()=>window.holdExpense=true);await expense.getByRole('button',{name:'اعتماد توثيق المصروف'}).click();await wh.getByRole('button',{name:'كل الفترة',exact:true}).click();await wh.locator('.profit-table-scroll').waitFor();await wh.getByRole('button',{name:'هذا الشهر',exact:true}).click();await wh.locator('.profit-table-scroll').waitFor();await writer.evaluate(()=>window.releaseExpense());
  await writer.waitForFunction(()=>!document.querySelector('[data-profit-expense] button[type=submit]').disabled);await expense.getByRole('button',{name:'اعتماد توثيق المصروف'}).click();await wh.locator('.profit-table-scroll').waitFor();const delayed=await writer.evaluate(()=>window.calls.filter(([n])=>n==='admin_profitability_expense').slice(-2));assert.equal(delayed[0][1].p_id,delayed[1][1].p_id,'late acknowledgement after two filter changes keeps a retryable draft');
  // Reversing an expense locks from the first press: two quick ones, or one after the tab was drawn again, send one request.
  await writer.evaluate(()=>{window.manual=true;});await wh.getByRole('button',{name:'تحديث الربحية',exact:true}).click();
  const reverse=wh.locator('[data-profit-reverse]');await reverse.waitFor({state:'attached'});await wh.getByText('عكس التوثيق',{exact:true}).click();
  await reverse.locator('[name=reason]').fill('أُدخل المستند مرتين');await writer.evaluate(()=>{window.holdExpense=true;});
  const confirmReverse=reverse.locator('button[type=submit]');await confirmReverse.dblclick();
  assert.equal(await confirmReverse.textContent(),'جارٍ العكس…');assert.equal(await confirmReverse.isDisabled(),true);
  const reversals=()=>writer.evaluate(()=>window.calls.filter(([n,a])=>n==='admin_profitability_expense'&&a.p?.action==='reverse').length);
  await wh.getByRole('button',{name:'المصاريف',exact:true}).click();await reverse.evaluate(f=>{f.elements.reason.value='أُدخل المستند مرتين';f.requestSubmit();});assert.equal(await confirmReverse.isDisabled(),true,'drawn again, it is still locked');
  assert.equal(await reversals(),1,'one request');
  await writer.evaluate(()=>{window.manual=false;window.releaseExpense();});await reverse.waitFor({state:'detached'});assert.equal(await reversals(),1);await writer.close();
  assert.deepEqual(errors,[]);console.log('Profitability browser: filters, readers, tabs, escaping, real XLSX, print, stale requests, retry, responsive layouts passed.');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
