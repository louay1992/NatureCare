// Drive the real administrator Shipping route with isolated responses and recorded calls: orders and filters, a
// stage action, a company, the area setup, and the captains' shipping balances with a payment received against the
// shipping balance (20261205150000: the administration no longer settles with companies). Rules stay server-side.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
window.DELIVERY_CONFIG=window.DELIVERY_CONFIG||{};
const session={user:{id:'admin-test',email:'admin@example.test'},access_token:'fixture'};
window.shipCalls=[];
const company={id:'co-1',name:'زاجل',active:true,tracking_url:'https://zajil.example/t/{waybill}',remit_days:5,cod_fee_percent:2,cod_fee_flat:500,return_loss_bearer:'captain',notes:'',areas:2,in_flight:1,delivered:2};
const officer={captain_id:'cap-1',name:'سامي',shipping_balance:280000,delivered:2,in_flight:1,last_delivered:'2026-12-03T08:00:00Z'};
const balance={captain_id:'cap-1',name:'سامي',balance:350000,shipping_balance:280000,delivered_total:350000,paid_total:0};
const province={id:'p-1',name:'حلب',active:true};
const captain={id:'cap-1',name:'سامي',active:true,warehouse_id:'wh-1'};
const warehouse={id:'wh-1',name:'مستودع حلب'};
let areas=[{id:'a-1',name:'الشهباء',active:true,province_id:province.id,fulfillment_mode:'shipping',shipping_company_id:company.id,captain_id:captain.id,delivery_fee:10000,officer_fee:3000,revision:'r1'},
  {id:'a-2',name:'الفرقان',delivery_days:[6,3],coverage_route:'مسار الحديقة',delivery_note:'عند الباب',active:true,province_id:province.id,fulfillment_mode:'delivery',captain_id:captain.id,delivery_fee:7000,officer_fee:0,revision:'r2'}];
const order=(id,no,stage,cod,extra={})=>({id,order_no:no,created_at:'2026-12-01T08:00:00Z',customer_name:'<b>ريم</b>',customer_phone:'0933000011',status:'in_delivery',stage,waybill_no:stage==='awaiting_handoff'?null:'ZJ-'+no,cod_state:cod,cod_amount:cod==='not_due'?null:150000,items_total:140000,delivery_fee:10000,officer_fee:3000,company_id:'co-1',company_name:'زاجل',officer_name:'سامي',province:'حلب',area:'الشهباء',tracking_url:stage==='awaiting_handoff'?null:'https://zajil.example/t/ZJ-'+no,...extra});
// 20261202210000: a cash order keeps the collection fee inside its total; a prepaid one waits for the administration.
const rows=[order('o-1',101,'awaiting_confirmation','not_due',{expected_fee:3500,collection_fee:3500,total:153500,payment_method:'cash',payment_status:'due'}),order('o-2',102,'in_transit','not_due',{expected_fee:3500}),order('o-3',103,'delivered_by_carrier','settled',{expected_fee:3500,owed_amount:140000}),order('o-4',104,'delivered_by_carrier','settled',{expected_fee:null,owed_amount:140000}),
 order('o-5',105,'awaiting_handoff','not_due',{status:'assigned',expected_fee:0,collection_fee:0,total:150000,payment_method:'shamcash_prepaid',payment_status:'awaiting'}),
 order('o-6',106,'awaiting_handoff','not_due',{status:'assigned',expected_fee:0,collection_fee:0,total:150000,payment_method:'shamcash_prepaid',payment_status:'awaiting',tsa_managed:true})];
