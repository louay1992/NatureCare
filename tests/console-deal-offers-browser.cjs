// The owner's new offers (8 December 2026) in the console's offers tab: the 24-hour queue and a clearance with its
// governorates (migration 20261208110000), the half-price piece, the bundle and free delivery for a product
// (20261208120000). Drives the real console from dist/ (npm run build) against a synthetic Supabase fixture whose
// admin_offers, admin_save_offer, admin_offer_preview and admin_daily_queue answer the way those migrations do.
// Desktop and phone widths, reduced motion and the order lines. Pass a directory to keep screenshots of each state.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const ROOT=path.join(__dirname,'..','dist');
const SHOTS=process.argv[2]?path.resolve(process.argv[2]):null;
const NOW='2026-12-08T09:00:00Z';
const PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];
const answer=data=>Promise.resolve({data,error:null});
const clone=x=>JSON.parse(JSON.stringify(x));
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const SKIN=uuid(900),DAY=864e5,now=()=>Date.now(),iso=t=>new Date(t).toISOString();
const midnight=()=>{const d=new Date(now());return Date.parse(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Damascus'}).format(d)+'T00:00:00+03:00');};
const p=(n,name,extra)=>({id:uuid(n),name,category_id:SKIN,category:'العناية بالبشرة',price:10000,price_usd:1,cost:6000,cost_usd:0.6,manual_prices:false,max_order_qty:5,marketer_profit_cap:20,marketer_points:0,supervisor_points:0,
  sales_unit:'قطعة',active:true,app_published:true,archived_at:null,summary:'ملخص',description:'',usage:'',ingredients:'',warnings:'',tags:[],updated_at:'2026-11-29T08:00:00Z',created_at:'2026-09-01T08:00:00Z',
  media:[{id:'m'+n,kind:'image',url:'https://cdn.example/'+n+'.webp',thumb_url:'https://cdn.example/'+n+'-t.webp',alt:'',role:'card',position:0,frames:[],width:800,height:800,bytes:80000,mime:'image/webp',shared:0}],
  collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:12,reserved:2},sold_30d:7,published_at:'2026-09-01T08:00:00Z',fresh:false,popular_rank:null,offer:null,...extra});
const products=[p(1,'ماء الورد الدمشقي',{price:12000,cost:5000}),p(2,'زيت الأرغان',{price:25000,cost:21000}),p(4,'كريم اليدين',{price:15000,cost:null}),p(5,'شامبو الأعشاب',{price:18000,cost:9000})];
const provinces=[{id:uuid(301),name:'دمشق'},{id:uuid(302),name:'حلب'},{id:uuid(303),name:'اللاذقية'}];
const M=(n,title,extra)=>({id:uuid(n),title,description:'',kind:'discount',style:'regular',scope:'products',product_ids:[],category_id:null,collection_id:null,discount_type:'percent',discount_value:10,
  starts_at:iso(now()-3*DAY),ends_at:null,active:true,max_per_order:null,total_limit:null,position:0,queue_position:0,channels:['customer','personal'],province_ids:[],parts:[],bundle_price:null,
  created_at:iso(now()-10*DAY+n*1000),updated_at:iso(now()-DAY),usage:{orders:0,units:0,discount_total:0},used:false,...extra});
const day=k=>({starts_at:iso(midnight()+k*DAY),ends_at:iso(midnight()+(k+1)*DAY)});
window.offers=[
 M(1,'عرض اليوم: ماء الورد',{style:'daily',product_ids:[uuid(1)],discount_value:25,queue_position:1,...day(0)}),
 M(2,'عرض اليوم: زيت الأرغان',{style:'daily',product_ids:[uuid(2)],discount_value:20,queue_position:2,...day(1)}),
 M(3,'عرض اليوم: الشامبو',{style:'daily',product_ids:[uuid(5)],discount_value:15,queue_position:3,...day(2)}),
 M(4,'تصفية كريم اليدين',{style:'clearance',product_ids:[uuid(4)],discount_type:'amount',discount_value:5000,total_limit:12,province_ids:[uuid(301),uuid(302)],usage:{orders:2,units:3,discount_total:15000},used:true}),
 M(5,'الثالثة بنصف السعر',{kind:'multibuy',product_ids:[uuid(1)],discount_value:50,buy_qty:2,get_qty:1,channels:['customer']}),
 M(6,'باقة العناية',{kind:'combo',product_ids:[uuid(1),uuid(2)],discount_type:null,discount_value:null,bundle_price:30000,channels:['customer'],parts:[{product_id:uuid(1),qty:1},{product_id:uuid(2),qty:1}]}),
 M(7,'توصيل مجاني مع الشامبو',{kind:'delivery',product_ids:[uuid(5)],discount_type:null,discount_value:null,channels:['customer']})];
const statusOf=o=>o.ends_at&&Date.parse(o.ends_at)<=now()?'ended':!o.active?'draft':Date.parse(o.starts_at)>now()?'scheduled':'active';
const json=o=>({...o,status:statusOf(o),waiting:false,provinces:provinces.filter(x=>(o.province_ids||[]).includes(x.id)),
  parts:(o.parts||[]).map(k=>({...k,name:products.find(x=>x.id===k.product_id)?.name,price:products.find(x=>x.id===k.product_id)?.price})),
  products:products.filter(x=>o.product_ids.includes(x.id)).map(x=>({id:x.id,name:x.name}))});
const list=()=>({offers:window.offers.map(json),provinces:clone(provinces)});
// The queue dates every waiting 24-hour offer again from tomorrow, in the order given (admin_daily_queue).
function queue(ids){
 ids.forEach((id,i)=>{const f=window.offers.find(o=>o.id===id);if(f){f.queue_position=i+10;Object.assign(f,day(i+1));}});
 return list();
}
const order={id:'o1',order_no:91,status:'delivered',order_source:'marketer_app',customer_name:'زبونة الباقة',customer_phone:'0933333333',customer_address:'دمشق',captain_id:null,area_id:null,total:70800,delivery_fee:5000,items_total:65800,created_at:'2026-12-07T10:00:00Z'};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const q={then:(ok,err)=>Promise.resolve({data:[],error:table==='marketer_programme_settings'?{message:'no programme'}:null}).then(ok,err)};
  for(const k of ['select','order','limit','range','eq','in','gte','lte','is','not'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:path=>({data:{publicUrl:'https://assets.example/'+path}})})},
 rpc:(name,args)=>{
  window.calls.push([name,clone(args??null)]);
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[{id:SKIN,name:'العناية بالبشرة',active:true,position:0}],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='admin_products')return answer(clone(products));
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_catalogue')return answer({rankings:{new_days:30,popular_days:30,popular_count:12},collections:[],tags:[],products:clone(products)});
  if(name==='admin_product_history')return answer([]);
  if(name==='working_orders')return answer([order]);
  if(name==='admin_order_directory')return answer({total:1,amount:order.total,offset:0,limit:50,rows:[order],facets:{all:1}});
  if(name==='admin_order_details')return answer({...order,items:[
    {id:'i1',product_id:uuid(1),name:'ماء الورد الدمشقي',qty:2,unit_price:12500,line_total:25000,admin_price:12000,supervisor_share:0,marketer_profit:500,manager_share:0,deputy_share:0,cost:5000,
     offer:{id:uuid(5),kind:'multibuy',role:'paid',title:'الثالثة بنصف السعر',buy_qty:2,get_qty:1,discount_value:50}},
    {id:'i2',product_id:uuid(1),name:'ماء الورد الدمشقي',qty:1,unit_price:6500,line_total:6500,admin_price:6000,supervisor_share:0,marketer_profit:500,manager_share:0,deputy_share:0,cost:5000,
     offer:{id:uuid(5),kind:'multibuy',role:'half',title:'الثالثة بنصف السعر',buy_qty:2,get_qty:1,discount_value:50,regular_unit_price:12500,regular_admin_price:12000,admin_price:6000}},
    {id:'i3',product_id:uuid(2),name:'زيت الأرغان',qty:1,unit_price:21000,line_total:21000,admin_price:20690,supervisor_share:0,marketer_profit:310,manager_share:0,deputy_share:0,cost:21000,
     offer:{id:uuid(6),kind:'combo',role:'combo',title:'باقة العناية',sets:1,part_qty:1,parts:2,regular_unit_price:25500,regular_admin_price:25000,admin_price:20690}}],
   breakdown:{product_value:38690,cost:31000,supervisor:0,marketer:1310,manager:0,deputy:0,company_net:6380,offer_discount:10310},events:[]});
  if(name==='admin_offers')return answer(list());
  if(name==='admin_daily_queue')return answer(queue(args.p_ids));
  if(name==='admin_save_offer'){const v=args.p,row={...M(700+window.offers.length,v.title,{}),...v,id:args.p_id||uuid(700+window.offers.length),position:0};
   window.offers=[row,...window.offers.filter(o=>o.id!==row.id)];return answer(json(row));}
  if(name==='admin_offer_preview'){const v=args.p,scope=products.filter(x=>(v.product_ids||[]).includes(x.id));
   if(v.kind==='combo'){const parts=(v.parts||[]).map(k=>({...k,x:products.find(q=>q.id===k.product_id)})),total=parts.reduce((t,k)=>t+k.x.price*k.qty,0);
    const cost=parts.reduce((t,k)=>t+(k.x.cost||0)*k.qty,0);
    return answer({status:v.active?'active':'draft',products:[],combo:{parts:parts.map(k=>({product_id:k.product_id,name:k.x.name,qty:k.qty,regular_price:k.x.price,price:Math.round(k.x.price*v.bundle_price/total),cost:k.x.cost})),
     regular_total:total,bundle_price:v.bundle_price,saving:total-v.bundle_price,saving_rate:(total-v.bundle_price)*100/total,cost_total:cost,margin:v.bundle_price-cost,below_cost:v.bundle_price<cost}});}
   if(v.kind==='multibuy')return answer({status:v.active?'active':'draft',products:scope.map(x=>{const price=x.price*(1-v.discount_value/100);
     const margin=x.cost==null?null:v.buy_qty*x.price+v.get_qty*price-(v.buy_qty+v.get_qty)*x.cost;
     return {product_id:x.id,name:x.name,regular_price:x.price,price,cost:x.cost,group_margin:margin,below_cost:x.cost!=null&&price<x.cost,other_offers:[]};}),multibuy:{buy_qty:v.buy_qty,get_qty:v.get_qty}});
   if(v.kind==='delivery')return answer({status:v.active?'active':'draft',products:scope.map(x=>({product_id:x.id,name:x.name,regular_price:x.price,price:x.price,cost:x.cost})),delivery:{}});
   return answer({status:v.active?'active':'draft',products:scope.map(x=>{const price=v.discount_type==='amount'?x.price-v.discount_value:x.price*(1-v.discount_value/100);
    return {product_id:x.id,name:x.name,regular_price:x.price,price,cost:x.cost,margin:x.cost==null?null:price-x.cost,below_cost:x.cost!=null&&price<x.cost,other_offers:[]};})});}
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;

