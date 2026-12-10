// Door delivery and Sham Cash payments in the console (owner batch, 2 December 2026; server 20261202150000), against a
// synthetic server: the settings card and its editor, a captain's Sham Cash code, payment and door flags in the orders
// list with their filters sent to the server, the order's delivery and payment block, and the finance breakdown.
// Usage: node scripts/build-web.cjs && node tests/console-payments-browser.cjs [screenshots dir]
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
let authChanged,financeReader=false;
window.switchToFinanceReader=()=>{
 financeReader=true;
 session.user={id:'f0000000-0000-4000-8000-123456789013',email:'reader@example.test'};
 authChanged('SIGNED_IN',session);
};
window.calls=[];
const answer=data=>Promise.resolve({data,error:null}),failure=message=>Promise.resolve({data:null,error:{message}});
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const P=uuid(900),A=uuid(901),C1=uuid(1),W1=uuid(3);
const settings={supervisor_min:5,supervisor_max:15,door_delivery_enabled:false,door_delivery_fee:0,shamcash_enabled:false,
 delivery_payment_methods:['cash'],shipping_payment_methods:['cash','shamcash_prepaid'],shipping_shamcash_code:null,shipping_shamcash_name:null};
let account=null;
const base={customer_address:'المزة، شارع 1',province_id:P,province:'دمشق',area_id:A,area:'المزة',created_at:'2026-12-02T08:00:00Z',status_at:'2026-12-02T08:00:00Z',order_source:'marketer_app',
 captain_id:C1,captain:'سامي',captain_phone:'0944000001',team_no:7,team:'فريق الشام',team_code:'SHAM2026',marketer:'ميرا',items_count:1,products:[{name:'ورد',qty:1}]};
const pay=(delivery_mode,method,status,door_fee=0,extra={})=>({delivery_mode,door_fee,area_fee:5000,method,status,paid_at:status==='paid'?'2026-12-02T09:00:00Z':null,changed_at:null,
 door_address:delivery_mode==='door'?{street:'المزة، شارع الفيلات',building:'12',floor:'3',landmark:'قرب الفرن'}:null,...extra});
const orders=[
 {...base,id:'o1',order_no:201,status:'in_delivery',customer_name:'سلمى',customer_phone:'0933111111',total:56500,items_total:50000,delivery_fee:6500,payment:pay('door','shamcash_prepaid','awaiting',1500)},
 {...base,id:'o2',order_no:202,status:'delivered',customer_name:'ريم',customer_phone:'0933222222',total:55000,items_total:50000,delivery_fee:5000,payment:pay('street','shamcash_prepaid','paid')},
 {...base,id:'o3',order_no:203,status:'assigned',customer_name:'هبة',customer_phone:'0933333333',total:56500,items_total:50000,delivery_fee:6500,payment:pay('door','shamcash_cod','due',1500,{changed_at:'2026-12-02T10:00:00Z'})},
 {...base,id:'o4',order_no:204,status:'assigned',customer_name:'منى',customer_phone:'0933444444',total:55000,items_total:50000,delivery_fee:5000,payment:pay('street','cash','due')}
];
const details=o=>({...o,area_fee:5000,area_captain:'سامي',warehouse:'مستودع المزة',reserved:true,member_status:'approved',supervisor:{name:'سلمى',phone:'0911000001'},manager:null,deputy:null,
 items:[{id:'i'+o.id,product_id:uuid(10),name:'ورد',qty:1,unit_price:50000,list_price:50000,line_total:50000,admin_price:45000,supervisor_share:2000,marketer_price:47000,marketer_profit:3000,cost:20000,manager_share:0,deputy_share:0}],
 breakdown:{items_total:50000,delivery_fee:o.delivery_fee,total:o.total,product_value:45000,cost:20000,supervisor:2000,marketer:3000,manager:0,deputy:0,company_net:20000},
 events:[{status:o.status,note:o.payment.changed_at?'غيّر الكابتن سامي طريقة الدفع: شام كاش مسبقاً ← شام كاش عند الاستلام':'اعتماد تلقائي وإسناد حسب المنطقة؛ توصيل لباب المنزل (+1500)',by:null,at:'2026-12-02T10:00:00Z'}],
 price_requests:[],ledger:[],can:{edit:true,cancel:true,reassign:true,change_marketer:true}});
