// Offers «العروض» in the console (docs/offers-variants-plan.ar.md, phase 2; migration 20261207020000, section 12):
// drives the real console from dist/ (npm run build) against a synthetic server that implements admin_offers,
// admin_save_offer, admin_offer_action and admin_offer_preview the way the migration does, plus admin_catalogue offers
// and an order line sold with an offer. Phone and desktop widths, large text, long Arabic titles, reduced motion, the
// keyboard and reading staff. Pass a directory to keep screenshots of each state.
const {test,before,after}=require('node:test');
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const ROOT=path.join(__dirname,'..','dist');
const SHOTS=process.argv[2]?path.resolve(process.argv[2]):null;
const NOW='2026-12-07T09:00:00Z';
const PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];
const answer=data=>Promise.resolve({data,error:null}),failure=message=>Promise.resolve({data:null,error:{message}});
const clone=x=>JSON.parse(JSON.stringify(x));
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const SKIN=uuid(900),HAIR=uuid(901),COL=uuid(950),DAY=864e5,now=()=>Date.now(),iso=t=>new Date(t).toISOString();
const p=(n,name,extra)=>({id:uuid(n),name,category_id:SKIN,category:'العناية بالبشرة',price:10000,price_usd:1,cost:6000,cost_usd:0.6,manual_prices:false,max_order_qty:5,marketer_profit_cap:20,marketer_points:0,supervisor_points:0,
  sales_unit:'قطعة',active:true,app_published:true,archived_at:null,summary:'ملخص',description:'',usage:'',ingredients:'',warnings:'',tags:['ترطيب'],updated_at:'2026-11-29T08:00:00Z',created_at:'2026-09-01T08:00:00Z',
  media:[{id:'m'+n,kind:'image',url:'https://cdn.example/'+n+'.webp',thumb_url:'https://cdn.example/'+n+'-t.webp',alt:'',role:'card',position:0,frames:[],width:800,height:800,bytes:80000,mime:'image/webp',shared:0}],
  collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:12,reserved:2},sold_30d:7,published_at:'2026-09-01T08:00:00Z',fresh:false,popular_rank:null,offer:null,...extra});
const products=[
 p(1,'ماء الورد الدمشقي',{price:12000,cost:5000,collections:[COL]}),
 p(2,'زيت الأرغان',{price:25000,cost:21000}),
 p(3,'صابون الغار الحلبي التقليدي المعطّر بزيت الزيتون البكر وزيت الغار الأصلي',{price:8000,cost:7500,category_id:HAIR,category:'العناية بالشعر'}),
 p(4,'كريم اليدين',{price:15000,cost:null}),
 p(5,'شامبو الأعشاب',{price:18000,cost:9000,category_id:HAIR,category:'العناية بالشعر',collections:[COL]}),
 p(6,'منتج مؤرشف',{archived_at:'2026-11-01T00:00:00Z',status:'archived',app_published:false})];
const M=(n,title,extra)=>({id:uuid(n),title,description:'',kind:'discount',scope:'products',product_ids:[],category_id:null,collection_id:null,discount_type:'percent',discount_value:10,
  starts_at:iso(now()-3*DAY),ends_at:null,active:true,max_per_order:null,total_limit:null,position:0,created_at:iso(now()-10*DAY+n*1000),updated_at:iso(now()-DAY),
  usage:{orders:0,units:0,discount_total:0},used:false,...extra});
window.offers=window.__offers==='empty'?[]:[
 M(1,'خصم الشتاء على ماء الورد',{product_ids:[uuid(1),uuid(2)],discount_value:20,ends_at:iso(now()+5*DAY),total_limit:50,max_per_order:3,usage:{orders:3,units:7,discount_total:21600},used:true}),
 M(2,'أسبوع الشعر',{scope:'category',category_id:HAIR,discount_type:'amount',discount_value:1500,starts_at:iso(now()+2*DAY)}),
 M(3,'عرض المجموعة المختارة للعناية اليومية بالبشرة والشعر مع توصيل سريع لكل المحافظات',{scope:'collection',collection_id:COL,active:false,ends_at:iso(now()+30*DAY),description:'وصف'}),
 M(4,'تصفية الصيف',{scope:'all',discount_value:30,starts_at:iso(now()-40*DAY),ends_at:iso(now()-10*DAY),usage:{orders:12,units:31,discount_total:118000},used:true}),
 M(5,'مسودة للحذف',{product_ids:[uuid(4)],active:false,discount_value:15}),
 M(6,'عرض قديم غير مفعّل',{product_ids:[uuid(5)],active:false,starts_at:iso(now()-20*DAY),ends_at:iso(now()-2*DAY)})];