let browser,server,origin,passed=0,failed=0;
async function check(name,fn){
 try{await fn();passed++;console.log('✓ '+name);}
 catch(e){failed++;console.log('✗ '+name+'\n   '+String(e&&e.stack||e).split('\n').slice(0,6).join('\n   '));}
}
async function open({viewport={width:1280,height:900},reducedMotion='no-preference',hash='catalogue'}={}){
 const context=await browser.newContext({serviceWorkers:'block',viewport,deviceScaleFactor:1,timezoneId:'Asia/Damascus',locale:'ar-SY',reducedMotion,hasTouch:viewport.width<=760,isMobile:false});
 await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
 await context.route('https://cdn.example/**',r=>r.fulfill({contentType:'image/png',body:Buffer.from(PNG,'base64')}));
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource|net::ERR/.test(m.text()))errors.push(m.text());});
 await page.clock.setFixedTime(new Date(NOW));
 await page.goto(origin+'/console#'+hash);
 return {page,errors,close:()=>context.close()};
}
const shot=(page,name)=>SHOTS?page.screenshot({path:path.join(SHOTS,name+'.png')}):Promise.resolve();
const settle=page=>page.waitForTimeout(450);
const lastCall=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).at(-1)?.[1],name);
const previewIdle=page=>page.waitForFunction(()=>!document.querySelector('.offer-preview-list.is-loading'));
async function offersTab(page){
 await page.locator('#page [data-action="cat-tab"][data-value="offers"]').click();
 await page.locator('#page .offer-list').first().waitFor();
}
async function newOffer(page,kindLabel){
 await page.locator('#page [data-action="offer-new"]:visible').first().click();
 const form=page.locator('#offer-form');await form.waitFor();
 await form.locator('.offer-kind-section .offer-seg-opt',{hasText:kindLabel}).click();
 return form;
}
const noOverflow=async(page,label)=>{const w=await page.evaluate(()=>({doc:document.documentElement.scrollWidth,view:innerWidth}));assert.ok(w.doc<=w.view+1,`${label}: nothing scrolls sideways (${w.doc}>${w.view})`);};

