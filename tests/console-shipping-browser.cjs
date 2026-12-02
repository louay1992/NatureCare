// Drive the real administrator Shipping route with isolated responses and recorded calls: orders and filters, a
// stage action, a company, the area setup, and a settlement with its live totals. Rules stay server-side.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
window.DELIVERY_CONFIG=window.DELIVERY_CONFIG||{};
const session={user:{id:'admin-test',email:'admin@example.test'},access_token:'fixture'};
window.shipCalls=[];
const company={id:'co-1',name:'زاجل',active:true,tracking_url:'https://zajil.example/t/{waybill}',remit_days:5,cod_fee_percent:2,cod_fee_flat:500,return_loss_bearer:'captain',notes:'',areas:2,in_flight:1,due_count:2,due_total:300000,overdue_count:1,oldest_due:'2026-11-20T08:00:00Z'};
const order=(id,no,stage,cod,extra={})=>({id,order_no:no,created_at:'2026-12-01T08:00:00Z',customer_name:'<b>ريم</b>',customer_phone:'0933000011',status:'in_delivery',stage,waybill_no:stage==='awaiting_handoff'?null:'ZJ-'+no,cod_state:cod,cod_amount:cod==='not_due'?null:150000,items_total:140000,delivery_fee:10000,officer_fee:3000,company_id:'co-1',company_name:'زاجل',officer_name:'سامي',province:'حلب',area:'الشهباء',tracking_url:stage==='awaiting_handoff'?null:'https://zajil.example/t/ZJ-'+no,...extra});
// 20261202210000: a cash order keeps the collection fee inside its total; a prepaid one waits for the administration.
const rows=[order('o-1',101,'awaiting_confirmation','not_due',{expected_fee:3500,collection_fee:3500,total:153500,payment_method:'cash',payment_status:'due'}),order('o-2',102,'in_transit','not_due',{expected_fee:3500}),order('o-3',103,'delivered_by_carrier','due_from_carrier',{expected_fee:3500}),order('o-4',104,'delivered_by_carrier','due_from_carrier',{expected_fee:null}),
 order('o-5',105,'awaiting_handoff','not_due',{status:'assigned',expected_fee:0,collection_fee:0,total:150000,payment_method:'shamcash_prepaid',payment_status:'awaiting'})];
