// Run the built console, including permissions, nested invoice dialogs and authenticated storage.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lYQAAAAASUVORK5CYII=','base64');
const proof={name:'proof.png',mimeType:'image/png',buffer:png};
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
const order={id:'o1',order_no:41,status:'delivered',order_source:'marketer_app',customer_name:'ريم أحمد',
 customer_phone:'0911111111',customer_address:'حي النور',total:55000,delivery_fee:5000,created_at:'2026-11-28T10:00:00Z'};
const item={item_id:'i',product_id:'p1',name:'كريم الترطيب',qty:3,remaining:1,held:1,returned:1};
const quote={old_profit:5000,profit:4500,cap:5000,price:38500,total:43000,paid:50000,customer_delta:-7000,profit_delta:-500,available:3,
 terms:{points_delta:-10,supervisor_delta:-200,deputy_delta:0,manager_delta:-300}};
let x={...order,...item,id:'e1',revision:4,order_id:'o1',request_no:77,qty:1,reason:'wrong',product_name:item.name,shipping:true,
 status:'review',leg:'exchange',solution:'wait',marketer_name:'سارة',note:'المطلوب علبة كبيرة <em>العينة</em>',photos:['receipt.jpg'],
 quote,customer_delta:quote.customer_delta,owner_name:'عمر',due_at:'2026-12-05T08:00:00Z',history:[{action:'contact',role:'admin',internal:'ملاحظة خاصة'}]};
