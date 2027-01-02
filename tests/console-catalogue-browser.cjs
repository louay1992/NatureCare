// Drives the real console catalogue centre against a synthetic server: the products workspace (status counts,
// filters, table and cards), bulk actions with a preview of what will be skipped, the product studio (tabs,
// readiness with fix links, live phone preview, media library with real-type checks and thumbnails, content, tags,
// collections and related products), the product history, marketing collections and categories.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];let uploads=0;
const answer=data=>Promise.resolve({data,error:null});
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const SKIN=uuid(900),HAIR=uuid(901),PICKS=uuid(61),WINTER=uuid(62);
const media=(url,role='')=>({id:'m'+url,kind:'image',url:'https://cdn.example/'+url+'.webp',thumb_url:'https://cdn.example/'+url+'-t.webp',alt:'',role,position:0,frames:[],width:800,height:800,bytes:80000,mime:'image/webp',shared:0});
const p=(n,name,extra)=>({id:uuid(n),name,category_id:SKIN,category:'العناية بالبشرة',price:100,price_usd:1,cost:40,cost_usd:0.4,manual_prices:false,max_order_qty:5,marketer_profit_cap:20,marketer_points:0,supervisor_points:0,
  sales_unit:'قطعة',active:true,app_published:true,archived_at:null,summary:'ملخص',description:'',usage:'',ingredients:'',warnings:'',tags:['ترطيب'],updated_at:'2026-11-29T08:00:00Z',created_at:'2026-11-01T08:00:00Z',
  media:[media(name,'card')],collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:12,reserved:2},sold_30d:7,...extra});
const catalogue={products:[p(1,'ورد',{collections:[PICKS]}),p(2,'زيت',{summary:'',media:[],issues:['cover','content'],status:'published_issues',stock:{on_hand:3,reserved:0}}),
  p(3,'صابون',{app_published:false,status:'draft',issues:['limit'],marketer_profit_cap:null,tags:['تنظيف'],category_id:HAIR,category:'العناية بالشعر'}),
  p(4,'قديم',{app_published:false,archived_at:'2026-11-20T00:00:00Z',status:'archived',issues:['archived'],stock:{on_hand:0,reserved:0}})],
 collections:[{id:PICKS,name:'اختيارات الإدارة',description:'',kind:'curated',cover_url:null,position:0,active:true,starts_at:null,ends_at:null,status:'active',product_ids:[uuid(1)]},
  {id:WINTER,name:'حملة الشتاء',description:'',kind:'campaign',cover_url:null,position:1,active:true,starts_at:'2026-12-01T00:00:00Z',ends_at:'2026-12-31T00:00:00Z',status:'scheduled',product_ids:[]}],
 tags:['ترطيب','تنظيف']};
window.homeCards=[{id:uuid(900),name:'عرض الصيف',description:'',image_url:'https://assets.example/summer.jpg',target_type:'none',target_value:'',position:0,published:true}];window.upserts=[];
window.programmeInstalled=false;
// What the audit log keeps of a product's sale: a press that changes nothing leaves a line without «active».
let saleLines=0;const saleLog=[{audit_id:'7',at:'2026-11-29T09:00:00Z',kind:'products',action:'UPDATE',actor:'admin@example.test',fields:['price','summary'],collection:null}];
window.switchSale=(id,active)=>{const x=catalogue.products.find(p=>p.id===id),was=x.active;x.active=active;x.status=active?'published':'stopped';
 saleLog.unshift({at:'2026-11-29T10:00:'+String(++saleLines).padStart(2,'0')+'Z',kind:'products',action:'UPDATE',actor:'admin@example.test',fields:was===active?[]:['active'],collection:null});};