(async()=>{
 if(SHOTS)await fs.mkdir(SHOTS,{recursive:true});
 server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(ROOT,pathname==='/console'?'/console.html':pathname);
  try{const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.json')?'application/json':file.endsWith('.ttf')?'font/ttf':'text/html');res.end(bytes);}
  catch{res.statusCode=404;res.end('not found');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
 try{
  await check('desktop list: the 24-hour offers lead with their tag, a clearance counts down and names its governorates, the three new kinds read in their rows',async()=>{
   const {page,errors,close}=await open();
   try{
    await offersTab(page);
    const row=t=>page.locator('#page .offer-table tbody tr',{hasText:t}).first();
    const titles=await page.locator('#page .offer-table tbody tr .offer-title-cell b').allInnerTexts();
    assert.equal(titles[0],'عرض اليوم: ماء الورد','today\'s offer first');
    assert.match(await row('عرض اليوم: ماء الورد').locator('.offer-style-tag').innerText(),/عرض اليوم/);
    assert.match(await row('عرض اليوم: ماء الورد').innerText(),/حتى منتصف الليل بتوقيت دمشق/);
    assert.match(await row('عرض اليوم: زيت الأرغان').innerText(),/عرض الغد/);
    const clearance=await row('تصفية كريم اليدين').innerText();
    assert.match(clearance,/تصفية/);assert.match(clearance,/باقي 9/);assert.match(clearance,/دمشق/);assert.match(clearance,/حلب/);
    assert.match(await row('الثالثة بنصف السعر').innerText(),/نصف السعر/);
    assert.match(await row('باقة العناية').innerText(),/باقة/);
    assert.match(await row('توصيل مجاني مع الشامبو').innerText(),/توصيل/);
    await settle(page);await shot(page,'d01-desktop-1280-list');
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('desktop: a waiting 24-hour offer moves one day earlier from its menu; the server dates the queue again',async()=>{
   const {page,errors,close}=await open();
   try{
    await offersTab(page);
    // By id: a closed menu of another row also names this offer («بعد …»).
    const shampoo=page.locator('#page .offer-table tr[data-offer-row="00000000-0000-4000-8000-000000000003"]');
    await shampoo.locator('.offer-menu>summary').click();
    const panel=shampoo.locator('.offer-menu .popover-panel');
    await panel.waitFor();
    const items=await panel.locator('.offer-menu-item b').allInnerTexts();
    assert.ok(items.includes('قبل «عرض اليوم: زيت الأرغان»'),items.join(' | '));
    assert.ok(!items.some(t=>t.startsWith('بعد «')),'the last in the queue has no later place');
    await shot(page,'d02-desktop-1280-queue-menu');
    await panel.getByRole('button',{name:/قبل «عرض اليوم: زيت الأرغان»/}).click();
    await page.locator('#toast.visible',{hasText:'صار الأول في طابور عرض اليوم'}).waitFor();
    assert.deepEqual((await lastCall(page,'admin_daily_queue')).p_ids,['00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002']);
    const titles=await page.locator('#page .offer-table tbody tr .offer-title-cell b').allInnerTexts();
    assert.ok(titles.indexOf('عرض اليوم: الشامبو')<titles.indexOf('عرض اليوم: زيت الأرغان'),'the shampoo now runs tomorrow');
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('desktop editor: the half-price piece — quick formula, the line in words, the preview with the group margin, customer orders only, save body',async()=>{
   const {page,errors,close}=await open();
   try{
    await offersTab(page);
    const form=await newOffer(page,'قطعة بنصف السعر');
    await form.locator('[name=title]').fill('الثانية بنصف السعر');
    await form.locator('.offer-pick',{hasText:'شامبو الأعشاب'}).click();
    await form.locator('[data-action="offer-mb-quick"][data-value="1:1"]').click();
    assert.equal(await form.locator('[data-action="offer-mb-quick"][data-value="1:1"]').getAttribute('aria-pressed'),'true');
    assert.deepEqual([await form.locator('[name=mb_buy]').inputValue(),await form.locator('[name=mb_get]').inputValue(),await form.locator('[name=mb_value]').inputValue()],['1','1','50']);
    assert.match(await form.locator('[data-mb-line]').innerText(),/كل قطعتين/);
    await form.locator('[name=mb_buy]').fill('');await form.locator('[name=mb_buy]').type('٢');
    assert.equal(await form.locator('[name=mb_buy]').inputValue(),'2','Arabic digits become Latin');
    await previewIdle(page);
    const preview=page.locator('#sheet .offer-preview');
    await preview.locator('.opr',{hasText:'شامبو الأعشاب'}).waitFor();
    assert.match(await preview.innerText(),/هامش الشركة على 3 قطع/);
    assert.equal(await form.locator('[name=channel][value=customer]').isChecked(),true,'customer orders only');
    await settle(page);await shot(page,'d03-desktop-1280-multibuy-editor');
    await page.locator('#sheet [type=submit]').click();
    await page.waitForFunction(()=>!document.querySelector('#sheet').open);
    const body=(await lastCall(page,'admin_save_offer')).p;
    assert.deepEqual([body.kind,body.buy_qty,body.get_qty,body.discount_type,body.discount_value,body.channels],['multibuy',2,1,'percent',50,['customer']]);
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('desktop editor: a bundle — its products with quantities, the saving beside the sum, a price above the sum refused, the preview, save body',async()=>{
   const {page,errors,close}=await open();
   try{
    await offersTab(page);
    const form=await newOffer(page,'باقة بسعر واحد');
    await form.locator('[name=title]').fill('باقة الشعر');
    await form.locator('[data-offer-combo-search]').fill('شامبو');
    assert.equal(await form.locator('.offer-combo-row:visible').count(),1,'the search filters the bundle products');
    await form.locator('.offer-part',{hasText:'شامبو الأعشاب'}).click();
    await form.locator('[data-offer-combo-search]').fill('');
    await form.locator('.offer-part',{hasText:'كريم اليدين'}).click();
    const qty=form.locator('[name="part_qty_00000000-0000-4000-8000-000000000005"]');
    await qty.waitFor({state:'visible'});
    await qty.fill('2');
    assert.match(await form.locator('[data-combo-sum]').innerText(),/51,000/,'two shampoos and a cream');
    await form.locator('[name=bundle_price]').fill('60000');
    assert.match(await form.locator('[data-combo-sum]').innerText(),/أقل من مجموع أسعار منتجاتها/);
    await form.locator('[name=bundle_price]').fill('45000');
    assert.match(await form.locator('[data-combo-sum]').innerText(),/يوفّر الزبون 6,000/);
    await previewIdle(page);
    const preview=page.locator('#sheet .offer-preview');
    await preview.getByText('التوفير').waitFor();
    assert.match(await preview.innerText(),/6,000/);
    await settle(page);await shot(page,'d04-desktop-1280-combo-editor');
    await page.locator('#sheet [type=submit]').click();
    await page.waitForFunction(()=>!document.querySelector('#sheet').open);
    const body=(await lastCall(page,'admin_save_offer')).p;
    const parts=[...body.parts].sort((x,y)=>x.product_id.localeCompare(y.product_id));
    assert.deepEqual([body.kind,body.bundle_price,parts,body.channels],['combo',45000,[{product_id:'00000000-0000-4000-8000-000000000004',qty:1},{product_id:'00000000-0000-4000-8000-000000000005',qty:2}],['customer']]);
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('desktop editor: free delivery for a product and a clearance with its governorates send their terms',async()=>{
   const {page,errors,close}=await open();
   try{
    await offersTab(page);
    let form=await newOffer(page,'توصيل مجاني');
    await form.locator('[name=title]').fill('توصيل مجاني مع الزيت');
    await form.locator('.offer-pick',{hasText:'زيت الأرغان'}).click();
    await previewIdle(page);
    await page.locator('#sheet .offer-preview .opr',{hasText:'زيت الأرغان'}).waitFor();
    await page.locator('#sheet [type=submit]').click();
    await page.waitForFunction(()=>!document.querySelector('#sheet').open);
    let body=(await lastCall(page,'admin_save_offer')).p;
    assert.deepEqual([body.kind,body.product_ids,body.channels,body.total_limit],['delivery',['00000000-0000-4000-8000-000000000002'],['customer'],null]);
    form=await newOffer(page,'خصم');
    await form.locator('.offer-seg-opt',{hasText:'تصفية بكمية محدودة'}).click();
    await form.locator('[name=title]').fill('تصفية الزيت');
    await form.locator('.offer-pick',{hasText:'زيت الأرغان'}).click();
    await form.locator('[name=discount_value]').fill('20');
    await form.locator('[name=clearance_qty]').fill('١٢');
    assert.equal(await form.locator('[name=clearance_qty]').inputValue(),'12');
    await form.locator('.offer-chip-check',{hasText:'اللاذقية'}).click();
    await settle(page);await shot(page,'d05-desktop-1280-clearance-editor');
    await page.locator('#sheet [type=submit]').click();
    await page.waitForFunction(()=>!document.querySelector('#sheet').open);
    body=(await lastCall(page,'admin_save_offer')).p;
    assert.deepEqual([body.kind,body.style,body.total_limit,body.province_ids],['discount','clearance',12,['00000000-0000-4000-8000-000000000303']]);
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('order details: the half-price piece and the bundle line carry their own tags',async()=>{
   const o=await open({hash:'orders'});
   try{
    await o.page.locator('[data-action="order"][data-value="o1"]').first().click();
    const lines=o.page.locator('#sheet .order-lines tr');
    // The offers of the lines are with their prices and shares, folded at the end of the order.
    await o.page.locator('#sheet .order-shares > summary').click();
    await lines.first().waitFor();
    const half=lines.filter({hasText:'نصف السعر'}).first();
    assert.match(await half.locator('.offer-tag').innerText(),/نصف السعر/);
    assert.match(await lines.filter({hasText:'زيت الأرغان'}).locator('.offer-tag').innerText(),/باقة/);
    await settle(o.page);await shot(o.page,'d06-desktop-1280-order-lines');
    assert.deepEqual(o.errors,[]);
   }finally{await o.close();}
  });

  await check('phone 320 and 375: the bundle editor fits, the quantities sit beside their products, nothing scrolls sideways',async()=>{
   for(const width of [320,375]){
    const {page,errors,close}=await open({viewport:{width,height:760}});
    try{
     await offersTab(page);
     const form=await newOffer(page,'باقة بسعر واحد');
     await form.locator('.offer-part',{hasText:'شامبو الأعشاب'}).click();
     await form.locator('.offer-part',{hasText:'كريم اليدين'}).click();
     await form.locator('.offer-combo-row:has(.offer-combo-qty:not([hidden]))').first().scrollIntoViewIfNeeded();
     await settle(page);await shot(page,`d07-phone-${width}-combo-editor`);
     await noOverflow(page,'phone '+width);
     const [row,q]=await form.locator('.offer-combo-row:has(.offer-combo-qty:not([hidden]))').first().evaluate(r=>[r.getBoundingClientRect(),r.querySelector('.offer-combo-qty').getBoundingClientRect()].map(b=>({top:b.top,bottom:b.bottom})));
     assert.ok(q.top>=row.top-1&&q.bottom<=row.bottom+1,'the quantity stays on its product\'s row');
     assert.deepEqual(errors,[]);
    }finally{await close();}
   }
  });

  await check('reduced motion: a bundle quantity appears without movement',async()=>{
   const {page,errors,close}=await open({reducedMotion:'reduce'});
   try{
    await offersTab(page);
    const form=await newOffer(page,'باقة بسعر واحد');
    await form.locator('.offer-part',{hasText:'كريم اليدين'}).click();
    const q=form.locator('.offer-combo-qty:not([hidden])').first();
    await q.waitFor();
    assert.equal(await q.evaluate(e=>getComputedStyle(e).animationName),'none');
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });
 }finally{
  await browser.close();server.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  if(failed)process.exitCode=1;
 }
})();