const fees=[{captain_id:'cap-1',captain_name:'سامي',company_id:'co-1',company:'زاجل',updated_at:'2026-12-01T10:00:00Z',updated_by_admin:false,
 tiers:[{from:0,to:100000,fee:1500},{from:100001,to:null,fee:3500}],areas:[{area_id:'a-1',name:'الشهباء',province:'حلب'},{area_id:'a-3',name:'السبيل',province:'حلب'}],
 exceptions:[{area_id:'a-1',name:'الشهباء',province:'حلب',tiers:[{from:0,to:null,fee:2000}],updated_at:'2026-12-01T10:00:00Z',updated_by_admin:true}]}];
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:()=>{const q={then:(ok,err)=>Promise.resolve({data:[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq','in','or','gte','lte','lt','gt','abortSignal','maybeSingle','neq','is','not'])q[k]=()=>q;return q;},
 rpc:async(name,args)=>{
  let data=[];
  if(name==='my_access')data={role:'full'};
  if(name==='subscription_access')data={schema:1,allowed:true,configured:false};
  if(name==='commerce_admin_data')data={categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[]};
  if(name==='commerce_operations_summary')data={waiting:[],waiting_count:0,reservations:[]};
  if(name==='earnings_admin_overview')data={withdrawals:[],captains:[],settings:{},totals:{},negative:[]};
  if(name==='admin_shipping_overview')data={companies:[company],officer_fees:[{captain_id:'cap-1',name:'سامي',orders:2,total:6000,order_ids:['o-3','o-4']}],reimbursements:[{captain_id:'cap-1',name:'نور',orders:1,total:40000,order_ids:['o-8']}],return_losses:[{captain_id:'cap-1',name:'سامي',orders:1,total:25000,order_ids:['o-9']}],stages:{}};
  if(name==='admin_shipping_orders'){window.shipCalls.push({name,args});const f=args.p_filters;const list=rows.filter(r=>(!f.company||r.company_id===f.company)&&(!f.stage||r.stage===f.stage)&&(!f.cod||r.cod_state===f.cod)&&(!f.search||String(r.order_no)===f.search));data={total:list.length,offset:0,rows:list};}
  if(name==='admin_shipping_coverage')data={captains:[{id:'cap-1',name:'سامي'}],provinces:[{id:'p-1',name:'حلب',active:true,areas:[{id:'a-1',name:'الشهباء',active:true,mode:'shipping',company_id:'co-1',captain_id:'cap-1',captain_name:'سامي',delivery_fee:10000,officer_fee:3000},{id:'a-2',name:'الفرقان',active:true,mode:'delivery',company_id:null,captain_id:null,captain_name:null,delivery_fee:7000,officer_fee:0}]}]};
  if(name==='admin_shipping_settlements')data={rows:[{id:'s-1',settlement_no:7,company_name:'زاجل',received_on:'2026-11-28',orders:3,gross_amount:450000,fees_total:10000,expected_net:440000,received_amount:430000,difference:-10000,created_by:'admin@example.test'}]};
  if(name==='admin_shipping_fees')data=fees;
  if(['admin_save_shipping_company','admin_set_fulfillment','admin_record_carrier_settlement','shipping_deliver','admin_save_shipping_fees','captain_confirm_payment'].includes(name)){window.shipCalls.push({name,args});data=name==='admin_set_fulfillment'?1:name==='admin_save_shipping_fees'?fees:'x';}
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
  assert.equal(await page.locator('#page tbody tr').count(),5);
  assert.equal(await page.locator('#page b',{hasText:'ريم'}).count(),0,'customer names are escaped');
  assert.ok(await page.getByText('مستحقة على الشركة').first().isVisible(),'company summary card');
  assert.equal(await page.locator('a[href="https://zajil.example/t/ZJ-102"]').count(),1,'tracking link');
  if(process.env.SHIP_SHOTS)await page.screenshot({path:'/tmp/nc-shipping-orders.png',fullPage:true});

  // the order sheet shows the journey and the amounts; a phone shows cards without sideways scrolling
  await page.locator('tr',{hasText:'#103'}).getByRole('button',{name:'إجراء'}).click();
  await sheet.locator('.ship-journey').waitFor();
  assert.equal(await sheet.locator('.ship-journey li.is-current').innerText(),'تم التسليم');
  assert.ok(await sheet.getByText('المبلغ على الشركة').isVisible());
  if(process.env.SHIP_SHOTS)await page.screenshot({path:'/tmp/nc-shipping-sheet.png'});
  await sheet.getByRole('button',{name:'إلغاء'}).or(sheet.getByRole('button',{name:'إغلاق'})).first().click();
  await page.setViewportSize({width:390,height:840});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'no sideways scroll on a phone');
  assert.ok(await page.locator('#page td[data-label="الزبون"]').first().isVisible(),'cells carry their labels as cards');
  if(process.env.SHIP_SHOTS)await page.screenshot({path:'/tmp/nc-shipping-mobile.png',fullPage:true});
  await page.setViewportSize({width:1280,height:840});
  await page.locator('[data-ship-filter=search]').fill('103');await page.waitForTimeout(600);
  assert.equal(await page.locator('#page tbody tr').count(),1);
  await page.locator('[data-ship-filter=search]').fill('');await page.waitForTimeout(600);

  // before the hand-over the officer's app does the work: the console explains it and offers no form
  await page.locator('tr',{hasText:'#101'}).getByRole('button',{name:'إجراء'}).click();
  assert.ok(await sheet.getByText(/يتولّى مسؤول الشحن التواصل مع الزبون/).isVisible());
  assert.equal(await sheet.locator('input[name=waybill]').count(),0);
  // every amount: products, shipping, the collection fee on both, the total the company collects in cash
  const facts=await sheet.locator('.ship-facts').innerText();
  assert.match(facts,/رسوم التحصيل على الزبون\s*3,500 ل\.س/);assert.match(facts,/على المنتجات والشحن معاً \(150,000 ل\.س\)/);
  assert.match(facts,/إجمالي الطلب\s*153,500 ل\.س/);assert.match(facts,/نقداً لشركة الشحن عند الاستلام/);assert.match(facts,/المبلغ على الشركة\s*153,500 ل\.س/);
  assert.doesNotMatch(facts,/رسوم التحصيل المتوقعة/,'the stored fee replaces the expected one');
  await sheet.getByRole('button',{name:'إغلاق'}).first().click();

  // prepaid by Sham Cash to the administration: nothing for the company, and the administration confirms the payment here
  assert.match(await page.locator('tr',{hasText:'#105'}).innerText(),/بانتظار الدفع المسبق/);
  await page.locator('tr',{hasText:'#105'}).getByRole('button',{name:'إجراء'}).click();
  await sheet.getByTestId('ship-confirm-payment').waitFor();
  const prepaidFacts=await sheet.locator('.ship-facts').innerText();
  assert.match(prepaidFacts,/رسوم التحصيل على الزبون\s*0 ل\.س\s*لا تُحسب مع الدفع المسبق بشام كاش؛ تُضاف إذا تغيّرت طريقة الدفع إلى نقداً لشركة الشحن/);assert.match(prepaidFacts,/المبلغ على الشركة\s*لا شيء · مدفوع مسبقاً/);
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

  // settlements: live totals then one call with the picked orders and their fees
  await page.getByRole('tab',{name:/التسويات/}).click();
  await page.getByText('كشوف التسوية').waitFor();
  assert.ok(await page.getByText('أجور مسؤولي الشحن غير المدفوعة').isVisible());
  assert.ok(await page.getByText('تعويض المرتجعات على الشركة').isVisible());
  if(process.env.SHIP_SHOTS)await page.screenshot({path:'/tmp/nc-shipping-settlements.png',fullPage:true});
  await page.locator('tr',{hasText:'زاجل'}).first().getByRole('button',{name:'تسجيل تحويل'}).click();
  await sheet.locator('input[name=received]').fill('290000');
  const totals=await sheet.locator('[data-ship-totals]').innerText();
  assert.match(totals,/المتوقع/);
  assert.equal(await sheet.locator('input[name=fee-o-3]').inputValue(),'3500','the fee comes from the order\'s own band');
  await sheet.getByRole('button',{name:'تسجيل التحويل'}).click();
  assert.match(await sheet.locator('[data-ship-error]').innerText(),/#104/,'an order no band covers needs its fee typed');
  assert.ok(!(await calls()).some(c=>c.name==='admin_record_carrier_settlement'));
  await sheet.locator('input[name=fee-o-4]').fill('4000');
  await sheet.getByRole('button',{name:'تسجيل التحويل'}).click();
  await page.waitForFunction(()=>window.shipCalls.some(c=>c.name==='admin_record_carrier_settlement'));
  const settle=(await calls()).find(c=>c.name==='admin_record_carrier_settlement').args;
  assert.equal(settle.p_company,'co-1');assert.equal(settle.p_received,290000);assert.deepEqual(settle.p_items.map(i=>i.order_id),['o-3','o-4']);
  assert.deepEqual(settle.p_items.map(i=>i.fee),[3500,4000]);

  // setup: a company and an area type
  await page.getByRole('tab',{name:/الشركات والمناطق/}).click();
  await page.getByText('نوع التنفيذ حسب المحافظة والمنطقة').waitFor();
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
  await page.getByRole('button',{name:'شركة جديدة'}).click();
  assert.equal(await sheet.locator('input[name=cod_fee_percent]').count(),0,'no percentage: the fee is by band');
  await sheet.locator('input[name=name]').fill('أرامكس');
  await sheet.getByRole('button',{name:'حفظ الشركة'}).click();
  await page.waitForFunction(()=>window.shipCalls.some(c=>c.name==='admin_save_shipping_company'));
  assert.equal((await calls()).find(c=>c.name==='admin_save_shipping_company').args.p_data.name,'أرامكس');
  await page.locator('summary',{hasText:'حلب'}).click();
  await page.getByRole('button',{name:'تعيين نوع التنفيذ'}).click();
  await sheet.getByRole('button',{name:'تطبيق'}).click();
  assert.match(await sheet.locator('[data-ship-error]').innerText(),/شركة الشحن/,'company is required for shipping');
  await sheet.locator('select[name=company]').selectOption('co-1');await sheet.locator('select[name=officer]').selectOption('cap-1');
  await sheet.locator('input[name=delivery_fee]').fill('12000');
  await sheet.getByRole('button',{name:'تطبيق'}).click();
  await page.waitForFunction(()=>window.shipCalls.some(c=>c.name==='admin_set_fulfillment'));
  const fulfil=(await calls()).find(c=>c.name==='admin_set_fulfillment').args;
  assert.deepEqual([fulfil.p_province,fulfil.p_mode,fulfil.p_company,fulfil.p_officer,fulfil.p_delivery_fee,fulfil.p_areas],['p-1','shipping','co-1','cap-1',12000,['a-1','a-2']]);
  assert.deepEqual(errors,[],'no page errors');
  console.log('Console shipping route passed orders, filters, hand-off, delivery, settlement totals and fees, company and area setup.');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
