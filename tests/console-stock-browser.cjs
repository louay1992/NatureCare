// Exercise the production console UI against local, synthetic data.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const Excel=require('exceljs');
const {chromium}=require('playwright');

const fixture=`
 const catalog=Array.from({length:521},(_,i)=>({
   product_id:'p'+(i+1),name:'منتج '+String(i+1).padStart(3,'0'),code:'SKU'+(i+1),
   category:i<500?'عناية':'تجميلي',qty:i+1,reserved:2,stock_state:'ok',available:i-1,last_movement:null
 }));
 const warehouse={id:'w1',name:'مستودع المزة',province:'دمشق',captains:'كابتن المزة',main:false,products:521,low:2};
 const mainWarehouse={id:'main',name:'المستودع الرئيسي',is_main:true};
 const transfers=[];
 const quick_count={enabled:true,revision:1};
 const invoices=[{id:'cap1',invoice_no:101,warehouse_id:'w1',warehouse_name:warehouse.name,reference:'CAP-101',source:'المورد',received_on:'2026-11-28',
   submitter_name:'كابتن المزة',submitted_by_admin:false,status:'pending',created_at:'2026-11-29T08:00:00Z',lines:1,items:[{product_id:'p521',name:'منتج 521',qty:5}]}];
 window.showCaptainInvoice=false;
 const session={user:{id:'u1',email:'qa@example.test'},access_token:'fixture'};
 const answer=data=>Promise.resolve({data,error:null});
 window.calls=[];
 window.supabase={createClient:()=>({
  auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
  from:table=>{const q={then:(ok,err)=>answer(table==='warehouses'?[warehouse,mainWarehouse]:table==='captains'?[{id:'captain',name:'كابتن المزة',active:true,warehouse_id:'w1'}]:[]).then(ok,err)};
    for(const key of ['select','order','limit','range','eq'])q[key]=()=>q;return q;},
  rpc:(name,args={})=>{
   window.calls.push([name,args]);
   if(name==='my_access')return answer({role:'full'});
   if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
   if(name==='commerce_admin_data')return answer({categories:[{id:'c1',name:'عناية'}],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[]});
   if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
   if(name==='admin_pending_inventory_invoices'){
    const pending=window.showCaptainInvoice?invoices.filter(i=>i.status==='pending'&&!i.submitted_by_admin):[];
    return answer({total:pending.length,rows:pending.slice(args.p_offset,args.p_offset+3)});
   }
   if(name==='admin_stock_attention')return answer({quick_count:{...quick_count},settings:{},holds:[],requests:[],counts:{}});
   if(name==='admin_set_captain_quick_count'){
    if(args.p_revision!==quick_count.revision)return Promise.resolve({error:{message:'تغيّر الإعداد'}});
    if(window.rejectCount){window.rejectCount=false;return Promise.resolve({error:{message:'لم يُحفظ التعديل'}});}
    quick_count.enabled=args.p_enabled;
    quick_count.revision++;
    return answer({...quick_count});
   }
   if(name==='admin_inventory_warehouses')return answer([warehouse]);
   if(name==='admin_low_stock_draft')return answer({threshold:3,warehouse_id:'w1',warehouse:warehouse.name,source_id:'main',source:mainWarehouse.name,total:2,
     captains:[{id:'captain',name:'كابتن المزة'}],items:[{product_id:'p1',name:'منتج 1',available:0,source_available:40,suggested:4},{product_id:'p2',name:'منتج 2',available:2,source_available:1,suggested:2}]});
   if(name==='admin_inventory_page'){
    const rows=catalog.filter(p=>p.name.includes(args.p_search)||p.code.includes(args.p_search)),offset=args.p_offset||0;
    return answer({rows:rows.slice(offset,offset+args.p_limit),total:rows.length});
   }
   if(name==='admin_inventory_movements'){
    return answer({total:1,rows:[{id:'m1',name:'منتج 521',product_id:'p521',kind:'invoice',qty:5,qty_before:516,qty_after:521,
      inventory_invoice_id:'cap1',reference:'CAP-101',created_at:'2026-11-29T08:00:00Z'}]});
   }
   if(name==='stock_transfer_page'){
    const rows=transfers.filter(t=>(!args.p_warehouse||[t.source_id,t.destination_id].includes(args.p_warehouse))&&
      (args.p_status==='all'||args.p_status===t.status)).map(t=>({...t,remaining:t.items[0].remaining,
        differences:t.items[0].damaged+t.items[0].missing+t.items[0].excess}));
    return answer({total:rows.length,rows});
   }
   if(name==='stock_transfer_details')return answer(transfers.find(t=>t.id===args.p_id));
   if(name==='stock_transfer_action'){
    const v=args.p_payload;
    let t=transfers.find(row=>row.id===args.p_id);
    if(args.p_action==='create'){
      t={id:args.p_id,transfer_no:71,source_id:v.source_id,destination_id:'w1',captain_id:v.captain_id,
        source_name:mainWarehouse.name,destination_name:warehouse.name,captain_name:'كابتن المزة',note:v.note,
        items:v.items.map(i=>({product_id:i.product_id,name:catalog.find(p=>p.product_id===i.product_id).name,requested:i.qty,
          prepared:0,shipped:0,remaining:0,received:0,damaged:0,missing:0,excess:0,returned:0,written_off:0})),revision:0,status:'draft',events:[]};
      transfers.push(t);
    }
    if(t.revision!==args.p_revision)return Promise.resolve({error:{message:'تغيّرت المناقلة'}});
    const i=t.items[0];
    if(args.p_action==='prepare'){t.status='ready';i.prepared=v.items[0].qty;}
    if(args.p_action==='dispatch'){
      t.status='in_transit';i.shipped=i.remaining=i.prepared;t.shipping_reference=v.reference;
      t.dispatched_by='qa@example.test';t.dispatched_at='2026-11-29T10:00:00Z';
    }
    if(args.p_action==='receive'){
      t.status='partial';i.received=v.items[0].received;i.damaged=v.items[0].damaged;i.missing=v.items[0].missing;
      i.remaining=i.shipped-i.received-i.damaged-i.missing;t.last_received_by='qa@example.test';
    }
    if(args.p_action==='settle'){
      i[v.bucket]-=v.qty;
      if(v.outcome==='reverse_receipt'){i.remaining+=v.qty;t.status='partial';}
      else{i.written_off+=v.qty;if(!i.damaged&&!i.missing)t.status='completed';}
    }
    t.revision++;
    t.events.unshift({revision:t.revision,action:args.p_action,date:'2026-11-29T10:00:00Z',actor:'qa@example.test',payload:v});
    return answer({id:t.id,revision:t.revision,status:t.status});
   }
   if(name==='inventory_invoice_page')return answer({rows:invoices.filter(i=>!args.p_warehouse||i.warehouse_id===args.p_warehouse),total:invoices.length});
   if(name==='inventory_invoice_products')return answer(catalog.filter(p=>args.p_search.length>=2&&p.name.includes(args.p_search)).slice(0,8)
    .map(p=>({id:p.product_id,name:p.name,code:p.code})));
   if(name==='inventory_submit_invoice'){
    invoices.unshift({id:args.p_id,invoice_no:102,warehouse_id:args.p_warehouse,warehouse_name:warehouse.name,reference:args.p_reference,source:args.p_source,
      received_on:args.p_received_on,submitter_name:'الإدارة',submitted_by_admin:true,status:'pending',lines:args.p_items.length,
      items:args.p_items.map(line=>({...line,name:catalog.find(p=>p.product_id===line.product_id).name}))});
    return answer(args.p_id);
   }
   if(name==='inventory_invoice_details'){
    const i=invoices.find(row=>row.id===args.p_id);
    return answer({...i,items:i.status==='approved'?i.items:i.items.map(line=>{
      const qty=catalog.find(p=>p.product_id===line.product_id).qty;
      return {...line,qty_before:qty,qty_after:qty+line.qty,reserved:2};
    })});
   }
   if(name==='admin_decide_inventory_invoice'){
    const i=invoices.find(row=>row.id===args.p_id);
    i.status=args.p_approve?'approved':'rejected';
    i.items=i.items.map(line=>{
      const product=catalog.find(p=>p.product_id===line.product_id),before=product.qty;
      product.qty+=line.qty;product.available+=line.qty;
      return {...line,qty_before:before,qty_after:product.qty};
    });
    return answer(i.status);
   }
   return answer([]);
  },
  channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
 })};
`;

