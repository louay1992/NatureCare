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
 const invoices=[{id:'cap1',invoice_no:101,warehouse_id:'w1',warehouse_name:warehouse.name,reference:'CAP-101',source:'المورد',received_on:'2026-11-28',
   submitter_name:'كابتن المزة',status:'pending',lines:1,items:[{product_id:'p521',name:'منتج 521',qty:5}]}];
 const session={user:{id:'u1',email:'qa@example.test'},access_token:'fixture'};
 const answer=data=>Promise.resolve({data,error:null});
 window.calls=[];
 window.supabase={createClient:()=>({
  auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
  from:table=>{const q={then:(ok,err)=>answer(table==='warehouses'?[warehouse]:table==='captains'?[{id:'captain',name:'كابتن المزة',active:true,warehouse_id:'w1'}]:[]).then(ok,err)};
    for(const key of ['select','order','limit','range','eq'])q[key]=()=>q;return q;},
  rpc:(name,args={})=>{
   window.calls.push([name,args]);
   if(name==='my_access')return answer({role:'full'});
   if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
   if(name==='commerce_admin_data')return answer({categories:[{id:'c1',name:'عناية'}],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[]});
   if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
   if(name==='admin_inventory_warehouses')return answer([warehouse]);
   if(name==='admin_inventory_page'){
    const rows=catalog.filter(p=>p.name.includes(args.p_search)||p.code.includes(args.p_search));
    return answer({rows:rows.slice(args.p_offset,args.p_offset+args.p_limit),total:rows.length});
   }
   if(name==='admin_inventory_movements'){
    return answer({total:1,rows:[{id:'m1',name:'منتج 521',product_id:'p521',kind:'invoice',qty:5,qty_before:516,qty_after:521,
      inventory_invoice_id:'cap1',reference:'CAP-101',created_at:'2026-11-29T08:00:00Z'}]});
   }
   if(name==='inventory_invoice_page')return answer({rows:invoices.filter(i=>!args.p_warehouse||i.warehouse_id===args.p_warehouse),total:invoices.length});
   if(name==='inventory_invoice_products')return answer(catalog.filter(p=>args.p_search.length>=2&&p.name.includes(args.p_search)).slice(0,8)
    .map(p=>({id:p.product_id,name:p.name,code:p.code})));
   if(name==='inventory_submit_invoice'){
    invoices.unshift({id:args.p_id,invoice_no:102,warehouse_id:args.p_warehouse,warehouse_name:warehouse.name,reference:args.p_reference,source:args.p_source,
      received_on:args.p_received_on,submitter_name:'الإدارة',status:'pending',lines:args.p_items.length,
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
  await main.getByRole('button',{name:'عرض المخزون'}).click();
  await main.getByText('منتج 050',{exact:true}).waitFor();
  assert.equal(await main.locator('tbody tr').count(),50);
  await main.getByRole('button',{name:'التالي'}).click();
  await main.getByText('منتج 051',{exact:true}).waitFor();
  assert.equal((await last('admin_inventory_page')).p_offset,50);
  await main.getByRole('searchbox',{name:'ابحث باسم المنتج أو رمزه'}).fill('521');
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

  await main.getByRole('button',{name:'الفواتير',exact:true}).click();
  await main.getByText('#101',{exact:true}).waitFor();
  await main.getByRole('button',{name:'عرض الفاتورة'}).click();
  await sheet.getByRole('button',{name:'اعتماد المخزون'}).click();
  await sheet.getByText('معتمدة',{exact:true}).waitFor();
  assert.deepEqual((await last('admin_decide_inventory_invoice')).p_expected,{p521:521});
  await sheet.getByRole('button',{name:'إغلاق',exact:true}).last().click();
  await main.getByRole('button',{name:'إضافة فاتورة'}).click();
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
  assert.deepEqual(errors,[]);
  console.log('Warehouse browser: 521 products, search across pages, filtered Excel, captain approval, admin invoice and movement history.');
 }finally{
  await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
