// Stock holds and supply requests in the production console UI against local, synthetic data: the home rows, the
// stock page's panel (urgent request first, details, seen, fulfilled, cancelled with a reason), held orders, the
// estimate settings, the flag and chip in the orders list and the block inside an order.
// node scripts/build-web.cjs && BROWSER_BINARY=… node tests/console-supply-browser.cjs [screenshots dir]
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');

const fixture=`
 const now=Date.now(),iso=h=>new Date(now+h*36e5).toISOString();
 const attention={settings:{lead_days:3,transit_hours:24},counts:{held_orders:2,open_requests:2,urgent_requests:1},
  holds:[
   {order_id:'o1',order_no:301,status:'assigned',created_at:iso(-30),customer_name:'سلمى الحلبي',captain_id:'c1',captain_name:'سامي',marketer_name:'ميرا',since:iso(-30),eta:iso(20),
    lines:[{product_id:'p1',name:'كريم مرطّب',needed:2,short:2,state:'out',eta:iso(20),eta_basis:'transit',incoming:6,transfer:{id:'t1',transfer_no:42,dispatched_at:iso(-4),status:'in_transit',remaining:6}}]},
   {order_id:'o2',order_no:302,status:'assigned',created_at:iso(-5),customer_name:'نور الهدى',captain_id:'c1',captain_name:'سامي',marketer_name:'هدى',since:iso(-5),eta:iso(70),
    lines:[{product_id:'p2',name:'شامبو بالأعشاب',needed:2,short:1,state:'low',eta:iso(70),eta_basis:'lead',incoming:0,transfer:null}]}],
  requests:[
   {id:'r1',request_no:31,captain_id:'c1',warehouse_id:'w1',captain_name:'سامي',warehouse_name:'مستودع المزة',status:'open',note:'الطلبات بانتظار الكريم',urgent:1,created_at:iso(-2),
    items:[{product_id:'p3',name:'سيروم الورد',qty:4,available:2,pending_qty:0,pending_orders:0,held_orders:0,short:0,incoming:0,urgent:false},
     {product_id:'p1',name:'كريم مرطّب',qty:8,available:0,pending_qty:2,pending_orders:1,held_orders:1,short:2,incoming:6,urgent:true}]},
   {id:'r2',request_no:30,captain_id:'c2',warehouse_id:'w2',captain_name:'نور',warehouse_name:'مستودع حلب',status:'seen',note:null,urgent:0,created_at:iso(-26),
    items:[{product_id:'p2',name:'شامبو بالأعشاب',qty:5,available:1,pending_qty:0,pending_orders:0,held_orders:0,short:0,incoming:0,urgent:false}]},
   {id:'r0',request_no:29,captain_id:'c1',warehouse_id:'w1',captain_name:'سامي',warehouse_name:'مستودع المزة',status:'fulfilled',note:null,urgent:0,created_at:iso(-80),admin_note:'أرسلنا المناقلة 41',
    items:[{product_id:'p3',name:'سيروم الورد',qty:3,available:0,pending_qty:0,pending_orders:0,held_orders:0,short:0,incoming:0,urgent:false}]}]};
 const orders=[
  {id:'o1',order_no:301,status:'assigned',captain_id:'c1',captain:'سامي',customer_name:'سلمى الحلبي',customer_phone:'0933111222',area:'المزة',province:'دمشق',total:95000,delivery_fee:5000,
   created_at:iso(-30),status_at:iso(-30),order_source:'marketer_app',products:[{name:'كريم مرطّب',qty:2}],items_count:2},
  {id:'o3',order_no:300,status:'assigned',captain_id:'c1',captain:'سامي',customer_name:'ريم الخطيب',customer_phone:'0933111223',area:'المزة',province:'دمشق',total:57000,delivery_fee:5000,
   created_at:iso(-40),status_at:iso(-40),order_source:'marketer_app',products:[{name:'سيروم الورد',qty:1}],items_count:1}];
 const session={user:{id:'u1',email:'qa@example.test'},access_token:'fixture'};
 const answer=data=>Promise.resolve({data,error:null});
 window.calls=[];
 window.supabase={createClient:()=>({
  auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
  from:table=>{const rows={captains:[{id:'c1',name:'سامي',active:true,warehouse_id:'w1'},{id:'c2',name:'نور',active:true,warehouse_id:'w2'}],warehouses:[{id:'w1',name:'مستودع المزة'},{id:'w2',name:'مستودع حلب'},{id:'main',name:'الرئيسي',is_main:true}]}[table]||[];
   const q={then:(ok,err)=>answer(rows).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
  rpc:(name,args={})=>{
   window.calls.push([name,args]);
   if(name==='my_access')return answer({role:'full',perms:[]});
   if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
   if(name==='commerce_admin_data')return answer({categories:[],provinces:[{id:'pr',name:'دمشق',active:true}],areas:[],audit:[],teams:[],memberships:[],media:[]});
   if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
   if(name==='admin_attention')return answer({items:[]});
   if(name==='admin_stock_attention')return answer(JSON.parse(JSON.stringify(attention)));
   if(name==='admin_supply_request_action'){
    const q=attention.requests.find(r=>r.id===args.p_id);
    if(args.p_action==='cancel'&&!args.p_note)return Promise.resolve({data:null,error:{message:'اكتب سبب الإلغاء'}});
    q.status={seen:'seen',fulfil:'fulfilled',cancel:'cancelled'}[args.p_action];if(args.p_note)q.admin_note=args.p_note;
    attention.counts.open_requests=attention.requests.filter(r=>r.status==='open'||r.status==='seen').length;
    attention.counts.urgent_requests=attention.requests.filter(r=>(r.status==='open'||r.status==='seen')&&r.urgent).length;
    return answer(q);
   }
   if(name==='admin_save_stock_hold_settings'){attention.settings={lead_days:args.p_lead_days,transit_hours:args.p_transit_hours};return answer(attention.settings);}
   if(name==='admin_inventory_warehouses')return answer([{id:'w1',name:'مستودع المزة',province:'دمشق',captains:'سامي',main:false,products:12,low:3},{id:'w2',name:'مستودع حلب',province:'حلب',captains:'نور',main:false,products:8,low:1}]);
   if(name==='admin_order_directory')return answer({total:orders.length,amount:152000,offset:0,limit:50,rows:orders,facets:{all:2,assigned:2}});
   if(name==='admin_order_details'){const o=orders.find(x=>x.id===args.p_order);return answer({...o,items:[],breakdown:{items_total:o.total-5000,delivery_fee:5000,total:o.total},events:[],price_requests:[],ledger:[],can:{}});}
   return answer([]);
  },
  channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
 })};
`;

