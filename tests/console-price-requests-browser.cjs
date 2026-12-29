// Drives the real console against synthetic server responses: a captain's price-change requests and the decisions on them.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
const base={customer_phone:'0911111111',customer_address:'عنوان',captain_id:'c1',area_id:null,delivery_fee:5,created_at:'2026-11-28T10:00:00Z',status:'in_delivery'};
const orders=[
 {...base,id:'o1',order_no:61,order_source:'operations',customer_name:'طلب تشغيل',total:100},
 {...base,id:'o2',order_no:62,order_source:'marketer_app',customer_name:'طلب مسوّقة',total:200},
 {...base,id:'o3',order_no:63,order_source:'operations',customer_name:'طلب بخطأ',total:300},
 {...base,id:'o4',order_no:64,order_source:'operations',customer_name:'طلب بلا تعديل',total:400},
 {...base,id:'o5',order_no:65,order_source:'marketer_app',customer_name:'طلب مسوّقة بزيادة',total:500}
];
const requests=[
 {id:'r1',order_id:'o1',status:'pending',old_total:100,new_total:80,reason:'<i>اتفقنا على أقل</i>',created_at:'2026-11-28T11:00:00Z'},
 {id:'r2',order_id:'o2',status:'pending',old_total:200,new_total:150,reason:'الزبون يطلب خصمًا',created_at:'2026-11-28T11:05:00Z'},
 {id:'r3',order_id:'o3',status:'pending',old_total:300,new_total:250,reason:'سبب',created_at:'2026-11-28T11:10:00Z'},
 {id:'r4',order_id:'o5',status:'pending',old_total:500,new_total:600,reason:'الزبون يريد إضافة',created_at:'2026-11-28T11:15:00Z'}
];
window.calls=[];
const answer=data=>Promise.resolve({data,error:null}),failure=message=>Promise.resolve({data:null,error:{message}});
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const rows=table==='price_requests'?requests.filter(r=>r.status==='pending'):table==='captains'?[{id:'c1',name:'كابتن',active:true}]:[];
  const q={then:(ok,err)=>Promise.resolve({data:rows,error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 rpc:(name,args)=>{
  window.calls.push([name,args]);
  if(name==='working_orders')return answer(orders);
  if(name==='admin_order_directory'){
   const pending=new Set(requests.filter(r=>r.status==='pending').map(r=>r.order_id)),pricing=(args.p_filters.statuses||[]).includes('pricing');
   const rows=orders.filter(o=>!pricing||pending.has(o.id)).map(o=>({...o,pricing:pending.has(o.id)}));
   return answer({total:rows.length,amount:0,offset:0,limit:50,rows,facets:{all:orders.length,pricing:pending.size}});
  }
  if(name==='admin_order_details'){const o=orders.find(x=>x.id===args.p_order);
   return answer({...o,items:[],breakdown:{items_total:o.total-5,delivery_fee:5,total:o.total,marketer:60},events:[],ledger:[],can:{},price_requests:requests.filter(r=>r.order_id===o.id).map(r=>({status:r.status,old_total:r.old_total,new_total:r.new_total,reason:r.reason,at:r.created_at}))});}
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[{id:'p',name:'محافظة',active:true}],areas:[],audit:[],teams:[],memberships:[],media:[]});
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='decide_price_request'){
   const r=requests.find(x=>x.id===args.p_id);
   if(r.id==='r3')return failure('تم البتّ في هذا الطلب مسبقاً');
   r.status=args.p_approve?'approved':'rejected';
   if(args.p_approve)orders.find(o=>o.id===r.order_id).total=r.new_total;
   return answer(null);
  }
  return answer([]);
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
  await page.goto(origin+'/console');
  const sheet=page.locator('#sheet'),confirm=page.locator('#confirm');
  const decisions=()=>page.evaluate(()=>window.calls.filter(c=>c[0]==='decide_price_request').map(c=>c[1]));

  // 1) The home page says how many requests wait, and its line opens the first of them; the filter of the orders lists exactly those.
  await page.getByText('4 طلبات تعديل سعر بانتظار القرار').waitFor();
  await page.locator('[data-action="attention"][data-value="pricing"]').click();
  await sheet.locator('.queue-at').getByText('1 من 4').waitFor();assert.equal(await sheet.locator('i:not(:empty)').count(),0,'the reason is text in the queue too');
  await sheet.locator('.sheet-head [data-action="close"]').click();await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  await page.evaluate(()=>{location.hash='#orders';});await page.locator('.order-facets .facet-pricing').waitFor({state:'attached'});await page.evaluate(()=>document.querySelector('.order-facets .facet-pricing').click());
  await page.locator('.order-facets .facet-pricing[aria-pressed="true"]').filter({hasText:'4'}).waitFor({state:'attached'});
  assert.deepEqual(await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_order_directory').pop()[1].p_filters.statuses),['pricing'],'the pricing view is asked of the server');
  const shown=new Set(await page.locator('[data-action="order"]').evaluateAll(els=>els.map(e=>e.dataset.value)));
  assert.deepEqual([...shown].sort(),['o1','o2','o3','o5'],'only orders with a pending request are listed');

  // 2) A direct order can be approved: the new total shows, the request leaves the list.
  await page.locator('[data-action="order"][data-value="o1"]').first().click();
  await sheet.locator('.price-request').waitFor();
  assert.equal(await sheet.locator('.price-request i').count(),0,'the captain reason is text, never markup');
  assert.match(await sheet.locator('.price-request').textContent(),/اتفقنا على أقل/);
  await sheet.getByRole('button',{name:'موافقة على التعديل'}).click();
  await confirm.locator('[data-action="confirm-yes"]').click();
  await sheet.locator('.price-request').waitFor({state:'detached'});
  assert.deepEqual((await decisions()).pop(),{p_id:'r1',p_approve:true,p_note:null});
  assert.match(await sheet.locator('.line-item.total').textContent(),/80|٨٠/,'the order now shows the approved total');
  await sheet.getByRole('button',{name:'إغلاق'}).click();

  // 3) A lower total on a marketer order can be approved and says the difference comes from her profit.
  await page.locator('[data-action="order"][data-value="o2"]').first().click();
  await sheet.locator('.price-request').waitFor();
  assert.match(await sheet.locator('.price-request').textContent(),/من ربح المسوّقة/);
  await sheet.getByRole('button',{name:'موافقة على التعديل'}).click();
  assert.match(await confirm.textContent(),/50|٥٠/,'the dialog names the amount taken from her profit');
  await confirm.locator('[data-action="confirm-yes"]').click();
  await sheet.locator('.price-request').waitFor({state:'detached'});
  assert.deepEqual((await decisions()).pop(),{p_id:'r2',p_approve:true,p_note:null});
  assert.match(await sheet.locator('.line-item.total').textContent(),/150|١٥٠/);
  await sheet.getByRole('button',{name:'إغلاق'}).click();

  // 3b) A higher total on a marketer order offers rejection only, and the rejection carries the note.
  await page.locator('[data-action="order"][data-value="o5"]').first().click();
  await sheet.locator('.price-request').waitFor();
  assert.equal(await sheet.getByRole('button',{name:'موافقة على التعديل'}).count(),0);
  assert.match(await sheet.locator('.price-request').textContent(),/زيادة السعر/);
  await sheet.getByRole('button',{name:'رفض الطلب'}).click();
  await confirm.locator('#prompt-note').fill('الزيادة غير معتمدة');
  assert.match(await confirm.locator('[data-action="confirm-yes"]').getAttribute('class'),/\bdanger\b/,'a refusal is final: red');
  await confirm.locator('[data-action="confirm-yes"]').click();
  await sheet.locator('.price-request').waitFor({state:'detached'});
  assert.deepEqual((await decisions()).pop(),{p_id:'r4',p_approve:false,p_note:'الزيادة غير معتمدة'});
  await sheet.getByRole('button',{name:'إغلاق'}).click();

  // 4) A server refusal is written in the window that asked, with the note still there, and the request stays.
  await page.locator('[data-action="order"][data-value="o3"]').first().click();
  await sheet.locator('.price-request').waitFor();
  await sheet.getByRole('button',{name:'موافقة على التعديل'}).click();
  await confirm.locator('#prompt-note').fill('وافق الزبون');
  await confirm.locator('[data-action="confirm-yes"]').click();
  await confirm.locator('#confirm-problem').getByText('تم البتّ').waitFor();
  assert.equal(await confirm.locator('#prompt-note').inputValue(),'وافق الزبون');
  await confirm.locator('[data-action="confirm-no"]').click();
  assert.equal(await sheet.locator('.price-request').count(),1);
  assert.equal(errors.length,0,'no page errors: '+errors.join('; '));
  console.log('Console price requests passed: attention, direct approval, marketer discount from profit, marketer increase rejection only, and refusal handling.');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