const breakdown={from:'2026-11-03',to:'2026-12-02',awaiting:1,
 methods:[{method:'cash',label:'نقداً عند الاستلام',orders:5,company:250000,wages:25000,door_fees:0,received:275000},
  {method:'shamcash_cod',label:'شام كاش عند الاستلام',orders:2,company:100000,wages:13000,door_fees:3000,received:113000},
  {method:'shamcash_prepaid',label:'شام كاش مسبقاً',orders:1,company:50000,wages:5000,door_fees:0,received:55000}],
 totals:{orders:8,company:400000,wages:43000,door_fees:3000,door_orders:2,received:443000,cash:275000,shamcash:168000},
 captains:[{captain_id:C1,name:'سامي',awaiting:1,totals:{orders:8,company:400000,wages:43000,door_fees:3000,door_orders:2,received:443000,cash:275000,shamcash:168000}}]};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:callback=>{authChanged=callback;return {};},stopAutoRefresh:()=>{}},
 from:table=>{const rows={captains:[{id:C1,name:'سامي',active:true,warehouse_id:W1,phone:'0944000001'}],warehouses:[{id:W1,name:'مستودع المزة'}],captain_balances:[{captain_id:C1,name:'سامي',balance:150000,delivered_total:400000,paid_total:250000,fees_total:43000}]}[table]||[];
  const q={then:(ok,err)=>Promise.resolve({data:rows,error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 rpc:(name,args)=>{
  window.calls.push([name,args]);
  if(name==='my_access')return answer(financeReader?{role:'staff',perms:['console:finance:read']}:{role:'full',perms:[]});
  if(name==='console_section_data'&&args.p_section==='finance')return answer({});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[{id:P,name:'دمشق',active:true}],areas:[{id:A,name:'المزة',province_id:P,captain_id:C1,delivery_fee:5000,active:true}],audit:[],teams:[],memberships:[],media:[],settings:{...settings}});
  if(name==='admin_products')return answer([{id:uuid(10),name:'ورد',price:45000}]);
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_team_filters')return answer({supervisors:[],managers:[],deputies:[]});
  if(name==='admin_save_checkout_settings'){if(args.p_door_enabled&&!args.p_door_fee)return failure('حدّد أجرة التوصيل لباب المنزل قبل تفعيله');Object.assign(settings,{door_delivery_enabled:args.p_door_enabled,door_delivery_fee:args.p_door_fee},args.p_shamcash_enabled==null?{}:{shamcash_enabled:args.p_shamcash_enabled});return answer({door_enabled:settings.door_delivery_enabled,door_fee:settings.door_delivery_fee,shamcash_enabled:settings.shamcash_enabled,prepaid_ready:null});}
  if(name==='admin_save_payment_settings'){
   if(!args.p_delivery.length||!args.p_shipping.length)return failure('أبقِ طريقة دفع واحدة على الأقل لكل نوع من الطلبات');
   if(args.p_shipping.length===1&&args.p_shipping[0]==='shamcash_prepaid'&&!args.p_shipping_code)return failure('أضف رمز شام كاش لطلبات الشحن قبل جعل الدفع المسبق طريقتها الوحيدة');
   Object.assign(settings,{delivery_payment_methods:args.p_delivery,shipping_payment_methods:args.p_shipping,shipping_shamcash_code:args.p_shipping_code,shipping_shamcash_name:args.p_shipping_code?args.p_shipping_name:null,
    shamcash_enabled:args.p_delivery.some(m=>m!=='cash')});
   return answer({delivery_methods:settings.delivery_payment_methods,shipping_methods:settings.shipping_payment_methods,shipping_code:settings.shipping_shamcash_code,shipping_account_name:settings.shipping_shamcash_name});
  }
  if(name==='admin_captain_payment_accounts')return answer(account?[account]:[]);
  if(name==='admin_save_captain_payment_account'){account={captain_id:args.p_captain,code:args.p_code,account_name:args.p_name,updated_at:'2026-12-02T11:00:00Z'};return answer(account);}
  if(name==='admin_payment_breakdown'){
   if(financeReader)return new Promise(resolve=>{
    window.releaseFinanceReader=()=>resolve({data:{methods:[],totals:{}},error:null});
   });
   return answer(breakdown);
  }
  if(name==='admin_user_directory')return answer({role:'captain',total:1,offset:0,limit:50,rows:[{id:C1,name:'سامي',phone:'0944000001',active:true,warehouse:'مستودع المزة',areas:1,due:150000}],counts:{captain:1}});
  if(name==='admin_user_details')return answer({role:'captain',id:C1,name:'سامي',phone:'0944000001',active:true,linked:true,warehouse:{name:'مستودع المزة',province:'دمشق'},account:{due:150000,delivered_total:400000,fees_total:43000,paid_total:250000,delivered:8},open_orders:2,areas:[{name:'المزة',province:'دمشق',fee:5000,active:true}],payments:[]});
  if(name==='admin_order_directory'){
   const f=args.p_filters,rows=orders.filter(o=>(!f.payment_method||o.payment.method===f.payment_method)&&(!f.payment_status||o.payment.status===f.payment_status)&&(!f.delivery_mode||o.payment.delivery_mode===f.delivery_mode));
   return answer({total:rows.length,amount:rows.reduce((a,o)=>a+o.total,0),offset:args.p_offset,limit:args.p_limit,rows,facets:{all:4,waiting:0,new:0,assigned:2,in_delivery:1,followup:0,delivered:1,cancelled:0,returned:0,pricing:0,stale:0}});
  }
  if(name==='admin_order_details')return answer(details(orders.find(o=>o.id===args.p_order)));
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;
(async()=>{
 const root=path.resolve('dist'),out=path.resolve(process.argv[2]||'test-results/console-payments');
 await fs.mkdir(out,{recursive:true});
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
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  const sheet=page.locator('#sheet'),rows=page.locator('#page .orders-table tbody tr');
  const lastCall=name=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).pop()?.[1],name);
  const shot=name=>page.screenshot({path:path.join(out,name+'.png'),fullPage:false});

  // 1) Settings: door delivery off and cash only for delivery orders; shipping offers cash to the company and prepaid,
  // which waits for the administration's code. The door editor refuses a door option without a fee, then saves.
  await page.goto(origin+'/console#settings');
  const card=page.getByTestId('checkout-settings');
  await card.waitFor();
  assert.match(await card.textContent(),/التوصيل لباب المنزل[\s\S]*غير متاح[\s\S]*الدفع في طلبات التوصيل[\s\S]*نقداً عند الاستلام[\s\S]*الدفع في طلبات الشحن[\s\S]*نقداً لشركة الشحن[\s\S]*شام كاش مسبقاً[\s\S]*لم يُضف · الدفع المسبق للشحن معطّل/);
  await card.getByRole('button',{name:'ضبط التوصيل لباب المنزل'}).click();
  await sheet.locator('[name=door_delivery_enabled]').check();
  assert.equal(await sheet.locator('[name=shamcash_enabled]').count(),0,'payment methods have their own editor');
  await sheet.locator('button[type=submit]').click();
  await sheet.locator('#form-error',{hasText:'حدّد أجرة'}).waitFor();
  await sheet.locator('[name=door_delivery_fee]').fill('1500');
  await shot('console-checkout-settings-editor');
  await sheet.locator('button[type=submit]').click();
  await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  assert.deepEqual(await lastCall('admin_save_checkout_settings'),{p_door_enabled:true,p_door_fee:1500,p_shamcash_enabled:null});
  await page.waitForFunction(()=>/متاح · أجرة إضافية/.test(document.querySelector('[data-testid="checkout-settings"]')?.textContent||''));

  // The payment options shown in the apps: each kind keeps one method at least; prepaid-only shipping needs the code.
  await card.getByRole('button',{name:'خيارات الدفع'}).click();
  await sheet.getByTestId('shipping-methods-field').waitFor();
  assert.equal(await sheet.locator('[name=shipping_shamcash_cod]').count(),0,'no Sham Cash on delivery for shipping');
  await sheet.locator('[name=delivery_cash]').uncheck();
  await sheet.locator('button[type=submit]').click();
  await sheet.locator('#form-error',{hasText:'طريقة دفع واحدة'}).waitFor();
  for(const m of ['delivery_cash','delivery_shamcash_cod','delivery_shamcash_prepaid'])await sheet.locator(`[name=${m}]`).check();
  await sheet.locator('[name=shipping_cash]').uncheck();
  await sheet.locator('button[type=submit]').click();
  await sheet.locator('#form-error',{hasText:'أضف رمز شام كاش'}).waitFor();
  await sheet.locator('[name=shipping_code]').fill('SC-SHIP-9001');
  await sheet.locator('[name=shipping_name]').fill('NatureCare');
  await shot('console-payment-settings-editor');
  await sheet.locator('button[type=submit]').click();
  await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  assert.deepEqual(await lastCall('admin_save_payment_settings'),{p_delivery:['cash','shamcash_cod','shamcash_prepaid'],p_shipping:['shamcash_prepaid'],p_shipping_code:'SC-SHIP-9001',p_shipping_name:'NatureCare'});
  await page.waitForFunction(()=>/SC-SHIP-9001/.test(document.querySelector('[data-testid="checkout-settings"]')?.textContent||''));
  assert.match(await card.getByTestId('delivery-methods').textContent(),/نقداً عند الاستلام[\s\S]*شام كاش عند الاستلام[\s\S]*شام كاش مسبقاً/);
  assert.doesNotMatch(await card.getByTestId('shipping-methods').textContent(),/نقداً/,'shipping is prepaid only now');
  await card.scrollIntoViewIfNeeded();await shot('console-checkout-settings');

  // 2) A captain's Sham Cash code from his details.
  await page.goto(origin+'/console#staff');
  await page.getByRole('button',{name:'التفاصيل'}).first().click().catch(async()=>{await page.locator('[data-action="users-role"][data-value="captain"]').click();await page.getByRole('button',{name:'التفاصيل'}).first().click();});
  await sheet.getByRole('button',{name:'حساب شام كاش'}).click();
  await sheet.locator('[name=code]').waitFor();
  assert.equal(await sheet.locator('[name=code]').inputValue(),'');
  await sheet.locator('[name=code]').fill('SC-2201-5588');
  await sheet.locator('[name=account_name]').fill('سامي الكابتن');
  await shot('console-captain-shamcash');
  await sheet.locator('button[type=submit]').click();
  await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  assert.deepEqual(await lastCall('admin_save_captain_payment_account'),{p_captain:'00000000-0000-4000-8000-000000000001',p_code:'SC-2201-5588',p_name:'سامي الكابتن'});

  // 3) Orders: door and payment flags, and the filters go to the server with visible chips.
  await page.goto(origin+'/console#orders');
  await rows.filter({hasText:'#201'}).waitFor();
  const flags=async no=>(await rows.filter({hasText:'#'+no}).locator('.status-cell').textContent());
  assert.match(await flags(201),/لباب المنزل[\s\S]*بانتظار الدفع/);assert.match(await flags(202),/مدفوع · شام كاش/);
  assert.match(await flags(203),/لباب المنزل[\s\S]*شام كاش/);assert.doesNotMatch(await flags(204),/شام كاش|لباب المنزل/,'plain cash street orders stay clean');
  await shot('console-orders-payment-flags');
  await page.locator('[data-popover="filters"] > summary').click();
  await page.locator('[data-order-filter="payment_method"]').selectOption('shamcash_prepaid');
  await page.waitForFunction(()=>document.querySelectorAll('#page .orders-table tbody tr').length===2);
  await page.locator('[data-order-filter="payment_status"]').selectOption('awaiting');
  await page.locator('[data-order-filter="delivery_mode"]').selectOption('door');
  await page.waitForFunction(()=>document.querySelectorAll('#page .orders-table tbody tr').length===1);
  const f=await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_order_directory').pop()[1].p_filters);
  assert.deepEqual([f.payment_method,f.payment_status,f.delivery_mode],['shamcash_prepaid','awaiting','door']);
  const chips=await page.locator('.filter-chip').allTextContents();
  for(const text of ['الدفع: شام كاش مسبقاً','حالة الدفع: بانتظار الدفع المسبق','التوصيل: لباب المنزل'])assert.ok(chips.some(c=>c.includes(text)),text);
  await page.keyboard.press('Escape');
  await shot('console-orders-payment-filter');
  await page.getByRole('button',{name:'مسح كل الفلاتر'}).first().click();
  await rows.filter({hasText:'#203'}).waitFor();

  // 4) The order's delivery and payment block (a changed method is pointed out).
  await rows.filter({hasText:'#203'}).getByRole('button').first().click();
  const block=sheet.getByTestId('order-payment');
  await block.waitFor();
  const text=await block.textContent();
  for(const t of ['لباب المنزل','أجرة التوصيل لباب المنزل','شام كاش عند الاستلام','للتحصيل عند الباب','غيّر الكابتن طريقة الدفع','قرب الفرن'])assert.ok(text.includes(t),t);
  await block.scrollIntoViewIfNeeded();await shot('console-order-payment-block');
  await page.keyboard.press('Escape');

  // 5) Finance: the last 30 days by payment method, with the captains under it.
  await page.goto(origin+'/console#finance');
  const stats=page.getByTestId('payment-stats');
  await stats.waitFor();
  await stats.locator('tr[data-method="shamcash_prepaid"]').waitFor();
  assert.match(await stats.textContent(),/نقداً عند الاستلام[\s\S]*275,000[\s\S]*شام كاش[\s\S]*168,000[\s\S]*2 طلب/);
  assert.match(await stats.textContent(),/1 طلب بانتظار الدفع المسبق/);
  await stats.locator('summary').click();
  await stats.locator('.payment-captains tbody tr').first().waitFor();
  await shot('console-finance-payment-stats');

  // 6) A captain's account opens beside the balances on wide screens, with receiving the next payment at hand.
  const balanceRow=page.locator('#main tr[data-finance-row]').first();
  await balanceRow.getByRole('button',{name:'كشف حساب سامي'}).click();
  await page.locator('#sheet.docked[open]').waitFor();
  assert.match(await sheet.locator('.account-balance').textContent(),/المبلغ المطلوب منه[\s\S]*150,000/);
  assert.match(await sheet.locator('.transfer-facts').textContent(),/400,000[\s\S]*250,000/);
  assert.equal(await balanceRow.getAttribute('aria-current'),'true','the open account is marked in the list');
  await sheet.getByRole('button',{name:'استلام دفعة'}).waitFor();
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('.workspace.has-record'));
  // Phones: balances are cards, and the account opens full screen.
  await page.setViewportSize({width:390,height:844});
  await page.locator('#main .record-card[data-finance-row]').first().click();
  await page.locator('#sheet.record[open]').waitFor();
  const box=await sheet.boundingBox();assert.ok(box.width>=389&&box.x<=1,'the account fills the phone screen');
  await sheet.getByRole('button',{name:'رجوع'}).click();await page.waitForFunction(()=>!document.querySelector('#sheet[open]'));
  await page.evaluate(()=>window.switchToFinanceReader());
  await page.waitForFunction(()=>typeof window.releaseFinanceReader==='function');
  assert.equal(await stats.count(),0,'the new session has no figures before its payment breakdown arrives');
  await page.evaluate(()=>window.releaseFinanceReader());
  await stats.waitFor();
  assert.equal(await stats.locator('tbody tr').count(),0);
  assert.deepEqual(errors,[]);
  console.log('console payments browser: settings, Sham Cash code, flags, filters, order block, finance breakdown and captain accounts passed');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