const y={...x,id:'e2',solution:'other',replacement_id:'p3',agreed:43000,replacement_name:'البديل',request_no:78,shipping:false,reason:'entry',status:'ready',order_no:44};
const z={...x,id:'e3',request_no:79,shipping:false,reason:'preference',status:'review',order_no:45};
const inspection={...x,id:'e5',request_no:81,status:'failed',leg:'inspection'};
const givingBack={...x,id:'e6',request_no:82,status:'returning',leg:'giveback',actual_name:'العبوة الصغيرة',picked:true,receipt_warehouse_id:'w1',customer_delta:0};
window.calls=[];window.files=[];window.failNextUpload=true;window.failNextComplete=true;
const answer=data=>Promise.resolve({data,error:null}),failure=message=>Promise.resolve({data:null,error:{message}});
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const q={then:(ok,err)=>answer([]).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 storage:{from:bucket=>({upload:async(key,f)=>{window.files.push([bucket,key,f.type]);if(window.failNextUpload){window.failNextUpload=false;return failure('تعذّر الرفع')}return answer(key)},
 download:async key=>answer(new Blob([Uint8Array.from(atob('${png.toString('base64')}'),c=>c.charCodeAt(0))],{type:'image/png'}))})},
 rpc:(name,args)=>{
  if(name==='working_orders')return answer([order]);
  if(name==='admin_order_directory')return answer({total:1,amount:0,offset:0,limit:50,rows:[order],facets:{all:1}});
  if(name==='my_access')return answer(location.search?{role:'staff',perms:['console:orders:read']}:{role:'full',perms:[]});
  if(name==='console_section_data')return answer({orders:[order]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[]});
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  // The desk of a server before the queue over every case; the queue itself: tests/console-waiting-work-browser.cjs.
  if(name==='admin_exchange_queue')return Promise.resolve({data:null,error:{code:'PGRST202',message:'Could not find the function'}});
  if(name!=='exchange_api')return answer([]);
  const {p_action:a,p_data:p}=args;
  window.calls.push([a,p]);
  if(a==='list')return answer([x,y,z,inspection,givingBack]);
  if(a==='options')return answer({captains:[{id:'c1',name:'علي'}],warehouses:[{id:'w1',name:'المستودع الرئيسي'}]});
  if(a==='context')return answer({...order,order_id:order.id,shipping:!!window.shipping,items:[item],cases:[x]});
  if(a==='products')return answer([{id:p.all?'p2':'p3',name:p.all?'العبوة الصغيرة':'بديل مرطب',price:38500,cap:5000,available:3}]);
  if(a==='preview')return answer(quote);
  if(a==='submit')return answer({...z,...p,id:'e4',request_no:80,revision:1});
  if(a==='complete'&&window.failNextComplete){window.failNextComplete=false;return failure('انقطع الاتصال')}
  x={...x,...p,status:({offer:'ready',assign:'assigned',pickup:'assigned',complete:'completed',close:'closed'})[a],revision:x.revision+1};
  if(a==='pickup')x.picked=true;
  return answer(x);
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
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:900}});
  const errors=[];
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/console#orders');
  page.setDefaultTimeout(9000);
  const d=page.locator('#exchange-desk'),field=k=>d.locator('[name="'+k+'"]');
  const button=(op,id)=>d.locator('[data-ex="'+op+'"]'+(id?'[data-id="'+id+'"]':'')).first();
  const click=(...args)=>button(...args).click(),action=a=>click('action',a);
  const submit=()=>d.locator('button[type=submit]').click();
  const note=()=>field('note').fill('تم التحقق من بيانات الطلب');
  const calls=a=>page.evaluate(a=>window.calls.filter(([op])=>op===a).map(c=>c[1]),a);
  const checkLayout=async name=>{
   assert.ok(await d.locator('.ex-main').evaluate(e=>e.scrollWidth<=e.clientWidth+1),name+' overflows horizontally');
   if(process.env.EXCHANGE_SHOTS){
    await page.evaluate(()=>document.fonts.ready.then(()=>true));
    await page.screenshot({animations:"disabled",path:path.join(process.env.EXCHANGE_SHOTS,name+'.png')});
   }
  };
  page.on('dialog',async dialog=>{if(dialog.type()!=='beforeunload')errors.push('a window of the browser: '+dialog.message());await dialog.accept();});
  // What was typed is dropped only after the console's own question; «متابعة التعديل» keeps it (the way back had no name of its own,
  // «رجوع», and this journey failed on the new one).
  const leave=async(...press)=>{
   const ask=page.locator('#confirm');
   await click(...press);await ask.locator('h2').waitFor();await ask.getByRole('button',{name:'متابعة التعديل'}).click();
   assert.equal(await d.locator('.ex-form').count(),1);
   await click(...press);await ask.getByRole('button',{name:'مغادرة'}).click();await ask.waitFor({state:'hidden'});
  };
  await page.locator('[data-action=exchanges]').first().click();
  await button('view','e1').waitFor();
  await checkLayout('list');
  await field('transport').selectOption('shipping');
  assert.equal(await d.locator('.ex-case').count(),3);
  await d.getByRole('group',{name:'الفلاتر المطبّقة'}).getByRole('button',{name:'مسح الفلاتر'}).click();
  await click('view','e5');
  assert.ok(await button('action','reject').isVisible());
  await action('retry');
  assert.equal(await field('funded').count(),0);
  await click('back');await click('back');
  await click('view','e6');assert.equal(await d.locator('.ex-quote').count(),0);
  await action('assign');assert.equal(await field('warehouse_id').inputValue(),'w1');
  await click('back');await click('back');
  await click('view','e3');
  assert.equal(await button('action','offer').count(),0);
  await click('back');
  await click('view','e2');await action('assign');
  assert.ok(await field('captain_id').isVisible());
  assert.equal(await field('tracking').count(),0);
  await click('back');await action('offer');
  await field('fee').fill('1000');await field('marketer_fee').fill('1100');await note();await submit();
  await d.locator('.ex-alert').waitFor();assert.equal((await calls('offer')).length,0);
  await field('marketer_fee').fill('500');await submit();
  await field('customer_confirmed').waitFor();
  assert.equal((await calls('preview')).at(-1).agreed,43000);
  assert.match(await d.locator('.ex-quote').innerText(),/خصم 1,000/);
  await click('back');await leave('back');await click('back');
  await click('view','e1');
  assert.equal(await d.locator('em').count(),0);
  await checkLayout('detail');
  await click('photo');await d.locator('[data-proof] img[src^="blob:"]').waitFor();
  await d.locator('[data-proof] img').evaluate(el=>el.decode());
  await click('hide');await action('offer');
  await field('actual_id_search').fill('العبوة');
  await click('choose','p2');await field('verified').check();
  await field('solution').selectOption('other');
  await field('replacement_id_search').fill('مرطب');
  await click('choose','p3');await field('fee').fill('2000');
  await note();await submit();
  await field('customer_confirmed').waitFor();
  await checkLayout('approval');
  await d.locator('.ex-quote summary').click();assert.match(await d.locator('.ex-quote').innerText(),/خصم 300/);
  await field('customer_confirmed').check();await field('marketer_confirmed').check();
  await field('approval_record').fill('موافقة هاتفية من المسوقة على المبلغ المحدد');
  await submit();await action('assign');
  const [offer]=await calls('offer');
  assert.match(offer.marketer_evidence,/موافقة هاتفية/);assert.equal(offer.revision,4);assert.equal(offer.actual_id,'p2');assert.equal(offer.replacement_id,'p3');assert.ok(offer.verified);
  assert.equal(offer.customer_delta,-7000);assert.equal(offer.profit_delta,-500);assert.ok(offer.customer_confirmed&&offer.marketer_confirmed);
  await field('funded').check();await field('warehouse_id').selectOption('w1');
  await field('tracking').fill('D121');await field('carrier_name').fill('البريد');
  await note();await submit();await action('pickup');
  const [assign]=await calls('assign');
  assert.equal(assign.captain_id,undefined);assert.equal(assign.tracking,'D121');assert.equal(assign.funded,true);
  await field('pickup_received').check();await note();await submit();
  await action('complete');await field('amount').fill('7001');await field('delivered').check();await note();await submit();
  await d.locator('.ex-alert').waitFor();
  assert.equal((await calls('complete')).length,0);
  await field('amount').fill('7000');await submit();await d.locator('.ex-alert').waitFor();
  await submit();await action('close');
  const completed=await calls('complete');assert.equal(completed.length,2);assert.deepEqual(completed[0],completed[1]);
  assert.equal(completed[0].amount,-7000);
  await field('disposition').selectOption('restock');await field('warehouse_received').check();await note();await submit();
  await button('follow').waitFor();assert.equal((await calls('close'))[0].disposition,'restock');
  await click('back');await click('report');await checkLayout('report');await click('back');
  await page.emulateMedia({reducedMotion:'reduce'});
  for(const [width,height] of [[812,375],[768,1024],[360,740]]){
   await page.setViewportSize({width,height});await checkLayout('list-'+width);
  }
  await click('new');await field('search').fill('41');await submit();
  await click('context','o1');await click('submit','i');
  const photo=field('photos');
  assert.equal(await field('reason').locator('option[value=shipping_damage]').count(),0);
  for(const reason of ['defect','wrong','delivery_damage','entry','preference','defect']){
   await field('reason').selectOption(reason);
   const required=!['entry','preference'].includes(reason);
   assert.equal(await photo.isVisible(),required);
   assert.equal(await photo.evaluate(el=>el.validity.valueMissing&&!el.disabled),required);
  }
  await field('solution').selectOption('same');
  await checkLayout('create-360');
  await photo.setInputFiles(proof);
  await click('clear-photos');
  assert.ok(await photo.evaluate(el=>el.validity.valueMissing));
  await photo.setInputFiles({...proof,buffer:Buffer.from('bad bytes')});
  await field('verified_customer').check();await note();await submit();
  await d.locator('.ex-alert').waitFor();assert.equal((await calls('submit')).length,0);
  await photo.setInputFiles(proof);await submit();
  await d.locator('form[data-command=confirm] .ex-previews img').waitFor();await submit();
  await d.locator('.ex-alert').waitFor();assert.equal((await calls('submit')).length,0);
  await submit();await button('action','offer').waitFor();
  const [p]=await calls('submit');assert.equal(p.photos.length,1);assert.ok(p.photos[0].includes('/'+p.request_id+'/'));
  assert.ok(await page.evaluate(()=>window.files.every(r=>r[0]==='exchange-evidence')&&window.calls.every(c=>c[1].role==='admin')));
  await click('exit');await d.waitFor({state:'detached'});
  await page.evaluate(()=>{window.shipping=true;});
  await page.locator('[data-action="order"][data-value="o1"]').first().click();
  // Beside the list the button stands in the page, above a block; on a phone it is behind «إجراءات أخرى».
  await page.setViewportSize({width:1280,height:900});await page.locator('#sheet [data-action="exchanges"]').waitFor();
  assert.ok(await page.locator('#sheet [data-action="exchanges"]').evaluate(b=>b.closest('.button-row').nextElementSibling.getBoundingClientRect().top-b.getBoundingClientRect().bottom)>=8,'the button keeps off the block below it');
  await page.setViewportSize({width:360,height:740});await page.locator('#sheet').getByRole('button',{name:'إجراءات أخرى'}).click();
  await page.locator('#order-more').getByRole('button',{name:'طلبات التبديل'}).click();await click('submit','i');
  assert.equal(await field('reason').locator('option[value=delivery_damage]').count(),0);
  await field('reason').selectOption('shipping_damage');assert.ok(await photo.isVisible());
  await leave('exit');await d.waitFor({state:'detached'});
  await page.goto(origin+'/console?read#orders');
  await page.locator('[data-action=exchanges]').first().click();await click('view','e1');
  assert.equal(await d.locator('[data-ex=action],[data-ex=new]').count(),0);
  assert.match(await d.innerText(),/صلاحية قراءة فقط/);
  assert.deepEqual(errors,[]);
  console.log('Exchange desk passed order context, filters, evidence, preview, approval, shipping, cash replay, stock and responsive checks.');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