const statusOf=o=>o.ends_at&&Date.parse(o.ends_at)<=now()?'ended':!o.active?'draft':Date.parse(o.starts_at)>now()?'scheduled':'active';
const covers=(o,x)=>x.active&&!x.archived_at&&(o.scope==='all'||(o.scope==='products'&&o.product_ids.includes(x.id))||(o.scope==='category'&&x.category_id===o.category_id)||(o.scope==='collection'&&(x.collections||[]).includes(o.collection_id)));
const priceOf=(o,price)=>o.discount_type==='percent'?Math.round(price*(1-o.discount_value/100)*100)/100:price-o.discount_value;
const json=o=>({...o,status:statusOf(o),products:products.filter(x=>o.product_ids.includes(x.id)).map(x=>({id:x.id,name:x.name,price:x.price}))});
// offer_parse's own checks and messages, in its order.
function parse(v,id){
 const f={id:id||uuid(700+window.offers.length+Math.floor(Math.random()*90)),title:String(v.title||'').trim(),description:String(v.description||'').trim(),kind:'discount',scope:v.scope||'products',
  product_ids:v.scope==='products'?[...new Set(v.product_ids||[])]:[],category_id:v.scope==='category'?v.category_id:null,collection_id:v.scope==='collection'?v.collection_id:null,
  discount_type:v.discount_type,discount_value:v.discount_value,starts_at:v.starts_at||iso(now()),ends_at:v.ends_at||null,active:!!v.active,max_per_order:v.max_per_order,total_limit:v.total_limit,position:v.position||0};
 if(!f.title||f.title.length>80)throw 'العنوان مطلوب ولا يتجاوز 80 حرفاً';
 if(f.scope==='products'&&(!f.product_ids.length||f.product_ids.some(x=>!products.some(q=>q.id===x&&!q.archived_at))))throw 'اختر منتجاً واحداً على الأقل من المنتجات المتاحة';
 if(f.scope==='category'&&![SKIN,HAIR].includes(f.category_id))throw 'اختر صنف العرض';
 if(f.scope==='collection'&&f.collection_id!==COL)throw 'اختر مجموعة العرض';
 if(f.discount_value==null||Math.round(f.discount_value*100)!==f.discount_value*100)throw 'راجع قيمة الخصم';
 if(f.discount_type==='percent'&&(f.discount_value<1||f.discount_value>90))throw 'النسبة بين 1 و90';
 if(f.discount_type==='amount'){const low=Math.min(...products.filter(x=>covers(f,x)).map(x=>x.price));if(!isFinite(low))throw 'لا منتجات متاحة في نطاق العرض';if(f.discount_value<=0||f.discount_value>=low)throw 'مبلغ الخصم يجب أن يكون أقل من سعر كل منتج في العرض (أقل سعر '+low+')';}
 if(f.ends_at&&Date.parse(f.ends_at)<=Date.parse(f.starts_at))throw 'تاريخ النهاية يجب أن يكون بعد البداية';
 return f;
}
const hold=key=>window['hold'+key]||Promise.resolve();
function catalogue(){
 const live=window.offers.filter(o=>statusOf(o)==='active');
 return {rankings:{new_days:30,popular_days:30,popular_count:12},collections:[{id:COL,name:'اختيارات الإدارة',kind:'editorial',status:'active',product_ids:[uuid(1),uuid(5)],position:0}],tags:['ترطيب'],
  products:products.map(x=>{const best=live.filter(o=>covers(o,x)).map(o=>({o,price:priceOf(o,x.price)})).sort((a,b)=>a.price-b.price)[0];
   return {...clone(x),offer:best?{id:best.o.id,title:best.o.title,discount_type:best.o.discount_type,discount_value:best.o.discount_value,ends_at:best.o.ends_at,regular_admin_price:x.price,admin_price:best.price}:null};})};
}
const order={id:'o1',order_no:77,status:'delivered',order_source:'marketer_app',customer_name:'زبونة العروض',customer_phone:'0933333333',customer_address:'دمشق',captain_id:null,area_id:null,total:47200,delivery_fee:5000,items_total:42200,created_at:'2026-12-06T10:00:00Z'};
const rows={captains:[]};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{
  const error=table==='marketer_programme_settings'?{message:'no programme'}:null;
  const q={then:(ok,err)=>Promise.resolve({data:rows[table]||[],error}).then(ok,err)};
  for(const k of ['select','order','limit','range','eq','in','gte','lte','is','not'])q[k]=()=>q;
  return q;
 },
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:path=>({data:{publicUrl:'https://assets.example/'+path}})})},
 rpc:(name,args)=>{
  window.calls.push([name,clone(args??null)]);
  if(name==='my_access')return answer(window.__readOnly?{role:'staff',perms:['console:catalogue:read','console:orders:read']}:{role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[{id:SKIN,name:'العناية بالبشرة',active:true,position:0},{id:HAIR,name:'العناية بالشعر',active:true,position:1}],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='admin_products')return answer(clone(products));
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_catalogue')return answer(catalogue());
  if(name==='admin_product_history')return answer([]);
  if(name==='working_orders')return answer([order]);
  if(name==='admin_order_directory')return answer({total:1,amount:order.total,offset:0,limit:50,rows:[order],facets:{all:1}});
  if(name==='admin_order_details')return answer({...order,items:[
    {id:'i1',product_id:uuid(1),name:'ماء الورد الدمشقي',qty:2,unit_price:10800,line_total:21600,admin_price:9600,supervisor_share:480,marketer_profit:720,manager_share:0,deputy_share:0,cost:5000,
     offer:{id:uuid(1),title:'خصم الشتاء على ماء الورد',role:'discount',regular_unit_price:13500,admin_price:9600,regular_admin_price:12000,discount_type:'percent',discount_value:20}},
    {id:'i2',product_id:uuid(4),name:'كريم اليدين',qty:1,unit_price:20600,line_total:20600,admin_price:15000,supervisor_share:750,marketer_profit:4850,manager_share:0,deputy_share:0,cost:null,offer:null}],
   breakdown:{product_value:34200,cost:15000,supervisor:1710,marketer:6290,manager:0,deputy:0,company_net:11200,offer_discount:4800},events:[]});
  if(name==='admin_offers')return hold('Offers').then(()=>window.failOffers?{data:null,error:{message:window.failOffers}}:{data:{offers:window.offers.map(json).sort((a,b)=>['active','scheduled','draft','ended'].indexOf(a.status)-['active','scheduled','draft','ended'].indexOf(b.status)||a.position-b.position||b.created_at.localeCompare(a.created_at))},error:null});
  if(name==='admin_save_offer')return hold('Save').then(()=>{
   if(window.failSave){const m=window.failSave;window.failSave=null;return {data:null,error:{message:m}};}
   try{const f=parse(args.p,args.p_id);const old=window.offers.find(o=>o.id===args.p_id);const row={...(old||{usage:{orders:0,units:0,discount_total:0},used:false,created_at:iso(now())}),...f,updated_at:iso(now())};
    window.offers=[row,...window.offers.filter(o=>o.id!==row.id)];return {data:json(row),error:null};}
   catch(m){return {data:null,error:{message:String(m)}};}
  });
  if(name==='admin_offer_action')return hold('Action').then(()=>{
   const f=window.offers.find(o=>o.id===args.p_id);if(!f)return {data:null,error:{message:'العرض غير موجود'}};
   const a=args.p_action;
   if(a==='activate'){if(f.ends_at&&Date.parse(f.ends_at)<=now())return {data:null,error:{message:'انتهى موعد العرض؛ عدّل تاريخ النهاية ثم فعّله'}};f.active=true;}
   else if(a==='pause')f.active=false;
   else if(a==='end'){if(!(f.ends_at&&Date.parse(f.ends_at)<=now())){f.starts_at=iso(Math.min(Date.parse(f.starts_at),now()-1000));f.ends_at=iso(now());}}
   else if(a==='duplicate'){const over=f.ends_at&&Date.parse(f.ends_at)<=now();const c={...clone(f),id:uuid(800+window.offers.length),title:f.title.slice(0,72)+' (نسخة)',active:false,usage:{orders:0,units:0,discount_total:0},used:false,created_at:iso(now()),
     starts_at:over?iso(now()):f.starts_at,ends_at:over?iso(now()+Date.parse(f.ends_at)-Date.parse(f.starts_at)):f.ends_at};window.offers.unshift(c);return {data:json(c),error:null};}
   else if(a==='delete'){if(f.used||window.refuseDelete)return {data:null,error:{message:'استُخدم العرض في طلبات؛ أنهِه بدل حذفه ليبقى أثره في الطلبات والتقارير'}};window.offers=window.offers.filter(o=>o.id!==f.id);return {data:{id:f.id,deleted:true},error:null};}
   return {data:json(f),error:null};
  });
  if(name==='admin_offer_preview')return hold('Preview').then(()=>{
   try{const f=parse(args.p,args.p.id||null);
    return {data:{status:statusOf(f),products:products.filter(x=>covers(f,x)).sort((a,b)=>a.name.localeCompare(b.name)).map(x=>{const price=priceOf(f,x.price);return {product_id:x.id,name:x.name,regular_price:x.price,price,cost:x.cost,
     margin:x.cost==null?null:price-x.cost,below_cost:x.cost!=null&&price<x.cost,invalid:price<=0,
     other_offers:window.offers.filter(o=>o.id!==f.id&&['active','scheduled'].includes(statusOf(o))&&covers(o,x)).map(o=>({id:o.id,title:o.title,status:statusOf(o),price:priceOf(o,x.price)}))};})},error:null};}
   catch(m){return {data:null,error:{message:String(m)}};}
  });
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;

let browser,server,origin;
async function open({viewport={width:1280,height:900},readOnly=false,empty=false,reducedMotion='no-preference',hash='catalogue',large=false,setup}={}){
 const context=await browser.newContext({serviceWorkers:'block',viewport,deviceScaleFactor:1,timezoneId:'Asia/Damascus',locale:'ar-SY',reducedMotion,hasTouch:viewport.width<=760,isMobile:false});
 await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
 await context.route('https://cdn.example/**',r=>r.fulfill({contentType:'image/png',body:Buffer.from(PNG,'base64')}));
 await context.addInitScript(({readOnly,empty})=>{if(readOnly)window.__readOnly=true;if(empty)window.__offers='empty';},{readOnly,empty});
 if(setup)await context.addInitScript(setup);
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource|net::ERR/.test(m.text()))errors.push(m.text());});
 await page.clock.setFixedTime(new Date(NOW));
 await page.goto(origin+'/console#'+hash);
 if(large)await page.evaluate(()=>{document.documentElement.dataset.type='large';});
 return {page,context,errors,close:()=>context.close()};
}
const shot=(page,name,opts={})=>SHOTS?page.screenshot({path:path.join(SHOTS,name+'.png'),...opts}):Promise.resolve();
async function offersTab(page){
 await page.locator('#page [data-action="cat-tab"][data-value="offers"]').click();
 await page.locator('#page .offer-list, #page .offer-empty, #page .offer-problem').first().waitFor();
}
const noOverflow=async(page,label)=>{const w=await page.evaluate(()=>({doc:document.documentElement.scrollWidth,view:innerWidth,sheet:document.querySelector('#sheet[open]')?document.querySelector('#sheet').scrollWidth-document.querySelector('#sheet').clientWidth:0}));assert.ok(w.doc<=w.view+1,`${label}: page scrolls sideways (${w.doc} > ${w.view})`);assert.ok(w.sheet<=1,`${label}: sheet scrolls sideways by ${w.sheet}px`);};
const settle=page=>page.waitForTimeout(450);