window.appLogos=[{id:uuid(950),app:'marketer',name:'الشعار الدائم',image_url:'https://cdn.example/logo.png',starts_at:null,ends_at:null,published:true,created_at:'2026-11-01T00:00:00Z'}];
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{
  const rows=table==='marketer_home_cards'?window.homeCards:table==='app_brand_logos'?window.appLogos:[];
  const error=table==='marketer_programme_settings'&&!window.programmeInstalled?{message:'Schema cache does not contain the programme table'}:null;
  const q={then:(ok,err)=>Promise.resolve({data:rows,error}).then(ok,err),upsert:async row=>{window.upserts.push([table,row]);return {error:null};}};
  for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;
  return q;
 },
 storage:{from:()=>({upload:async()=>{uploads++;return {error:null};},getPublicUrl:path=>({data:{publicUrl:'https://assets.example/'+path}})})},
 rpc:(name,args)=>{
  window.calls.push([name,args]);
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[{id:SKIN,name:'العناية بالبشرة',active:true,position:0},{id:HAIR,name:'العناية بالشعر',active:true,position:1}],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='admin_products')return answer(catalogue.products);
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_catalogue')return answer(JSON.parse(JSON.stringify(catalogue)));
  if(name==='admin_marketer_programme')return answer({claims:[],cards:[{card_id:uuid(900),opens:10,clicks:3}],devices:[]});
  if(name==='admin_products_bulk'&&/^(stop|resume)$/.test(args.p_action)){for(const id of args.p_ids)window.switchSale(id,args.p_action==='resume');return answer({done:args.p_ids,skipped:[]});}
  if(name==='admin_products_bulk'){const skipped=args.p_action==='publish'?catalogue.products.filter(x=>args.p_ids.includes(x.id)&&x.issues.length).map(x=>({id:x.id,name:x.name,issues:x.issues})):[];
    return answer({done:args.p_ids.filter(id=>!skipped.some(s=>s.id===id)),skipped});}
  if(name==='admin_product_history')return answer([...saleLog,{at:'2026-11-28T09:00:00Z',kind:'product_collection_items',action:'INSERT',actor:'admin@example.test',fields:[],collection:'اختيارات الإدارة'}]);
  // The values of those entries are in the activity log, beside an entry of another product of the same name.
  if(name==='admin_audit')return answer({total:2,offset:0,limit:100,kinds:['products'],rows:[{id:8,name:'x',...saleLog.at(-1)},{id:7,name:'x',...saleLog.at(-1)}]});
  if(name==='admin_audit_changes'){const own=window.calls.filter(c=>c[0]==='admin_product_history').at(-1)[1].p_product,price=(before,after)=>[{field:'summary',type:'text',before:null,after:'مرطّب'},{field:'price',type:'money',before,after}];
   return answer({rows:[{id:8,entity_id:uuid(999),changes:price(1,2)},{id:7,entity_id:own,changes:price(12000,15000)}]});}
  if(name==='commerce_save_product'){window.saved=args;return answer(args.p_id);}
  if(name==='admin_save_collection'){window.savedCollection=args;return answer(args.p_id);}
  if(name==='admin_delete_collection')return answer(null);
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;
(async()=>{
 const root=path.resolve('dist');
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
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:900}});
  const errors=[];
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  await context.route('https://cdn.example/**',r=>r.fulfill({contentType:'image/png',body:Buffer.from(PNG,'base64')}));
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  // Logo scheduling fixtures are dated; keep Date stable without stopping network or animation timers.
  await page.clock.setFixedTime(new Date('2026-11-29T12:00:00Z'));
  const sheet=page.locator('#sheet'),rows=page.locator('#page .catalogue-table tbody tr'),confirm=page.locator('#confirm');
  const lastCall=name=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).pop()?.[1],name);
  const open=name=>page.locator(`[data-popover="${name}"] > summary`).click();

  // 1) The workspace: thumbnails, readiness, status, stock; counts; filters; cards.
  await page.goto(origin+'/console#catalogue');
  await rows.filter({hasText:'ورد'}).waitFor();
  assert.equal(await rows.count(),4);
  assert.equal(await rows.filter({hasText:'ورد'}).locator('.thumb-cell img').count(),1);
  const tile=rows.filter({hasText:'ورد'}).locator('.thumb-cell img');
  assert.deepEqual(await tile.evaluate(img=>{
   const row=getComputedStyle(img.closest('tr'));
   return [img.loading,img.decoding,img.width,img.height,row.position,row.zIndex];
  }),['lazy','async',40,40,'relative','0']);
  assert.ok((await rows.filter({hasText:'زيت'}).textContent()).includes('بيانان ناقصان'));
  assert.match(await rows.filter({hasText:'زيت'}).locator('.readiness').getAttribute('title'),/صورة غلاف، ملخص أو وصف/);
  assert.equal(await rows.filter({hasText:'زيت'}).locator('.status-pill').textContent(),'منشور مع نواقص');
  assert.ok((await rows.filter({hasText:'ورد'}).textContent()).includes('10'),'available = on hand minus reserved');
  assert.equal(await page.locator('[data-popover="cat-status"] > summary .attn').textContent(),'1','published with gaps shows on the closed button');
  await open('cat-status');await page.locator('[data-action="cat-status"][data-value="draft"]').click();
  await page.waitForFunction(()=>document.querySelectorAll('#page .catalogue-table tbody tr').length===1);
  await page.locator('[data-action="cat-status"][data-value=""]').click();await page.keyboard.press('Escape');
  // Typing (PR 10 of the performance plan): the keys land at once, the list is drawn once after a short pause, and only
  // the list is drawn again, never the bar or the field being typed in.
  const searchBox=page.locator('[data-cat-filter="search"]');
  await page.evaluate(()=>{
   window.paints=0;window.searchField=document.querySelector('[data-cat-filter="search"]');
   // A drawing replaces what was there (the columns bar added after it only adds a node).
   new MutationObserver(list=>{window.paints+=list.filter(m=>m.removedNodes.length&&(m.target.id==='page'||m.target.matches('[data-cat-results]'))).length;})
    .observe(document.getElementById('page'),{childList:true,subtree:true});
  });
  await searchBox.click();await searchBox.pressSequentially('تنظي',{delay:40});
  await page.waitForFunction(()=>document.querySelectorAll('#page .catalogue-table tbody tr').length===1);
  await page.waitForTimeout(400);
  assert.ok(await page.evaluate(()=>window.paints<=1),'four keys draw the list once: '+await page.evaluate(()=>window.paints));
  assert.equal(await page.evaluate(()=>window.searchField.isConnected&&document.activeElement===window.searchField),true,'the field being typed in stays');
  await searchBox.fill('');
  await page.waitForFunction(()=>document.querySelectorAll('#page .catalogue-table tbody tr').length===4);
  await page.locator('[data-cat-filter="search"]').fill('تنظيف');
  await page.waitForFunction(()=>document.querySelectorAll('#page .catalogue-table tbody tr').length===1);
  await page.locator('[data-cat-filter="search"]').fill('');
  await open('cat-filters');await page.locator('[data-cat-filter="issue"]').selectOption('cover');
  await page.waitForFunction(()=>document.querySelectorAll('#page .catalogue-table tbody tr').length===1);
  await page.locator('[data-action="cat-filters-reset"]').click();await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'بطاقات'}).click();
  await page.locator('#page .product-card').first().waitFor();assert.equal(await page.locator('#page .product-card').count(),4);
  const cardImage=page.locator('#page .product-card .product-image img').first();
  assert.deepEqual(await cardImage.evaluate(img=>[img.loading,img.decoding,img.hasAttribute('width')]),['lazy','async',false]);
  await page.getByRole('button',{name:'جدول'}).click();await rows.first().waitFor();

  // 2) Bulk: publishing previews what will be skipped; the result lists the reasons.
  // Ticking a box (PR 10 of the performance plan) updates the boxes and the bulk bar only: the page is not drawn again.
  await page.evaluate(()=>{window.pageNode=document.getElementById('page').firstElementChild;});
  await page.locator('[data-select-all]').check();
  await page.locator('.bulk-bar').getByText('4 منتجات محددة').waitFor();
  assert.equal(await page.evaluate(()=>window.pageNode.isConnected),true,'the header box keeps the page');
  await page.locator('[data-select-all]').uncheck();
  await page.locator('.bulk-bar').waitFor({state:'detached'});
  // The header box ticked while the search still waits for its pause: the list the search gives is drawn first, so
  // what is selected is what is on screen.
  assert.deepEqual(await page.evaluate(()=>{
   const box=document.querySelector('[data-cat-filter="search"]');box.value='تنظيف';box.dispatchEvent(new Event('input',{bubbles:true}));
   document.querySelector('[data-select-all]').click();
   return [document.querySelectorAll('#page .catalogue-table tbody tr').length,document.querySelector('.bulk-bar b')?.textContent];
  }),[1,'منتج محدد واحد']);
  await page.locator('[data-select-all]').uncheck();await page.locator('.bulk-bar').waitFor({state:'detached'});
  await searchBox.fill('');
  await page.waitForFunction(()=>document.querySelectorAll('#page .catalogue-table tbody tr').length===4);
  await page.locator('[data-select-product="00000000-0000-4000-8000-000000000002"]').check();
  await page.locator('[data-select-product="00000000-0000-4000-8000-000000000003"]').check();
  await page.locator('.bulk-bar').getByText('منتجان محددان').waitFor();
  assert.equal(await page.evaluate(()=>window.pageNode.isConnected),true,'a ticked box keeps the page');
  await page.locator('.bulk-bar').getByRole('button',{name:'نشر'}).click();
  assert.match(await confirm.textContent(),/سيُنشر 0 ويُتخطى 2 لنواقص/);
  // Two products in the dual, and a button that promises what the press gives: nothing here can be published.
  assert.match(await confirm.textContent(),/نشر منتجين؟/);
  assert.equal((await confirm.locator('[data-action="confirm-yes"]').innerText()).trim(),'عرض النواقص');
  await confirm.locator('[data-action="confirm-yes"]').click();
  await sheet.getByText('منتجات لم تُنشر').waitFor();
  assert.deepEqual(await lastCall('admin_products_bulk'),{p_ids:['00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003'],p_action:'publish',p_value:null});
  assert.ok((await sheet.textContent()).includes('الحد الأعلى للقطع في الطلب'));
  await sheet.getByRole('button',{name:'إغلاق'}).first().click();
  await page.locator('[data-select-product="00000000-0000-4000-8000-000000000001"]').check();
  await page.locator('[data-cat-bulk="add_collection"]').selectOption({label:'حملة الشتاء'});
  assert.match(await confirm.textContent(),/إضافة إلى مجموعة منتج واحد · حملة الشتاء/);
  await confirm.locator('[data-action="confirm-yes"]').click();
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_products_bulk').length===2);
  assert.deepEqual((await lastCall('admin_products_bulk')).p_value,'00000000-0000-4000-8000-000000000062');
  // Moving to a category names the category in the question. The press used to do nothing at all.
  await page.locator('[data-select-product="00000000-0000-4000-8000-000000000001"]').check();
  const category=await page.locator('[data-cat-bulk="set_category"] option').nth(1).evaluate(o=>({name:o.textContent.trim(),id:o.value}));
  await page.locator('[data-cat-bulk="set_category"]').selectOption(category.id);
  await confirm.getByText('نقل إلى صنف منتج واحد · '+category.name).waitFor({timeout:5000});
  await confirm.locator('[data-action="confirm-yes"]').click();
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_products_bulk').length===3);
  assert.deepEqual({action:(await lastCall('admin_products_bulk')).p_action,value:(await lastCall('admin_products_bulk')).p_value},{action:'set_category',value:category.id});

  // 3) Studio: readiness with fix links, live phone preview, content, media library, relations; one save.
  await rows.filter({hasText:'زيت'}).locator('td').nth(3).click();
  const form=sheet.locator('form.product-studio');await form.waitFor();
  await form.getByRole('tab',{name:/العرض والنشر/}).click();
  await form.locator('#readiness').getByText('نقطتان قبل النشر الكامل').waitFor();
  await form.locator('#readiness li',{hasText:'ملخص أو وصف'}).getByRole('button',{name:'إصلاح'}).click();
  assert.equal(await form.locator('[name=summary]').evaluate(el=>el===document.activeElement),true,'the fix link opens the content tab on the right field');
  await form.locator('[name=summary]').fill('زيت أرغان للشعر والبشرة');
  await form.locator('[name=usage]').fill('قطرات على الشعر الرطب');
  await page.waitForFunction(()=>document.querySelector('#readiness-count')?.textContent==='1');
  const preview=sheet.locator('#phone-preview');
  assert.ok((await preview.textContent()).includes('زيت أرغان للشعر والبشرة'));
  assert.match(await preview.textContent(),/105.*–.*115/,'the price range a marketer sees: product price plus 5% to 15%');
  await sheet.getByRole('button',{name:'التفاصيل'}).click();
  await preview.getByText('قطرات على الشعر الرطب').waitFor();
  await form.getByRole('tab',{name:'الأساسيات'}).click();
  await form.locator('[name=tags]').fill('ترطيب، شعر');
  // The barcode the captain scans: optional, typed left to right, sent as written (the server normalises it).
  assert.equal(await form.locator('[name=barcode]').getAttribute('dir'),'ltr');
  await form.locator('[name=barcode]').fill('6291041500213');
  await form.locator('[name=collection_ids][value="00000000-0000-4000-8000-000000000061"]').check();
  await form.getByRole('tab',{name:'الوسائط'}).click();
  const png=n=>({name:n+'.png',mimeType:'image/png',buffer:Buffer.from(PNG,'base64')});
  await form.locator('#media-multi').setInputFiles([png('a'),png('b'),{name:'fake.png',mimeType:'image/png',buffer:Buffer.from([1,2,3,4])}]);
  await form.locator('.studio-media').nth(1).waitFor();
  assert.equal(await form.locator('.studio-media').count(),2,'a file that is not really an image is refused');
  assert.match(await form.locator('#media-progress').textContent(),/fake\.png ليس صورة/);
  assert.equal(await form.locator('.studio-media').first().locator('[name=media_role]').inputValue(),'card','the first image becomes the card cover');
  await page.waitForFunction(()=>!document.querySelector('#readiness-count')||document.querySelector('#readiness-count').hidden);
  assert.equal(await preview.locator('img').count()>0,true,'the preview shows the new cover before upload');
  await form.getByRole('tab',{name:'العلاقات'}).click();
  await form.locator('[name=complement_ids]').selectOption(['00000000-0000-4000-8000-000000000001']);
  await form.getByRole('tab',{name:'السجل'}).click();
  await form.locator('#product-history').getByText('admin@example.test').first().waitFor();
  const history=(await form.locator('#product-history').innerText()).replace(/\s+/g,' ');
  for(const words of ['عُدّل المنتج بواسطة admin@example.test','السعر: من 12,000 إلى 15,000 ل.س','الملخص: «مرطّب»، وكان فارغًا','أُضيف منتج إلى المجموعة اختيارات الإدارة'])assert.ok(history.includes(words),words+' in '+history);
  const beforeSave=await page.evaluate(()=>window.calls.length);
  await form.locator('button[type=submit]').click();await form.waitFor({state:'hidden'});
  // After the save the catalogue is read again, not the whole console (PR 10 of the performance plan): no dashboard
  // payload, no product table and no orders.
  await page.waitForFunction(n=>window.calls.slice(n).some(c=>c[0]==='admin_catalogue'),beforeSave);
  await page.waitForTimeout(300);
  const afterSave=await page.evaluate(n=>window.calls.slice(n).map(c=>c[0]),beforeSave);
  for(const heavy of ['commerce_admin_data','admin_products','working_orders'])assert.ok(!afterSave.includes(heavy),heavy+' is not read after a product save: '+afterSave.join(', '));
  const saved=await page.evaluate(()=>window.saved);
  assert.equal(saved.p_create,false);
  const d=saved.p_data;
  assert.deepEqual([d.summary,d.usage,d.tags,d.collections,d.complements,d.alternatives,d.archived],['زيت أرغان للشعر والبشرة','قطرات على الشعر الرطب',['ترطيب','شعر'],['00000000-0000-4000-8000-000000000061'],['00000000-0000-4000-8000-000000000001'],[],false]);
  assert.equal(d.barcode,'6291041500213');
  assert.equal(d.media.length,2);
  assert.deepEqual(d.media.map(m=>[m.role,m.mime,m.width]),[['card','image/png',1],['','image/png',1]]);
  assert.ok(d.media.every(m=>/^https:\/\/assets\.example\//.test(m.url)&&/^https:\/\/assets\.example\//.test(m.thumb_url)),'each image and its thumbnail are uploaded');
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c[0]==='commerce_save_product').length),1);

  // 3b) Stopping the sale answers in the editor, which stays open, and the message takes it back. The undo returns the
  // sale only while this press is still its last change.
  const sale=async()=>(await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_products_bulk'&&/^(stop|resume)$/.test(c[1].p_action)).map(c=>c[1].p_action)));
  // The message before it may still be leaving when the next one says the same.
  const said=text=>page.locator('#toast .nc-message:not([data-state=leaving])',{hasText:text});
  await rows.filter({hasText:'ورد'}).locator('td').nth(3).click();await form.waitFor();
  await form.getByRole('tab',{name:'الأساسيات'}).click();await form.locator('[name=summary]').evaluate(el=>{el.value='ملخص لم يُحفظ';el.dispatchEvent(new Event('input',{bubbles:true}));});
  await form.getByRole('tab',{name:/العرض والنشر/}).click();
  await form.getByRole('button',{name:'إيقاف البيع مؤقتًا'}).click();
  await said('أُوقف بيع «ورد»').waitFor();
  assert.equal(await sheet.evaluate(d=>d.open),true,'the editor stays open');
  assert.equal(await form.locator('[name=summary]').inputValue(),'ملخص لم يُحفظ','what was typed stays');
  await form.getByRole('button',{name:'استئناف البيع'}).waitFor();
  assert.match(await form.locator('#product-sale').textContent(),/موقوف/);
  await said('أُوقف بيع «ورد»').getByRole('button',{name:'تراجع'}).click();
  await said('عاد بيع «ورد»').waitFor();await form.getByRole('button',{name:'إيقاف البيع مؤقتًا'}).waitFor();
  assert.deepEqual(await sale(),['stop','resume']);
  // Someone else resumed and stopped it again after this press: the undo leaves that decision alone and says so.
  await form.getByRole('button',{name:'إيقاف البيع مؤقتًا'}).click();await said('أُوقف بيع «ورد»').waitFor();
  await page.evaluate(id=>{window.switchSale(id,true);window.switchSale(id,false);},'00000000-0000-4000-8000-000000000001');
  await said('أُوقف بيع «ورد»').getByRole('button',{name:'تراجع'}).click();
  await page.locator('#toast .nc-message[data-kind=error]',{hasText:'تغيّرت حالة بيع «ورد» بعد ذلك'}).waitFor();
  assert.deepEqual(await sale(),['stop','resume','stop'],'the newer decision is not touched');
  await page.locator('#toast .nc-message-close').click();
  // Resuming has the same way back; a press that changes nothing (it was resumed elsewhere) has nothing to take back.
  await form.getByRole('button',{name:'استئناف البيع'}).click();
  await said('استؤنف بيع «ورد»').getByRole('button',{name:'تراجع'}).waitFor();
  await form.getByRole('button',{name:'إيقاف البيع مؤقتًا'}).waitFor();
  await page.evaluate(id=>window.switchSale(id,false),'00000000-0000-4000-8000-000000000001');
  await form.getByRole('button',{name:'إيقاف البيع مؤقتًا'}).click();
  await said('بيع «ورد» موقوف من قبل').waitFor();
  assert.equal(await page.locator('#toast .nc-message-action').count(),0);
  // The server refuses a published product while its sale is stopped: said beside the two switches, before anything is sent.
  const saves=()=>page.evaluate(()=>window.calls.filter(c=>c[0]==='commerce_save_product').length),sent=await saves(),why=form.locator('.field-error',{hasText:'البيع موقوف'});
  await form.getByRole('tab',{name:'الأساسيات'}).click();await sheet.locator('button[type=submit]').locator('visible=true').first().click();await why.waitFor();
  assert.equal(await saves(),sent,'nothing is sent');assert.equal(await form.getByRole('tab',{name:/العرض والنشر/}).getAttribute('aria-selected'),'true');
  await form.getByRole('button',{name:'استئناف البيع'}).click();await form.getByRole('button',{name:'إيقاف البيع مؤقتًا'}).waitFor();assert.equal(await why.count(),0,'the sale goes on again: nothing is wrong');
  await sheet.getByRole('button',{name:'إغلاق',exact:true}).click();
  await confirm.getByRole('button',{name:'مغادرة'}).click();await sheet.waitFor({state:'hidden'});

  // 4) Collections: status, a new campaign with ordered products, delete.
  await page.getByRole('tab',{name:/المجموعات التسويقية/}).click();
  await rows.filter({hasText:'حملة الشتاء'}).locator('.status-pill',{hasText:'مجدولة'}).waitFor();
  await page.getByRole('button',{name:'مجموعة جديدة'}).first().click();
  const cf=sheet.locator('#editor');
  await cf.locator('[name=name]').fill('عروض العيد');await cf.locator('[name=kind]').selectOption('campaign');
  await cf.locator('[name=starts_at]').fill('2026-12-20T09:00');await cf.locator('[name=ends_at]').fill('2026-12-27T21:00');
  await cf.locator('#col-add').selectOption({label:'ورد'});await cf.locator('#col-add').selectOption({label:'صابون'});
  await cf.locator('.col-item',{hasText:'صابون'}).getByRole('button',{name:'أعلى'}).click();
  await cf.locator('[name=active]').check();
  await cf.locator('button[type=submit]').click();await cf.waitFor({state:'hidden'});
  const col=(await page.evaluate(()=>window.savedCollection)).p_data;
  assert.deepEqual([col.name,col.kind,col.active,col.product_ids],['عروض العيد','campaign',true,['00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001']]);
  assert.ok(col.starts_at.endsWith('Z')&&new Date(col.ends_at)>new Date(col.starts_at));
  await rows.filter({hasText:'حملة الشتاء'}).getByRole('button',{name:'حذف'}).click();
  assert.match(await confirm.locator('[data-action="confirm-yes"]').getAttribute('class'),/\bdanger\b/,'a deletion is red');
  await confirm.locator('[data-action="confirm-yes"]').click();
  await page.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_delete_collection'));
  await page.getByRole('tab',{name:/الأصناف/}).click();
  await rows.filter({hasText:'العناية بالبشرة'}).waitFor();
  // 5) The marketer app's home cards open from the catalogue bar (on any tab) and save in the format the app reads.
  await open('cat-apps');
  assert.equal(await page.getByRole('button',{name:'NatureCare Plus'}).count(),0);
  await page.getByRole('button',{name:'إعلانات التطبيقات'}).click();
  await sheet.getByText('عرض الصيف').waitFor();
  const hf=sheet.locator('#home-card-editor');
  await hf.locator('[name=name]').fill('تابعي طلباتك');
  await hf.locator('[name=image_url]').fill('https://assets.example/orders.jpg');
  await hf.locator('[name=target_type]').selectOption('section');
  await hf.locator('[name=target_value]').selectOption('orders');
  await hf.locator('[name=published]').check();
  await hf.locator('button[type=submit]').click();
  await sheet.getByText('حُفظت البطاقة.').waitFor();
  const [cardTable,card]=(await page.evaluate(()=>window.upserts)).pop();
  assert.equal(cardTable,'marketer_home_cards');
  assert.deepEqual([card.name,card.image_url,card.target_type,card.target_value,card.published],['تابعي طلباتك','https://assets.example/orders.jpg','section','orders',true]);
  assert.match(card.id,/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
  // 6) In-app logos open from the catalogue bar beside the app cards; an occasion logo is saved per app with its window in UTC.
  await page.keyboard.press('Escape');await sheet.waitFor({state:'hidden'});
  await open('cat-apps');await page.getByRole('button',{name:'شعارات التطبيقات'}).click();
  await sheet.getByText('الشعار الدائم').first().waitFor();
  assert.ok((await sheet.textContent()).includes('ظاهر الآن'));
  await sheet.getByRole('tab',{name:'تطبيق الكابتن'}).click();
  await sheet.getByText('لا توجد شعارات بعد').waitFor();
  await sheet.getByRole('tab',{name:'تطبيق المسوّقة'}).click();
  const lf=sheet.locator('#app-logo-editor');
  await lf.locator('[name=name]').fill('شعار العيد');
  await lf.locator('[name=image_file]').setInputFiles({name:'eid.png',mimeType:'image/png',buffer:Buffer.from(PNG,'base64')});
  await lf.locator('[name=starts_at]').fill('2026-12-01T00:00');
  await lf.locator('[name=ends_at]').fill('2026-11-30T00:00');
  await lf.locator('button[type=submit]').click();
  await sheet.getByText('يجب أن يكون الانتهاء بعد البدء.').waitFor();
  await lf.locator('[name=ends_at]').fill('2026-12-04T00:00');
  await lf.locator('[name=published]').check();
  await lf.locator('button[type=submit]').click();
  await sheet.getByText('حُفظ الشعار. يظهر في التطبيق خلال دقائق.').waitFor();
  const [logoTable,logo]=(await page.evaluate(()=>window.upserts)).pop();
  assert.equal(logoTable,'app_brand_logos');
  assert.deepEqual([logo.app,logo.name,logo.published,logo.launcher_icon],['marketer','شعار العيد',true,null]);
  assert.match(logo.image_url,/^https:\/\/assets\.example\/[0-9a-f-]+\.png$/);
  assert.ok(logo.starts_at.endsWith('Z')&&new Date(logo.ends_at)-new Date(logo.starts_at)===3*86400_000);
  assert.ok((await sheet.textContent()).includes('مجدول'));
  // An occasion that only changes the phone icon: one of the icons the app ships, with its preview.
  await sheet.locator('[data-app-logo-new]').click();
  await lf.locator('[name=name]').fill('أيقونة رمضان');
  await lf.locator('[name=launcher_icon]').selectOption('ramadan');
  assert.equal(await sheet.locator('[data-app-icon-preview]').getAttribute('src'),'/console-assets/marketer-icon-ramadan.png');
  await lf.locator('[name=published]').check();
  await lf.locator('button[type=submit]').click();
  await sheet.getByText('وتتبدّل أيقونة الهاتف عند خروج المسوّقة من التطبيق').waitFor();
  const [,iconRow]=(await page.evaluate(()=>window.upserts)).pop();
  assert.deepEqual([iconRow.image_url,iconRow.launcher_icon,iconRow.starts_at,iconRow.ends_at],[null,'ramadan',null,null]);
  assert.match(await sheet.locator('.detail-block').first().textContent(),/أيقونة الهاتف:\s*رمضان/);
  await sheet.getByRole('tab',{name:'تطبيق الكابتن'}).click();
  await sheet.locator('[data-app-logo-new]').click();
  const captainIcon=sheet.locator('#app-logo-editor [name=launcher_icon]');
  assert.deepEqual(await captainIcon.locator('option').evaluateAll(o=>o.map(x=>x.value)),['','ramadan','eid','mothers','newyear'],'the captain app ships the same occasions');
  assert.equal(await sheet.locator('[data-app-icon-preview]').getAttribute('src'),'/console-assets/captain-icon-default.png');
  await sheet.getByText('تتبدّل على هاتف الكابتن').waitFor();

  // The programme becomes available after the new schema is installed.
  await page.keyboard.press('Escape');await sheet.waitFor({state:'hidden'});
  await page.evaluate(()=>{window.programmeInstalled=true;});
  // The saves above read the catalogue alone, so the next section reads the dashboard in full once. That catch-up reads
  // only what the saves left as it was: the summaries the section reads itself are not read a second time.
  const beforeHome=await page.evaluate(()=>window.calls.length);
  await page.locator('.nav-item[href="/console#home"]').click();
  await page.waitForFunction(n=>window.calls.slice(n).some(c=>c[0]==='commerce_admin_data'),beforeHome);
  await page.waitForTimeout(300);
  const homeReads=await page.evaluate(n=>window.calls.slice(n).map(c=>c[0]),beforeHome);
  for(const read of ['commerce_admin_data','admin_captain_payment_requests','admin_home_trends'])assert.equal(homeReads.filter(x=>x===read).length,1,read+' is read once on the way home: '+homeReads.join(', '));
  await page.locator('.nav-item[href="/console#catalogue"]').click();
  await page.locator('[data-action="sales-programme"]').waitFor({state:'attached'});
  // The catalogue's «NatureCare Plus» button opens the club centre page (console-club-centre.js), not a modal.
  await open('cat-apps');await page.getByRole('button',{name:'NatureCare Plus'}).click();
  await page.waitForFunction(()=>location.hash==='#points');
  const club=page.locator('main');
  const section=name=>club.getByRole('navigation',{name:'أقسام NatureCare Plus'}).getByRole('button',{name,exact:true});
  await section('متجر النقاط').click();
  const settings=club.locator('[data-programme-form="settings"]');
  await settings.locator('[name=days]').fill('90');
  await settings.getByRole('button',{name:'حفظ الصلاحية'}).click();
  await page.waitForFunction(()=>window.upserts.some(u=>u[0]==='marketer_programme_settings'));
  assert.deepEqual((await page.evaluate(()=>window.upserts)).filter(u=>u[0]==='marketer_programme_settings').pop(),['marketer_programme_settings',{id:true,validity_days:90}]);
  await section('الإعلانات').click();
  await club.getByText('أداء إعلانات الرئيسية',{exact:true}).waitFor();
  // Exercise the standalone gallery editor, including local review before committing a change.
  await context.route('https://example.supabase.co/**',r=>r.fulfill({contentType:'image/png',body:Buffer.from(PNG,'base64')}));
  await page.evaluate(async()=>{
   const {galleryPanel,refreshGallery,prepareGallery,appendGallery}=await import('/console-gallery.js');
   const base='https://example.supabase.co/storage/v1/object/public/catalogue-media/';
   const image=n=>base+'00000000-0000-4000-8000-00000000000'+n+'.webp';
   const form=document.createElement('form');form.dataset.id='gallery-synthetic';
   form.innerHTML='<div class="studio-media" hidden><input name="media_source"><input name="media_role" value="card"><input name="media_kind" value="image"><input name="media_alt"></div>'+galleryPanel;
   form.querySelector('[name=media_source]').defaultValue=image(1);
   form.id='gallery-test';
   document.body.replaceChildren(form);
   const rpc=async()=>({state:'review',issues:['edge'],source:image(1),card:image(2),master:image(3)});
   const refresh=()=>refreshGallery(form,()=>'',refresh,refresh,rpc);
   refresh();
   window.readChoice=async()=>{
     const payload={media:[{kind:'image',url:image(1)}]};
     const chosen=await prepareGallery(form,()=>'',refresh);
     await appendGallery(chosen,form,payload,()=>{throw Error('must reuse the existing object');});
     return payload.media[0].gallery_cover;
   };
  });
  const editor=page.locator('#gallery-test');
  await editor.locator('[data-cutout-check]').click();
  await editor.locator('[data-cutout-use]').waitFor();
  await editor.locator('[data-cutout-tone]').click();
  assert.equal(await editor.locator('[data-cutout-tone]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.evaluate(()=>window.readChoice()),undefined);
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:780});
    assert.ok(await editor.evaluate(f=>f.scrollWidth<=f.clientWidth+1),'cutout review fits '+width);
  }
  await editor.locator('[data-cutout-use]').click();
  const chosen=await page.evaluate(()=>window.readChoice());
  assert.equal(chosen.state,'ready');assert.equal(chosen.mode,'manual');
  assert.ok(chosen.url.endsWith('000002.webp'));
  await editor.locator('[data-cutout-keep]').click();
  assert.equal((await page.evaluate(()=>window.readChoice())).state,'original');
  await editor.locator('[data-cover="mode"]').selectOption('ai');
  const queued=await page.evaluate(()=>window.readChoice());
  assert.equal(queued.state,'review');assert.equal(queued.mode,'auto');
  assert.equal(errors.length,0,'no page errors: '+errors.join('; '));
  console.log('Console catalogue passed: filters, studio, media, collections, categories, home cards, logos and programme availability, settings and ad counts.');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
