// The shared pager of the console's long tables (docs/console-pagination.ar.md), driven in the real console against a
// synthetic server: 128 orders and 300 inventory products. Numbered pages and «السابق»/«التالي»; a page number fetches
// that page from the server; the table stays (dimmed) while it loads and the highlighted number follows the confirmed
// answer; quick presses end on the last one asked; a failed page keeps the rows and retries; filters, search and the
// page size go back to page 1; returning from an order keeps the page; a shrunken total lands on the last page; one
// page hides the numbers; phones get a shorter window without sideways scrolling. Screenshots go to PAGER_SHOTS.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];window.delays={};window.failOnce=new Set();window.total=128;
const answer=data=>Promise.resolve({data,error:null});
const later=(ms,value)=>new Promise(r=>setTimeout(()=>r(value),ms));
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const P=uuid(900),A=uuid(901),C1=uuid(1),W1=uuid(3);
const names=['عادل','بسمة','شادي','رنا','ميس','هادي','لينا','كريم'];
const orders=Array.from({length:128},(_,i)=>({id:'o'+(1128-i),order_no:1128-i,status:i%5?'assigned':'new',customer_name:names[i%8]+' '+(1128-i),customer_phone:'09331'+String(1128-i).padStart(5,'0'),
 captain_id:i%5?C1:null,captain:i%5?'سامي':null,province_id:P,province:'دمشق',area_id:A,area:'المزة',team_no:7,team:'فريق الشام',marketer:'ميرا',
 total:100+i,items_total:95+i,items_count:1,products:[{name:'زيت',qty:1}],created_at:new Date(Date.UTC(2026,10,29,8,0)-i*3600e3).toISOString(),order_source:'marketer_app'}));
