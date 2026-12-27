// Automatic catalogue rankings in the console (docs/offers-variants-plan.ar.md, phase 1; migration 20261207010000):
// «وصل حديثاً» and «الأكثر طلباً» on the products workspace. Drives the real console from dist/ (npm run build) against
// a synthetic server whose admin_catalogue returns the ranking windows and, per product, the first publication, the
// «new» flag, the best-seller rank among products on sale and delivered pieces in 30 days net of returns.
const {test,before,after}=require('node:test');
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];
const answer=data=>Promise.resolve({data,error:null});
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const SKIN=uuid(900);
const p=(n,name,extra)=>({id:uuid(n),name,category_id:SKIN,category:'العناية بالبشرة',price:100,price_usd:1,cost:40,cost_usd:0.4,manual_prices:false,max_order_qty:5,marketer_profit_cap:20,marketer_points:0,supervisor_points:0,
  sales_unit:'قطعة',active:true,app_published:true,archived_at:null,summary:'ملخص',description:'',usage:'',ingredients:'',warnings:'',tags:['ترطيب'],updated_at:'2026-11-29T08:00:00Z',created_at:'2026-09-01T08:00:00Z',
  media:[{id:'m'+n,kind:'image',url:'https://cdn.example/'+n+'.webp',thumb_url:'https://cdn.example/'+n+'-t.webp',alt:'',role:'card',position:0,frames:[],width:800,height:800,bytes:80000,mime:'image/webp',shared:0}],
  collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:12,reserved:2},sold_30d:7,published_at:'2026-09-01T08:00:00Z',fresh:false,popular_rank:null,...extra});
// The clock is fixed at 29 November 2026: ورد was first published 9 days ago, زيت 59 days ago; قديم is archived, so it is
// never new or ranked even though it was published 14 days ago; صابون was never published.
window.catalogue={rankings:{new_count:20,new_days:30,popular_days:30,popular_count:12},
 products:[p(1,'ورد',{published_at:'2026-11-20T08:00:00Z',fresh:true,popular_rank:2,sold_30d:7}),
  p(2,'زيت',{published_at:'2026-10-01T08:00:00Z',popular_rank:1,sold_30d:15}),
  p(3,'صابون',{app_published:false,status:'draft',published_at:null,sold_30d:0}),
  p(4,'قديم',{app_published:false,archived_at:'2026-11-20T00:00:00Z',status:'archived',issues:['archived'],published_at:'2026-11-15T08:00:00Z',sold_30d:3})],
 collections:[],tags:['ترطيب']};
if(window.largeCatalogue)for(let i=5;i<=5200;i++)window.catalogue.products.push(p(i,'عناية '+i,{}));
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{
  const error=table==='marketer_programme_settings'?{message:'Schema cache does not contain the programme table'}:null;
  const q={then:(ok,err)=>Promise.resolve({data:[],error}).then(ok,err)};
  for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;
  return q;
 },
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:path=>({data:{publicUrl:'https://assets.example/'+path}})})},
 rpc:(name,args)=>{
  window.calls.push([name,args]);
  if(name==='my_access')return answer(window.viewPlans?{role:'staff',perms:['console:catalogue:read']}:{role:'full',perms:[]});
  if(name==='seller_pricing_plans'){
   const plans=(prefix,values)=>[1,2,3].map(i=>({name:prefix+' '+i,limits:[1000,2000],values}));
   return answer({revision:9,percent:plans('نسبة',[12,11,10]),amount:plans('ثابت',[100,180,250])});
  }
  if(name==='admin_save_pricing_plan'){
   if(window.viewPlans)throw Error('read-only');
   return answer({revision:args.p.revision+1});
  }
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[{id:SKIN,name:'العناية بالبشرة',active:true,position:0}],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='admin_availability_overview'){
   if(window.largeCatalogue&&!window.retried){window.retried=true;return Promise.resolve({error:{message:'unavailable'}});}
   return answer({});
  }
  if(name==='admin_products')return answer(window.catalogue.products);
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_catalogue')return answer(JSON.parse(JSON.stringify(window.catalogue)));
  if(name==='admin_product_history')return answer([]);
  if(name==='admin_catalogue_launch')return answer({today:'2026-11-29',at:'2026-11-29T12:00:00Z',lead:3,
   min:5,max:15,manager:3,deputy:1.5,notes:{},imported:[uuid(3)],teams:[],lots:[],metrics:[],warehouses:[]});
  // The server answers with the saved windows and ranks again on the next read; a test can hold the answer
  // (window.holdRankings) or make it fail with the server's own message (window.failRankings).
  if(name==='admin_save_catalogue_rankings')return (window.holdRankings||Promise.resolve()).then(()=>{
   if(window.failRankings)return {data:null,error:{message:window.failRankings}};
   const r=args.p;window.catalogue.rankings={new_count:r.new_count,new_days:r.new_days,popular_days:r.popular_days,popular_count:r.popular_count};
   for(const x of window.catalogue.products)x.fresh=x.status.startsWith('published')&&!!x.published_at&&Date.parse(x.published_at)>Date.now()-r.new_days*864e5;
   return {data:window.catalogue.rankings,error:null};
  });
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;

