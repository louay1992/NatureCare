// Drives the real console orders section against a synthetic server: rich rows (several products summarised, status
// and notes in colour, cancellation by the administration), status counts and filters sent to the server with visible
// removable chips that survive a reload, the full order view, editing, reassigning to another captain, moving to
// another marketer, cancelling, and the Excel export and import (the import never creates an order twice).
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http'),os=require('node:os');
const {chromium}=require('playwright'),assert=require('node:assert/strict'),ExcelJS=require('exceljs');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];window.invokes=[];
const answer=data=>Promise.resolve({data,error:null}),failure=message=>Promise.resolve({data:null,error:{message}});
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const P=uuid(900),A=uuid(901),C1=uuid(1),C2=uuid(2),W1=uuid(3),W2=uuid(4),ROSE=uuid(10),OIL=uuid(11),SOAP=uuid(12),S1=uuid(20),MEM2=uuid(31);
const base={customer_address:'المزة، شارع 1',province_id:P,province:'دمشق',area_id:A,area:'المزة',delivery_fee:5,created_at:'2026-11-29T08:00:00Z',status_at:'2026-11-29T08:00:00Z',order_source:'marketer_app'};
const orders=[
 {...base,id:'o1',order_no:101,status:'assigned',customer_name:'عادل',customer_phone:'0933111111',captain_id:C1,captain:'سامي',captain_phone:'0944000001',team_no:7,team:'فريق الشام',team_code:'SHAM2026',member_id:uuid(30),marketer:'ميرا',
  total:265,items_total:260,items_count:6,products:[{name:'زيت',qty:3},{name:'ورد',qty:2},{name:'صابون',qty:1}],note:'<b>اتصل</b> قبل الوصول',captain_note:'الزبون طلب المساء',pricing:false,stale:true,
  entry_channel:'customer',customer_account:{id:uuid(50),name:'عادل الحسن',phone:'0933111110'}},
 {...base,id:'o2',order_no:102,status:'cancelled',cancelled_by:'admin',customer_name:'بسمة',customer_phone:'0933222222',captain_id:C1,captain:'سامي',team_no:7,team:'فريق الشام',marketer:'ميرا',total:405,items_total:400,marketer_profit:100,company_amount:300,can_restore_reassign:true,items_count:1,products:[{name:'ورد',qty:1}]},
 {...base,id:'o3',order_no:103,status:'new',order_source:'operations',customer_name:'شادي',customer_phone:'0933333333',captain_id:null,total:55,items_total:50,items_count:1,products:[{name:'زيت',qty:1}]}
];
window.__orders=orders;
const details={...orders[0],map_url:'https://maps.example/1',area_fee:5,area_captain:'سامي',warehouse:'مستودع المزة',reserved:false,member_status:'approved',
 supervisor:{name:'سلمى',phone:'0911000001'},manager:{name:'هدى',phone:'0911000002'},deputy:null,
 items:[{id:'i1',product_id:OIL,name:'زيت',qty:3,unit_price:60,list_price:60,line_total:180,admin_price:50,supervisor_share:5,marketer_price:55,marketer_profit:5,cost:20,manager_share:1,deputy_share:0},
        {id:'i2',product_id:ROSE,name:'ورد',qty:2,unit_price:40,list_price:40,line_total:80,admin_price:30,supervisor_share:3,marketer_price:33,marketer_profit:7,cost:10,manager_share:0.6,deputy_share:0}],
 breakdown:{items_total:260,delivery_fee:5,total:265,product_value:210,cost:80,supervisor:21,marketer:29,manager:4.2,deputy:0,company_net:125.8},
 events:[{status:'assigned',note:'إسناد حسب المنطقة',by:'admin@example.test',at:'2026-11-29T08:01:00Z'},{status:'new',note:null,by:null,at:'2026-11-29T08:00:00Z'}],
 price_requests:[],ledger:[],can:{edit:true,cancel:true,reassign:true,change_marketer:true}};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const rows={captains:[{id:C1,name:'سامي',active:true,warehouse_id:W1},{id:C2,name:'نور',active:true,warehouse_id:W2}],warehouses:[{id:W1,name:'مستودع المزة'},{id:W2,name:'مستودع حلب'}]}[table]||[];
  const q={then:(ok,err)=>Promise.resolve({data:rows,error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 rpc:(name,args)=>{
  window.calls.push([name,args]);
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[{id:P,name:'دمشق',active:true}],areas:[{id:A,name:'المزة',province_id:P,captain_id:C1,delivery_fee:5,active:true}],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='admin_products')return answer([{id:ROSE,name:'ورد',price:30},{id:OIL,name:'زيت',price:50},{id:SOAP,name:'صابون',price:20}]);
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_team_filters')return answer({supervisors:[{id:S1,name:'سلمى',teams:3}],managers:[],deputies:[]});
  if(name==='admin_order_directory'){
   if(window.__ordersDown)return failure('Failed to fetch');
   const f=args.p_filters,st=f.statuses||[];
   const rows=orders.filter(o=>(!st.length||st.includes(o.status)||(st.includes('waiting')&&o.status==='new'&&!o.captain_id))&&(!f.captain||(f.captain==='none'?!o.captain_id:o.captain_id===f.captain))&&(!f.search||(o.customer_name+o.customer_phone+o.order_no).includes(f.search)));
   return answer({total:rows.length,amount:rows.reduce((a,o)=>a+o.total,0),offset:args.p_offset,limit:args.p_limit,rows,facets:{all:3,waiting:1,new:1,assigned:1,in_delivery:0,followup:0,delivered:0,cancelled:1,returned:0,pricing:0,stale:1}});
  }
  if(name==='admin_order_details'){
   const o=orders.find(o=>o.id===args.p_order);
   return answer(args.p_order==='o1'?details:{...o,items:[],breakdown:{items_total:o.items_total,delivery_fee:5,total:o.total},events:[],price_requests:[],ledger:[],can:{},
     can_view_profit_balances:true,profits:o.id==='o2'?[{role:'marketer',name:'ميرا',profit:100,balance_before:o.status==='delivered'?260:null,balance_after:o.status==='delivered'?360:null}]:[]});
  }
  if(name==='admin_restore_reassign_order'&&args.p_order==='o2'){
   Object.assign(orders[1],{captain_id:C2,captain:'نور',status:'assigned',cancelled_by:null,can_restore_reassign:false});
   return answer(null);
  }
  if(name==='deliver_order'&&args.p_order==='o2'){
   Object.assign(orders[1],{status:'delivered',delivered_at:'2026-11-29T12:00:00Z'});
   return answer(null);
  }
  if(name==='edit_order'){Object.assign(orders[0],{customer_phone:args.p_info.phone});Object.assign(details,{customer_phone:args.p_info.phone});return answer(null);}
  if(name==='set_order_note'){orders[0].note=args.p_note;details.note=args.p_note;return answer(null);}
  if(name==='admin_order_reassign'){if(!args.p_reason)return failure('اكتب سبب الإسناد');Object.assign(orders[0],{captain_id:C2,captain:'نور'});Object.assign(details,{captain_id:C2,captain:'نور'});return answer(null);}
  if(name==='admin_marketers_by_phone')return answer({'0900000202':MEM2});
  if(name==='admin_user_directory')return answer({role:'marketer',total:2,offset:0,limit:10,rows:[{id:uuid(30),name:'ميرا',phone:'0900000201',status:'approved',team:'فريق الشام',team_code:'SHAM2026'},{id:MEM2,name:'رنا',phone:'0900000202',status:'approved',team:'فريق حلب',team_code:'HALAB2026',supervisor:'ريم'}],counts:{}});
  if(name==='admin_order_change_marketer'){Object.assign(orders[0],{marketer:'رنا',member_id:MEM2});Object.assign(details,{marketer:'رنا',member_id:MEM2});return answer(null);}
  if(name==='cancel_order'){const o=orders.find(x=>x.id===args.p_order);o.status='cancelled';o.cancelled_by='admin';if(o.id==='o1')Object.assign(details,{status:'cancelled',cancelled_by:'admin'});return answer(null);}
  if(name==='admin_order_export')return answer({total:3,truncated:false,orders:orders.map((o,i)=>({...o,warehouse:'مستودع المزة',...window.appointments?{postponed:window.appointments[i]??null}:{}})),items:[{order_no:101,product:'زيت',qty:3,unit_price:60,line_total:180,admin_price:50,supervisor_share:5,marketer_profit:5,cost:window.costHidden?null:20,manager_share:1,deputy_share:0}]});
  if(name==='commerce_admin_quote_direct_order')return answer({revision:'rev-direct',items:args.p_items});
  if(name==='commerce_admin_quote_order')return answer({revision:'rev-member',items:args.p_items});
  if(name==='commerce_admin_submit_direct_order'||name==='commerce_admin_submit_order')return answer(uuid(777));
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
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'orders-'));
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:900},acceptDownloads:true});
  const errors=[];
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  const sheet=page.locator('#sheet'),rows=page.locator('#page .orders-table tbody tr');
  const lastFilters=()=>page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_order_directory').pop()[1].p_filters);
  const lastCall=name=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).pop()?.[1],name);

  // 1) Rich rows: number, customer and phone, products summarised, captain, team, amount, status and notes in colour.
  await page.goto(origin+'/console#orders');
  await rows.filter({hasText:'#101'}).waitFor();
  const r1=rows.filter({hasText:'#101'});
  for(const text of ['عادل','0933111111','زيت','× 3','+2','سامي','0944000001','#7','ميرا'])assert.ok((await r1.textContent()).includes(text),text);
  assert.match(await r1.locator('.products-cell').getAttribute('title'),/زيت × 3، ورد × 2، صابون × 1 · 6 قطع/,'every product and the piece count on hover, without widening the row');
  assert.equal(await r1.locator('.status-pill.s-assigned').count(),1);
  assert.equal(await r1.locator('.note-pill.admin').count(),1);assert.equal(await r1.locator('.note-pill.captain').count(),1);
  assert.equal(await r1.locator('.note-pill b').count(),0,'notes are text, never markup');
  assert.ok((await r1.textContent()).includes('متأخر'));
  assert.equal(await rows.filter({hasText:'#102'}).locator('.status-pill.s-cancelled').textContent(),'ألغته الإدارة','a cancellation by the administration is its own label');
  assert.ok((await rows.filter({hasText:'#103'}).textContent()).includes('بانتظار كابتن'));
  assert.equal(await rows.filter({hasText:'#103'}).locator('.status-pill.s-waiting').count(),1);
  // An order the customer confirmed herself from the store says so on its row (plan §5.6); the team's orders do not.
  assert.equal(await r1.locator('.channel-pill').textContent(),'من تطبيق الزبون');
  assert.equal(await rows.filter({hasText:'#103'}).locator('.channel-pill').count(),0);
  assert.equal(await page.locator('.order-facets .facet-waiting b').textContent(),'1');
  assert.equal(await page.locator('[data-popover="status"] > summary .attn').textContent(),'1','orders waiting for a captain show on the closed status button');
  // The compact page: no large heading, one toolbar line; statuses, filters, views and Excel are popovers, closed by default.
  assert.equal(await page.locator('#page .page-heading').count(),0);
  assert.equal(await page.locator('details.popover[open]').count(),0);

  // 2) Filters go to the server, show as removable chips, and survive a reload.
  const openPopover=name=>page.locator(`[data-popover="${name}"] > summary`).click();
  await openPopover('status');
  await page.locator('.order-facets [data-value="waiting"]').click();
  await page.waitForFunction(()=>document.querySelectorAll('#page .orders-table tbody tr').length===1);
  assert.deepEqual((await lastFilters()).statuses,['waiting']);
  await page.locator('.order-facets [data-value="cancelled"]').click();
  await page.waitForFunction(()=>document.querySelectorAll('#page .orders-table tbody tr').length===2);
  assert.deepEqual((await lastFilters()).statuses,['waiting','cancelled'],'several statuses at once');
  assert.equal(await page.locator('details.popover[data-popover="status"][open]').count(),1,'the status popover stays open while choosing');
  await page.locator('.order-facets [data-value="all"]').click();
  await rows.filter({hasText:'#101'}).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('details.popover[open]').count(),0,'Escape closes it');
  await openPopover('filters');
  await page.locator('[data-order-filter="captain"]').selectOption('none');
  await page.waitForFunction(()=>document.querySelectorAll('#page .orders-table tbody tr').length===1);
  await page.locator('[data-order-filter="supervisor"]').selectOption({label:'سلمى'});
  await page.locator('[data-order-filter="team"]').fill('SHAM2026');
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_order_directory').pop()[1].p_filters.team==='SHAM2026');
  await page.locator('[data-order-filter="product"]').selectOption({label:'زيت'});
  await page.locator('[data-order-filter="note"]').selectOption('admin');
  await page.locator('[data-order-filter="channel"]').selectOption('customer');
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_order_directory').pop()[1].p_filters.channel==='customer');
  await page.locator('[data-order-filter="min_total"]').fill('50');
  await page.locator('[data-order-filter="date"]').selectOption('custom');
  await page.locator('[data-order-filter="from"]').fill('2026-11-01');
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_order_directory').pop()[1].p_filters.from==='2026-11-01');
  let f=await lastFilters();
  assert.deepEqual([f.captain,f.supervisor,f.team,f.note,f.min_total,f.from,f.product].map(v=>v&&v.length>20?v.slice(-2):v),['none','20','SHAM2026','admin','50','2026-11-01','11']);
  const chips=await page.locator('.filter-chip').allTextContents();
  for(const text of ['الكابتن: بلا كابتن','المشرفة: سلمى','الفريق: SHAM2026','المنتج: زيت','الملاحظات: ملاحظة الطلب','القناة: من تطبيق الزبون'])assert.ok(chips.some(c=>c.includes(text)),text);
  await page.reload();
  await page.locator('.filter-chip').first().waitFor();
  assert.equal((await lastFilters()).team,'SHAM2026','the filters are remembered on this browser');
  await page.locator('.filter-chip',{hasText:'الكابتن'}).getByRole('button').click();
  await page.waitForFunction(()=>!window.calls.filter(c=>c[0]==='admin_order_directory').pop()[1].p_filters.captain);
  await page.getByRole('button',{name:'مسح الفلاتر'}).first().click();
  await page.waitForFunction(()=>Object.keys(window.calls.filter(c=>c[0]==='admin_order_directory').pop()[1].p_filters).length===0);
  assert.equal(await page.locator('.filter-chip').count(),0);
  await openPopover('views');
  await page.locator('[data-action="order-view"][data-value="stale"]').click();
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_order_directory').pop()[1].p_filters.stale===true);
  await page.getByRole('button',{name:'مسح الفلاتر'}).first().click();
  await rows.filter({hasText:'#103'}).waitFor();
  // A filter whose list fails: the lines of the old question leave, the error stands in their place, and «إعادة المحاولة» answers the new one.
  await page.evaluate(()=>{window.__ordersDown=true;});
  await openPopover('views');
  await page.locator('[data-action="order-view"][data-value="stale"]').click();
  await page.locator('.orders-panel .form-error').waitFor();
  assert.equal(await rows.count(),0,'no line of the list before stands under the new filter');
  await page.evaluate(()=>{window.__ordersDown=false;});
  await page.keyboard.press('Escape');
  await page.locator('[data-action="orders-reload"]').click();
  await rows.first().waitFor();
  // And back to every order, the same way.
  await page.evaluate(()=>{window.__ordersDown=true;});
  await page.getByRole('button',{name:'مسح الفلاتر'}).first().click();
  await page.locator('.orders-panel .form-error').waitFor();
  await page.evaluate(()=>{window.__ordersDown=false;});
  await page.locator('[data-action="orders-reload"]').click();
  await rows.filter({hasText:'#103'}).waitFor();

  // Column choices are captured with each quick view, even after reset and reload.
  const columns=async()=>{
   await openPopover('more');
   await page.locator('[data-work-columns]').click();
   await page.locator('.wt-dialog').waitFor();
  };
  await columns();
  await page.locator('.wt-dialog .wt-option input:enabled').first().uncheck();
  await page.locator('.wt-dialog [data-save]').click();
  await openPopover('views');
  await page.locator('.views-panel .menu-item',{hasText:'حفظ العرض'}).click();
  await page.locator('.nc-view-dialog input[name=title]').fill('متابعة الشحن');
  await page.locator('.nc-view-dialog button[type=submit]').click();
  await columns();
  await page.locator('.wt-dialog [data-reset]').click();
  await page.locator('.wt-dialog [data-save]').click();
  await page.reload();await r1.waitFor();
  await page.locator('.nc-view-open').click();
  await page.locator('.orders-table thead th[hidden]').waitFor({state:'attached'});
  await page.locator('.nc-view-chip button').last().click();
  await page.locator('.nc-view-dialog [data-remove]').click();
  await page.locator('[data-action="confirm-yes"]').click();
  await page.locator('.nc-view-chip').waitFor({state:'detached'});
  await columns();
  await page.locator('.wt-dialog [data-reset]').click();
  await page.locator('.wt-dialog [data-save]').click();

  // 3) The full order: customer, execution, team, lines with prices and shares, breakdown, notes and log.
  await r1.locator('[data-action="order"]').first().click();
  // The profits and the shares are folded at the end until she opens them, and stay open for her in every order after it.
  await sheet.locator('.order-shares > summary').click();
  await sheet.getByText('صافي الشركة من المنتجات').waitFor();
  const view=await sheet.textContent();
  for(const text of ['فتح الخريطة','مستودع المزة','سلمى · 0911000001','هدى','#7 · فريق الشام','حصة المشرفة','ربح المسوّقة','حصة المديرة','admin@example.test','ملاحظة الكابتن',
   'من تطبيق الزبون','عادل الحسن · 0933111110'])assert.ok(view.includes(text),text);
  assert.equal(await sheet.locator('.order-lines tbody tr').count(),2);

  await sheet.locator('.nc-sequence button').last().click();
  await sheet.locator('#sheet-title',{hasText:'#102'}).waitFor();
  await sheet.locator('.nc-sequence button').first().click();
  await sheet.locator('#sheet-title',{hasText:'#101'}).waitFor();
  // 4) Edit: customer phone, quantity, an added product, and the administration note.
  await sheet.getByRole('button',{name:'تعديل الطلب'}).click();
  let form=sheet.locator('#editor');
  await form.locator('[name=customer_phone]').fill('0933999999');
  await form.locator('.oe-line').nth(1).locator('[name=oe_qty]').fill('4');
  await form.getByRole('button',{name:'إضافة منتج'}).click();
  await form.locator('.oe-line').last().locator('select').selectOption({label:'صابون'});
  await form.locator('[name=note]').fill('سلّم للحارس');
  await form.locator('button[type=submit]').click();
  await sheet.getByText('صافي الشركة من المنتجات').waitFor();
  const edit=await lastCall('edit_order');
  assert.deepEqual(edit.p_info,{name:'عادل',phone:'0933999999',address:'المزة، شارع 1',map_url:'https://maps.example/1'});
  assert.deepEqual(edit.p_items,[{product_id:'00000000-0000-4000-8000-000000000011',qty:3,unit_price:60},{product_id:'00000000-0000-4000-8000-000000000010',qty:4,unit_price:40},{product_id:'00000000-0000-4000-8000-000000000012',qty:1}]);
  assert.deepEqual(await lastCall('set_order_note'),{p_order:'o1',p_note:'سلّم للحارس'});

  // 5) Reassign to another captain, with a reason.
  await sheet.getByRole('button',{name:'إسناد لكابتن آخر'}).click();
  form=sheet.locator('#editor');
  assert.ok((await form.locator('[name=captain_id]').textContent()).includes('نور · مستودع حلب'));
  await form.locator('[name=captain_id]').selectOption({label:'نور · مستودع حلب'});
  await form.locator('[name=reason]').fill('الكابتن الأول في إجازة');
  await form.locator('button[type=submit]').click();
  await sheet.getByText('صافي الشركة من المنتجات').waitFor();
  assert.deepEqual(await lastCall('admin_order_reassign'),{p_order:'o1',p_captain:'00000000-0000-4000-8000-000000000002',p_reason:'الكابتن الأول في إجازة'});

  // 6) Move to another marketer: search, choose, reason.
  await sheet.getByRole('button',{name:'تغيير المسوّقة'}).click();
  form=sheet.locator('#editor');
  await form.locator('[data-member-search]').fill('رنا');
  await form.locator('.member-option',{hasText:'رنا'}).waitFor();
  assert.equal(await form.locator('.member-option',{hasText:'ميرا'}).count(),0,'the current marketer is not offered');
  await form.locator('.member-option',{hasText:'رنا'}).locator('input').check();
  await form.locator('[name=reason]').fill('سجّلته المسوّقة الخطأ');
  await form.locator('button[type=submit]').click();
  await sheet.getByText('صافي الشركة من المنتجات').waitFor();
  assert.deepEqual(await lastCall('admin_order_change_marketer'),{p_order:'o1',p_member:'00000000-0000-4000-8000-000000000031',p_reason:'سجّلته المسوّقة الخطأ'});

  // 7) Cancel: the order shows it was cancelled by the administration, and management actions disappear.
  await sheet.getByRole('button',{name:'إلغاء الطلب'}).click();
  // A cancellation always says why (owner, 2 December 2026): an empty reason stays in the dialog.
  await page.locator('#confirm [data-action="confirm-yes"]').click();
  assert.equal(await page.locator('#prompt-error').textContent(),'يلزم كتابة الملاحظة أولًا.');
  await page.locator('#prompt-note').fill('الزبون ألغى هاتفياً');
  await page.locator('#confirm [data-action="confirm-yes"]').click();
  await sheet.locator('.detail-status .flag.admin-cancel').waitFor();
  assert.equal((await page.evaluate(()=>window.calls.filter(c=>c[0]==='cancel_order').pop()[1])).p_note,'الزبون ألغى هاتفياً');
  assert.equal(await sheet.getByRole('button',{name:'تعديل الطلب'}).count(),0);
  await sheet.getByRole('button',{name:'إغلاق'}).first().click();
  await rows.filter({hasText:'#101'}).locator('.status-pill',{hasText:'ألغته الإدارة'}).waitFor();

  // 8) Export with the current filters: orders, lines and the filters used.
  await openPopover('status');
  await page.locator('.order-facets [data-value="cancelled"]').click();
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_order_directory').pop()[1].p_filters.statuses?.[0]==='cancelled');
  await openPopover('more');
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:/تصدير Excel/}).click()]);
  assert.equal(await page.locator('details.popover[open]').count(),0,'the menu closes after choosing');
  assert.deepEqual((await lastCall('admin_order_export')).p_filters,{statuses:['cancelled']});
  const exported=path.join(tmp,'export.xlsx');await download.saveAs(exported);
  const book=new ExcelJS.Workbook();await book.xlsx.readFile(exported);
  assert.deepEqual(book.worksheets.map(w=>w.name),['الطلبات','البنود','الفلاتر']);
  const sheet1=book.getWorksheet('الطلبات');
  assert.equal(sheet1.getCell(1,1).value,'رقم الطلب');assert.equal(sheet1.getCell(2,1).value,101);
  assert.ok(String(sheet1.getRow(2).values.join('|')).includes('زيت × 3، ورد × 2، صابون × 1'));
  assert.equal(book.getWorksheet('البنود').getCell(2,2).value,'زيت');
  assert.ok(book.getWorksheet('الفلاتر').getColumn(2).values.includes('ملغى'),'the file says which filters produced it');
  // The appointments of postponed orders are two columns more at the end, once the server sends them.
  const heads=w=>w.getRow(1).values.slice(1);
  assert.ok(!heads(sheet1).includes('موعد التأجيل'),'an older server');
  await page.evaluate(()=>{window.appointments=[{id:'f1',deliver_from:'2026-12-28T11:00:00Z',deliver_to:'2026-12-28T14:00:00Z',remind_at:'2026-12-28T10:00:00Z',confirmed:false,reason:'no_answer',outcome:null,postpone_count:1,version:1}];});
  await openPopover('more');
  const [dated]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:/تصدير Excel/}).click()]);
  const later=path.join(tmp,'appointments.xlsx');await dated.saveAs(later);
  const next=new ExcelJS.Workbook();await next.xlsx.readFile(later);const sheet2=next.getWorksheet('الطلبات'),last=heads(sheet2).length;
  assert.deepEqual(heads(sheet2),[...heads(sheet1),'موعد التأجيل','تأكيد الموعد']);
  assert.deepEqual([2,3].map(row=>[last-1,last].map(at=>sheet2.getCell(row,at).value||'')),[['2026-12-28 14:00 – 17:00','مقترح'],['','']]);
  // An account that may not read the cost gets the same file without its column.
  await page.evaluate(()=>{window.costHidden=true;});
  await openPopover('more');
  const [plain]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:/تصدير Excel/}).click()]);
  const costless=path.join(tmp,'costless.xlsx');await plain.saveAs(costless);
  const third=new ExcelJS.Workbook();await third.xlsx.readFile(costless);
  const [all,shown]=[next,third].map(b=>b.getWorksheet('البنود'));
  assert.deepEqual([heads(all).at(-1),all.getCell(2,heads(all).length).value],['التكلفة',20]);
  assert.deepEqual([heads(shown),shown.getRow(2).values.slice(1)],[heads(all).slice(0,-1),all.getRow(2).values.slice(1,-1)]);
  await page.evaluate(()=>{window.costHidden=false;});
  await openPopover('status');
  await page.locator('.order-facets [data-value="all"]').click();
  await page.keyboard.press('Escape');

  // 9) Import: the template, a preview with checks, then server-priced orders that are never created twice.
  await openPopover('more');
  await page.getByRole('button',{name:'استيراد Excel'}).click();
  const [template]=await Promise.all([page.waitForEvent('download'),sheet.getByRole('button',{name:'تنزيل القالب'}).click()]);
  const tpl=path.join(tmp,'template.xlsx');await template.saveAs(tpl);
  const tb=new ExcelJS.Workbook();await tb.xlsx.readFile(tpl);
  const ws=tb.getWorksheet('استيراد الطلبات');
  ws.spliceRows(2,1);
  ws.addRow(['A1','زبون أول','0933100100','المزة، بناء 3','دمشق','المزة','ورد',2,'','','']);
  ws.addRow(['A1','','','','','','زيت',1,'','','']);
  ws.addRow(['B7','زبون ثان','+963 933 200 200','المزة، بناء 9','دمشق','المزة','صابون',3,'1.5','0900000202','بعد الظهر']);
  ws.addRow(['C9','زبون ثالث','0933300300','عنوان','دمشق','المريخ','ورد',1,'','','']);
  const filled=path.join(tmp,'filled.xlsx');await tb.xlsx.writeFile(filled);
  await sheet.locator('#orders-import-file').setInputFiles(filled);
  await sheet.locator('.import-table').waitFor();
  const preview=await sheet.locator('.import-table').textContent();
  assert.ok(preview.includes('ورد × 2، زيت × 1'),'lines with the same reference form one order');
  assert.ok(preview.includes('المنطقة «المريخ» غير موجودة في دمشق'));
  assert.ok((await sheet.textContent()).includes('3 طلبات في الملف · الجاهز 2'));
  await sheet.getByRole('button',{name:'استيراد طلبين'}).click();
  await sheet.getByText('انتهى الاستيراد: نجح 2، وتعذّر 0.').waitFor();
  const submits=await page.evaluate(()=>window.calls.filter(c=>/^commerce_admin_submit/.test(c[0])));
  assert.deepEqual(submits.map(c=>c[0]),['commerce_admin_submit_direct_order','commerce_admin_submit_order']);
  assert.deepEqual(submits[0][1].p_items,[{product_id:'00000000-0000-4000-8000-000000000010',qty:2},{product_id:'00000000-0000-4000-8000-000000000011',qty:1}]);
  assert.deepEqual([submits[1][1].p_member,submits[1][1].p_customer.phone,submits[1][1].p_items[0].profit],['00000000-0000-4000-8000-000000000031','0933200200',1.5]);
  // The same file again: the same request ids, so the server returns the orders already created.
  await sheet.locator('[data-import-actions]').getByRole('button',{name:'إغلاق'}).click();
  await openPopover('more');
  await page.getByRole('button',{name:'استيراد Excel'}).click();
  // The drop zone: a wrong file type is refused in words; the Excel file dropped on it imports like a chosen one.
  const drop=(name,type,base64,lastModified=Date.now(),target='[data-drop-zone]')=>page.evaluate(({name,type,base64,lastModified,target})=>{
   const zone=document.querySelector('#sheet '+target),bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
   const data=new DataTransfer();data.items.add(new File([bytes],name,{type,lastModified}));
   const at={bubbles:true,cancelable:true,dataTransfer:data};
   zone.dispatchEvent(new DragEvent('dragover',at));const state=zone.dataset.state;
   zone.dispatchEvent(new DragEvent('drop',at));return state;
  },{name,type,base64,lastModified,target});
  assert.equal(await drop('photo.png','image/png',Buffer.from('png').toString('base64')),'invalid','dragging a picture shows the refused state');
  await sheet.locator('[data-drop-zone][data-state="invalid"]',{hasText:'نوع الملف غير مدعوم: photo.png'}).waitFor();
  assert.equal(await sheet.locator('.import-table').count(),0);
  assert.equal(await drop('filled.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',(await fs.readFile(filled)).toString('base64'),Math.floor((await fs.stat(filled)).mtimeMs)),'over');
  await sheet.locator('.import-table').waitFor();
  await sheet.getByRole('button',{name:'استيراد طلبين'}).click();
  await sheet.getByText('انتهى الاستيراد: نجح 2، وتعذّر 0.').waitFor();
  const again=await page.evaluate(()=>window.calls.filter(c=>/^commerce_admin_submit/.test(c[0])).map(c=>c[1].p_request));
  assert.deepEqual(again.slice(2),again.slice(0,2),'importing the same file never creates the orders twice');
  // 10) Density: at least 12 orders on a 1366×768 laptop screen without scrolling.
  await sheet.locator('[data-import-actions]').getByRole('button',{name:'إغلاق'}).click();
  await page.evaluate(()=>{for(let i=0;i<20;i++)window.__orders.push({...window.__orders[i%3],id:'x'+i,order_no:300+i});});
  await page.setViewportSize({width:1366,height:768});
  await page.getByRole('button',{name:'تحديث البيانات'}).click();await rows.nth(15).waitFor();
  const visible=await page.evaluate(()=>[...document.querySelectorAll('#page .orders-table tbody tr')].filter(r=>r.getBoundingClientRect().bottom<=innerHeight).length);
  assert.ok(visible>=12,'orders visible at 1366×768: '+visible);
  // The cancelled order is reactivated under another captain and its settlement is readable in RTL on a phone.
  await rows.filter({hasText:'#102'}).locator('[data-action="order"]').click();
  await sheet.getByRole('button',{name:'استرجاع وإسناد لكابتن آخر'}).click();
  const restore=sheet.locator('form[data-kind="order-restore-captain"]');
  await restore.locator('[name=captain_id]').selectOption('00000000-0000-4000-8000-000000000002');
  await restore.locator('[name=reason]').fill('تغطية موعد الزبون');
  await restore.getByRole('button',{name:'استرجاع وإعادة إسناد'}).click();
  await sheet.locator('.detail-status').getByText('مسند').waitFor();
  assert.deepEqual(await lastCall('admin_restore_reassign_order'),{p_order:'o2',p_captain:'00000000-0000-4000-8000-000000000002',p_reason:'تغطية موعد الزبون'});
  await sheet.getByRole('button',{name:'تأكيد التسليم'}).click();
  await page.locator('#confirm [data-action="confirm-yes"]').click();
  await sheet.locator('.detail-status').getByText('تم التسليم').waitFor();
  for(const size of [{width:375,height:760},{width:760,height:375}]){
   await page.setViewportSize(size);
   const profits=sheet.getByRole('region',{name:'الأرباح'});
   await profits.getByRole('columnheader',{name:'الرصيد قبل التسليم'}).waitFor();
   assert.deepEqual(await profits.locator('td').allTextContents(),['100 ل.س','260 ل.س','360 ل.س']);
   assert.match(await sheet.locator('.order-company-amount').textContent(),/300 ل.س/);
   assert.equal(await sheet.locator('.order-date').evaluate(el=>getComputedStyle(el).color),await page.locator('body').evaluate(el=>{const probe=document.createElement('span');probe.style.color='var(--forest)';el.append(probe);const shade=getComputedStyle(probe).color;probe.remove();return shade;}));
   assert.ok(await profits.evaluate(el=>el.getBoundingClientRect().right<=innerWidth),'profits stay within the phone viewport');
  }
  assert.equal(errors.length,0,'no page errors: '+errors.join('; '));
  console.log('Console orders passed: rich rows, server filters and chips, full view, edit, reassign, marketer change, cancel, export and import.');
 }finally{await browser?.close();server.close();await fs.rm(tmp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exit(1);});