const catalog=Array.from({length:300},(_,i)=>({product_id:'p'+(i+1),name:'منتج '+String(i+1).padStart(3,'0'),code:'SKU'+(i+1),category:'عناية',qty:i+1,reserved:0,stock_state:'ok',available:i+1,last_movement:null}));
const warehouse={id:'w1',name:'مستودع المزة',province:'دمشق',captains:'سامي',main:false,products:300,low:0};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const rows={captains:[{id:C1,name:'سامي',active:true,warehouse_id:W1}],warehouses:[{id:W1,name:'مستودع المزة'}]}[table]||[];
  const q={then:(ok,err)=>Promise.resolve({data:rows,error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 rpc:(name,args={})=>{
  window.calls.push([name,args]);
  if(name==='admin_search')return new Promise(resolve=>{
   window.releaseSearch=()=>{window.releaseSearch=null;resolve({data:{products:[{id:'p-search',name:'نتيجة بعيدة '+args.p_query}]},error:null});};
  });
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[{id:'c1',name:'عناية'}],provinces:[{id:P,name:'دمشق',active:true}],areas:[{id:A,name:'المزة',province_id:P,captain_id:C1,delivery_fee:5,active:true}],audit:[],teams:[],memberships:[],media:[],settings:{}});
  if(name==='admin_products')return answer([]);
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_team_filters')return answer({supervisors:[],managers:[],deputies:[]});
  if(name==='admin_order_directory'){
   const f=args.p_filters,lim=Math.min(100,args.p_limit),off=args.p_offset;
   const rows=orders.slice(0,window.total).filter(o=>!f.search||(o.customer_name+o.customer_phone+o.order_no).includes(f.search));
   const page={total:rows.length,amount:rows.reduce((a,o)=>a+o.total,0),offset:off,limit:lim,rows:rows.slice(off,off+lim),facets:{all:rows.length}};
   if(window.failOnce.has(off)){window.failOnce.delete(off);return later(window.delays[off]||150,{data:null,error:{message:'انقطع الاتصال بالخادم.'}});}
   return later(window.delays[off]??30,{data:page,error:null});
  }
  if(name==='admin_order_details'){const o=orders.find(x=>x.id===args.p_order);return answer({...o,items:[],breakdown:{items_total:o.items_total,delivery_fee:5,total:o.total},events:[],price_requests:[],ledger:[],can:{}});}
  if(name==='admin_inventory_warehouses')return answer([warehouse]);
  if(name==='admin_inventory_page'){const off=args.p_offset||0;return later(window.delays['stock'+off]??30,{data:{total:catalog.length,rows:catalog.slice(off,off+args.p_limit)},error:null});}
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;
(async()=>{
 const root=path.resolve('dist'),shots=process.env.PAGER_SHOTS;
 if(shots)await fs.mkdir(shots,{recursive:true});
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'/console.html':pathname);
  try{const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.json')?'application/json':'text/html; charset=utf-8');res.end(bytes);}
  catch{res.statusCode=404;res.end('not found');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port;
  const open=async(viewport,extra={})=>{
   const context=await browser.newContext({serviceWorkers:'block',viewport,...extra});
   await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   return {context,page,errors};
  };
  const snap=async(page,name)=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png')});};

  // Hold a real server response until the user invalidates the search. No fixed network sleeps.
  {
   const {context,page,errors}=await open({width:375,height:812},{reducedMotion:'reduce'});
   await page.goto(origin+'/console#home');
   await page.locator('[data-action="search"]').first().waitFor({state:'attached'});
   const field=page.locator('#global-search'),remote=page.locator('#search-results').getByText(/نتيجة بعيدة/);
   const show=async()=>{await page.keyboard.press('Control+k');await field.waitFor();};
   const hide=async()=>{await page.locator('[data-action=search-close]').click();await field.waitFor({state:'hidden'});};
   for(const edit of ['', 'ز', null, 'زيت']){
    await show();
    await field.fill('زيت');
    await page.waitForFunction(()=>!!window.releaseSearch);
    if(edit===null){await hide();await show();}
    else if(edit!=='زيت')await field.fill(edit);
    await page.evaluate(()=>window.releaseSearch());
    if(edit==='زيت')await remote.waitFor();
    assert.equal(await remote.count(),edit==='زيت'?1:0);
    assert.equal(await field.evaluate(e=>document.activeElement===e),true);
    await hide();
   }
   assert.equal(await page.evaluate(()=>window.calls.filter(([name])=>name==='admin_search').length),4);
   assert.deepEqual(errors,[]);
   await context.close();
  }
  // ---- Orders, desktop ----
  {
   const {context,page,errors}=await open({width:1440,height:900});
   const nav=page.locator('#page nav[data-pager="orders-page"]'),rows=page.locator('#page .orders-table tbody tr');
   const range=async()=>(await nav.locator('.pager-range').textContent()).replace(/\s+/g,' ').trim();
   const current=()=>nav.locator('.pager-page[aria-current="page"]').textContent();
   const last=()=>page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_order_directory').pop()[1]);
   const numbers=()=>nav.locator('.pager-list li').evaluateAll(items=>items.map(li=>li.textContent.trim()));
   await page.goto(origin+'/console#orders');
   await rows.filter({hasText:'#1128'}).waitFor();
   assert.match(await range(),/^1–50 من 128 طلب/);
   assert.equal(await current(),'1');
   assert.deepEqual(await numbers(),['1','2','3']);
   assert.equal(await nav.locator('[data-value="prev"]').getAttribute('aria-disabled'),'true','the first page shows «السابق» at its limit');

   // The page size goes back to page 1 and stays on this browser.
   await nav.locator('[data-value="2"]').click();
   await page.waitForFunction(()=>document.querySelector('#page .pager-page[aria-current="page"]')?.textContent==='2');
   await nav.locator('select[data-page-size]').selectOption('25');
   await page.waitForFunction(()=>document.querySelectorAll('#page .orders-table tbody tr').length===25);
   assert.deepEqual({o:(await last()).p_offset,l:(await last()).p_limit},{o:0,l:25});
   assert.equal(await current(),'1');
   assert.deepEqual(await numbers(),['1','2','3','4','5','6']);
   assert.equal(await page.evaluate(()=>localStorage.getItem('naturecare-console-orders-page-size')),'25');
   await snap(page,'orders-desktop-page1');

   // A page number fetches that page; the table stays, dimmed, and the number shows it is loading until the answer.
   await page.evaluate(()=>{window.delays[75]=700;});
   await nav.locator('[data-value="4"]').click();
   await page.locator('#page .orders-panel .paged.is-loading').waitFor();
   assert.equal(await nav.locator('[data-value="4"]').getAttribute('aria-busy'),'true');
   assert.equal(await current(),'1','the highlighted number waits for the confirmed page');
   assert.equal(await rows.first().locator('.order-number').textContent(),'#1128','the rows on screen stay until the new page arrives');
   await snap(page,'orders-desktop-loading');
   await page.waitForFunction(()=>document.querySelector('#page .pager-page[aria-current="page"]')?.textContent==='4');
   assert.equal((await last()).p_offset,75);
   assert.match(await range(),/^76–100 من 128 طلب/);
   assert.equal(await rows.first().locator('.order-number').textContent(),'#1053');
   assert.deepEqual(await numbers(),['1','2','3','4','5','6']);
   await snap(page,'orders-desktop-page4');

   // Quick presses: a slow page then a fast one; the last one asked wins, and the slow answer never paints over it.
   await page.evaluate(()=>{window.delays[100]=900;window.delays[125]=80;});
   await nav.locator('[data-value="5"]').click();
   await nav.locator('[data-value="6"]').click();
   await page.waitForFunction(()=>document.querySelector('#page .pager-page[aria-current="page"]')?.textContent==='6');
   await page.waitForTimeout(1100);
   assert.equal(await current(),'6');
   assert.match(await range(),/^126–128 من 128 طلب/);
   assert.equal(await rows.count(),3);
   assert.equal(await nav.locator('[data-value="next"]').getAttribute('aria-disabled'),'true','the last page shows «التالي» at its limit');
   // Two quick «السابق» from page 6 go on from the page still loading: 6 → 5 → 4.
   await page.evaluate(()=>{window.delays[100]=400;window.delays[75]=60;});
   await nav.locator('[data-value="prev"]').click();
   await nav.locator('[data-value="prev"]').click();
   await page.waitForFunction(()=>document.querySelector('#page .pager-page[aria-current="page"]')?.textContent==='4');
   await page.waitForTimeout(500);
   assert.equal(await current(),'4');

   // A failed page keeps the rows on screen and offers a retry of that page.
   await page.evaluate(()=>{window.failOnce.add(25);});
   await nav.locator('[data-value="2"]').click();
   const alert=nav.locator('.pager-error[role="alert"]');
   await alert.waitFor();
   assert.match(await alert.textContent(),/تعذّر تحميل الصفحة 2/);
   assert.equal(await current(),'4');
   assert.equal(await rows.first().locator('.order-number').textContent(),'#1053');
   await snap(page,'orders-desktop-failed');
   await alert.getByRole('button',{name:'إعادة المحاولة'}).click();
   await page.waitForFunction(()=>document.querySelector('#page .pager-page[aria-current="page"]')?.textContent==='2');
   assert.equal(await alert.count(),0);
   assert.equal(await rows.first().locator('.order-number').textContent(),'#1103');

   // Keyboard: Enter on a number moves there and focus stays on the pager's current page.
   await nav.locator('[data-value="3"]').focus();
   await page.keyboard.press('Enter');
   await page.waitForFunction(()=>document.querySelector('#page .pager-page[aria-current="page"]')?.textContent==='3');
   assert.equal(await page.evaluate(()=>document.activeElement?.closest('[data-pager]')?.dataset.pager),'orders-page');
   assert.equal(await page.evaluate(()=>document.activeElement?.dataset.value),'3');

   // Back from an order: the same page and rows, without fetching the list again.
   const before=await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_order_directory').length);
   await rows.first().locator('[data-action="order"]').first().click();
   await page.locator('#sheet').getByText('#1078').first().waitFor();
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#sheet')?.open||document.querySelector('#page .orders-table'));
   assert.equal(await current(),'3');
   assert.equal(await rows.first().locator('.order-number').textContent(),'#1078');
   assert.equal(await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_order_directory').length),before);

   // Search goes back to page 1.
   await page.locator('[data-order-filter="search"]').fill('عادل');
   await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_order_directory').pop()[1].p_filters.search==='عادل');
   await page.waitForFunction(()=>document.querySelector('#page nav[data-pager="orders-page"] .pager-range')?.textContent.includes('من 16'));
   assert.equal((await last()).p_offset,0);
   assert.match(await range(),/^1–16 من 16 طلب/);
   assert.equal(await nav.locator('.pager-page').count(),0,'everything on one page: no numbers');
   await page.locator('[data-order-filter="search"]').fill('');
   await page.waitForFunction(()=>document.querySelectorAll('#page .pager-page').length===6);

   // The results shrink below the page on screen: the list lands on the last page that has rows.
   await nav.locator('[data-value="6"]').click();
   await page.waitForFunction(()=>document.querySelector('#page .pager-page[aria-current="page"]')?.textContent==='6');
   await page.evaluate(()=>{window.total=60;});
   await page.goto(origin+'/console#stock');
   await page.goto(origin+'/console#orders');
   await page.waitForFunction(()=>document.querySelector('#page nav[data-pager="orders-page"] .pager-range')?.textContent.includes('من 60'));
   assert.match(await range(),/^1–25 من 60 طلب|^51–60 من 60 طلب/);
   assert.deepEqual(errors,[]);
   await context.close();
  }

  // ---- Orders, phones: a shorter window, no sideways scrolling, the current number and its neighbours reachable ----
  for(const width of [390,320]){
   const {context,page,errors}=await open({width,height:780},{isMobile:true,hasTouch:true});
   await page.addInitScript(()=>localStorage.setItem('naturecare-console-orders-page-size','25'));
   await page.goto(origin+'/console#orders');
   const nav=page.locator('#page nav[data-pager="orders-page"]');
   await nav.waitFor();
   await nav.locator('[data-value="3"]').click();
   await page.waitForFunction(()=>document.querySelector('#page .pager-page[aria-current="page"]')?.textContent==='3');
   await nav.locator('[data-value="next"]').click();
   await page.waitForFunction(()=>document.querySelector('#page .pager-page[aria-current="page"]')?.textContent==='4');
   assert.deepEqual(await nav.locator('.pager-list li').evaluateAll(items=>items.map(li=>li.textContent.trim())),['1','…','4','5','6']);
   const fit=await page.evaluate(()=>{const panel=document.querySelector('#page .orders-panel').getBoundingClientRect();
    return {doc:document.documentElement.scrollWidth<=innerWidth,buttons:[...document.querySelectorAll('#page .pager-page,#page .pager-step')].every(b=>{const r=b.getBoundingClientRect();return r.left>=panel.left-1&&r.right<=panel.right+1;})};});
   assert.deepEqual(fit,{doc:true,buttons:true},'every pager button inside the panel, no sideways scrolling at '+width);
   const small=await nav.locator('.pager-page,.pager-step').evaluateAll(els=>els.filter(e=>{const r=e.getBoundingClientRect();return r.width<34||r.height<44;}).length);
   const sizes=await nav.locator('.pager-page,.pager-step').evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect();return [e.dataset.value,Math.round(r.width),Math.round(r.height)];}));
   assert.equal(small,0,'touch targets stay at least 44px high and 34px wide: '+JSON.stringify(sizes));
   await nav.scrollIntoViewIfNeeded();
   await snap(page,'orders-phone-'+width);
   assert.deepEqual(errors,[]);
   await context.close();
  }

  // ---- Inventory ----
  {
   const {context,page,errors}=await open({width:1280,height:900},{reducedMotion:'reduce'});
   const main=page.locator('#main'),nav=page.locator('#page nav[data-pager="inventory-page"]');
   const last=()=>page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_inventory_page').pop()[1]);
   await page.goto(origin+'/console#stock');
   await main.getByRole('button',{name:'عرض المخزون'}).click();
   await main.getByText('منتج 050',{exact:true}).waitFor();
   assert.match((await nav.locator('.pager-range').textContent()).replace(/\s+/g,' '),/1–50 من 300 صنف/);
   await page.evaluate(()=>{window.delays.stock150=600;});
   await nav.locator('[data-value="4"]').click();
   await page.locator('#page .paged.is-loading').waitFor();
   assert.equal(await main.getByText('منتج 001',{exact:true}).count(),1,'the table stays while the page loads');
   await main.getByText('منتج 151',{exact:true}).waitFor();
   assert.equal((await last()).p_offset,150);
   assert.equal(await nav.locator('.pager-page[aria-current="page"]').textContent(),'4');
   await snap(page,'inventory-page4');
   await nav.locator('select[data-page-size]').selectOption('100');
   await main.getByText('منتج 100',{exact:true}).waitFor();
   assert.deepEqual({o:(await last()).p_offset,l:(await last()).p_limit},{o:0,l:100});
   assert.deepEqual(await nav.locator('.pager-list li').evaluateAll(items=>items.map(li=>li.textContent.trim())),['1','2','3']);
   await nav.locator('[data-value="next"]').click();
   await main.getByText('منتج 101',{exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>document.querySelector('#page .stock-data').scrollTop),0,'a new page starts at its first row');
   await main.getByRole('searchbox',{name:'البحث باسم المنتج أو رمزه'}).fill('منتج');
   await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_inventory_page').pop()[1].p_search==='منتج');
   assert.equal((await last()).p_offset,0,'search goes back to page 1');
   assert.deepEqual(errors,[]);
   await context.close();
  }
  console.log('Console pagination passed: numbered pages, page size, loading in place, latest press wins, retry, keyboard, back from an order, search reset, shrinking results, phones 390/320, inventory.');
 }catch(e){console.error(e);process.exitCode=1;}
 finally{await browser?.close();server.close();}
})();