before(async()=>{
 if(SHOTS)await fs.mkdir(SHOTS,{recursive:true});
 server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(ROOT,pathname==='/console'?'/console.html':pathname);
  try{const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.json')?'application/json':file.endsWith('.ttf')?'font/ttf':'text/html; charset=utf-8');res.end(bytes);}
  catch{res.statusCode=404;res.end('not found');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
});
after(async()=>{await browser?.close();server?.close();});

test('desktop editor: «يظهر في تطبيق الزبون» is on for a new offer; turned off, the save asks the server to keep it out of the customer app',async()=>{
 const {page,errors,close}=await open();
 try{
  await offersTab(page);
  await page.locator('#page [data-action="offer-new"]').first().click();
  const sheet=page.locator('#sheet'),form=sheet.locator('#offer-form');
  await form.waitFor();
  const toggle=form.locator('[name=customer_app]');
  assert.equal(await toggle.isChecked(),true,'shown in the customer app unless she turns it off');
  assert.match(await form.locator('#of-customer-app-help').innerText(),/لا يظهر العرض للزبائن/);
  await form.locator('[name=title]').fill('خصم للمسوّقات فقط');
  await form.locator('.offer-pick',{hasText:'زيت الأرغان'}).click();
  await form.getByRole('button',{name:'10%'}).click();
  await form.locator('.offer-toggle:has([name=customer_app])').click();
  assert.equal(await toggle.isChecked(),false);
  await shot(page,'08b-desktop-1280-editor-customer-app-off');
  await sheet.locator('[type=submit]').click();
  await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  const call=await page.evaluate(()=>window.calls.find(c=>c[0]==='admin_offer_customer_app'));
  assert.ok(call,'the option is sent with its own call');
  assert.equal(call[1].p_on,false);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

// ---------------- Desktop 1280 ----------------
test('desktop: loading skeleton while the list is read, then the table with every column',async()=>{
 const {page,errors,close}=await open({setup:()=>{window.holdOffers=new Promise(r=>{window.releaseOffers=r;});}});
 try{
  await page.locator('#page .catalogue-table tbody tr').first().waitFor();
  assert.match(await page.locator('#page [data-action="cat-tab"][data-value="offers"]').innerText(),/العروض\s*…/,'the tab count waits for the list');
  await page.locator('#page [data-action="cat-tab"][data-value="offers"]').click();
  await page.locator('#page .offer-skeleton').waitFor();
  assert.equal(await page.locator('#page .offer-skeleton').getAttribute('aria-busy'),'true');
  await page.waitForTimeout(400);
  await shot(page,'01-desktop-1280-loading');
  await page.evaluate(()=>window.releaseOffers());
  await page.locator('#page .offer-table tbody tr').first().waitFor();
  // One ease-out for the whole console, and the usage meter fills with its row.
  assert.deepEqual(await page.evaluate(()=>{const s=getComputedStyle(document.documentElement);return ['--curve','--ease-enter','--ease-out'].map(k=>s.getPropertyValue(k).trim());}),['cubic-bezier(.16,1,.3,1)','cubic-bezier(.16,1,.3,1)','cubic-bezier(.16,1,.3,1)']);
  assert.deepEqual(await page.locator('#page .offer-table .offer-meter i').first().evaluate(i=>{const s=getComputedStyle(i);return [s.animationName,s.animationDuration];}),['offer-fill','0.28s']);
  assert.match(await page.locator('#page [data-action="cat-tab"][data-value="offers"]').innerText(),/العروض\s*6/);
  assert.deepEqual((await page.locator('#page .offer-table thead th').allInnerTexts()).slice(0,5),['العرض','الخصم','الفترة','الحالة','الاستخدام']);
  const titles=await page.locator('#page .offer-table tbody .record-link b').allInnerTexts();
  assert.equal(titles[0],'خصم الشتاء على ماء الورد','active first');
  assert.equal(titles[1],'أسبوع الشعر','then scheduled');
  const first=page.locator('#page .offer-table tbody tr').first();
  assert.match(await first.innerText(),/-20%/);assert.match(await first.innerText(),/فعّال/);assert.match(await first.innerText(),/ينتهي بعد 5 أيام/);
  assert.match(await first.innerText(),/3 طلبات/);assert.match(await first.innerText(),/7 قطع من 50/);
  assert.match(await page.locator('#page .offer-table tbody tr',{hasText:'أسبوع الشعر'}).innerText(),/خصم 1,500[\s\S]*يبدأ بعد يومين[\s\S]*مجدول/);
  assert.equal(await page.locator('#page .offer-cards').isVisible(),false,'cards stay for narrow screens');
  await settle(page);
  await shot(page,'02-desktop-1280-list');
  await noOverflow(page,'desktop list');
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('desktop: status chips and search filter the list; filtered-empty offers a way back',async()=>{
 const {page,errors,close}=await open();
 try{
  await offersTab(page);
  const bar=page.locator('#page .offer-bar');
  assert.equal(await bar.isVisible(),true);
  assert.equal(await page.locator('#page .offer-status-pop').isVisible(),false,'the status sheet is for phones');
  await bar.locator('label',{hasText:'مجدول'}).click();
  await page.waitForFunction(()=>document.querySelectorAll('#page .offer-table tbody tr').length===1);
  assert.equal(await page.evaluate(()=>document.activeElement?.matches?.('.offer-bar input[type=radio]:checked')),true,'focus stays on the chosen chip');
  await shot(page,'03-desktop-1280-filter-scheduled');
  await bar.locator('label',{hasText:'الكل'}).click();
  const search=page.locator('#page [data-cat-filter="offerSearch"]');
  await search.fill('أسبوع');
  await page.waitForFunction(()=>document.querySelectorAll('#page .offer-table tbody tr').length===1);
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset?.catFilter),'offerSearch','typing keeps the focus in the search');
  await search.fill('غير موجود إطلاقاً');
  await page.locator('#page .empty').getByRole('heading',{name:'لا نتائج مطابقة'}).waitFor();
  await shot(page,'04-desktop-1280-filtered-empty');
  await page.getByRole('button',{name:'مسح البحث والفلاتر'}).click();
  await page.waitForFunction(()=>document.querySelectorAll('#page .offer-table tbody tr').length===6);
  assert.equal(await search.inputValue(),'');
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('desktop: row menu, end now with confirmation, duplicate, delete, a server refusal, and the saved highlight',async()=>{
 const {page,errors,close}=await open();
 try{
  await offersTab(page);
  const row=t=>page.locator('#page .offer-table tbody tr',{hasText:t}).first();
  const menu=async t=>{await row(t).locator('.offer-menu>summary').click();return row(t).locator('.offer-menu .popover-panel');};
  let panel=await menu('خصم الشتاء على ماء الورد');
  await panel.waitFor();
  assert.deepEqual((await panel.locator('.offer-menu-item b').allInnerTexts()),['إيقاف مؤقت','إنهاء الآن','نسخ','لا يُحذف'],'a used offer cannot be deleted and says why');
  await shot(page,'05-desktop-1280-row-menu');
  await panel.getByRole('button',{name:/إنهاء الآن/}).click();
  const confirm=page.locator('#confirm');
  await confirm.getByText('إنهاء العرض «خصم الشتاء على ماء الورد» الآن؟').waitFor();
  await shot(page,'06-desktop-1280-confirm-end');
  const lost=()=>confirm.locator('[data-action="confirm-yes"].danger').count();
  assert.equal(await lost(),1,'ending an offer cannot be undone: its button is red');
  await confirm.getByRole('button',{name:'إنهاء العرض'}).click();
  await page.locator('#toast.visible',{hasText:'انتهى العرض'}).waitFor();
  await page.waitForFunction(()=>/منتهٍ/.test(document.querySelector('#page tr[data-offer-row="00000000-0000-4000-8000-000000000001"]')?.innerText||''));
  assert.equal(await row('خصم الشتاء على ماء الورد').getAttribute('data-saved'),'','the changed row is marked');
  await page.waitForTimeout(250);
  await shot(page,'07-desktop-1280-ended-highlight');
  assert.equal(await page.evaluate(()=>document.activeElement?.closest?.('tr')?.dataset.offerRow),'00000000-0000-4000-8000-000000000001','focus returns to the changed row');
  // Duplicate (the ended offer's quick action is «نسخ»).
  await row('خصم الشتاء على ماء الورد').locator('.offer-act').click();
  await page.locator('#toast.visible',{hasText:'نُسخ العرض'}).waitFor();
  await row('خصم الشتاء على ماء الورد (نسخة)').waitFor();
  assert.match(await row('خصم الشتاء على ماء الورد (نسخة)').innerText(),/مسودة/);
  // The server can still refuse a delete (used meanwhile): its message, and the row stays.
  await page.evaluate(()=>{window.refuseDelete=true;});
  panel=await menu('مسودة للحذف');
  await panel.getByRole('button',{name:/حذف/}).click();
  await confirm.getByRole('button',{name:'حذف العرض'}).waitFor();assert.equal(await lost(),1,'and deleting one');
  await confirm.getByRole('button',{name:'حذف العرض'}).click();
  // It is said in the question itself, which stays open until she leaves it.
  await confirm.locator('#confirm-problem',{hasText:'استُخدم العرض في طلبات؛ أنهِه بدل حذفه'}).waitFor();
  await confirm.getByRole('button',{name:'رجوع',exact:true}).click();await confirm.waitFor({state:'hidden'});
  assert.equal(await row('مسودة للحذف').getAttribute('aria-busy'),null,'the row is usable again');
  await page.evaluate(()=>{window.refuseDelete=false;});
  // Delete an unused draft after confirming.
  panel=await menu('مسودة للحذف');
  await panel.getByRole('button',{name:/حذف/}).click();
  await confirm.getByRole('button',{name:'حذف العرض'}).click();
  await page.locator('#toast.visible',{hasText:'حُذف العرض'}).waitFor();
  assert.equal(await page.locator('#page .offer-table tbody tr',{hasText:'مسودة للحذف'}).count(),0);
  // An offer whose end passed only offers a copy; a draft activates from its quick button.
  assert.match(await row('عرض قديم غير مفعّل').locator('.offer-act').innerText(),/نسخ/);
  // The quick button says that it works, and a second press sends nothing.
  await page.evaluate(()=>{window.holdAction=new Promise(r=>{window.releaseAction=r;});});
  const quick=row('خصم الشتاء على ماء الورد (نسخة)').locator('.offer-act');
  await quick.dblclick();
  await quick.filter({hasText:'جارٍ التفعيل…'}).waitFor();assert.equal(await quick.isDisabled(),true);
  await page.evaluate(()=>{window.holdAction=null;window.releaseAction();});
  await page.locator('#toast.visible',{hasText:'فُعّل العرض'}).waitFor();
  assert.match(await row('خصم الشتاء على ماء الورد (نسخة)').innerText(),/فعّال/);
  const calls=await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_offer_action').map(c=>c[1].p_action));
  assert.deepEqual(calls,['end','duplicate','delete','delete','activate']);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('desktop editor: new offer with picker chips, quick %, Arabic digits, quick end, live preview, validation, server error, waiting, success',async()=>{
 const {page,errors,close}=await open();
 try{
  await offersTab(page);
  await page.locator('#page [data-action="offer-new"]').first().click();
  const sheet=page.locator('#sheet'),form=sheet.locator('#offer-form');
  await form.waitFor();
  assert.equal(await page.evaluate(()=>document.activeElement?.name),'title','a new offer starts on its title');
  assert.match(await sheet.locator('[data-offer-preview]').innerText(),/أثر العرض يظهر هنا/);
  assert.match(await sheet.locator('[data-offer-submit]').innerText(),/حفظ كمسودة/);
  await settle(page);
  await shot(page,'08-desktop-1280-editor-new');
  await form.locator('[name=title]').fill('خصم نهاية الأسبوع');
  await form.locator('[data-offer-pick-search]').fill('الأرغان');
  assert.equal(await form.locator('.offer-pick:visible').count(),1,'the picker narrows to the search');
  await form.locator('.offer-pick',{hasText:'زيت الأرغان'}).click();
  await form.locator('[data-offer-pick-search]').fill('');
  await form.locator('.offer-pick',{hasText:'ماء الورد الدمشقي'}).click();
  const waiting=await form.locator('.offer-pick:not(:has(input:checked)) .offer-pick-mark .icon').first().evaluate(i=>{const s=getComputedStyle(i);return [s.opacity,s.transform];});
  assert.deepEqual(waiting,['0','matrix(0.9, 0, 0, 0.9, 0, 0)'],'an unchecked mark waits at 0.9 and transparent, never at scale 0');
  assert.deepEqual((await form.locator('[data-picked] .offer-chip .clip').allInnerTexts()).sort(),['زيت الأرغان','ماء الورد الدمشقي'].sort());
  await form.getByRole('button',{name:'25%'}).click();
  assert.equal(await form.locator('[name=discount_value]').inputValue(),'25');
  await sheet.locator('.opr').first().waitFor();
  // The list's first paint (after the hint, through the waiting skeleton) moves its rows and draws their strikes.
  assert.equal(await sheet.locator('.offer-preview-list').evaluate(l=>l.classList.contains('entering')),true,'the list arrives with its movement');
  const preview=sheet.locator('[data-offer-preview]');
  assert.match(await preview.innerText(),/فعّال|مسودة/);
  assert.match(await preview.locator('.opr').filter({has:page.locator('.opr-name',{hasText:'زيت الأرغان'})}).innerText(),/تحت التكلفة/,'25% off 25,000 is under its 21,000 cost');
  assert.match(await preview.locator('.opr').filter({has:page.locator('.opr-name',{hasText:'ماء الورد الدمشقي'})}).innerText(),/يطبّق السعر الأقل/,'another live offer reaches the same product');
  assert.equal(await preview.locator('.opr s').first().evaluate(e=>e.tagName),'S');
  assert.match(await sheet.locator('[data-offer-impact]').innerText(),/منتجان/);
  assert.match(await sheet.locator('[data-offer-impact]').innerText(),/تحت التكلفة/);
  // Arabic-Indic digits become Latin as they are typed.
  await form.locator('[name=discount_value]').fill('');
  await form.locator('[name=discount_value]').type('١٥');
  assert.equal(await form.locator('[name=discount_value]').inputValue(),'15');
  await form.getByRole('button',{name:'أسبوع',exact:true}).click();
  assert.match(await form.locator('[data-offer-duration]').innerText(),/7 أيام/);
  assert.equal(await form.getByRole('button',{name:'أسبوع',exact:true}).getAttribute('aria-pressed'),'true');
  await form.locator('.offer-toggle:has([name=active])').click();
  assert.match(await sheet.locator('[data-offer-submit]').innerText(),/حفظ وتفعيل/);
  await page.waitForFunction(()=>!document.querySelector('.offer-preview-list.is-loading')&&document.querySelectorAll('.opr').length===2);
  // A later answer replaces the rows in place: only the list's first paint moves its rows and draws their strikes.
  await form.locator('[name=discount_value]').dispatchEvent('input');
  await page.waitForFunction(()=>!document.querySelector('.offer-preview-list.is-loading'));
  assert.equal(await preview.locator('.offer-preview-list').evaluate(l=>l.classList.contains('entering')),false,'a later answer is not an arrival');
  assert.equal(await preview.locator('.opr').first().evaluate(e=>getComputedStyle(e).animationName),'none','a repaint does not slide the rows again');
  assert.equal(await preview.locator('.opr s').first().evaluate(e=>getComputedStyle(e,'::after').animationName),'none','a repaint does not redraw the strike');
  await page.waitForTimeout(400);
  await shot(page,'09-desktop-1280-editor-preview');
  // The preview called the server with a title even before one exists, and with the latest value.
  const lastPreview=await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_offer_preview').at(-1)[1].p);
  assert.equal(lastPreview.discount_value,15);assert.equal(lastPreview.active,true);
  // Client validation: the title.
  await form.locator('[name=title]').fill('');
  await sheet.locator('[type=submit]').click();
  assert.match(await sheet.locator('#of-title-error').innerText(),/العنوان مطلوب/);
  assert.equal(await page.evaluate(()=>document.activeElement?.name),'title');
  assert.equal(await form.locator('[name=title]').getAttribute('aria-invalid'),'true');
  await shot(page,'10-desktop-1280-editor-error-title');
  await form.locator('[name=title]').fill('خصم نهاية الأسبوع');
  // A server refusal lands next to its field and keeps the draft.
  await page.evaluate(()=>{window.failSave='تاريخ النهاية يجب أن يكون بعد البداية';});
  await sheet.locator('[type=submit]').click();
  await sheet.locator('#of-ends_at-error',{hasText:'تاريخ النهاية'}).waitFor();
  assert.equal(await page.evaluate(()=>document.activeElement?.name),'ends_at');
  assert.equal(await form.locator('[name=title]').inputValue(),'خصم نهاية الأسبوع');
  await shot(page,'11-desktop-1280-editor-server-error');
  // Waiting, then success.
  await page.evaluate(()=>{window.holdSave=new Promise(r=>{window.releaseSave=r;});});
  await sheet.locator('[type=submit]').click();
  await sheet.locator('[type=submit]',{hasText:'جارٍ الحفظ…'}).waitFor();
  assert.equal(await sheet.locator('[type=submit]').isDisabled(),true);
  assert.equal(await form.getAttribute('aria-busy'),'true');
  await shot(page,'12-desktop-1280-editor-saving');
  await page.evaluate(()=>window.releaseSave());
  await page.locator('#toast.visible',{hasText:'حُفظ العرض «خصم نهاية الأسبوع» وهو فعّال الآن'}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  const saved=page.locator('#page .offer-table tbody tr',{hasText:'خصم نهاية الأسبوع'});
  assert.equal(await saved.getAttribute('data-saved'),'');
  await page.waitForFunction(()=>document.activeElement?.closest?.('tr')?.innerText?.includes('خصم نهاية الأسبوع'));
  await page.waitForTimeout(200);
  await shot(page,'13-desktop-1280-saved-highlight');
  const body=await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_save_offer').at(-1)[1]);
  assert.equal(body.p_id,null);assert.equal(body.p.title,'خصم نهاية الأسبوع');assert.deepEqual(body.p.product_ids.length,2);assert.equal(body.p.discount_type,'percent');assert.equal(body.p.discount_value,15);
  assert.ok(body.p.ends_at&&body.p.starts_at,'both ends sent as timestamps');
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('desktop keyboard: Enter opens an offer, Escape closes it and focus returns to the row; a dirty form asks first',async()=>{
 const {page,errors,close}=await open();
 try{
  await offersTab(page);
  const link=page.locator('#page .offer-table tbody tr',{hasText:'أسبوع الشعر'}).locator('.record-link');
  await link.focus();await page.keyboard.press('Enter');
  await page.locator('#offer-form').waitFor();
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'sheet-title','the sheet starts on its title');
  // The preview is read from the server after the sheet opens: «جارٍ حساب الأثر…» first, then the products in scope.
  await page.locator('#offer-form .opr').first().waitFor();
  assert.match(await page.locator('#offer-form [data-offer-preview]').innerText(),/شامبو/);
  await settle(page);
  await shot(page,'14-desktop-1280-editor-existing');
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  assert.equal(await page.evaluate(()=>document.activeElement?.closest?.('tr')?.innerText?.includes('أسبوع الشعر')),true,'focus is back on the row');
  // Tab moves from the title link to the row's own actions.
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>document.activeElement?.classList.contains('offer-act')),true);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>document.activeElement?.tagName),'SUMMARY');
  await page.keyboard.press('Enter');
  await page.locator('#page .offer-table tbody tr',{hasText:'أسبوع الشعر'}).locator('.offer-menu[open]').waitFor();
  await page.keyboard.press('Escape');
  // A changed form asks before leaving.
  await link.click();
  await page.locator('#offer-form [name=title]').fill('أسبوع الشعر الكبير');
  await page.keyboard.press('Escape');
  await page.locator('#confirm').getByText('مغادرة التعديل؟').waitFor();
  await page.locator('#confirm').getByRole('button',{name:'متابعة التعديل'}).click();
  assert.equal(await page.locator('#sheet').evaluate(d=>d.open),true,'cancel keeps the draft');
  assert.equal(await page.locator('#offer-form [name=title]').inputValue(),'أسبوع الشعر الكبير');
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('desktop: products tab shows the offer badge and the struck price (table and cards); the studio and the order say so too',async()=>{
 const {page,errors,close}=await open();
 try{
  await page.locator('#page .catalogue-table tbody tr').first().waitFor();
  const rose=page.locator('#page .catalogue-table tbody tr',{hasText:'ماء الورد الدمشقي'});
  await rose.locator('.offer-tag').waitFor();
  assert.match(await rose.locator('.offer-tag').innerText(),/عرض\s*\u2066?-20%/);
  assert.match(await rose.innerText(),/9,600/);
  assert.equal(await rose.locator('.offer-was s').count(),1);
  await shot(page,'15-desktop-1280-products-badge');
  await page.getByRole('button',{name:'بطاقات'}).click();
  const card=page.locator('#page .product-card',{hasText:'ماء الورد الدمشقي'});
  assert.equal(await card.locator('.offer-tag').count(),1);
  assert.equal(await card.locator('s.offer-was').count(),1);
  await shot(page,'16-desktop-1280-products-cards-badge');
  await page.getByRole('button',{name:'جدول'}).click();
  await page.locator('#page .catalogue-table tbody tr',{hasText:'ماء الورد الدمشقي'}).locator('.record-link').first().click();
  await page.locator('#sheet form.product-studio').waitFor();
  await page.locator('#sheet [data-action="studio-tab"][data-value="pricing"]').click();
  await page.locator('#sheet [data-studio-offer]').waitFor();
  assert.match(await page.locator('#sheet [data-studio-offer]').innerText(),/يسري عليه الآن عرض «خصم الشتاء على ماء الورد»/);
  assert.equal(await page.locator('#sheet .phone-was').count()>0,true,'the phone preview strikes the regular price');
  await settle(page);
  await shot(page,'17-desktop-1280-studio-offer');
  assert.deepEqual(errors,[]);
 }finally{await close();}
 const o=await open({hash:'orders'});
 try{
  await o.page.locator('[data-action="order"][data-value="o1"]').first().click();
  const line=o.page.locator('#sheet .order-lines tr.offer-line');
  // The offers of the lines are with their prices and shares, folded at the end of the order.
  await o.page.locator('#sheet .order-shares > summary').click();
  await line.waitFor();
  assert.match(await line.locator('.offer-tag').innerText(),/خصم الشتاء على ماء الورد/);
  assert.match(await line.locator('.offer-tag').innerText(),/-20%/);
  assert.equal(await line.locator('.offer-was s').count(),2,'regular unit and administration prices are struck');
  assert.equal(await o.page.locator('#sheet .order-lines tr:not(.offer-line) .offer-tag').count(),0);
  await line.scrollIntoViewIfNeeded();await settle(o.page);
  await shot(o.page,'18-desktop-1280-order-offer-line');
  assert.deepEqual(o.errors,[]);
 }finally{await o.close();}
});

test('desktop: failure with retry, and the empty state with its call to action',async()=>{
 const {page,errors,close}=await open({setup:()=>{window.failOffers='تعذّر الاتصال بالخادم';}});
 try{
  await page.locator('#page .catalogue-table tbody tr').first().waitFor();
  await page.locator('#page [data-action="cat-tab"][data-value="offers"]').click();
  await page.locator('#page .offer-problem').waitFor();
  assert.match(await page.locator('#page .offer-problem').innerText(),/تعذّر تحميل العروض[\s\S]*تعذّر الاتصال بالخادم/);
  assert.match(await page.locator('#page [data-action="cat-tab"][data-value="offers"]').innerText(),/—/);
  await shot(page,'19-desktop-1280-error');
  await page.evaluate(()=>{window.failOffers=null;});
  await page.getByRole('button',{name:'إعادة المحاولة'}).click();
  await page.locator('#page .offer-table tbody tr').first().waitFor();
  assert.deepEqual(errors,[]);
 }finally{await close();}
 const e=await open({empty:true});
 try{
  await offersTab(e.page);
  await e.page.locator('#page .offer-empty').getByRole('button',{name:'إنشاء أول عرض'}).waitFor();
  await settle(e.page);
  await shot(e.page,'20-desktop-1280-empty');
  await e.page.locator('#page .offer-empty').getByRole('button',{name:'إنشاء أول عرض'}).click();
  await e.page.locator('#offer-form').waitFor();
  assert.deepEqual(e.errors,[]);
 }finally{await e.close();}
});

test('read-only staff: the list and the preview, no create, no actions, no save',async()=>{
 for(const viewport of [{width:1280,height:900},{width:375,height:812}]){
  const {page,errors,close}=await open({readOnly:true,viewport});
  try{
   await offersTab(page);
   assert.equal(await page.locator('#page [data-action="offer-new"]:visible').count(),0);
   assert.equal(await page.locator('#page .offer-act:visible, #page .offer-menu:visible').count(),0);
   assert.match(await page.locator('#page .padded-note').innerText(),/للاطلاع فقط/);
   await settle(page);
   await shot(page,`21-readonly-${viewport.width}-list`);
   await page.locator(viewport.width>760?'#page .offer-table tbody tr':'#page .offer-card').first().locator(viewport.width>760?'.record-link':'.offer-card-link').click();
   await page.locator('#offer-form').waitFor();
   assert.equal(await page.locator('#offer-form .offer-fields').evaluate(f=>f.disabled),true);
   assert.equal(await page.locator('#offer-form [type=submit]').count(),0);
   await page.locator('#offer-form .opr').first().waitFor();
   await settle(page);
   await shot(page,`22-readonly-${viewport.width}-editor`);
   const writes=await page.evaluate(()=>window.calls.filter(c=>/admin_save_offer|admin_offer_action/.test(c[0])).length);
   assert.equal(writes,0);
   assert.deepEqual(errors,[]);
  }finally{await close();}
 }
});

// ---------------- Phones ----------------
for(const viewport of [{width:375,height:812},{width:320,height:568}]){
 test(`phone ${viewport.width}: cards, status sheet, card menu sheet, floating «عرض جديد», full-screen editor with the action in thumb reach`,async()=>{
  const {page,errors,close}=await open({viewport});
  try{
   await offersTab(page);
   assert.equal(await page.locator('#page .offer-table').isVisible(),false);
   assert.equal(await page.locator('#page .offer-card').first().isVisible(),true);
   const fab=page.locator('#page .orders-bar [data-action="offer-new"]');
   const box=await fab.boundingBox();
   assert.ok(box&&box.y+box.height<=viewport.height-64,'the new-offer button floats above the tab bar');
   // Scrolling down shortens it to its icon with opacity and a clip only; padding and width change in one step.
   const tweened=q=>page.evaluate(sel=>{const s=getComputedStyle(document.querySelector(sel)),p=s.transitionProperty.split(', '),d=s.transitionDuration.split(', ');return p.filter((x,i)=>parseFloat(d[i%d.length])>0);},q);
   for(const on of [true,false]){
    await page.evaluate(v=>document.documentElement.classList.toggle('scrolling-down',v),on);
    for(const q of ['#page .orders-bar [data-action="offer-new"]','#page .orders-bar [data-action="offer-new"] span'])
     assert.ok((await tweened(q)).every(p=>['transform','opacity','clip-path'].includes(p)),q+' tweens only transform, opacity and clip-path');
   }
   await settle(page);
   await shot(page,`23-phone-${viewport.width}-list`);
   await shot(page,`24-phone-${viewport.width}-list-full`,{fullPage:true});
   await noOverflow(page,`phone ${viewport.width} list`);
   // Status as a sheet.
   await page.locator('#page [data-popover="offer-status"] > summary').click();
   const statusSheet=page.locator('#page [data-popover="offer-status"] .popover-panel');
   await statusSheet.getByText('حالة العرض').first().waitFor();
   await settle(page);
   await shot(page,`25-phone-${viewport.width}-status-sheet`);
   await statusSheet.getByRole('button',{name:/فعّال/}).click();
   await page.waitForFunction(()=>[...document.querySelectorAll('#page .offer-card')].filter(c=>c.getClientRects().length).length===1);
   assert.equal(await page.locator('#page [data-popover="offer-status"]').evaluate(d=>d.open),false,'the sheet closes on a choice');
   assert.match(await page.locator('#page [data-popover="offer-status"] > summary').innerText(),/فعّال/);
   await page.locator('#page [data-popover="offer-status"] > summary').click();
   await statusSheet.getByRole('button',{name:/كل العروض/}).click();
   // A card's menu as a sheet.
   const card=page.locator('#page .offer-card',{hasText:'أسبوع الشعر'});
   await card.evaluate(e=>e.scrollIntoView({block:'center'}));
   await card.locator('.offer-menu > summary').click();
   await card.locator('.offer-menu .popover-panel').getByText('إيقاف مؤقت').waitFor();
   await settle(page);
   await shot(page,`26-phone-${viewport.width}-card-menu`);
   await card.locator('.offer-menu .popover-panel').getByRole('button',{name:'تم'}).click();
   // The editor: full screen, the save in the footer on the bottom edge.
   await fab.click();
   const sheet=page.locator('#sheet');
   await sheet.locator('#offer-form').waitFor();
   await settle(page);
   const s=await sheet.boundingBox();
   assert.ok(Math.abs(s.width-viewport.width)<=1&&s.x<=1,'full screen');
   const save=await sheet.locator('[type=submit]').boundingBox();
   assert.ok(save.y+save.height<=viewport.height+1&&save.y>viewport.height-140,'the save sits on the bottom edge');
   await shot(page,`27-phone-${viewport.width}-editor`);
   await noOverflow(page,`phone ${viewport.width} editor`);
   const form=sheet.locator('#offer-form');
   await form.locator('[name=title]').fill('عرض الهاتف على المنتجات المختارة للعناية اليومية الطويلة جداً في العنوان');
   await form.locator('.offer-pick',{hasText:'كريم اليدين'}).click();
   await form.locator('.offer-pick',{hasText:'شامبو الأعشاب'}).click();
   await form.getByRole('button',{name:'20%'}).click();
   await sheet.locator('.opr').first().waitFor();
   await page.waitForTimeout(400);
   await form.locator('[data-offer-preview]').scrollIntoViewIfNeeded();
   await page.waitForTimeout(300);
   await shot(page,`28-phone-${viewport.width}-editor-preview`);
   assert.match(await sheet.locator('[data-offer-impact]').innerText(),/منتجان/);
   await noOverflow(page,`phone ${viewport.width} editor with preview`);
   await sheet.locator('[type=submit]').click();
   await page.locator('#toast.visible',{hasText:'مسودة'}).waitFor();
   await page.waitForFunction(()=>!document.querySelector('#sheet').open);
   const saved=page.locator('#page .offer-card[data-saved]');
   assert.equal(await saved.count(),1,'back on the list with the saved card marked');
   await page.waitForTimeout(250);
   await shot(page,`29-phone-${viewport.width}-saved`);
   assert.deepEqual(errors,[]);
  }finally{await close();}
 });
}

test('phone: back from an opened offer returns to the same list position',async()=>{
 const {page,errors,close}=await open({viewport:{width:375,height:640}});
 try{
  await offersTab(page);
  const last=page.locator('#page .offer-card').last();
  await last.scrollIntoViewIfNeeded();
  await last.locator('.offer-card-link').click({trial:true});
  const y=await page.evaluate(()=>scrollY);
  assert.ok(y>0);
  await last.locator('.offer-card-link').click();
  await page.locator('#offer-form').waitFor();
  await page.locator('#sheet .record-back').click();
  await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  await page.waitForTimeout(100);
  assert.ok(Math.abs(await page.evaluate(()=>scrollY)-y)<=2,'the list keeps its position');
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

// ---------------- Tablet, wide desktop, zoom, large type, reduced motion ----------------
for(const viewport of [{width:768,height:1024},{width:1600,height:1000}]){
 test(`${viewport.width}: list and editor`,async()=>{
  const {page,errors,close}=await open({viewport});
  try{
   await offersTab(page);
   await settle(page);
   await shot(page,`30-${viewport.width}-list`);
   await noOverflow(page,`${viewport.width} list`);
   await page.locator('#page [data-action="offer-open"]:visible').first().click();
   await page.locator('#offer-form .opr').first().waitFor();
   await settle(page);
   await shot(page,`31-${viewport.width}-editor`);
   await noOverflow(page,`${viewport.width} editor`);
   if(viewport.width>=1100){
    const f=await page.locator('#offer-form .offer-fields').boundingBox(),p=await page.locator('#offer-form .offer-preview').boundingBox();
    assert.ok(p.x+p.width<=f.x+2,'the preview sits beside the fields (to their left in RTL)');
   }
   assert.deepEqual(errors,[]);
  }finally{await close();}
 });
}

test('200% zoom (1280 at 200% = 640 CSS px) and the large-type setting: nothing scrolls sideways',async()=>{
 for(const [viewport,large,label] of [[{width:640,height:450},false,'zoom200-640'],[{width:375,height:812},true,'large-375'],[{width:1280,height:900},true,'large-1280']]){
  const {page,errors,close}=await open({viewport,large});
  try{
   await offersTab(page);
   await settle(page);
   await shot(page,`32-${label}-list`);
   await noOverflow(page,label+' list');
   await page.locator('#page [data-action="offer-open"]:visible').first().click();
   await page.locator('#offer-form .opr').first().waitFor();
   await settle(page);
   await shot(page,`33-${label}-editor`);
   await noOverflow(page,label+' editor');
   assert.deepEqual(errors,[]);
  }finally{await close();}
 }
});

test('long Arabic titles never overflow their row or card',async()=>{
 for(const viewport of [{width:1280,height:900},{width:320,height:568}]){
  const {page,errors,close}=await open({viewport});
  try{
   await offersTab(page);
   const over=await page.evaluate(()=>[...document.querySelectorAll('#page .offer-card, #page .offer-table td')].filter(e=>e.getClientRects().length&&e.scrollWidth>e.clientWidth+1).map(e=>e.className||e.tagName));
   assert.deepEqual(over,[],'no clipped content: '+over.join(','));
   assert.deepEqual(errors,[]);
  }finally{await close();}
 }
});

test('reduced motion: no list, sheet or preview movement',async()=>{
 const {page,errors,close}=await open({reducedMotion:'reduce',viewport:{width:375,height:812}});
 try{
  await page.locator('#page [data-action="cat-tab"][data-value="offers"]').click();
  await page.locator('#page .offer-card').first().waitFor();
  const names=await page.evaluate(()=>[...document.querySelectorAll('#page .offer-card')].map(c=>getComputedStyle(c).animationName));
  assert.ok(names.every(n=>n==='none'),'cards do not slide in: '+names.join(','));
  await page.locator('#page .orders-bar [data-action="offer-new"]').click();
  await page.locator('#offer-form').waitFor();
  assert.equal(await page.locator('#sheet').evaluate(s=>getComputedStyle(s).animationName),'none');
  await page.locator('#offer-form .offer-pick',{hasText:'كريم اليدين'}).click();
  await page.locator('#offer-form').getByRole('button',{name:'10%'}).click();
  await page.locator('#offer-form .opr').first().waitFor();
  assert.equal(await page.locator('#offer-form .opr').first().evaluate(e=>getComputedStyle(e).animationName),'none');
  assert.equal(await page.locator('#offer-form .offer-chip').first().evaluate(e=>getComputedStyle(e).animationName),'none');
  // The saved mark is colour only, so it stays under reduced motion: the card lights gold and settles, nothing moves.
  await page.locator('#offer-form [name=title]').fill('عرض هادئ');
  await page.locator('#sheet [type=submit]').click();
  await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  assert.equal(await page.locator('#page .offer-card[data-saved]').evaluate(c=>getComputedStyle(c).animationName),'offer-saved-card','the saved card keeps its colour fade');
  assert.deepEqual(errors,[]);
 }finally{await close();}
});
