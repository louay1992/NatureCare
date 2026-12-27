// «تكلفة العروض», the offers cost report in the console's offers tab: drives the real console from dist/ (npm run build)
// against a synthetic Supabase fixture whose admin_offer_report counts fixed order lines the way migration
// 20261207080000 does (net pieces, the four kinds in their order, the costliest offer first, [from, to) on the order's
// date, delivered only). It checks the periods at Damascus midnight, the custom days, every state (first load, a newer
// period over the last numbers, empty, failure, a failed refresh, an older answer arriving late), the editor opened from
// the report, the phone cards and period sheet, reading staff, reduced motion and the entry motion played once.
// Pass a directory to keep screenshots of each state.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const ROOT=path.join(__dirname,'..','dist');
const SHOTS=process.argv[2]?path.resolve(process.argv[2]):null;
const NOW='2026-12-07T09:00:00Z';
const USER='f0000000-0000-4000-8000-123456789012';

const fixture=`
const session={user:{id:'${USER}',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];
const answer=data=>Promise.resolve({data,error:null});
const clone=x=>JSON.parse(JSON.stringify(x));
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const SKIN=uuid(900),HAIR=uuid(901),DAY=864e5,now=()=>Date.now(),iso=t=>new Date(t).toISOString();
const p=(n,name,extra)=>({id:uuid(n),name,category_id:SKIN,category:'العناية بالبشرة',price:10000,price_usd:1,cost:6000,cost_usd:0.6,manual_prices:false,max_order_qty:5,marketer_profit_cap:20,marketer_points:0,supervisor_points:0,
  sales_unit:'قطعة',active:true,app_published:true,archived_at:null,summary:'ملخص',description:'',usage:'',ingredients:'',warnings:'',tags:['ترطيب'],updated_at:'2026-11-29T08:00:00Z',created_at:'2026-09-01T08:00:00Z',
  media:[],collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:12,reserved:2},sold_30d:7,published_at:'2026-09-01T08:00:00Z',fresh:false,popular_rank:null,offer:null,...extra});
const products=[p(1,'ماء الورد الدمشقي',{price:12000,cost:5000}),p(2,'زيت الأرغان',{price:25000,cost:21000}),p(4,'كريم اليدين',{price:15000,cost:9000}),p(5,'شامبو الأعشاب',{price:18000,cost:9000,category_id:HAIR,category:'العناية بالشعر'})];
const M=(n,title,extra)=>({id:uuid(n),title,description:'',kind:'discount',scope:'products',product_ids:[uuid(1)],category_id:null,collection_id:null,discount_type:'percent',discount_value:10,
  starts_at:iso(now()-30*DAY),ends_at:null,active:true,max_per_order:null,total_limit:null,position:0,created_at:iso(now()-40*DAY+n*1000),updated_at:iso(now()-DAY),
  usage:{orders:0,units:0,discount_total:0},used:true,...extra});
window.offers=[
 M(1,'خصم الشتاء على ماء الورد',{discount_value:20}),
 M(4,'تصفية الصيف',{scope:'all',product_ids:[],discount_value:30,starts_at:iso(now()-100*DAY),ends_at:iso(now()-10*DAY)}),
 M(11,'1+1 ماء الورد',{kind:'bundle',discount_type:null,discount_value:null,buy_qty:1,get_qty:1}),
 M(12,'هدية مع زيت الأرغان: ماء الورد',{kind:'gift',product_ids:[uuid(2)],discount_type:null,discount_value:null,buy_qty:1,get_qty:1,gift_product_id:uuid(1)}),
 M(13,'هدية السلة الكبرى لكل طلب يتجاوز ثلاثمئة ألف ليرة مع توصيل مجاني إلى كل المحافظات السورية من دمشق حتى الحسكة',{kind:'basket',scope:'all',product_ids:[],discount_type:null,discount_value:null,min_total:300000,get_qty:1,gift_product_id:uuid(4)}),
 M(20,'مسودة لم تُستخدم',{active:false,used:false})];
const statusOf=o=>o.ends_at&&Date.parse(o.ends_at)<=now()?'ended':!o.active?'draft':Date.parse(o.starts_at)>now()?'scheduled':'active';
const json=o=>({...o,status:statusOf(o),products:products.filter(x=>(o.product_ids||[]).includes(x.id)).map(x=>({id:x.id,name:x.name,price:x.price}))});
// Order lines carrying an offer stamp (the report's only source), net pieces, the order's date and status.
const L=(order,at,status,offer,role,n,unit,reg=0,adm=0,cost=0)=>({order,at,status,offer:uuid(offer),role,n,unit,reg,adm,cost});
window.reportLines=[
 L('o101','2026-12-02T10:00:00Z','delivered',1,'discount',2,10800,12000,9600),
 L('o102','2026-12-05T10:00:00Z','assigned',1,'discount',1,10800,12000,9600),
 L('o103','2026-12-06T10:00:00Z','delivered',11,'paid',2,13000),
 L('o103','2026-12-06T10:00:00Z','delivered',11,'free',2,0,12000,0,5000),
 L('o104','2026-12-07T06:00:00Z','assigned',12,'trigger',2,26000),
 L('o104','2026-12-07T06:00:00Z','assigned',12,'free',1,0,12000,0,5000),
 // 00:30 on 1 December in Damascus (still 30 November in UTC): this month in Damascus.
 L('o105','2026-11-30T21:30:00Z','delivered',13,'counted',3,20000),
 L('o105','2026-11-30T21:30:00Z','delivered',13,'free',1,0,15000,0,9000),
 L('o106','2026-11-15T10:00:00Z','delivered',4,'discount',4,7000,10000,7000),
 // 23:00 on 30 November in Damascus: last month.
 L('o107','2026-11-30T20:00:00Z','delivered',11,'paid',1,13000),
 L('o107','2026-11-30T20:00:00Z','delivered',11,'free',1,0,12000,0,5000),
 L('o108','2026-09-10T10:00:00Z','delivered',4,'discount',10,7000,10000,7000)];
const KIND_ORDER=['discount','bundle','gift','basket'];
function offerReport(p){
 const from=p.from?Date.parse(p.from):-Infinity,to=p.to?Date.parse(p.to):Infinity;
 if((p.from&&isNaN(from))||(p.to&&isNaN(to)))throw 'تاريخ غير صالح في فترة التقرير';
 if(from>=to)throw 'بداية الفترة بعد نهايتها';
 const m=window.reportLines.filter(l=>{const t=Date.parse(l.at);return t>=from&&t<to&&(!p.delivered_only||l.status==='delivered');}).map(l=>{const o=window.offers.find(x=>x.id===l.offer)||{kind:'discount',title:l.title||'',gone:true};const free=l.role==='free';
  return {id:l.offer,order:l.order,kind:o.kind,title:o.title,status:o.gone?'ended':statusOf(o),sold:free?0:l.n,sales:free?0:l.unit*l.n,discount:l.role==='discount'?(l.reg-l.adm)*l.n:0,free_units:free?l.n:0,free_value:free?l.reg*l.n:0,free_cost:free?l.cost*l.n:0};});
 const sum=(rows,k)=>rows.reduce((a,x)=>a+x[k],0),orders=rows=>new Set(rows.map(x=>x.order)).size;
 const agg=rows=>({orders:orders(rows),sold_units:sum(rows,'sold'),sales:sum(rows,'sales'),discount:sum(rows,'discount'),free_units:sum(rows,'free_units'),free_value:sum(rows,'free_value'),free_cost:sum(rows,'free_cost')});
 const kinds=KIND_ORDER.filter(k=>m.some(x=>x.kind===k)).map(k=>{const rows=m.filter(x=>x.kind===k);return {kind:k,offers:new Set(rows.map(x=>x.id)).size,...agg(rows)};});
 const offers=[...new Set(m.map(x=>x.id))].map(id=>{const rows=m.filter(x=>x.id===id);return {id,kind:rows[0].kind,title:rows[0].title,status:rows[0].status,...agg(rows)};}).sort((a,b)=>(b.discount+b.free_value)-(a.discount+a.free_value)||a.title.localeCompare(b.title));
 return {from:p.from||null,to:p.to||null,delivered_only:!!p.delivered_only,totals:agg(m),kinds,offers};
}
window.reportWaits=[];
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const error=table==='marketer_programme_settings'?{message:'no programme'}:null;const q={then:(ok,err)=>Promise.resolve({data:[],error}).then(ok,err)};for(const k of ['select','order','limit','range','eq','in','gte','lte','is','not'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:path=>({data:{publicUrl:'https://assets.example/'+path}})})},
 rpc:(name,args)=>{
  window.calls.push([name,clone(args??null)]);
  if(name==='my_access')return answer(window.__readOnly?{role:'staff',perms:['console:catalogue:read','console:orders:read']}:{role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[{id:SKIN,name:'العناية بالبشرة',active:true,position:0},{id:HAIR,name:'العناية بالشعر',active:true,position:1}],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='admin_products')return answer(clone(products));
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_catalogue')return answer({rankings:{new_days:30,popular_days:30,popular_count:12},collections:[],tags:[],products:clone(products)});
  if(name==='working_orders')return answer([]);
  if(name==='admin_offers')return (window.holdOffers||Promise.resolve()).then(()=>({data:{offers:window.offers.map(json)},error:null}));
  if(name==='admin_offer_preview')return answer({status:'active',products:[]});
  if(name==='admin_offer_report'){
   const wait=window.queueReport?new Promise(r=>window.reportWaits.push(r)):(window.holdReport||Promise.resolve());
   return wait.then(()=>{if(window.failReport)return {data:null,error:{message:window.failReport}};try{return {data:offerReport(args.p||{}),error:null};}catch(m){return {data:null,error:{message:String(m)}};}});
  }
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;

let browser,server,origin;const failures=[],passed=[];
async function open({viewport={width:1280,height:900},readOnly=false,reducedMotion='no-preference',large=false,accent=null,density=null,setup,scale=1}={}){
 const context=await browser.newContext({serviceWorkers:'block',viewport,deviceScaleFactor:scale,timezoneId:'Asia/Damascus',locale:'ar-SY',reducedMotion,hasTouch:viewport.width<=760});
 await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
 await context.addInitScript(({readOnly,accent,density,large,key})=>{if(readOnly)window.__readOnly=true;if(accent||density||large)localStorage.setItem(key,JSON.stringify({accent:accent||'forest',density:density||'comfortable',text:large?'large':'normal'}));},{readOnly,accent,density,large,key:'naturecare-console-appearance:'+USER});
 if(setup)await context.addInitScript(setup);
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource|net::ERR/.test(m.text()))errors.push(m.text());});
 await page.clock.setFixedTime(new Date(NOW));
 await page.goto(origin+'/console#catalogue');
 return {page,context,errors,close:()=>context.close()};
}
const shot=(page,name,opts={})=>SHOTS?page.screenshot({path:path.join(SHOTS,name+'.png'),...opts}):Promise.resolve();
const settle=page=>page.waitForTimeout(700);
async function offersTab(page){await page.locator('#page [data-action="cat-tab"][data-value="offers"]').click();await page.locator('#page .offer-list, #page .offer-empty, #page .offer-problem').first().waitFor();}
async function reportView(page){await page.locator('#page .offer-view-opt',{hasText:'التكلفة'}).click();}
const reportCalls=page=>page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_offer_report').map(c=>c[1].p));
const text=(page,sel)=>page.locator(sel).first().innerText();
const noOverflow=async(page,label)=>{const w=await page.evaluate(()=>({doc:document.documentElement.scrollWidth,view:innerWidth}));assert.ok(w.doc<=w.view+1,`${label}: page scrolls sideways (${w.doc} > ${w.view})`);};
const kpi=async(page,key)=>(await text(page,`#page [data-kpi="${key}"]`)).replace(/\s+/g,' ').trim();
async function scenario(name,fn){try{await fn();passed.push(name);console.log('ok',name);}catch(e){failures.push([name,e]);console.log('FAIL',name,'\n ',e.message);}}