let browser,server,origin;
before(async()=>{
 const root=path.resolve('dist');
 server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'/console.html':pathname);
  try{const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.json')?'application/json':'text/html; charset=utf-8');res.end(bytes);}
  catch{res.statusCode=404;res.end('not found');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
});
after(async()=>{await browser?.close();server?.close();});

// A fresh console on the catalogue, at a desktop size unless a phone size is given.
async function catalogue(viewport={width:1440,height:900},large=false,viewPlans=false){
 const context=await browser.newContext({serviceWorkers:'block',viewport});
 await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
 await context.route('https://cdn.example/**',r=>r.fulfill({contentType:'image/png',body:Buffer.from(PNG,'base64')}));
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 if(viewPlans)await page.addInitScript(()=>{window.viewPlans=true;});
 if(large)await page.addInitScript(()=>{window.largeCatalogue=true;});
 await page.clock.setFixedTime(new Date('2026-11-29T12:00:00Z'));
 await page.goto(origin+'/console#catalogue');
 const rows=page.locator('#page .catalogue-table tbody tr,#page .cat-lines>.cat-line');
 await rows.filter({hasText:'ورد'}).waitFor();
 return {page,rows,errors,close:()=>context.close()};
}

test('rows carry «الأكثر طلبًا» with its place and «جديد», and recent sales read as net of returns',async()=>{
 const {rows,errors,close}=await catalogue();
 try{
  const tags=name=>rows.filter({hasText:name}).locator('.rank-tag').allTextContents().then(t=>t.map(s=>s.trim()));
  assert.deepEqual(await tags('ورد'),['الأكثر طلبًا المرتبة 2','جديد'],'the best seller first (gold), then «جديد», as in the marketer app');
  assert.deepEqual(await tags('زيت'),['الأكثر طلبًا المرتبة 1']);
  assert.deepEqual(await tags('قديم'),[],'an archived product is neither new nor ranked');
  assert.deepEqual(await tags('صابون'),[]);
  assert.match(await rows.filter({hasText:'زيت'}).innerText(),/صافي بيع 30 يومًا: 15/);
  assert.match(await rows.filter({hasText:'زيت'}).locator('[title*="بعد خصم المرتجع"]').innerText(),/15/,'the label explains the figure is net of returns');
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('desktop: the «تصنيف تلقائي» filter is visible, sorts best sellers by rank and stays across views and tabs',async()=>{
 const {page,rows,errors,close}=await catalogue();
 try{
  const bar=page.locator('#page .rank-bar'),choice=label=>bar.locator('label',{hasText:label});
  assert.equal(await bar.isVisible(),true);
  assert.equal(await bar.getByRole('radio',{name:/الكل/}).isChecked(),true);
  assert.match(await choice('وصل حديثًا').innerText(),/1/);
  assert.match(await choice('الأكثر طلبًا').innerText(),/2/);
  await choice('الأكثر طلبًا').click();
  await page.waitForFunction(()=>document.querySelectorAll('#page .catalogue-table tbody tr').length===2);
  assert.deepEqual(await rows.locator('.record-link b').allTextContents(),['زيت','ورد'],'best sellers in rank order');
  await page.getByRole('button',{name:'بطاقات'}).click();
  await page.locator('#page .product-card').first().waitFor();
  assert.deepEqual(await page.locator('#page .product-card h2').allTextContents(),['زيت','ورد']);
  assert.deepEqual((await page.locator('#page .product-card',{hasText:'ورد'}).locator('.rank-tag').allTextContents()).map(s=>s.trim()),['الأكثر طلبًا المرتبة 2','جديد']);
  await page.getByRole('button',{name:'جدول'}).click();
  await page.getByRole('tab',{name:/الأصناف/}).click();
  await page.getByRole('tab',{name:/المنتجات/}).click();
  await page.waitForFunction(()=>document.querySelectorAll('#page .catalogue-table tbody tr').length===2);
  assert.equal(await bar.getByRole('radio',{name:/الأكثر طلبًا/}).isChecked(),true,'the choice is kept like the other filters');
  await choice('وصل حديثًا').click();
  await page.waitForFunction(()=>document.querySelectorAll('#page .catalogue-table tbody tr').length===1);
  assert.deepEqual(await rows.locator('.record-link b').allTextContents(),['ورد']);
  assert.equal(await page.evaluate(()=>document.activeElement?.matches?.('.rank-bar input[type=radio]:checked')),true,'focus stays on the chosen option for the keyboard');
  await choice('الكل').click();
  await page.waitForFunction(()=>document.querySelectorAll('#page .catalogue-table tbody tr').length===4);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('phone: the ranking choice lives in the filters sheet, counts as a filter and clears with the others',async()=>{
 const {page,errors,close}=await catalogue({width:390,height:844});
 try{
  assert.equal(await page.locator('#page .rank-bar').isVisible(),false);
  const filters=page.locator('[data-popover="cat-filters"]');
  await filters.locator('> summary').click();
  const sheet=filters.locator('.popover-panel');
  await sheet.getByText('فلاتر المنتجات').waitFor();
  await sheet.locator('.rank-switch label',{hasText:'وصل حديثًا'}).click();
  await page.waitForFunction(()=>document.querySelectorAll('#page .cat-lines>.cat-line').length===1);
  assert.equal(await filters.isVisible(),true);
  assert.match(await filters.locator('> summary').innerText(),/فلاتر \(1\)/);
  assert.match(await sheet.locator('.popover-done').innerText(),/عرض النتائج \(1\)/);
  assert.equal(await sheet.getByRole('button',{name:'إعداد التصنيفات'}).isVisible(),true);
  await sheet.getByRole('button',{name:'مسح الفلاتر'}).click();
  await page.waitForFunction(()=>document.querySelectorAll('#page .cat-lines>.cat-line').length===4);
  assert.match(await filters.locator('> summary').innerText(),/^\s*فلاتر\s*$/);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('settings: a live preview, Arabic errors that keep the draft, a waiting state, then the saved result in the catalogue',async()=>{
 const {page,rows,errors,close}=await catalogue();
 try{
  const bar=page.locator('#page .rank-bar');
  await bar.getByRole('button',{name:'إعداد التصنيفات'}).click();
  const form=page.locator('#sheet #rankings-form');await form.waitFor();
  const value=name=>form.locator(`[name=${name}]`).inputValue();
  assert.deepEqual([await value('new_days'),await value('popular_days'),await value('popular_count')],['30','30','12']);
  const fresh=form.locator('[data-rank-preview="fresh"]'),popular=form.locator('[data-rank-preview="popular"]');
  assert.match(await fresh.innerText(),/سيظهر الآن: منتج واحد في «وصل حديثًا»/);
  assert.match(await fresh.innerText(),/ورد/);
  assert.match(await popular.innerText(),/أعلى 12 منتجًا في «الأكثر طلبًا»/);
  assert.match(await popular.innerText(),/زيت، ورد/,'by net sales in the last 30 days');
  assert.equal(await value('new_count'),'20');
  await form.locator('[name=new_count]').fill('101');
  await form.locator('button[type=submit]').click();
  await form.getByText('عدد المنتجات الجديدة بين 1 و100',{exact:true}).waitFor();
  await form.locator('[name=new_count]').fill('7');
  await form.locator('[name=new_days]').fill('60');
  await page.waitForFunction(()=>/منتجان في «وصل حديثًا»/.test(document.querySelector('[data-rank-preview="fresh"]')?.innerText||''));
  await form.locator('[name=popular_days]').fill('14');
  await page.waitForFunction(()=>/آخر 14 يومًا/.test(document.querySelector('[data-rank-preview="popular"]')?.innerText||''));
  await form.locator('[name=popular_days]').fill('30');
  // Out of range: an Arabic message under the field, nothing sent.
  await form.locator('[name=popular_count]').fill('1');
  await form.locator('button[type=submit]').click();
  await form.getByText('عدد منتجات «الأكثر طلبًا» بين 2 و50').waitFor();
  assert.equal(await form.locator('[name=popular_count]').getAttribute('aria-invalid'),'true');
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_save_catalogue_rankings').length),0);
  // The server refuses: its message stays beside the field and the draft is kept. Enter submits on desktop.
  await page.evaluate(()=>{window.failRankings='عدد منتجات «الأكثر طلباً» بين 2 و50';});
  await form.locator('[name=popular_count]').fill('40');
  await form.locator('[name=popular_count]').press('Enter');
  await page.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_save_catalogue_rankings'));
  await form.locator('[role=alert]',{hasText:'عدد منتجات «الأكثر طلباً» بين 2 و50'}).first().waitFor();
  assert.deepEqual([await value('new_days'),await value('popular_count')],['60','40'],'the draft is kept after a failure');
  assert.equal(await form.locator('button[type=submit]').isEnabled(),true);
  // Waiting: the save is held; the button says so and cannot be pressed twice.
  await page.evaluate(()=>{window.failRankings='';window.holdRankings=new Promise(r=>{window.releaseRankings=r;});});
  await form.locator('[name=popular_count]').fill('8');
  await form.locator('button[type=submit]').click();
  await form.locator('button[type=submit]:disabled',{hasText:'جارٍ الحفظ…'}).waitFor();
  assert.equal(await form.getAttribute('aria-busy'),'true');
  await page.evaluate(()=>{window.releaseRankings();window.holdRankings=null;});
  await form.waitFor({state:'hidden'});
  const saves=await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_save_catalogue_rankings').map(c=>c[1]));
  assert.deepEqual(saves.at(-1),{p:{new_count:7,new_days:60,popular_days:30,popular_count:8}});
  assert.equal(saves.length,2,'one call per press');
  await page.locator('#toast').getByText(/حُفظ إعداد التصنيفات/).waitFor();
  // The result: the catalogue reads the rankings again.
  await page.waitForFunction(()=>/آخر 60 يومًا/.test(document.querySelector('#page .rank-bar')?.innerText||''));
  assert.match(await bar.locator('label',{hasText:'وصل حديثًا'}).innerText(),/2/);
  assert.deepEqual((await rows.filter({hasText:'زيت'}).locator('.rank-tag').allTextContents()).map(s=>s.trim()),['الأكثر طلبًا المرتبة 1','جديد']);
  // Edit again: the sheet opens on the saved values.
  await bar.getByRole('button',{name:'إعداد التصنيفات'}).click();
  await form.waitFor();
  assert.equal(await value('new_count'),'7');
  assert.deepEqual([await value('new_days'),await value('popular_days'),await value('popular_count')],['60','30','8']);
  await page.keyboard.press('Escape');
  await form.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>document.activeElement?.closest?.('.rank-bar')!=null),true,'back on the entry that opened it');
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('phone: the settings sheet opens from the filters sheet and keeps its fields and save above the keyboard',async()=>{
 const {page,errors,close}=await catalogue({width:390,height:844});
 try{
  const filters=page.locator('[data-popover="cat-filters"]');
  await filters.locator('> summary').click();
  await filters.getByRole('button',{name:'إعداد التصنيفات'}).click();
  const form=page.locator('#sheet #rankings-form');await form.waitFor();
  assert.equal(await filters.evaluate(d=>d.open),false,'the filters sheet steps aside');
  await form.locator('[name=popular_count]').focus();
  // A keyboard leaves about half the screen.
  await page.setViewportSize({width:390,height:420});
  await page.waitForTimeout(300);
  const save=await form.locator('button[type=submit]').boundingBox(),field=await form.locator('[name=popular_count]').boundingBox();
  assert.ok(save&&save.y>=0&&save.y+save.height<=420,'the save stays on screen: '+JSON.stringify(save));
  assert.ok(field&&field.y>=0&&field.y+field.height<=420,'the field being typed stays on screen: '+JSON.stringify(field));
  assert.ok(save.height>=44,'thumb-sized save');
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('studio: the publish tab shows the first publication and the rank; the phone preview carries the marketer\'s tags',async()=>{
 const {page,errors,close}=await catalogue();
 try{
  const sheet=page.locator('#sheet');
  await page.locator('#page [data-action="edit"][data-value="product:00000000-0000-4000-8000-000000000001"]').first().click();
  const form=sheet.locator('form.product-studio');await form.waitFor();
  await form.getByRole('tab',{name:/العرض والنشر/}).click();
  const facts=form.locator('[data-rank-facts]');
  assert.match(await facts.innerText(),/أول نشر\s*20 تشرين الثاني 2026/);
  assert.match(await facts.innerText(),/المرتبة 2 من 12/);
  assert.match(await facts.innerText(),/صافي بيع 30 يومًا: 7/);
  const preview=sheet.locator('#phone-preview');
  assert.deepEqual((await preview.locator('.phone-rank').first().locator(':scope > span').allTextContents()).map(s=>s.trim()),['الأكثر طلبًا المرتبة 2','جديد']);
  await sheet.getByRole('button',{name:'إغلاق'}).first().click();
  await form.waitFor({state:'hidden'});
  // A draft never published: the date is set on first publication, and the preview shows «جديد» once it is ticked.
  await page.locator('#page [data-action="edit"][data-value="product:00000000-0000-4000-8000-000000000003"]').first().click();
  await form.waitFor();
  await form.getByRole('tab',{name:/العرض والنشر/}).click();
  assert.match(await facts.innerText(),/لم يُنشر بعد/);
  assert.equal(await preview.locator('.phone-rank span').count(),0);
  await form.locator('[name=published]').check();
  await preview.locator('.phone-rank span',{hasText:'جديد'}).first().waitFor();
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('launch drilldown at narrow width isolates imports and opens the existing editor without writes',async()=>{
 const {page,errors,close}=await catalogue({width:360,height:800});
 try{
  await page.locator('[data-popover="cat-apps"] > summary').click();
  await page.locator('#page [data-action="cat-launch"]').click({timeout:8000});
  const centre=page.locator('[data-launch]');
  await centre.locator('[data-scope]').check({timeout:8000});
  const rows=centre.locator('.lc-product');
  assert.equal(await rows.count(),1);
  assert.match(await rows.first().innerText(),/صابون/);
  await rows.first().click();
  await centre.locator('[data-expense]').fill('0');
  assert.match(await centre.locator('[data-result]').innerText(),/صافي الشركة/);
  assert.match(await centre.locator('[data-stock]').innerText(),/لا رصيد/);
  assert.ok(await centre.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'narrow launch fits');
  await centre.locator('[data-lc="edit"]').first().click();
  await page.locator('form.product-studio').waitFor({timeout:8000});
  assert.equal(await page.evaluate(()=>window.calls.some(([n])=>/commerce_save|admin_catalogue_expiry/.test(n))),false);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('5,200 entries: retry the overview independently, limit the DOM, retain search, selection and last page',async()=>{
 const {page,rows,errors,close}=await catalogue({width:390,height:844},true);
 try{
  const retry=page.locator('[data-action="cat-retry-availability"]');
  await retry.click();
  await retry.waitFor({state:'hidden'});
  assert.equal(await rows.count(),50);
  await rows.first().locator('[data-select-product]').check();
  await page.locator('[data-action="cat-products-page"][data-value="104"]').click();
  await rows.filter({hasText:'عناية 5200'}).waitFor();
  assert.equal(await rows.count(),50);
  await page.locator('[data-cat-filter="search"]').fill('ورد');
  await rows.filter({hasText:'ورد'}).waitFor();
  assert.equal(await rows.count(),1);
  assert.ok(await rows.first().locator('[data-select-product]').isChecked());
  assert.deepEqual(errors,[]);
 }finally{await close();}
});


test('gallery tiers: six slots, live calculation, ordered bounds, a single versioned update and read-only mode',async()=>{
 for(const read of [false,true]){
  const {page,errors,close}=await catalogue(undefined,false,read);
  try{
   page.setDefaultTimeout(6000);
   await page.locator('[data-action="cat-gallery-plans"]:visible').first().click();
   const form=page.locator('#gallery-plans');
   await form.waitFor();
   const field=key=>form.locator('[name="'+key+'"]');
   const output=form.locator('output');
   assert.match(await output.innerText(),/165/);
   for(const kind of ['percent','amount']){
    await form.locator('[data-kind="'+kind+'"]').click();
    for(const i of [0,2,1]){
     await form.locator('[data-slot="'+i+'"]').click();
     assert.equal(await field('title').inputValue(),(kind==='percent'?'نسبة ':'ثابت ')+(i+1));
    }
   }
   assert.match(await output.innerText(),/180/);
   const submit=form.locator('button[type=submit]');
   if(read){
    assert.ok(await field('gain1').isDisabled());
    assert.equal(await submit.count(),0);
    assert.deepEqual(errors,[]);
    continue;
   }
   await field('title').fill('ربح متوسط');
   await field('end0').fill('٢٠٠٠');
   assert.ok(await submit.isDisabled());
   await field('end0').fill('١٠٠٠');
   await field('gain1').fill('٢٠٠');
   assert.match(await output.innerText(),/200/);
   assert.ok(await form.locator('[data-kind=percent]').isDisabled());
   await form.locator('[data-add]').click();
   assert.equal(await form.locator('[data-band]').count(),4);
   await form.locator('[data-remove="3"]').click();
   for (const width of [320,1366]){
    await page.setViewportSize({width,height:850});
    await page.waitForTimeout(250);
    assert.ok(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if(process.env.GALLERY_SHOTS)await page.screenshot({path:path.join(process.env.GALLERY_SHOTS,'plans-'+width+'.png')});
   }
   await submit.click();
   await form.waitFor({state:'hidden'});
   assert.deepEqual(await page.evaluate(()=>window.calls.filter(([k])=>k==='admin_save_pricing_plan').map(([,args])=>args.p)),
    [{revision:9,slot:1,kind:'amount',name:'ربح متوسط',limits:[1000,2000],values:[100,200,250]}]);
   assert.deepEqual(errors,[]);
  }finally{await close();}
 }
});
