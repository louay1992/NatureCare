// Extended administrator journeys, entirely synthetic: policies, stock requests, analytics, PDF and private proofs.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');
const fixture=require('./console-peer-browser-fixture.cjs');

(async()=>{
 const root=path.resolve('dist');
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname,file=path.join(root,pathname==='/console'?'/console.html':pathname);
  if(!file.startsWith(root+path.sep)){res.writeHead(404).end();return;}
  const types={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml'};
  try{const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(bytes);}catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port,context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:900}});
  await context.addInitScript(()=>{window.print=()=>{window.__peerPrintCalled=true;};window.open=(url,target,features)=>{window.__peerOpened={url,target,features};return null;};});
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const main=page.locator('#main'),sheet=page.locator('#sheet'),calls=name=>page.evaluate(key=>window.calls.filter(c=>c[0]===key).map(c=>c[1]),name);
  const media=process.env.PEER_MEDIA_DIR;if(media)await fs.mkdir(media,{recursive:true});
  const capture=async name=>{if(media){await page.waitForFunction(()=>!document.getElementById('toast')?.classList.contains('visible'));await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(media,name+'.png'),fullPage:true,animations:'disabled'});}};
  await page.goto(origin+'/console#peer-cash');await main.locator('[data-peer-row="cash-81"]').waitFor();

  // A daily ceiling has no invented value; writing it is explicit and does not change the cap-specific rule.
  await main.getByRole('button',{name:'الإعدادات',exact:true}).click();
  await sheet.locator('#peer-settings-form').waitFor();assert.equal(await sheet.locator('[name="daily_limit"]').inputValue(),'');
  await sheet.locator('[name="cash_enabled"]').check();await sheet.locator('[name="stock_enabled"]').check();
  await sheet.locator('[name="daily_limit"]').fill('900000');
  await sheet.getByRole('button',{name:'حفظ القواعد',exact:true}).click();await sheet.waitFor({state:'hidden'});
  assert.equal((await calls('peer_transfer_settings')).at(-1).p_settings.daily_limit,900000);
  await main.getByRole('button',{name:'الإعدادات',exact:true}).click();
  await sheet.getByRole('button',{name:'قواعد كل كابتن',exact:true}).click();
  await sheet.locator('[data-peer-policy-search]').fill('المزة');
  assert.equal(await sheet.locator('[data-action="peer-policy-person"]').count(),1);
  await sheet.locator('[data-action="peer-policy-person"][data-value="c1"]').click();
  const policy=sheet.locator('#peer-captain-policy-form');
  assert.equal(await policy.locator('[name="stock_enabled"]').inputValue(),'inherit');
  assert.equal(await policy.locator('[name="cash_enabled"]').inputValue(),'inherit');
  for(const key of ['max_amount','daily_limit'])assert.equal(await policy.locator('[name="'+key+'"]').inputValue(),'');
  await policy.locator('[name="cash_enabled"]').selectOption('disabled');
  await policy.locator('[name="max_amount"]').fill('250000');await policy.locator('[name="daily_limit"]').fill('600000');
  await policy.getByRole('button',{name:'حفظ قواعد الكابتن',exact:true}).click();
  await sheet.getByText('حُفظت قواعد الكابتن',{exact:true}).waitFor();
  const saved=(await calls('peer_transfer_captain_policy')).at(-1);
  assert.deepEqual(saved,{p_captain:'c1',p_policy:{revision:0,stock_enabled:null,cash_enabled:false,max_amount:250000,daily_limit:600000}});
  assert.equal(await page.evaluate(()=>window.settings.daily_limit),900000,'a captain override does not replace the global ceiling');
  await capture('console-peer-captain-policy');
  // A stale edit retains its values, and the user can choose to discard it before reading the newer revision.
  await page.evaluate(()=>window.policyRows[0].revision++);
  await sheet.locator('[name="daily_limit"]').fill('700000');
  await sheet.getByRole('button',{name:'حفظ قواعد الكابتن',exact:true}).click();
  await sheet.getByText('تغيّرت قواعد الكابتن. أعد فتح أحدث نسخة.',{exact:true}).waitFor();
  assert.equal(await sheet.locator('[name="daily_limit"]').inputValue(),'700000');
  await sheet.getByRole('button',{name:'رجوع للقائمة',exact:true}).click();
  await page.locator('#confirm').getByRole('button',{name:'مغادرة دون حفظ',exact:true}).click();
  await sheet.locator('[data-action="peer-policy-person"][data-value="c1"]').click();
  await sheet.locator('[name="stock_enabled"]').selectOption('inherit');await sheet.locator('[name="cash_enabled"]').selectOption('inherit');
  await sheet.locator('[name="max_amount"]').fill('');await sheet.locator('[name="daily_limit"]').fill('');
  await sheet.getByRole('button',{name:'حفظ قواعد الكابتن',exact:true}).click();await sheet.getByText('حُفظت قواعد الكابتن',{exact:true}).waitFor();
  assert.deepEqual((await calls('peer_transfer_captain_policy')).at(-1).p_policy,{revision:2,stock_enabled:null,cash_enabled:null,max_amount:null,daily_limit:null});
  await sheet.getByRole('button',{name:'رجوع للقائمة',exact:true}).click();await sheet.getByRole('button',{name:'إغلاق',exact:true}).click();
  // A sheet reopened in place (settings, then each captain's rules) keeps exactly one history step: Back closes it.
  await main.getByRole('button',{name:'الإعدادات',exact:true}).click();
  await sheet.getByRole('button',{name:'قواعد كل كابتن',exact:true}).click();await sheet.locator('[data-action="peer-policy-person"]').first().waitFor();
  await page.evaluate(()=>history.back());await sheet.waitFor({state:'hidden',timeout:5000});
  assert.equal(new URL(page.url()).hash,'#peer-cash');

  // Province/currency filters are part of both operational reads and atomic exports.
  await main.locator('[data-peer-filter="province_id"]').selectOption('pr1');
  await main.locator('[data-peer-filter="currency"]').fill('ل.س');
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='peer_transfer_page').at(-1)[1].p_filters.currency==='ل.س');
  assert.equal((await calls('peer_transfer_page')).at(-1).p_filters.province_id,'pr1');

  // The cooperation request is read-only for administration and links to the actual resulting transfer.
  await main.getByRole('tab',{name:'طلبات التعاون',exact:true}).click();
  await main.locator('[data-peer-request="req-90"]').waitFor();assert.equal(new URL(page.url()).hash,'#peer-stock');
  await main.getByRole('button',{name:'تفاصيل طلب NC-REQ-90',exact:true}).click();
  await sheet.getByText('زيت الأرغان',{exact:true}).waitFor();
  assert.equal(await sheet.locator('button[type="submit"]').count(),0,'admin never fulfills a request in the provider’s place');
  await sheet.getByText('الطلب وحده لا يحجز مخزوناً أو ينقل بضاعة.',{exact:false}).waitFor();
  await sheet.getByRole('button',{name:'إغلاق',exact:true}).click();
  await main.getByRole('button',{name:'تفاصيل طلب NC-REQ-91',exact:true}).click();
  await sheet.getByRole('button',{name:'فتح المناقلة المرتبطة',exact:true}).click();
  await sheet.locator('[data-peer-detail="stock-82"]').waitFor();await sheet.getByRole('button',{name:'إغلاق',exact:true}).click();

  // The report renders server aggregates and keeps pending cash separate from accepted flow.
  await main.getByRole('tab',{name:'تقارير التعاون',exact:true}).click();
  await main.getByRole('heading',{name:'العهدة المنقولة بعد الاعتماد',exact:true}).waitFor();
  await main.getByText('620,000 ل.س',{exact:true}).first().waitFor();
  assert.equal(await main.getByText('1,610,000 ل.س',{exact:true}).count(),0);
  assert.equal(await main.getByText('990,000 ل.س',{exact:true}).count(),0);
  await main.getByRole('heading',{name:'المنتجات الأكثر تناقلاً',exact:true}).waitFor();
  await main.locator('[data-peer-filter="province_id"]').selectOption('pr1');
  await main.locator('[data-peer-filter="currency"]').fill('ل.س');await main.locator('[data-peer-filter="from"]').fill('2026-12-01');
  await main.locator('[data-peer-filter="to"]').fill('2026-12-01');
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='peer_transfer_analytics').at(-1)[1].p_filters.to==='2026-12-01');
  const reportFilter=(await calls('peer_transfer_analytics')).at(-1).p_filters;
  assert.equal(reportFilter.province_id,'pr1');assert.equal(reportFilter.currency,'ل.س');assert.equal(reportFilter.kind,'all');
  await capture('console-peer-collaboration-report');

  // Proof metadata is requested only after expansion. A one-minute signed URL is checked against the configured
  // Supabase origin and opened with noopener; a foreign origin never gets opened.
  await main.getByRole('tab',{name:'العمليات',exact:true}).click();await main.locator('[data-peer-row="stock-82"]').waitFor();
  await main.getByRole('button',{name:'تفاصيل NC-STOCK-82',exact:true}).click();
  const proofCount=(await calls('peer_proof_list')).length;
  await sheet.getByRole('button',{name:'مرفقات التسليم',exact:true}).click();
  await sheet.getByText('إثبات الاستلام.png',{exact:true}).waitFor();assert.equal((await calls('peer_proof_list')).length,proofCount+1);
  await sheet.getByRole('button',{name:'عرض',exact:true}).click();
  await page.waitForFunction(()=>!!window.__peerOpened);
  const opened=await page.evaluate(()=>window.__peerOpened),proofCall=await page.evaluate(()=>window.proofCalls.at(-1));
  assert.equal(proofCall.bucket,'captain-peer-proofs');assert.equal(proofCall.path,'stock-82/proof-1.png');assert.equal(proofCall.seconds,60);
  assert.match(opened.features,/noopener/);assert.match(opened.features,/noreferrer/);
  await page.evaluate(()=>{window.__peerOpened=null;window.badProofOrigin=true;});
  await sheet.getByRole('button',{name:'عرض',exact:true}).click();
  await sheet.getByText('تعذّر التحقق من رابط المرفق.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.__peerOpened),null);
  await sheet.getByRole('button',{name:'إغلاق',exact:true}).click();

  // PDF/print uses the exact same atomic export as CSV/Excel, with an Arabic printable statement and original
  // before/after effects. The print primitive is intercepted in this synthetic browser session only.
  await main.getByRole('button',{name:'تصدير الكشف',exact:true}).click();
  const exportCount=(await calls('peer_transfer_export')).length;
  await sheet.getByRole('button',{name:'PDF / طباعة',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.peer-print-frame')?.contentWindow?.__peerPrintCalled===true);
  assert.equal((await calls('peer_transfer_export')).length,exportCount+1);
  const printed=await page.locator('.peer-print-frame').evaluate(f=>({text:f.contentDocument.body.textContent,lang:f.contentDocument.documentElement.lang,dir:f.contentDocument.documentElement.dir,images:f.contentDocument.querySelectorAll('img[onerror]').length}));
  assert.match(printed.text,/NC-STOCK-82/);assert.match(printed.text,/لقطة خادمية واحدة/);assert.equal(printed.lang,'ar');assert.equal(printed.dir,'rtl');assert.equal(printed.images,0);
  await sheet.waitFor({state:'hidden'});

  // Dense mobile report and small-screen policy controls remain available with large text and reduced motion.
  await page.setViewportSize({width:375,height:812});await page.emulateMedia({reducedMotion:'reduce'});
  await page.evaluate(()=>{document.documentElement.dataset.type='large';document.documentElement.dataset.accent='slate';});
  await main.getByRole('tab',{name:'تقارير التعاون',exact:true}).click();await main.getByRole('heading',{name:'المنتجات الأكثر تناقلاً',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await capture('console-peer-report-375');
  assert.deepEqual(errors,[]);
  console.log('Peer collaboration console: global daily limit/null inheritance, per-captain revision guards, request monitor/link, province/currency analytics, private signed proofs, atomic Arabic PDF, and narrow/reduced-motion report passed.');
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