(async()=>{
 const root=path.resolve('dist'),out=path.resolve(process.argv[2]||'test-results/console-supply');
 await fs.mkdir(out,{recursive:true});
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'/console.html':pathname);
  if(!file.startsWith(root+path.sep)){res.writeHead(404).end();return;}
  const types={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf'};
  try{const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(bytes);}
  catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port;
  for(const viewport of [{width:1280,height:900,tag:'desktop'},{width:390,height:844,tag:'phone'}]){
   const context=await browser.newContext({serviceWorkers:'block',viewport,locale:'ar'});
   await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?
    r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
   const page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   const sheet=page.locator('#sheet'),main=page.locator('#main');
   const last=name=>page.evaluate(key=>window.calls.filter(c=>c[0]===key).at(-1)?.[1],name);
   const shot=name=>page.screenshot({path:path.join(out,viewport.tag+'-'+name+'.png'),fullPage:viewport.tag==='desktop'});
   await page.goto(origin+'/console#home');
   // Home: one row for the requests (urgent counted), one for the held orders.
   await main.getByText('طلبا توريد من الكباتن · العاجل 1',{exact:true}).waitFor();
   await main.getByText('طلبان بانتظار توفر المخزون',{exact:true}).waitFor();
   await shot('01-home');
   if(viewport.tag==='phone'){
    await main.getByRole('button',{name:'مراجعة الطلبات'}).click();
    await main.locator('#supply-panel').waitFor();
    await page.waitForTimeout(500);await shot('02-requests');
    await main.getByRole('button',{name:/طلبات بانتظار المخزون/}).click();
    await main.getByText('كريم مرطّب: نفد، يلزم 2',{exact:true}).waitFor();
    await page.waitForTimeout(400);await shot('03-holds');
    assert.deepEqual(errors,[]);await context.close();continue;
   }
   await main.getByRole('button',{name:'مراجعة الطلبات'}).click();
   const panel=main.locator('#supply-panel');
   await panel.getByRole('heading',{name:'التوريد ونواقص الطلبات'}).waitFor();
   await panel.getByText('طلب توريد عاجل واحد: طلبات زبائن تنتظر.',{exact:true}).waitFor();
   const first=panel.locator('.supply-request').first();
   assert.match(await first.innerText(),/طلب توريد #31/,'the urgent request leads');
   assert.ok(await first.evaluate(e=>e.classList.contains('urgent')));
   await first.getByText('تفاصيل المنتجات').click();
   const rows=await first.locator('tbody tr').allInnerTexts();
   assert.match(rows[0],/كريم مرطّب/,'urgent product first in the details');
   await page.waitForTimeout(500);await shot('02-requests');
   // Seen, then fulfilled: each call reaches the server and the list follows.
   await first.getByRole('button',{name:'اطّلعت'}).click();
   await page.getByText('سُجّل اطلاعك على طلب التوريد وأُخطر الكابتن.').waitFor();
   assert.deepEqual(await last('admin_supply_request_action'),{p_id:'r1',p_action:'seen',p_note:null});
   await panel.locator('[data-supply="r1"]').getByText('قيد التجهيز',{exact:true}).waitFor();
   // Cancel another one: a reason is required and reaches the captain.
   await panel.locator('[data-supply="r2"]').getByRole('button',{name:'إلغاء الطلب'}).click();
   await sheet.getByRole('heading',{name:'إلغاء طلب التوريد #30'}).waitFor();
   await sheet.getByLabel('سبب الإلغاء (يصل للكابتن)').fill('المنتج متوقف عند المورد');
   await page.waitForTimeout(700);await shot('04-cancel');
   assert.equal(await sheet.getByRole('button',{name:'رجوع'}).count(),1);
   await sheet.getByRole('button',{name:'إلغاء طلب التوريد'}).click();
   await sheet.waitFor({state:'hidden'});
   assert.deepEqual(await last('admin_supply_request_action'),{p_id:'r2',p_action:'cancel',p_note:'المنتج متوقف عند المورد'});
   await panel.locator('[data-supply="r1"]').getByRole('button',{name:'تم التجهيز'}).click();
   await page.getByText('سُجّل تجهيز طلب التوريد وأُخطر الكابتن.').waitFor();
   await main.locator('#supply-panel').getByText('لا طلبات توريد بعد').or(main.locator('#supply-panel .supply-closed')).first().waitFor();
   // Held orders and the order itself.
   await main.locator('#supply-panel').getByRole('button',{name:/طلبات بانتظار المخزون/}).click();
   await main.getByText('كريم مرطّب: نفد، يلزم 2',{exact:true}).waitFor();
   await main.getByText('شامبو بالأعشاب: ينقص 1 من 2',{exact:true}).waitFor();
   await page.waitForTimeout(400);await shot('03-holds');
   await main.locator('.hold-row').first().getByRole('button',{name:'عرض الطلب'}).click();
   await sheet.locator('.stock-hold-block').waitFor();
   await sheet.getByText('مناقلة #42 في الطريق · 6 قطع').waitFor();
   await page.waitForTimeout(700);await shot('05-order-block');
   await sheet.getByRole('button',{name:'إغلاق',exact:true}).first().click();
   await sheet.waitFor({state:'hidden'});
   // Settings: the estimate is saved and shown.
   await main.locator('#supply-panel').getByRole('button',{name:'تقدير التوفر'}).click();
   await main.getByRole('button',{name:'تعديل التقدير'}).click();
   await sheet.getByLabel('ما تراه المسوّقة عند اختيار الانتظار (أيام)').fill('5');
   await sheet.getByLabel('استلام الكابتن بعد تأكيد مسؤول الشحن (ساعات)').fill('36');
   await sheet.getByRole('button',{name:/حفظ/}).first().click();
   await sheet.waitFor({state:'hidden'});
   assert.deepEqual(await last('admin_save_stock_hold_settings'),{p_lead_days:5,p_transit_hours:36});
   // Orders: the flag on the held row only, and the chip that leads to the panel.
   await page.goto(origin+'/console#orders');
   const held=main.locator('[data-row-order="o1"]');
   await held.getByText('بانتظار المخزون',{exact:true}).waitFor();
   assert.equal(await main.locator('[data-row-order="o3"] .stock-hold').count(),0);
   await main.getByRole('button',{name:/بانتظار المخزون/}).first().waitFor();
   await shot('06-orders');
   assert.deepEqual(errors,[]);
   await context.close();
  }
  console.log('Console supply browser: home rows, urgent request first, details, seen, cancel with reason, fulfilled, held orders, order block, estimate settings, orders flag and chip; phone width.');
 }finally{
  await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