(async()=>{
 if(SHOTS)await fs.mkdir(SHOTS,{recursive:true});
 server=http.createServer(async(req,res)=>{const pathname=new URL(req.url,'http://localhost').pathname;const file=path.join(ROOT,pathname==='/console'?'/console.html':pathname);
  try{const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.json')?'application/json':file.endsWith('.ttf')?'font/ttf':'text/html; charset=utf-8');res.end(bytes);}catch{res.statusCode=404;res.end('not found');}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});

 await scenario('desktop 1280: skeleton, then the numbers for this month (Damascus month start)',async()=>{
  const {page,errors,close}=await open({setup:()=>{window.holdReport=new Promise(r=>{window.releaseReport=r;});}});
  try{
   await offersTab(page);await reportView(page);
   assert.equal(await page.locator('#page .offer-view[data-swap="fwd"]').count(),1,'the report arrives with the forward swap');
   await page.locator('#page .ofr-skeleton[aria-busy="true"]').waitFor();
   await page.waitForTimeout(250);await shot(page,'01-desktop-1280-loading');
   assert.deepEqual(await reportCalls(page),[{from:'2026-11-30T21:00:00.000Z',delivered_only:false}],'this month = from 1 December 00:00 in Damascus');
   await page.evaluate(()=>window.releaseReport());
   await page.locator('#page .ofr-kpis').waitFor();
   assert.match(await kpi(page,'bore'),/ما تحمّلته الإدارة 58,200 ل\.س الخصم 7,200 ل\.س · القطع المجانية 51,000 ل\.س/);
   assert.match(await kpi(page,'free-cost'),/تكلفة القطع المجانية 24,000 ل\.س 4 قطع/);
   assert.match(await kpi(page,'sales'),/مبيعات العروض 170,400 ل\.س 10 قطع في 5 طلبات/);
   assert.match(await kpi(page,'share'),/النسبة من المبيعات 34\.2%/);
   const kinds=await page.locator('#page .ofr-kind').evaluateAll(els=>els.map(e=>e.dataset.kind+' '+e.querySelector('.ofr-kind-amount').innerText.replace(/\s+/g,' ').trim()));
   assert.deepEqual(kinds.map(k=>k.split(' ')[0]),['discount','bundle','gift','basket'],'kinds in fixed order');
   for(const [i,amount,share] of [[0,'7,200','12.4%'],[1,'24,000','41.2%'],[2,'12,000','20.6%'],[3,'15,000','25.8%']]){assert.ok(kinds[i].includes(amount)&&kinds[i].includes(share),kinds[i]);}
   const ids=await page.locator('#page .ofr-table tbody tr').evaluateAll(els=>els.map(e=>e.dataset.reportOffer.slice(-2)));
   assert.deepEqual(ids,['11','13','12','01'],'the costliest offer first');
   const heads=await page.locator('#page .ofr-table thead th').allInnerTexts();
   assert.deepEqual(heads,['العرض','الطلبات','القطع المباعة','المجانية','الخصم','قيمة المجاني','تكلفة المجاني','المبيعات']);
   const foot=(await page.locator('#page .ofr-table tfoot td').allInnerTexts()).map(s=>s.trim());
   assert.deepEqual(foot,['المجموع','5','10','4','7,200','51,000','24,000','170,400']);
   const first=(await page.locator('#page .ofr-table tbody tr').first().locator('td').allInnerTexts()).slice(1).map(s=>s.trim());
   assert.deepEqual(first,['1','2','2','0','24,000','10,000','26,000'],'the 1+1 row');
   assert.match(await text(page,'#page .ofr-table tbody tr:first-child .ofr-tags'),/1\+1[\s\S]*فعّال/);
   assert.match(await text(page,'#page .ofr-range'),/هذا الشهر · من 1 كانون الأول 2026 حتى الآن/);
   assert.match(await text(page,'#page .ofr-note'),/صافية بعد المرتجع/);
   assert.equal(await page.locator('#page .ofr-cards').isVisible(),false,'cards are for narrower screens');
   assert.equal(await page.locator('#page .ofr-bar.rank-bar').isVisible(),true,'the period row shows on desktop');
   assert.equal(await page.locator('#page .ofr-period-pop').isVisible(),false);
   await settle(page);await shot(page,'02-desktop-1280-data',{fullPage:true});
   await noOverflow(page,'1280');
   assert.deepEqual(errors,[]);
  }finally{await close();}
 });

 await scenario('desktop: another period dims the last numbers, keeps focus, then shows last month',async()=>{
  const {page,errors,close}=await open();
  try{
   await offersTab(page);await reportView(page);await page.locator('#page .ofr-kpis').waitFor();
   await page.evaluate(()=>{window.holdReport=new Promise(r=>{window.releaseReport=r;});});
   await page.locator('#page .ofr-bar .ofr-period',{hasText:'الشهر الماضي'}).click();
   await page.locator('#page .ofr-body.is-stale[aria-busy="true"]').waitFor();
   assert.match(await kpi(page,'bore'),/58,200/,'the last numbers stay while the next period loads');
   assert.match(await text(page,'#page .ofr-busy'),/جارٍ تحميل الشهر الماضي/);
   assert.equal(await page.evaluate(()=>document.activeElement?.name+':'+document.activeElement?.value),'ofr-period-bar:last','focus stays on the chosen period');
   await shot(page,'03-desktop-1280-stale');
   await page.evaluate(()=>window.releaseReport());
   await page.waitForFunction(()=>!document.querySelector('#page .ofr-body.is-stale'));
   assert.deepEqual((await reportCalls(page)).at(-1),{from:'2026-10-31T21:00:00.000Z',to:'2026-11-30T21:00:00.000Z',delivered_only:false});
   assert.match(await kpi(page,'bore'),/24,000 ل\.س الخصم 12,000 ل\.س · القطع المجانية 12,000 ل\.س/);
   assert.match(await kpi(page,'share'),/58\.5%/);
   assert.match(await text(page,'#page .ofr-range'),/الشهر الماضي · تشرين الثاني 2026/);
   assert.equal(await page.locator('#page .ofr-kind.idle').count(),2,'gift and basket unused last month stay as quiet rows');
   // Arrow keys move along the period group.
   await page.keyboard.press('ArrowLeft');
   await page.waitForFunction(()=>document.activeElement?.value==='all');
   await page.waitForFunction(()=>!document.querySelector('#page .ofr-body.is-stale'));
   assert.deepEqual((await reportCalls(page)).at(-1),{delivered_only:false},'all period: no bounds');
   assert.match(await kpi(page,'bore'),/112,200/);
   assert.deepEqual(errors,[]);
  }finally{await close();}
 });

 await scenario('desktop: delivered only',async()=>{
  const {page,errors,close}=await open();
  try{
   await offersTab(page);await reportView(page);await page.locator('#page .ofr-kpis').waitFor();
   await page.locator('#page .ofr-bar .ofr-switch').click();
   await page.waitForFunction(()=>document.querySelector('#page .ofr-chip')?.textContent==='المسلَّمة فقط');
   assert.deepEqual((await reportCalls(page)).at(-1),{from:'2026-11-30T21:00:00.000Z',delivered_only:true});
   assert.match(await kpi(page,'bore'),/43,800 ل\.س الخصم 4,800 ل\.س · القطع المجانية 39,000 ل\.س/);
   assert.match(await kpi(page,'sales'),/107,600 ل\.س 7 قطع في 3 طلبات/);
   assert.match(await kpi(page,'share'),/40\.7%/);
   assert.equal(await page.evaluate(()=>document.activeElement?.name),'ofr-delivered-bar');
   await settle(page);await shot(page,'04-desktop-1280-delivered-only');
   assert.deepEqual(errors,[]);
  }finally{await close();}
 });

 await scenario('desktop: custom period, inclusive end, a reversed range asks without reading',async()=>{
  const {page,errors,close}=await open();
  try{
   await offersTab(page);await reportView(page);await page.locator('#page .ofr-kpis').waitFor();
   await page.locator('#page .ofr-bar .ofr-period',{hasText:'فترة مخصصة'}).click();
   await page.locator('#page [name="ofr-from-bar"]').waitFor();
   assert.equal(await page.locator('#page [name="ofr-from-bar"]').inputValue(),'2026-12-01');
   assert.equal(await page.locator('#page [name="ofr-to-bar"]').inputValue(),'2026-12-07');
   await page.waitForFunction(()=>!document.querySelector('#page .ofr-body.is-stale'));
   assert.deepEqual((await reportCalls(page)).at(-1),{from:'2026-11-30T21:00:00.000Z',to:'2026-12-07T21:00:00.000Z',delivered_only:false});
   const before=(await reportCalls(page)).length;
   await page.locator('#page [name="ofr-from-bar"]').fill('2026-12-05');
   await page.locator('#page [name="ofr-to-bar"]').fill('2026-12-03');
   await page.waitForFunction(()=>document.querySelector('#page [data-ofr-problem]')?.textContent==='بداية الفترة بعد نهايتها');
   await page.waitForTimeout(500);
   assert.equal(await page.locator('#page [name="ofr-to-bar"]').getAttribute('aria-invalid'),'true');
   await shot(page,'05-desktop-1280-custom-problem');
   await page.locator('#page [name="ofr-to-bar"]').fill('2026-12-06');
   await page.waitForFunction(()=>!document.querySelector('#page [data-ofr-problem]')?.textContent);
   await page.waitForFunction(()=>!document.querySelector('#page .ofr-body.is-stale'));
   const calls=await reportCalls(page);
   assert.deepEqual(calls.at(-1),{from:'2026-12-04T21:00:00.000Z',to:'2026-12-06T21:00:00.000Z',delivered_only:false},'5 to 6 December inclusive');
   assert.ok(calls.slice(before).every(c=>!(c.from==='2026-12-04T21:00:00.000Z'&&c.to==='2026-12-02T21:00:00.000Z')),'the reversed range was never sent');
   assert.match(await kpi(page,'bore'),/26,400/);
   assert.match(await text(page,'#page .ofr-range'),/5 – 6 كانون الأول 2026/);
   assert.equal(await page.evaluate(()=>document.activeElement?.name),'ofr-to-bar','typing a day keeps the focus');
   await settle(page);await shot(page,'06-desktop-1280-custom');
   assert.deepEqual(errors,[]);
  }finally{await close();}
 });

 await scenario('empty period, then «عرض كل الفترة»',async()=>{
  const {page,errors,close}=await open();
  try{
   await offersTab(page);await reportView(page);await page.locator('#page .ofr-kpis').waitFor();
   await page.locator('#page .ofr-bar .ofr-period',{hasText:'فترة مخصصة'}).click();
   await page.locator('#page [name="ofr-from-bar"]').fill('2026-10-01');
   await page.locator('#page [name="ofr-to-bar"]').fill('2026-10-31');
   await page.locator('#page .ofr-empty').waitFor();
   assert.match(await text(page,'#page .ofr-empty'),/لا عروض استُخدمت في هذه الفترة[\s\S]*اختيار فترة أخرى/);
   await settle(page);await shot(page,'07-desktop-1280-empty');
   await page.locator('#page [data-action="offer-report-period"][data-value="all"]').click();
   await page.locator('#page .ofr-kpis').waitFor();
   assert.match(await kpi(page,'bore'),/112,200/);
   assert.equal(await page.evaluate(()=>document.activeElement?.name+':'+document.activeElement?.value),'ofr-period-bar:all');
   assert.deepEqual(errors,[]);
  }finally{await close();}
 });

 await scenario('first load fails: server message as is, then retry',async()=>{
  const {page,errors,close}=await open({setup:()=>{window.failReport='غير مسموح: تقرير العروض للإدارة';}});
  try{
   await offersTab(page);await reportView(page);
   await page.locator('#page .ofr-problem').waitFor();
   assert.match(await text(page,'#page .ofr-problem'),/تعذّر تحميل تقرير التكلفة[\s\S]*غير مسموح: تقرير العروض للإدارة/);
   await shot(page,'08-desktop-1280-error');
   await page.evaluate(()=>{window.failReport='';});
   await page.locator('#page .ofr-problem [data-action="offer-report-reload"]').click();
   await page.locator('#page .ofr-kpis').waitFor();
   assert.deepEqual(errors,[]);
  }finally{await close();}
 });

 await scenario('a network failure reads as one Arabic sentence',async()=>{
  const {page,close}=await open({setup:()=>{window.failReport='TypeError: Failed to fetch';}});
  try{
   await offersTab(page);
   assert.deepEqual(await page.locator('#page [name="offer-view"]').evaluateAll(els=>els.map(e=>e.value)),['list','report','customer'],'the list, the cost and the customer thresholds views');
   await reportView(page);
   await page.locator('#page .ofr-problem').waitFor();
   const t=await text(page,'#page .ofr-problem');
   assert.match(t,/تعذّر الاتصال بالخادم/);assert.doesNotMatch(t,/Failed to fetch/);
  }finally{await close();}
 });

 await scenario('a failed read over numbers keeps them and names the period on screen',async()=>{
  const {page,errors,close}=await open();
  try{
   await offersTab(page);assert.deepEqual(await page.locator('#page [name="offer-view"]').evaluateAll(els=>els.map(e=>e.value)),['list','report','customer'],'the list, the cost and the customer thresholds views');await reportView(page);await page.locator('#page .ofr-kpis').waitFor();
   await page.evaluate(()=>{window.failReport='تعذّر الاتصال بقاعدة البيانات';});
   await page.locator('#page .ofr-bar .ofr-period',{hasText:'الشهر الماضي'}).click();
   await page.locator('#page .ofr-alert').waitFor();
   assert.match(await text(page,'#page .ofr-alert'),/تعذّر تحميل «الشهر الماضي»[\s\S]*تعذّر الاتصال بقاعدة البيانات[\s\S]*المعروض: هذا الشهر/);
   assert.match(await kpi(page,'bore'),/58,200/);
   assert.equal(await page.locator('#page .ofr-body.is-stale').count(),0,'not dimmed once the read ended');
   await settle(page);await shot(page,'09-desktop-1280-refresh-failed');
   await page.evaluate(()=>{window.failReport='';});
   await page.locator('#page .ofr-alert [data-action="offer-report-reload"]').click();
   await page.waitForFunction(()=>!document.querySelector('#page .ofr-alert')&&/24,000/.test(document.querySelector('#page [data-kpi="bore"]')?.textContent||''));
   assert.deepEqual(errors,[]);
  }finally{await close();}
 });

 await scenario('an older answer never replaces a newer one',async()=>{
  const {page,errors,close}=await open({setup:()=>{window.queueReport=true;}});
  try{
   await offersTab(page);assert.deepEqual(await page.locator('#page [name="offer-view"]').evaluateAll(els=>els.map(e=>e.value)),['list','report','customer'],'the list, the cost and the customer thresholds views');await reportView(page);
   await page.waitForFunction(()=>window.reportWaits.length===1);
   await page.locator('#page .ofr-bar .ofr-period',{hasText:'الشهر الماضي'}).click();
   await page.waitForFunction(()=>window.reportWaits.length===2);
   await page.evaluate(()=>window.reportWaits[1]());
   await page.locator('#page .ofr-kpis').waitFor();
   await page.evaluate(()=>window.reportWaits[0]());
   await page.waitForTimeout(300);
   assert.match(await kpi(page,'bore'),/24,000/,'last month stays');
   assert.match(await text(page,'#page .ofr-range'),/الشهر الماضي/);
   assert.deepEqual(errors,[]);
  }finally{await close();}
 });

 await scenario('the title and the row open the editor; closing returns focus to the title',async()=>{
  const {page,errors,close}=await open();
  try{
   await offersTab(page);assert.deepEqual(await page.locator('#page [name="offer-view"]').evaluateAll(els=>els.map(e=>e.value)),['list','report','customer'],'the list, the cost and the customer thresholds views');await reportView(page);await page.locator('#page .ofr-kpis').waitFor();
   const link=page.locator('#page .ofr-table [data-action="offer-open"]').nth(1);
   const id=await link.getAttribute('data-value');
   await link.focus();await page.keyboard.press('Enter');
   await page.locator('#offer-form').waitFor();
   await settle(page);await shot(page,'10-desktop-1280-editor-from-report');
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#sheet').open);
   assert.equal(await page.evaluate(()=>document.activeElement?.dataset?.value),id,'focus is back on the title');
   assert.equal(await page.evaluate(()=>document.activeElement?.closest('.ofr-table')!=null),true);
   await page.locator('#page .ofr-table tbody tr').first().locator('td.num').nth(2).click();
   await page.locator('#offer-form').waitFor();
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#sheet').open);
   assert.equal(await page.evaluate(()=>document.activeElement?.dataset?.value?.slice(-2)),'11');
   assert.deepEqual(errors,[]);
  }finally{await close();}
 });

 await scenario('an offer opened before the list arrives waits for it',async()=>{
  const {page,errors,close}=await open({setup:()=>{window.holdOffers=new Promise(r=>{window.releaseOffers=r;});}});
  try{
   await page.locator('#page [data-action="cat-tab"][data-value="offers"]').click();
   await page.locator('#page .offer-skeleton').waitFor();
   assert.deepEqual(await page.locator('#page [name="offer-view"]').evaluateAll(els=>els.map(e=>e.value)),['list','report','customer'],'the list, the cost and the customer thresholds views');
   await reportView(page);await page.locator('#page .ofr-kpis').waitFor();
   assert.match(await text(page,'#page .ofr-table tbody tr:nth-child(4) .ofr-tags'),/خصم/,'the kind stands in for the figure until the list arrives');
   await page.locator('#page .ofr-table [data-action="offer-open"]').first().click();
   await page.waitForTimeout(200);
   assert.equal(await page.locator('#offer-form').count(),0);
   await page.evaluate(()=>window.releaseOffers());
   await page.locator('#offer-form').waitFor();
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#sheet').open);
   assert.match(await text(page,'#page .ofr-table tbody tr:nth-child(4) .ofr-tags'),/-20%/,'the figure once the list is known');
   assert.equal(await page.evaluate(()=>document.activeElement?.dataset?.value?.slice(-2)),'11');
   assert.deepEqual(errors,[]);
  }finally{await close();}
 });

 await scenario('an offer deleted after use keeps its numbers and says why it cannot open',async()=>{
  const {page,errors,close}=await open();
  try{
   await page.evaluate(()=>{window.reportLines.push({order:'o109',at:'2026-12-03T10:00:00Z',status:'delivered',offer:'00000000-0000-4000-8000-000000000030',role:'discount',n:1,unit:9000,reg:10000,adm:8000,cost:0,title:'عرض محذوف'});});
   await offersTab(page);assert.deepEqual(await page.locator('#page [name="offer-view"]').evaluateAll(els=>els.map(e=>e.value)),['list','report','customer'],'the list, the cost and the customer thresholds views');await reportView(page);await page.locator('#page .ofr-kpis').waitFor();
   const row=page.locator('#page .ofr-table tbody tr',{hasText:'عرض محذوف'});
   await row.locator('[data-action="offer-open"]').click();
   await page.waitForFunction(()=>/حُذف بعد استخدامه/.test(document.body.innerText));
   assert.equal(await page.locator('#offer-form').count(),0);
   await shot(page,'22-desktop-1280-deleted-offer');
   assert.deepEqual(errors,[]);
  }finally{await close();}
 });

 await scenario('keyboard: the view switch is a radio group; back to the list unchanged',async()=>{
  const {page,errors,close}=await open();
  try{
   await offersTab(page);
   assert.deepEqual(await page.locator('#page [name="offer-view"]').evaluateAll(els=>els.map(e=>e.value)),['list','report','customer'],'the list, the cost and the customer thresholds views');
   await page.locator('#page [name="offer-view"][value="list"]').focus();
   await page.keyboard.press('ArrowLeft');
   await page.locator('#page .ofr-kpis').waitFor();
   assert.equal(await page.evaluate(()=>document.activeElement?.name+':'+document.activeElement?.value),'offer-view:report');
   await page.keyboard.press('ArrowRight');
   await page.locator('#page .offer-table tbody tr').first().waitFor();
   assert.equal(await page.locator('#page .offer-view[data-swap="back"]').count(),1);
   assert.equal(await page.evaluate(()=>document.activeElement?.name+':'+document.activeElement?.value),'offer-view:list');
   assert.equal(await page.locator('#page .offer-table tbody tr').count(),6,'the list is as it was');
   assert.equal(await page.locator('#page .offer-bar').isVisible(),true);
   await settle(page);await shot(page,'11-desktop-1280-list-unchanged');
   // Returning to the report keeps its numbers and reads nothing new.
   const n=(await reportCalls(page)).length;
   await page.keyboard.press('ArrowLeft');await page.locator('#page .ofr-kpis').waitFor();
   assert.equal((await reportCalls(page)).length,n);
   assert.deepEqual(errors,[]);
  }finally{await close();}
 });

 for(const [w,h] of [[375,812],[320,640]])await scenario(`phone ${w}: cards, the period sheet, Escape`,async()=>{
  const {page,errors,close}=await open({viewport:{width:w,height:h}});
  try{
   await offersTab(page);assert.deepEqual(await page.locator('#page [name="offer-view"]').evaluateAll(els=>els.map(e=>e.value)),['list','report','customer'],'the list, the cost and the customer thresholds views');await reportView(page);await page.locator('#page .ofr-kpis').waitFor();
   assert.equal(await page.locator('#page .ofr-bar.rank-bar').isVisible(),false);
   assert.equal(await page.locator('#page .ofr-table-wrap').isVisible(),false);
   assert.equal(await page.locator('#page .ofr-card').count(),4);
   await settle(page);await noOverflow(page,`${w}`);
   await shot(page,`12-phone-${w}-data`,{fullPage:true});
   await page.locator('#page [data-popover="ofr-period"] summary').click();
   await page.locator('#page .ofr-period-panel .ofr-period',{hasText:'آخر 30 يومًا'}).waitFor();
   await page.waitForTimeout(350);await shot(page,`13-phone-${w}-period-sheet`);
   await page.locator('#page .ofr-period-panel .ofr-period',{hasText:'آخر 30 يومًا'}).click();
   await page.waitForFunction(()=>!document.querySelector('#page .ofr-body.is-stale'));
   assert.deepEqual((await reportCalls(page)).at(-1),{from:'2026-11-07T21:00:00.000Z',delivered_only:false},'the last 30 days: from 8 November in Damascus');
   assert.equal(await page.locator('#page [data-popover="ofr-period"]').evaluate(d=>d.open),true,'the sheet stays open while choosing');
   assert.equal(await page.evaluate(()=>document.activeElement?.name+':'+document.activeElement?.value),'ofr-period-sheet:30d');
   await page.locator('#page .ofr-period-panel .ofr-period',{hasText:'فترة مخصصة'}).click();
   await page.locator('#page [name="ofr-from-sheet"]').waitFor();
   await page.waitForTimeout(350);await shot(page,`14-phone-${w}-custom-sheet`);
   await noOverflow(page,`${w} sheet`);
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#page [data-popover="ofr-period"]').open);
   assert.equal(await page.evaluate(()=>document.activeElement?.closest('[data-popover="ofr-period"]')!=null),true,'Escape returns to the period button');
   assert.match(await text(page,'#page [data-ofr-label]'),/كانون الأول/);
   const card=page.locator('#page .ofr-card').first();
   // The title's link covers the whole card, so tapping its lower line opens the offer too.
   const split=card.locator('.ofr-card-split');await split.evaluate(e=>e.scrollIntoView({block:'center'}));
   const box=await split.boundingBox();
   assert.equal(await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.closest('.offer-card-link')!=null,[box.x+box.width/2,box.y+box.height/2]),true,'the card is one tap target');
   await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
   await page.locator('#offer-form').waitFor();
   await page.waitForTimeout(400);
   await page.locator('#sheet .record-back').click();
   await page.waitForFunction(()=>!document.querySelector('#sheet').open);
   await page.waitForTimeout(250);
   assert.equal(await page.evaluate(()=>document.activeElement?.closest('.ofr-card')!=null),true,'focus back on the card');
   await settle(page);await shot(page,`15-phone-${w}-custom`,{fullPage:true});
   await noOverflow(page,`${w} after`);
   assert.deepEqual(errors,[]);
  }finally{await close();}
 });

 await scenario('200% zoom (1280 at 2x) and large text',async()=>{
  for(const [label,opts] of [['zoom200',{viewport:{width:640,height:450},scale:2}],['large-375',{viewport:{width:375,height:812},large:true}],['large-1280',{large:true}]]){
   const {page,errors,close}=await open(opts);
   try{
    await offersTab(page);assert.deepEqual(await page.locator('#page [name="offer-view"]').evaluateAll(els=>els.map(e=>e.value)),['list','report','customer'],'the list, the cost and the customer thresholds views');await reportView(page);await page.locator('#page .ofr-kpis').waitFor();
    if(opts.large)assert.equal(await page.evaluate(()=>document.documentElement.dataset.type),'large');
    await settle(page);await noOverflow(page,label);
    await shot(page,`16-${label}`,{fullPage:true});
    assert.deepEqual(errors,[]);
   }finally{await close();}
  }
 });

 await scenario('desktop 1600',async()=>{
  const {page,errors,close}=await open({viewport:{width:1600,height:1000}});
  try{await offersTab(page);assert.deepEqual(await page.locator('#page [name="offer-view"]').evaluateAll(els=>els.map(e=>e.value)),['list','report','customer'],'the list, the cost and the customer thresholds views');await reportView(page);await page.locator('#page .ofr-kpis').waitFor();await settle(page);await noOverflow(page,'1600');
   const tableFits=await page.evaluate(()=>{const w=document.querySelector('#page .ofr-table-wrap');return w.scrollWidth<=w.clientWidth+1;});
   assert.ok(tableFits,'the table fits at 1600');
   await shot(page,'17-desktop-1600',{fullPage:true});assert.deepEqual(errors,[]);}finally{await close();}
 });

 await scenario('reduced motion: a fade for the view, no movement for numbers and bars',async()=>{
  const {page,errors,close}=await open({reducedMotion:'reduce'});
  try{
   await offersTab(page);assert.deepEqual(await page.locator('#page [name="offer-view"]').evaluateAll(els=>els.map(e=>e.value)),['list','report','customer'],'the list, the cost and the customer thresholds views');await reportView(page);await page.locator('#page .ofr-kpis').waitFor();
   const a=await page.evaluate(()=>({view:getComputedStyle(document.querySelector('#page .offer-view')).animationName,value:getComputedStyle(document.querySelector('#page .ofr-kpi-value')).animationName,bar:getComputedStyle(document.querySelector('#page .ofr-share>i')).animationName}));
   assert.equal(a.value,'none');assert.equal(a.bar,'none');assert.ok(['ofr-fade','none'].includes(a.view),a.view);
   // The swap is opacity only under reduced motion, so its fade gets through the global rule.
   await page.locator('#page [name="offer-view"][value="list"]').check();
   assert.equal(await page.locator('#page .offer-view[data-swap="back"]').evaluate(e=>getComputedStyle(e).animationName),'ofr-fade','the list comes back with a fade, not a cut');
   await shot(page,'18-desktop-1280-reduced-motion');
   assert.deepEqual(errors,[]);
  }finally{await close();}
 });

 await scenario('motion on: values rise and bars grow once, not on a later repaint',async()=>{
  const {page,errors,close}=await open();
  try{
   await offersTab(page);assert.deepEqual(await page.locator('#page [name="offer-view"]').evaluateAll(els=>els.map(e=>e.value)),['list','report','customer'],'the list, the cost and the customer thresholds views');await reportView(page);await page.locator('#page .ofr-kpis').waitFor();
   const a=await page.evaluate(()=>({entering:!!document.querySelector('#page .ofr-body.entering'),value:getComputedStyle(document.querySelector('#page .ofr-kpi-value')).animationName,bar:getComputedStyle(document.querySelector('#page .ofr-share>i')).animationName,origin:getComputedStyle(document.querySelector('#page .ofr-share>i')).transformOrigin}));
   assert.equal(a.entering,true);assert.equal(a.value,'ofr-rise');assert.equal(a.bar,'ofr-grow');assert.match(a.origin,/^\d+(\.\d+)?px /,'origin at the right edge');
   await page.waitForTimeout(1000);
   // Reading the same period again does not replay it; a new period does.
   await page.locator('#page .ofr-head [data-action="offer-report-reload"]').click();
   await page.waitForFunction(()=>!document.querySelector('#page .ofr-body.is-stale'));
   assert.equal(await page.locator('#page .ofr-body.entering').count(),0,'the same period read again stays still');
   await page.locator('#page .ofr-bar .ofr-period',{hasText:'الشهر الماضي'}).click();
   await page.locator('#page .ofr-body.entering').waitFor();
   await page.waitForTimeout(1000);
   // A repaint later (the catalogue tabs) does not replay it.
   await page.locator('#page [data-action="cat-tab"][data-value="products"]').click();
   await page.locator('#page [data-action="cat-tab"][data-value="offers"]').click();
   await page.locator('#page .ofr-kpis').waitFor();
   assert.equal(await page.locator('#page .ofr-body.entering').count(),0);
   assert.deepEqual(errors,[]);
  }finally{await close();}
 });

 for(const accent of ['olive','slate'])await scenario(`accent ${accent}, compact density`,async()=>{
  const {page,errors,close}=await open({accent,density:'compact'});
  try{
   assert.equal(await page.evaluate(()=>document.documentElement.dataset.accent),accent);
   await offersTab(page);assert.deepEqual(await page.locator('#page [name="offer-view"]').evaluateAll(els=>els.map(e=>e.value)),['list','report','customer'],'the list, the cost and the customer thresholds views');await reportView(page);await page.locator('#page .ofr-kpis').waitFor();
   assert.equal(await page.evaluate(()=>document.querySelector('.workspace')?.classList.contains('compact')),true);
   await settle(page);await shot(page,`19-desktop-1280-${accent}-compact`,{fullPage:true});
   assert.deepEqual(errors,[]);
  }finally{await close();}
  const {page:p2,close:c2}=await open({accent,density:'compact',viewport:{width:375,height:812}});
  try{await offersTab(p2);assert.deepEqual(await p2.locator('#page [name="offer-view"]').evaluateAll(els=>els.map(e=>e.value)),['list','report','customer'],'the list, the cost and the customer thresholds views');await reportView(p2);await p2.locator('#page .ofr-kpis').waitFor();await settle(p2);await shot(p2,`20-phone-375-${accent}-compact`);}finally{await c2();}
 });

 await scenario('reading staff: the report reads, writes stay hidden',async()=>{
  const {page,errors,close}=await open({readOnly:true});
  try{
   await offersTab(page);assert.deepEqual(await page.locator('#page [name="offer-view"]').evaluateAll(els=>els.map(e=>e.value)),['list','report','customer'],'the list, the cost and the customer thresholds views');await reportView(page);await page.locator('#page .ofr-kpis').waitFor();
   assert.equal(await page.locator('#page [data-action="offer-new"]').isVisible(),false);
   assert.equal(await page.locator('#page .ofr-head [data-action="offer-report-reload"]').isVisible(),true);
   assert.match(await text(page,'#page .console-read-note, #page .info-note'),/قراءة فقط|للاطلاع فقط/);
   await page.locator('#page .ofr-bar .ofr-period',{hasText:'كل الفترة'}).click();
   await page.waitForFunction(()=>/112,200/.test(document.querySelector('#page [data-kpi="bore"]')?.textContent||''));
   await page.locator('#page .ofr-table [data-action="offer-open"]').first().click();
   await page.locator('#offer-form').waitFor();
   assert.equal(await page.locator('#offer-form [type=submit]').count(),0,'the editor opens to read');
   await page.keyboard.press('Escape');
   await settle(page);await shot(page,'21-desktop-1280-read-only');
   assert.deepEqual(errors,[]);
  }finally{await close();}
 });

 await browser.close();server.close();
 console.log(`\n${passed.length} passed, ${failures.length} failed`);
 if(failures.length){for(const [n,e] of failures)console.log('\n--',n,'\n',e.stack);process.exitCode=1;}
})().catch(e=>{console.error(e);process.exitCode=1;browser?.close();server?.close();});
