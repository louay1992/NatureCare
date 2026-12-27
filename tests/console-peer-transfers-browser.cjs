// Admin peer-cash/peer-stock journeys against synthetic RPC responses; no live account or production writes.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {launchChromium}=require('./browser-launch.cjs');

const fixture=require('./console-peer-browser-fixture.cjs');

(async()=>{
 const root=path.resolve('dist');
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'/console.html':pathname);
  if(!file.startsWith(root+path.sep)){res.writeHead(404).end();return;}
  const types={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml'};
  try{const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(bytes);}catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await launchChromium();
  const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:900},acceptDownloads:true});
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const media=process.env.PEER_MEDIA_DIR;if(media)await fs.mkdir(media,{recursive:true});
  const capture=async name=>{if(media){await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(media,name+'.png'),fullPage:true,animations:'disabled'});}};
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const main=page.locator('#main'),sheet=page.locator('#sheet');
  const calls=name=>page.evaluate(key=>window.calls.filter(c=>c[0]===key).map(c=>c[1]),name);
  await page.goto(origin+'/console#peer-cash');
  await main.locator('[data-peer-row="cash-81"]').waitFor();
  assert.equal(await page.locator('#section-tabs').getByRole('link',{name:'أموال بين الكباتن'}).getAttribute('aria-current'),'page');
  await capture('console-peer-cash');
  await main.getByText('500,000 ل.س',{exact:true}).waitFor();
  await main.getByRole('button',{name:'بانتظار الاستلام 2 الحجز قائم حتى حسم العملية',exact:false}).waitFor();
  assert.equal(await page.locator('[data-action="peer-page"][data-value="prev"]').isDisabled(),true);
  assert.equal(await page.locator('[data-action="peer-page"][data-value="next"]').isDisabled(),true);

  // A filter change dispatches one read and keeps its server-owned state.
  const filterReads=(await calls('peer_transfer_page')).length;
  await main.locator('[data-peer-filter="status"]').selectOption('disputed');
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='peer_transfer_page').at(-1)[1].p_filters.status==='disputed');
  assert.equal((await calls('peer_transfer_page')).length,filterReads+1);
  await main.locator('[data-peer-filter="status"]').selectOption('all');
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='peer_transfer_page').at(-1)[1].p_filters.status==='all');

  // The settings retain unspecified monetary/timing bounds. No invented defaults are sent to the server.
  await main.getByRole('button',{name:'الإعدادات',exact:true}).click();
  await sheet.locator('#peer-settings-form').waitFor();
  for(const key of ['max_amount','reminder_hours','escalation_hours'])assert.equal(await sheet.locator('[name="'+key+'"]').inputValue(),'');
  await sheet.locator('[name="cash_enabled"]').check();
  await sheet.getByRole('button',{name:'حفظ القواعد'}).click();
  await sheet.waitFor({state:'hidden'});
  assert.deepEqual((await calls('peer_transfer_settings')).at(-1).p_settings,{stock_enabled:false,cash_enabled:true,max_amount:null,daily_limit:null,reminder_hours:null,escalation_hours:null});

  // A peer notification opens the authorized operation and keeps its proper console destination.
  await page.locator('#section-tabs').getByRole('link',{name:'بضاعة بين الكباتن',exact:true}).click();
  await main.locator('[data-peer-row="stock-82"]').waitFor();
  await page.getByRole('button',{name:'الإشعارات',exact:true}).click();
  await sheet.getByRole('button',{name:'عرض العملية',exact:true}).click();
  await sheet.locator('[data-peer-detail="cash-81"]').waitFor();
  assert.equal(new URL(page.url()).hash,'#peer-cash');
  await sheet.getByRole('button',{name:'إغلاق',exact:true}).click();

  // A later search wins even if an older RPC resolves last.
  await page.evaluate(()=>window.holdList=true);
  const search=main.locator('[data-peer-filter="search"]');
  await search.fill('old');await page.waitForFunction(()=>!!window.releaseList);
  await search.fill('81');await page.waitForFunction(()=>window.calls.some(c=>c[0]==='peer_transfer_page'&&c[1].p_filters.search==='81'));
  await page.evaluate(()=>window.releaseList());
  await main.locator('[data-peer-row="cash-81"]').waitFor();assert.equal(await main.getByText('OLD RESPONSE').count(),0);
  await search.fill('');await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='peer_transfer_page').at(-1)[1].p_filters.search==='');

  // A closed slow details request cannot replace a newer settings dialog.
  await page.evaluate(()=>window.holdDetails=true);
  await main.getByRole('button',{name:'تفاصيل NC-CASH-81',exact:true}).click();await page.waitForFunction(()=>!!window.releaseDetails);
  await sheet.getByRole('button',{name:'إغلاق',exact:true}).click();
  await capture('console-peer-375');
  await main.getByRole('button',{name:'الإعدادات',exact:true}).click();await sheet.locator('#peer-settings-form').waitFor();
  await page.evaluate(()=>{window.holdDetails=false;window.releaseDetails();});
  assert.equal(await sheet.locator('#peer-settings-form').count(),1);
  await sheet.getByRole('button',{name:'إغلاق',exact:true}).click();

  // Reconciliation uses an explicit physical-assets acknowledgement, preserves the reason on failure,
  // reuses the same idempotency key, blocks repeated clicks and shows a receipt only after commit.
  await main.getByRole('button',{name:'تفاصيل NC-CASH-81',exact:true}).click();
  await sheet.getByText('أحتاج مطابقة النقد',{exact:true}).waitFor();
  await sheet.getByRole('button',{name:'اعتماد بعد المطابقة',exact:true}).click();
  const form=sheet.locator('#peer-operation-form');
  await form.locator('[name="note"]').fill('عُدّ كامل النقد بحضور الطرفين');
  await form.locator('[name="verified"]').check();
  await form.getByRole('button',{name:'اعتماد بعد المطابقة',exact:true}).click();
  await form.getByText('انقطع الاتصال. أعد المحاولة بنفس المرجع.',{exact:true}).waitFor();
  assert.equal(await form.locator('[name="note"]').inputValue(),'عُدّ كامل النقد بحضور الطرفين');
  assert.equal(await sheet.locator('.peer-success').count(),0);
  const first=(await calls('peer_transfer_action'))[0];
  assert.equal(first.p_payload.received,true);assert.equal(first.p_revision,3);
  await page.evaluate(()=>window.holdAction=true);
  await form.getByRole('button',{name:'اعتماد بعد المطابقة',exact:true}).click();
  await page.waitForFunction(()=>!!window.releaseAction);
  assert.equal(await form.locator('[type="submit"]').isDisabled(),true);
  assert.equal((await calls('peer_transfer_action')).length,2);
  assert.equal((await calls('peer_transfer_action'))[1].p_request,first.p_request);
  await page.evaluate(()=>{window.holdAction=false;window.releaseAction();});
  await sheet.getByText('سُجّل الإجراء بنجاح',{exact:true}).waitFor();
  await capture('console-peer-cash-receipt');
  for(const value of ['1,000,000 ل.س','500,000 ل.س','200,000 ل.س','700,000 ل.س'])assert.ok((await sheet.getByText(value,{exact:true}).count())>0,value);
  await sheet.getByRole('button',{name:'إغلاق',exact:true}).click();

  // The stock route renders product and before/after details as text (including untrusted notes).
  await page.locator('#section-tabs').getByRole('link',{name:'بضاعة بين الكباتن',exact:true}).click();
  await main.locator('[data-peer-row="stock-82"]').waitFor();
  await main.getByRole('button',{name:'تفاصيل NC-STOCK-82',exact:true}).click();
  await sheet.getByText('زيت الأرغان للعناية اليومية مع اسم طويل للاختبار',{exact:true}).waitFor();
  await sheet.getByText('المصدر 50 ← 40',{exact:true}).waitFor();
  await capture('console-peer-stock-detail');
  assert.equal(await page.evaluate(()=>!!window.xss),false);assert.equal(await sheet.locator('img[onerror]').count(),0);
  await sheet.getByRole('button',{name:'تسجيل حركة عكسية',exact:true}).click();
  const reverse=sheet.locator('#peer-operation-form');await reverse.locator('[name="note"]').fill('عادت القطع سليمة للمصدر بعد المطابقة');await reverse.locator('[name="verified"]').check();
  await reverse.getByRole('button',{name:'تسجيل حركة عكسية',exact:true}).click();
  await sheet.getByText('سُجّل الإجراء بنجاح',{exact:true}).waitFor();
  assert.equal((await calls('peer_transfer_action')).at(-1).p_payload.returned,true);
  await sheet.getByRole('button',{name:'إغلاق',exact:true}).click();

  // Exports cover the complete filtered page, and a non-authorized server response is surfaced.
  await main.getByRole('button',{name:'تصدير الكشف',exact:true}).click();
  const downloading=page.waitForEvent('download');await sheet.getByRole('button',{name:'ملف CSV',exact:true}).click();
  const download=await downloading,downloadPath=await download.path(),csv=await fs.readFile(downloadPath,'utf8');
  assert.equal((await calls('peer_transfer_export')).length,1,'the filtered export uses one server snapshot');
  assert.match(csv,/NC-STOCK-82/);assert.match(csv,/معكوسة/);assert.equal(download.suggestedFilename(),'NatureCare-peer-stock.csv');
  await sheet.waitFor({state:'hidden'});

  // Narrow Arabic, large text, all approved accents, reduced motion and keyboard-visible forms.
  await page.setViewportSize({width:375,height:812});await page.emulateMedia({reducedMotion:'reduce'});
  // Crossing 760px re-renders the list (console-app.js), replacing its rows; a row read across that swap is detached
  // and has no computed style. Wait for the narrow render, then read the row and its style in one step.
  await page.waitForFunction(()=>matchMedia('(max-width:760px)').matches);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  for(const accent of ['forest','olive','slate']){
   await page.evaluate(accent=>{document.documentElement.dataset.accent=accent;document.documentElement.dataset.type='large';},accent);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'no horizontal overflow '+accent);
   assert.equal(await page.evaluate(()=>{const row=document.querySelector('#main .peer-row,#main [data-peer-row]');return row?getComputedStyle(row).animationName:'missing';}),'none');
  }
  await capture('console-peer-375');
  await main.locator('[data-popover="peer-tools"] > summary').click();
  await main.getByRole('button',{name:'الإعدادات',exact:true}).click();await sheet.locator('#peer-settings-form').waitFor();
  await sheet.locator('[name="max_amount"]').focus();await page.keyboard.type('750000');
  await sheet.getByRole('button',{name:'حفظ القواعد',exact:true}).scrollIntoViewIfNeeded();
  assert.equal(await sheet.getByRole('button',{name:'حفظ القواعد',exact:true}).isVisible(),true);
  await sheet.getByRole('button',{name:'حفظ القواعد',exact:true}).click();await sheet.waitFor({state:'hidden'});
  await page.setViewportSize({width:812,height:375});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'landscape no horizontal overflow');
  await page.evaluate(()=>window.failPage=true);await main.getByRole('button',{name:'تحديث',exact:true}).click();
  await main.getByText('ليس لديك تفويض لقراءة السجل',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('Peer admin: settings/null bounds, request races, physical reconciliation, idempotent retry/receipt, stock reversal, safe export, RTL 375/landscape/large text/themes/reduced motion passed.');
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