const fees=[{captain_id:'cap-1',captain_name:'سامي',company_id:'co-1',company:'زاجل',updated_at:'2026-12-01T10:00:00Z',updated_by_admin:false,
 tiers:[{from:0,to:100000,fee:1500},{from:100001,to:null,fee:3500}],areas:[{area_id:'a-1',name:'الشهباء',province:'حلب'},{area_id:'a-3',name:'السبيل',province:'حلب'}],
 exceptions:[{area_id:'a-1',name:'الشهباء',province:'حلب',tiers:[{from:0,to:null,fee:2000}],updated_at:'2026-12-01T10:00:00Z',updated_by_admin:true}]}];
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const values=table==='captains'?[captain]:table==='warehouses'?[warehouse]:table==='captain_balances'?[balance]:[];const q={then:(ok,err)=>Promise.resolve({data:values,error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq','in','or','gte','lte','lt','gt','abortSignal','maybeSingle','neq','is','not'])q[k]=()=>q;return q;},
 rpc:async(name,args)=>{
  let data=[];
  if(name==='my_access')data={role:'full'};
  if(name==='subscription_access')data={schema:1,allowed:true,configured:false};
  if(name==='commerce_admin_data')data={categories:[],provinces:[province],areas,audit:[],teams:[],memberships:[],media:[]};
  if(name==='commerce_operations_summary')data={waiting:[],waiting_count:0,reservations:[]};
  if(name==='earnings_admin_overview')data={withdrawals:[],captains:[],settings:{},totals:{},negative:[]};
  if(name==='admin_shipping_overview')data={companies:[company],officers:[officer],legacy_settlements:1,officer_fees:[{captain_id:'cap-1',name:'سامي',orders:2,total:6000,order_ids:['o-3','o-4']}],reimbursements:[{captain_id:'cap-1',name:'نور',orders:1,total:40000,order_ids:['o-8']}],return_losses:[{captain_id:'cap-1',name:'سامي',orders:1,total:25000,order_ids:['o-9']}],stages:{}};
  if(name==='admin_shipping_orders'){window.shipCalls.push({name,args});const f=args.p_filters;const list=rows.filter(r=>(!f.company||r.company_id===f.company)&&(!f.stage||r.stage===f.stage)&&(!f.cod||r.cod_state===f.cod)&&(!f.search||String(r.order_no)===f.search));data={total:list.length,offset:0,rows:list};}
  if(name==='express_admin'){
   window.shipCalls.push({name,args});
   if(args.p_action==='save'&&!window.exFailed){window.exFailed=true;return {data:null,error:{message:'تعذّر حفظ المنطقة التجريبية'}};}
   data={orders:[],transport:false,paused:true,policies:{'a-2':{enabled:true,closes:1440,updated:'r2',support:'0933000000',contact:'support',events:['nearby'],...(args.p_action==='save'?args.p_data:{})}}};
  }
  if(name==='admin_area_coverage_options') data={areas,route_details:true,shipping_only_provinces:[],companies:[company],cash_enabled:true,
   deadlines:[{area_id:'a-1',captain_id:'cap-1',pickup_days:8,return_days:15}],
   schedules:[{captain_id:'cap-1',company_id:'co-1',area_id:null,tiers:fees[0].tiers},
    {captain_id:'cap-1',company_id:'co-1',area_id:'a-1',tiers:fees[0].exceptions[0].tiers}]};
  if(name==='admin_save_area_coverage') {
   window.shipCalls.push({name,args});
   if(window.failCoverageOnce){window.failCoverageOnce=false;return {data:null,error:{message:'تعذّر الاتصال'}};}
   for(const area of args.p_areas) areas=[...areas.filter(x=>x.id!==area.id),{...area,revision:'new'}];
   data=args.p_areas.length;
  }
  if(name==='admin_shipping_settlements')data={rows:[{id:'s-1',settlement_no:7,company_name:'زاجل',received_on:'2026-11-28',orders:3,gross_amount:450000,fees_total:10000,expected_net:440000,received_amount:430000,difference:-10000,created_by:'admin@example.test'}]};
  if(name==='admin_shipping_fees')data=fees;
  if(['admin_save_shipping_company','receive_captain_payment','shipping_deliver','admin_save_shipping_fees','captain_confirm_payment','admin_pay_officer_fees'].includes(name)){window.shipCalls.push({name,args});data=name==='admin_save_shipping_fees'?fees:args.p_orders?args.p_orders.length:'x';}
  return {data,error:null};
 },channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;
(async()=>{
 const root=path.resolve('dist');
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'console.html':pathname);
  try{const body=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':'text/html');res.end(body);}catch{res.statusCode=404;res.end('missing');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:840}});
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/console#shipping');
  const sheet=page.locator('#sheet'),calls=()=>page.evaluate(()=>window.shipCalls);
  await page.getByText('#101').waitFor();
  assert.equal(await page.locator('#page tbody tr').count(),6);
  assert.equal(await page.locator('#page b',{hasText:'ريم'}).count(),0,'customer names are escaped');
  assert.ok(await page.getByText('رصيد الشحن المستحق للإدارة').first().isVisible(),'the shipping captain\'s balance card');
  assert.equal(await page.locator('a[href="https://zajil.example/t/ZJ-102"]').count(),1,'tracking link');
  if(process.env.SHIP_SHOTS)await page.screenshot({path:'/tmp/nc-shipping-orders.png',fullPage:true});

  // the order sheet shows the journey and the amounts; a phone shows cards without sideways scrolling
  await page.locator('tr',{hasText:'#103'}).getByRole('button',{name:'إجراء'}).click();
  await sheet.locator('.ship-journey').waitFor();
  assert.equal(await sheet.locator('.ship-journey li.is-current').innerText(),'تم التسليم');
  assert.ok(await sheet.getByText('تحصّله الشركة من الزبون').isVisible());
  assert.match(await sheet.locator('.ship-facts').innerText(),/على رصيد الشحن لدى الكابتن\s*140,000 ل\.س/,'the delivered price is on the captain');
  assert.equal(await sheet.locator('textarea[name=note]').count(),0,'no write-off: the console records nothing against the company');
  if(process.env.SHIP_SHOTS)await page.screenshot({path:'/tmp/nc-shipping-sheet.png'});
  await sheet.getByRole('button',{name:'رجوع'}).or(sheet.getByRole('button',{name:'إغلاق'})).first().click();
  await page.setViewportSize({width:390,height:840});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'no sideways scroll on a phone');
  await page.locator('#page [data-ship-row]').first().waitFor();assert.equal(await page.locator('#page [data-ship-row]').count(),6,'every order is a compact card');
  if(process.env.SHIP_SHOTS)await page.screenshot({path:'/tmp/nc-shipping-mobile.png',fullPage:true});
  await page.setViewportSize({width:1280,height:840});
  // The search waits 350 ms after typing, then loads and redraws: wait for the redrawn list, not a fixed time, which a
  // slow runner overran (5 rows still shown at 600 ms).
  // On a timeout, say what the page held: the rows, the search box, the route and the last list call, with a screenshot.
  const rows=async(n)=>{try{await page.waitForFunction((n)=>document.querySelectorAll('#page tbody tr').length===n,n,{timeout:10000});}catch(e){
    const seen=await page.evaluate(()=>({rows:[...document.querySelectorAll('#page tbody tr')].map(r=>r.innerText.replace(/\s+/g,' ').slice(0,80)),search:document.querySelector('[data-ship-filter=search]')?.value,active:document.activeElement?.outerHTML?.slice(0,120),hash:location.hash,width:innerWidth,dialog:document.querySelector('#sheet')?.open,calls:window.shipCalls.filter(c=>c.name==='admin_shipping_orders').slice(-3).map(c=>c.args.p_filters)}));
    await fs.mkdir('test-results/console-shipping',{recursive:true});await page.screenshot({path:'test-results/console-shipping/rows-timeout.png',fullPage:true});
    throw new Error(`expected ${n} rows: ${JSON.stringify(seen)}`,{cause:e});}};
  // Closing the sheet can still be redrawing the list (and its filter bar) when the search is typed, which wipes it
  // on a slow runner: while the box has lost the search and the rows have not narrowed, type it again.
  const search=page.locator('[data-ship-filter=search]');
  await search.fill('103');
  for(let i=0;i<4;i++){
    const narrowed=await page.waitForFunction(()=>document.querySelectorAll('#page tbody tr').length===1,null,{timeout:3000}).then(()=>true,()=>false);
    if(narrowed||(await search.inputValue())==='103')break;
    await search.fill('103');
  }
  await rows(1);
  assert.equal(await page.locator('#page tbody tr').count(),1);
  await page.locator('[data-ship-filter=search]').fill('');await rows(6);

  // before the hand-over the officer's app does the work: the console explains it and offers no form
  await page.locator('tr',{hasText:'#101'}).getByRole('button',{name:'إجراء'}).click();
  assert.ok(await sheet.getByText(/يتولّى مسؤول الشحن التواصل مع الزبون/).isVisible());
  assert.equal(await sheet.locator('input[name=waybill]').count(),0);
  // every amount: products, shipping, the collection fee on both, the total the company collects in cash
  const facts=await sheet.locator('.ship-facts').innerText();
  assert.match(facts,/رسوم التحصيل على الزبون\s*3,500 ل\.س/);assert.match(facts,/على المنتجات والشحن معًا \(150,000 ل\.س\)/);
  assert.match(facts,/إجمالي الطلب\s*153,500 ل\.س/);assert.match(facts,/نقدًا لشركة الشحن عند الاستلام/);assert.match(facts,/تحصّله الشركة من الزبون\s*153,500 ل\.س/);
  assert.doesNotMatch(facts,/رسوم التحصيل المتوقعة/,'the stored fee replaces the expected one');
  await sheet.getByRole('button',{name:'إغلاق'}).first().click();

  // A managed parcel cannot be marked paid via the old shipping confirmation.
  await page.locator('tr',{hasText:'#106'}).getByRole('button',{name:'إجراء'}).click();
  await sheet.getByText('بانتظار مطابقة حوالة شام كاش',{exact:false}).waitFor();
  assert.equal(await sheet.getByTestId('ship-confirm-payment').count(),0);
  assert.match(await sheet.locator('.ship-facts').innerText(),/لا شيء · بانتظار الدفع/);
  await sheet.getByRole('button',{name:'إغلاق'}).first().click();

  // prepaid by Sham Cash to the administration: nothing for the company, and the administration confirms the payment here
  assert.match(await page.locator('tr',{hasText:'#105'}).innerText(),/بانتظار الدفع المسبق/);
  await page.locator('tr',{hasText:'#105'}).getByRole('button',{name:'إجراء'}).click();
  await sheet.getByTestId('ship-confirm-payment').waitFor();
  const prepaidFacts=await sheet.locator('.ship-facts').innerText();
  assert.match(prepaidFacts,/رسوم التحصيل على الزبون\s*0 ل\.س\s*لا تُحسب مع الدفع المسبق بشام كاش؛ تُضاف إذا تغيّرت طريقة الدفع إلى نقدًا لشركة الشحن/);assert.match(prepaidFacts,/تحصّله الشركة من الزبون\s*لا شيء · مدفوع مسبقًا/);
  if(process.env.SHIP_SHOTS)await page.screenshot({path:'/tmp/nc-shipping-prepaid.png'});
  await sheet.getByRole('button',{name:'تأكيد استلام الدفع'}).click();
  await page.waitForFunction(()=>window.shipCalls.some(c=>c.name==='captain_confirm_payment'));
  const confirmCall=(await calls()).find(c=>c.name==='captain_confirm_payment');
  assert.equal(confirmCall.args.p_order,'o-5');assert.match(confirmCall.args.p_request,/^[0-9a-f-]{36}$/);

  // an in-transit order offers the stage actions
  await page.locator('tr',{hasText:'#102'}).getByRole('button',{name:'إجراء'}).click();
  await sheet.getByRole('button',{name:'استلمها الزبون ودفع'}).click();
  await sheet.getByRole('button',{name:'تأكيد'}).click();
  await page.waitForFunction(()=>window.shipCalls.some(c=>c.name==='shipping_deliver'));

  // shipping balances: each shipping captain's balance, no company settlement, and a payment against his shipping balance
  await page.getByRole('tab',{name:/أرصدة الشحن/}).click();
  await page.getByText('أرصدة الشحن لدى الكباتن').waitFor();
  // The shipping fee (the area's fee and the officer's wage) of prepaid orders, which the administration hands to the officer.
  assert.ok(await page.getByText('أجرة شحن الطلبات المدفوعة مسبقًا').isVisible());
  assert.ok(await page.getByText('تعويض المرتجعات على الشركة').isVisible());
  await page.getByText('كشوف التسوية السابقة').waitFor();
  assert.equal(await page.getByRole('button',{name:'تسجيل تحويل من شركة'}).count(),0,'the administration records no company settlement');
  assert.equal(await page.locator('[data-action=ship-pay-fees]').innerText(),'تسليم 6,000 ل.س','the payout button says what it does and how much');
  await page.locator('[data-action=ship-pay-fees]').click();
  assert.match(await page.locator('#confirm').innerText(),/تسليم أجرة الشحن للكابتن سامي؟[\s\S]*6,000 ل\.س عن طلبين/,'a payout is asked first, with the captain, the amount and the orders');
  await page.locator('#confirm [data-action=confirm-yes]').click();await page.locator('#confirm[open]').waitFor({state:'detached'});
  assert.deepEqual((await calls()).filter(c=>c.name==='admin_pay_officer_fees').map(c=>c.args.p_orders),[['o-3','o-4']],'the payout is recorded once, after the answer');
  if(process.env.SHIP_SHOTS)await page.screenshot({path:'/tmp/nc-shipping-settlements.png',fullPage:true});
  await page.locator('tr',{hasText:'سامي'}).first().getByRole('button',{name:'كشف الحساب والاستلام'}).click();
  assert.match(await sheet.locator('.transfer-facts').innerText(),/رصيد الشحن\s*280,000 ل\.س/);
  await sheet.getByRole('button',{name:'استلام دفعة'}).click();
  await sheet.locator('input[name=scope][value=shipping]').check();
  await sheet.locator('input[name=amount]').fill('100000');
  await sheet.getByRole('button',{name:'تأكيد استلام الدفعة'}).click();
  await page.waitForFunction(()=>window.shipCalls.some(c=>c.name==='receive_captain_payment'));
  const pay=(await calls()).find(c=>c.name==='receive_captain_payment').args;
  assert.equal(pay.p_captain,'cap-1');assert.equal(pay.p_scope,'shipping');assert.equal(Number(pay.p_amount),100000);

  // setup: a company and an area type
  await page.getByRole('tab',{name:'شركات الشحن'}).click();
  await page.getByRole('heading',{name:'شركات الشحن',exact:true}).waitFor();
  if(process.env.SHIP_SHOTS)await page.screenshot({path:'/tmp/nc-shipping-setup.png',fullPage:true});
  // collection fees: the officer's bands and exceptions, edited from the console
  await page.getByText('رسوم التحصيل',{exact:true}).first().waitFor();
  assert.ok(await page.getByText('من 100,001 وما فوق').first().isVisible(),'the bands are listed');
  await page.getByRole('button',{name:'تعديل الشرائح'}).click();
  await sheet.locator('[data-band]').first().waitFor();
  assert.equal(await sheet.locator('[data-band]').count(),2);
  await sheet.getByRole('button',{name:'إضافة شريحة'}).click();
  assert.equal(await sheet.locator('[data-band]').count(),3);
  await sheet.locator('[data-band]').nth(1).locator('[name=to]').fill('250000');
  assert.equal(await sheet.locator('[data-band]').nth(2).locator('[data-from]').innerText(),'250,001','the next band starts right after');
  await sheet.getByRole('button',{name:'حفظ الشرائح'}).click();
  assert.match(await sheet.locator('[data-ship-error]').innerText(),/رسوم تحصيل الشريحة 3/);
  await sheet.locator('[data-band]').nth(2).locator('[name=fee]').fill('5,000');
  if(process.env.SHIP_SHOTS)await page.screenshot({path:'/tmp/nc-shipping-fees-sheet.png'});
  await sheet.getByRole('button',{name:'حفظ الشرائح'}).click();
  await page.waitForFunction(()=>window.shipCalls.some(c=>c.name==='admin_save_shipping_fees'));
  const saved=(await calls()).find(c=>c.name==='admin_save_shipping_fees').args;
  assert.deepEqual(saved,{p_captain:'cap-1',p_company:'co-1',p_area:null,p_tiers:[{from:0,to:100000,fee:1500},{from:100001,to:250000,fee:3500},{from:250001,to:null,fee:5000}]});
  if(process.env.SHIP_SHOTS)await page.screenshot({path:'/tmp/nc-shipping-fees.png',fullPage:true});
  // Removing an exception is asked with the area and the company, in the console's own window.
  await page.locator('[data-action="ship-fees"][data-value$="|a-1"]').click();
  await sheet.getByRole('button',{name:'إزالة الاستثناء'}).click();
  const ask=page.locator('#confirm');
  assert.match(await ask.textContent(),/إزالة استثناء .+؟[\s\S]*زاجل/);
  await ask.getByRole('button',{name:'رجوع'}).click();
  assert.equal((await calls()).filter(c=>c.name==='admin_save_shipping_fees').length,1);
  await sheet.getByRole('button',{name:'إزالة الاستثناء'}).click();
  await ask.getByRole('button',{name:'إزالة الاستثناء'}).click();
  await page.waitForFunction(()=>window.shipCalls.filter(c=>c.name==='admin_save_shipping_fees').length===2);
  assert.deepEqual((await calls()).findLast(c=>c.name==='admin_save_shipping_fees').args,{p_captain:'cap-1',p_company:'co-1',p_area:'a-1',p_tiers:[]});
  await sheet.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'شركة جديدة'}).click();
  assert.equal(await sheet.locator('input[name=cod_fee_percent]').count(),0,'no percentage: the fee is by band');
  await sheet.locator('input[name=name]').fill('أرامكس');
  await sheet.getByRole('button',{name:'حفظ الشركة'}).click();
  await page.waitForFunction(()=>window.shipCalls.some(c=>c.name==='admin_save_shipping_company'));
  assert.equal((await calls()).find(c=>c.name==='admin_save_shipping_company').args.p_data.name,'أرامكس');
  // From the company's table, the geographic settings open on the map with the correct filter.
  await page.getByRole('button',{name:/مناطق الشركة/}).click();
  await page.getByRole('heading',{name:'خريطة التوصيل'}).waitFor();
  await page.locator('.area-row').filter({hasText:'الشهباء'}).waitFor();
  assert.equal(await page.locator('.area-row').count(),1);
  assert.deepEqual(await page.locator('.filter-chips .filter-chip b').allInnerTexts(),['شحن','زاجل'],'the filters are chips over the list');
  await page.getByRole('button',{name:'مسح الفلاتر'}).click();
  await page.locator('.area-row').filter({hasText:'الفرقان'}).waitFor();
  const day=page.locator('[data-filter=coverageDay]');
  await day.selectOption('6');
  assert.equal(await page.locator('.area-row').count(),1);
  assert.match(await page.locator('.area-row').innerText(),/مسار الحديقة[\s\S]*السبت، الأربعاء[\s\S]*عند الباب/);
  if(process.env.SHIP_SHOTS)await page.screenshot({path:'/tmp/area-map.png'});
  await page.getByRole('button',{name:'مسح الفلاتر'}).click();
  // The same full-admin coverage route opens Express settings. Simulate a disabled
  // transport and a failed save, without leaking unrelated changes into a retry.
  await page.getByRole('button',{name:/إعدادات التوصيل السريع/}).click();
  const express=page.locator('.ex-dialog');
  await express.locator('[data-area="a-2"]').waitFor();
  assert.equal(await express.locator('[data-area="a-1"]').count(),0,'shipping excluded');
  await express.locator('[data-area="a-2"]').click();
  assert.equal(await express.locator('#ex-pause').count(),0,'no global action next to the area switch');
  assert.match(await express.locator('#ex-window').innerText(),/21:00/);
  assert.equal(await express.locator('[name=closes]').inputValue(),'00:00');
  assert.ok(await express.locator('[name=messages]').isDisabled());
  await express.locator('[name=duration]').fill('١٢٠');
  await express.locator('[name=factor]').fill('١٫٥');
  assert.match(await express.locator('#ex-price').textContent(),/7,000.*10,500.*3,500/);
  assert.match(await express.locator('#ex-window').textContent(),/22:00/);
  assert.equal((await calls()).filter(c=>c.name==='express_admin').length,1,'no extra reads to choose an area or recalculate');
  const saveExpress=express.locator('button[type=submit]');
  await saveExpress.click();
  await express.getByText('تعذّر حفظ المنطقة التجريبية').waitFor();
  // Written in Latin digits as it is typed, like every field for numbers (console-digits-browser.cjs).
  assert.equal(await express.locator('[name=duration]').inputValue(),'120');
  await saveExpress.click();
  await express.getByText('حُفظت إعدادات الفرقان').waitFor();
  const saves=(await calls()).filter(c=>c.name==='express_admin'&&c.args.p_action==='save');
  assert.equal(saves.length,2);
  const payload=saves[1].args.p_data;
  assert.deepEqual(payload,saves[0].args.p_data);
  assert.equal(payload.updated,'r2');
  assert.equal(payload.closes,1440);
  assert.equal(payload.factor,1.5);
  assert.equal(payload.duration,120);
  assert.equal(payload.area,'a-2');
  for(const k of ['contact','support','events','reminder','messages','pin_required','require_fast','require_regular'])
    assert.ok(!Object.hasOwn(payload,k),'disabled setting preserved: '+k);
  await express.locator('#ex-close').click();

  await page.getByRole('button',{name:'حلب',exact:true}).click();
  await page.getByRole('button',{name:'منطقة جديدة',exact:true}).click();
  await sheet.getByRole('radio',{name:'شحن عبر شركة'}).waitFor();
  assert.equal(await sheet.locator('select[name=province_id]').inputValue(),'p-1','the current province is preselected');
  assert.equal(await sheet.locator('select[name=shipping_company_id]').isVisible(),false);
  await sheet.getByLabel('اسم المنطقة',{exact:true}).fill('بستان الزهرة');
  await sheet.getByRole('radio',{name:'شحن عبر شركة'}).check();
  await sheet.locator('select[name=shipping_company_id]').selectOption('co-1');
  await sheet.locator('select[name=captain_id]').selectOption('cap-1');
  await sheet.locator('[name=shipping_fee]').fill('12000');
  await sheet.locator('[name=officer_fee]').fill('2500');
  assert.ok(await sheet.getByText('شرائح الكابتن مع الشركة').isVisible());
  await sheet.getByRole('checkbox',{name:'استثناء لهذه المنطقة'}).check();
  await sheet.locator('[data-coverage-bands] [data-band]').first().locator('[name=fee]').fill('2000');
  await page.evaluate(()=>{window.failCoverageOnce=true;});
  await sheet.getByRole('button',{name:'حفظ المنطقة'}).click();
  await sheet.getByRole('alert').getByText('تعذّر الاتصال').waitFor();
  assert.equal(await sheet.locator('[name=shipping_fee]').inputValue(),'12000');
  assert.equal(await sheet.getByLabel('اسم المنطقة',{exact:true}).inputValue(),'بستان الزهرة');
  await sheet.getByRole('button',{name:'حفظ المنطقة'}).click();
  await page.locator('.area-row').filter({hasText:'بستان الزهرة'}).waitFor();
  const shippingSaves=(await calls()).filter(c=>c.name==='admin_save_area_coverage');
  assert.deepEqual(shippingSaves[0].args,shippingSaves[1].args,'retry keeps the same id, terms and revision');
  const [shipped]=shippingSaves[1].args.p_areas;
  assert.deepEqual([shipped.province_id,shipped.fulfillment_mode,shipped.shipping_company_id,shipped.captain_id,shipped.delivery_fee,shipped.officer_fee],
    ['p-1','shipping','co-1','cap-1',12000,2500]);
  assert.deepEqual(shipped.tiers,[{from:0,to:100000,fee:2000},{from:100001,to:null,fee:3500}]);

  await page.setViewportSize({width:375,height:720});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.getByRole('button',{name:'منطقة جديدة',exact:true}).click();
  await sheet.getByRole('radio',{name:'توصيل بكابتن'}).check();
  await sheet.getByLabel('اسم المنطقة',{exact:true}).fill('منطقة توصيل جديدة');
  await sheet.locator('select[name=captain_id]').selectOption('cap-1');
  await sheet.locator('[name=delivery_fee]').fill('0');
  await sheet.locator('[name=coverage_city]').fill('مدينة تجريبية');
  await sheet.locator('[name=city_only]').check();
  await sheet.locator('[name=delivery_days][value="2"]').check();
  if(process.env.SHIP_SHOTS)await page.screenshot({path:'/tmp/area-editor.png'});
  assert.equal(await sheet.locator('select[name=shipping_company_id]').isVisible(),false);
  assert.equal(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth),true,'the editor fits a mobile viewport');
  assert.equal(await sheet.locator('[data-coverage-delivery]').evaluate(el=>getComputedStyle(el).animationName),'none');
  await sheet.getByRole('button',{name:'حفظ المنطقة'}).click();
  await page.locator('.area-row').filter({hasText:'منطقة توصيل جديدة'}).waitFor();
  const [delivery]=(await calls()).filter(c=>c.name==='admin_save_area_coverage').at(-1).args.p_areas;
  assert.equal(delivery.fulfillment_mode,'delivery');
  assert.equal(delivery.delivery_fee,0);
  assert.deepEqual(delivery.delivery_days,[2]);
  assert.equal(delivery.city_only,true);
  assert.equal(delivery.coverage_city,'مدينة تجريبية');
  assert.equal('shipping_company_id' in delivery,false);

  await page.getByRole('button',{name:'تعديل مجموعة مناطق'}).click();
  await sheet.getByRole('checkbox',{name:/الفرقان/}).check();
  await sheet.getByRole('radio',{name:'توصيل بكابتن'}).check();
  await sheet.locator('select[name=captain_id]').selectOption('cap-1');
  await sheet.locator('[name=delivery_fee]').fill('8100');
  await sheet.getByRole('checkbox',{name:/أؤكد تطبيق الإعداد/}).check();
  await sheet.getByRole('button',{name:'تطبيق على المناطق'}).click();
  await page.waitForFunction(()=>window.shipCalls.filter(c=>c.name==='admin_save_area_coverage').length===4);
  const [bulkUpdate]=(await calls()).filter(c=>c.name==='admin_save_area_coverage').at(-1).args.p_areas;
  assert.equal(bulkUpdate.id,'a-2','only the checked area was included');
  assert.equal(bulkUpdate.delivery_fee,8100);
  assert.deepEqual(errors,[],'no page errors');
  console.log('Console shipping route passed orders, filters, hand-off, delivery, the captains shipping balances with a payment against the shipping balance, fees, company settings and unified coverage on desktop and mobile.');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