(async()=>{
 const root=path.resolve('dist');
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'/console.html':pathname);
  if(!file.startsWith(root+path.sep)){res.writeHead(404).end();return;}
  const types={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml'};
  try{const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(bytes);}
  catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:900}});
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?
   r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const sheet=page.locator('#sheet'),main=page.locator('#main');
  const last=name=>page.evaluate(key=>window.calls.filter(c=>c[0]===key).at(-1)?.[1],name);
  await page.goto(origin+'/console#stock');
  const count=main.getByRole('region',{name:'العدّ السريع'});
  await count.getByText('متاح للكباتن').waitFor();
  await count.getByText('إيقاف وإخفاء').click();
  // The buttons take each other's place, and the keyboard stays with them.
  const at=()=>page.evaluate(()=>document.activeElement.textContent);
  assert.equal(await at(),'رجوع');
  await count.getByText('رجوع').click();
  assert.equal(await at(),'إيقاف وإخفاء');
  assert.equal(await last('admin_set_captain_quick_count'),undefined);
  await count.getByText('إيقاف وإخفاء').click();
  await count.getByText('تأكيد الإيقاف').click();
  await count.getByText('مخفي عن الكباتن').waitFor();
  assert.deepEqual(await last('admin_set_captain_quick_count'),{p_enabled:false,p_revision:1});
  await page.evaluate(()=>{window.rejectCount=true;});
  await count.getByText('تفعيل وإظهار').click();
  await count.getByText('لم يُحفظ التعديل').waitFor();
  await count.getByText('تفعيل وإظهار').click();
  await count.getByText('متاح للكباتن').waitFor();
  assert.deepEqual(await last('admin_set_captain_quick_count'),{p_enabled:true,p_revision:2});
  await main.getByRole('button',{name:'عرض المخزون'}).click();
  await main.getByText('منتج 050',{exact:true}).waitFor();
  assert.equal(await main.locator('tbody tr').count(),50);
  await main.getByRole('button',{name:'التالي'}).click();
  await main.getByText('منتج 051',{exact:true}).waitFor();
  assert.equal((await last('admin_inventory_page')).p_offset,50);
  await main.getByRole('searchbox',{name:'البحث باسم المنتج أو رمزه'}).fill('521');
  await main.getByText('منتج 521',{exact:true}).waitFor();
  assert.equal((await last('admin_inventory_page')).p_search,'521');
  await main.getByRole('button',{name:'سجل الحركة'}).click();
  await sheet.getByRole('heading',{name:'حركات منتج 521'}).waitFor();
  await sheet.getByText('516',{exact:true}).waitFor();
  await sheet.getByRole('button',{name:'إغلاق'}).click();
  assert.equal(await main.getByRole('searchbox').inputValue(),'521');
  const download=page.waitForEvent('download');
  await main.getByRole('button',{name:'تصدير النتائج Excel'}).click();
  const file=await download;
  const workbook=new Excel.Workbook();await workbook.xlsx.readFile(await file.path());
  const rows=workbook.worksheets[0];
  assert.equal(rows.rowCount,2);
  assert.equal(rows.getCell('D2').value,'منتج 521');

  await page.locator('.nav-item[href$="#home"]').click();
  const queue=main.getByRole('region',{name:'بحاجة لاعتمادك'});
  assert.equal(await queue.count(),0);
  await page.evaluate(()=>{window.showCaptainInvoice=true;});
  await queue.getByText('#101',{exact:true}).waitFor({timeout:22000});
  assert.ok((await queue.textContent()).includes('كابتن المزة · مستودع المزة'));
  await queue.getByRole('button',{name:'مراجعة الفاتورة'}).click();
  await sheet.getByRole('heading',{name:'فاتورة #101',exact:true}).waitFor();
  // A captain's own invoice is marked as such (captain 3.3.0).
  await sheet.getByText('ذاتية · كابتن',{exact:true}).waitFor();
  assert.ok((await queue.textContent()).includes('فاتورة ذاتية'));
  await sheet.getByRole('button',{name:'اعتماد المخزون'}).click();
  await sheet.getByText('معتمدة',{exact:true}).waitFor();
  assert.deepEqual((await last('admin_decide_inventory_invoice')).p_expected,{p521:521});
  await sheet.getByRole('button',{name:'إغلاق',exact:true}).last().click();
  await queue.waitFor({state:'hidden'});
  await page.locator('.nav-item[href$="#stock"]').click();
  await main.getByRole('button',{name:'الفواتير',exact:true}).click();
  await main.getByText('#101',{exact:true}).waitFor();
  const selfRow=main.locator('tr.self-invoice');
  assert.equal(await selfRow.count(),1,'only the captain invoice is marked as self');
  await selfRow.getByText('ذاتية · كابتن',{exact:true}).waitFor();
  await main.getByRole('button',{name:'فاتورة جديدة'}).click();
  const form=sheet.locator('#inventory-invoice-form');
  assert.equal(await form.locator('[name=warehouse]').inputValue(),'w1');
  await form.locator('[name=reference]').fill('ADM-102');
  await form.locator('[name=source]').fill('شركة اختبار');
  assert.equal(await last('inventory_invoice_products'),undefined);
  assert.equal(await form.locator('[data-add-product]').count(),0);
  await form.locator('[name=productSearch]').fill('5');
  assert.equal(await form.locator('[data-add-product]').count(),0);
  await form.locator('[name=productSearch]').fill('521');
  await form.getByRole('button',{name:/منتج 521/}).click();
  assert.equal(await form.locator('[name=productSearch]').inputValue(),'');
  assert.equal(await form.locator('[data-add-product]').count(),0);
  await form.getByRole('spinbutton',{name:'كمية منتج 521'}).fill('2');
  await form.getByRole('button',{name:'مراجعة الفاتورة'}).click();
  await sheet.getByText('بانتظار الاعتماد',{exact:true}).waitFor();
  await sheet.getByRole('heading',{name:'فاتورة #102',exact:true}).waitFor();
  assert.deepEqual((await last('inventory_submit_invoice')).p_items,[{product_id:'p521',qty:2}]);
  await sheet.getByRole('button',{name:'اعتماد المخزون'}).click();
  await sheet.getByText('معتمدة',{exact:true}).waitFor();
  await sheet.getByText('528',{exact:true}).waitFor();
  await sheet.getByRole('button',{name:'إغلاق',exact:true}).last().click();
  await main.getByRole('button',{name:'المناقلات',exact:true}).click();
  await main.getByText('لا مناقلات بعد',{exact:true}).waitFor();
  assert.equal((await last('stock_transfer_page')).p_warehouse,'w1');
  await main.getByRole('button',{name:'مناقلة جديدة'}).click();
  assert.equal(await sheet.getByLabel('الكابتن ومستودع الوجهة').inputValue(),'captain');
  await sheet.getByRole('searchbox',{name:'البحث عن منتج'}).fill('521');
  await sheet.getByRole('button',{name:/منتج 521/}).click();
  await sheet.getByRole('spinbutton',{name:'كمية منتج 521'}).fill('100');
  await sheet.getByRole('button',{name:'حفظ المسودة'}).click();
  await sheet.getByRole('button',{name:'تجهيز وحجز الكميات'}).click();
  await sheet.getByRole('button',{name:'تجهيز وحجز الكميات'}).click();
  await sheet.getByRole('button',{name:'تأكيد الشحن'}).click();
  await sheet.getByLabel('مرجع مستند الشحن').fill('SHIP-71');
  await sheet.getByRole('button',{name:'تأكيد الشحن'}).click();
  await sheet.getByRole('button',{name:'طباعة مستند الشحن'}).waitFor();
  await sheet.getByRole('button',{name:'تأكيد الاستلام'}).click();
  await sheet.getByRole('spinbutton',{name:'سليم'}).fill('96');
  await sheet.getByRole('spinbutton',{name:'تالف'}).fill('2');
  await sheet.getByRole('spinbutton',{name:'ناقص'}).fill('2');
  await sheet.getByLabel('سبب الفرق أو ملاحظة الاستلام').fill('قطعتان تالفتان وقطعتان ناقصتان');
  await sheet.getByRole('button',{name:'تأكيد الاستلام'}).click();
  await sheet.getByText('استلام جزئي أو به فرق',{exact:true}).waitFor();
  assert.deepEqual((await last('stock_transfer_action')).p_payload.items,[{product_id:'p521',received:96,damaged:2,missing:2,excess:0}]);
  for(const bucket of ['damaged','missing']){
   await sheet.getByRole('button',{name:'تسوية',exact:true}).click();
   await sheet.getByLabel('الفرق المسجّل').selectOption(bucket);
   await sheet.getByLabel('الإجراء',{exact:true}).selectOption('write_off');
   await sheet.getByRole('spinbutton',{name:'الكمية',exact:true}).fill('2');
   await sheet.getByLabel('سبب التسوية').fill('مطابقة المستودع');
   await sheet.getByRole('button',{name:'حفظ التسوية'}).click();
  }
  await sheet.getByText('مكتملة',{exact:true}).waitFor();
  await sheet.getByRole('button',{name:'تسوية',exact:true}).click();
  await sheet.getByLabel('الإجراء',{exact:true}).selectOption('reverse_receipt');
  await sheet.getByLabel('سبب التسوية').fill('إعادة عد قطعة');
  await sheet.getByRole('button',{name:'حفظ التسوية'}).click();
  await sheet.getByText('استلام جزئي أو به فرق',{exact:true}).waitFor();
  assert.equal((await last('stock_transfer_action')).p_payload.bucket,'received');
  await sheet.locator('.sheet-head').getByRole('button',{name:'إغلاق',exact:true}).click();
  await page.getByRole('link',{name:'المناقلات والتحويلات',exact:true}).click();
  await main.getByText('SHIP-71',{exact:true}).waitFor();
  await main.getByLabel('الحالة',{exact:true}).selectOption('ready');
  await main.getByText('لا نتائج مطابقة',{exact:true}).waitFor();
  assert.equal(await main.getByRole('button',{name:'مسح البحث والفلاتر'}).count(),1,'a filter that hides every record offers its own way back');
  // A transfer draft for the low products of the warehouse, prefilled and editable before it is saved.
  await page.getByRole('link',{name:'المستودعات والمخزون',exact:true}).click();
  await main.getByRole('button',{name:'مناقلة للمنخفض'}).first().click();
  await sheet.locator('.draft-intro',{hasText:'منتجان'}).waitFor();
  assert.equal((await last('admin_low_stock_draft')).p_warehouse,'w1');
  assert.equal(await sheet.getByLabel('المستودع المصدر').inputValue(),'main');
  assert.equal(await sheet.getByLabel('الكابتن ومستودع الوجهة').inputValue(),'captain');
  assert.equal(await sheet.getByRole('spinbutton',{name:'كمية منتج 1'}).inputValue(),'4');
  assert.equal(await sheet.getByRole('spinbutton',{name:'كمية منتج 2'}).inputValue(),'2');
  await sheet.getByText('المصدر لا يكفي الكمية المقترحة').waitFor();
  await sheet.getByRole('spinbutton',{name:'كمية منتج 1'}).fill('6');
  await sheet.locator('[data-transfer-remove="p2"]').click();
  await sheet.getByRole('button',{name:'حفظ المسودة'}).click();
  await sheet.getByRole('button',{name:'تجهيز وحجز الكميات'}).waitFor();
  const draft=await last('stock_transfer_action');
  assert.equal(draft.p_action,'create');
  assert.deepEqual(draft.p_payload,{source_id:'main',captain_id:'captain',note:'تعبئة المخزون المنخفض في مستودع المزة',items:[{product_id:'p1',qty:6}]});
  await sheet.locator('.sheet-head').getByRole('button',{name:'إغلاق',exact:true}).click();
  // Wide screens: the transfers section opens a transfer beside its list (owner's mobile-first brief, 4 December 2026).
  await page.setViewportSize({width:1440,height:900});
  await page.locator('.sidebar .nav-item[href="/console#transfers"]').click();
  await main.getByLabel('الحالة',{exact:true}).selectOption('all');
  const row=main.locator('tr[data-transfer-row]').first();await row.waitFor();
  await row.locator('[data-action="transfer-view"]').click();
  await page.locator('#sheet.docked[open]').waitFor();await page.locator('.workspace.has-record').waitFor();
  assert.equal(await row.getAttribute('aria-current'),'true','the open transfer is marked in its list');
  const [list,detail]=await Promise.all([main.locator('.stock-data').boundingBox(),sheet.boundingBox()]);
  assert.ok(detail.x+detail.width<=list.x+2,'the transfer sits beside the list, not over it');
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('.workspace.has-record'));
  assert.deepEqual(errors,[]);
  console.log('Warehouse browser: paginated inventory, Excel, dashboard approval queue, invoices, dispatch, partial receipt and difference settlement; transfers beside the list.');
 }finally{
  await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
