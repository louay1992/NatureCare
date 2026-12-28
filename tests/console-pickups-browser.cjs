// Drive the real administrator pickup route with isolated responses and recorded decisions.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
window.DELIVERY_CONFIG=window.DELIVERY_CONFIG||{};
const session={user:{id:'admin-test',email:'admin@example.test'},access_token:'fixture'};
window.pickupMode='normal';window.pickupWrites=[];window.pickupCalls=[];
const captains=[{id:'captain-1',name:'سامي'},{id:'captain-2',name:'نور'}];
const settings={enabled:true,min:1000,fee:5000,manager_rate:0,deputy_rate:0};
window.pickupRows=[
 {id:'request-1',request_no:41,status:'pending',name:'ريم',recipient_name:'ريم المستلمة',recipient_phone:'0933000011',recipient_note:'الطابق الأول',amount:100000,fee:5000,net:95000,area_id:'area-1',area:'المزة',province_id:'province-1',province:'دمشق',captain_id:null,captain:null,requested_at:'2026-11-30T07:00:00Z'},
 {id:'request-2',request_no:42,status:'paid',name:'ليلى',recipient_name:'ليلى',amount:25000,fee:5000,net:20000,area:'الشهباء',province_id:'province-2',province:'حلب',captain_id:'captain-2',captain:'نور',requested_at:'2026-11-29T07:00:00Z',decided_at:'2026-11-29T08:00:00Z',custody_before:50000,custody_after:25000},
 {id:'request-3',request_no:43,status:'rejected',cancelled_by_owner:true,name:'منى',amount:15000,fee:5000,net:10000,province_id:'province-1',province:'دمشق',requested_at:'2026-11-28T07:00:00Z',note:'طلبت الإلغاء'}
];
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:()=>{const q={then:(ok,err)=>Promise.resolve({data:[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq','in','or','gte','lte','lt','gt','abortSignal','maybeSingle','neq','is','not'])q[k]=()=>q;return q;},
 rpc:async(name,args)=>{
  let data=[];
  if(name==='my_access')data={role:'full'};
  if(name==='subscription_access')data={schema:1,allowed:true,configured:false};
  if(name==='commerce_admin_data')data={categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[]};
  if(name==='commerce_operations_summary')data={waiting:[],waiting_count:0,reservations:[]};
  if(name==='earnings_admin_overview')data={withdrawals:window.pickupRows.filter(w=>w.status==='pending'),captains,settings,totals:{},negative:[]};
  if(name==='earnings_admin_pickups'){
   window.pickupCalls.push(args||{});
   if(window.pickupMode==='legacy')return {data:null,error:{code:'PGRST202',message:'Missing function'}};
   if(window.pickupMode==='offline')return {data:null,error:{message:'تعذر الوصول لخدمة القبض'}};
   data={requests:window.pickupRows,captains,provinces:[{id:'province-1',name:'دمشق'},{id:'province-2',name:'حلب'}],settings,counts:{all:window.pickupRows.length,pending:1,unassigned:1,paid:1,rejected:0,cancelled:1,pending_amount:100000,pending_net:95000}};
  }
  if(name==='earnings_admin_assign_withdrawal'){
   window.pickupWrites.push({name,args});const row=window.pickupRows.find(w=>w.id===args.p_id);
   row.captain_id=args.p_captain;row.captain=captains.find(c=>c.id===args.p_captain)?.name||null;
  }
  if(name==='earnings_admin_withdrawal'){
   window.pickupWrites.push({name,args});const row=window.pickupRows.find(w=>w.id===args.p_id);
   row.status=args.p_paid?'paid':'rejected';row.note=args.p_note;row.decided_at=new Date().toISOString();
  }
  return {data,error:null};
 },channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;
(async()=>{
 const root=path.resolve('dist');
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'console.html':pathname);
  try{const body=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':'text/html');res.end(body);}catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:840}});
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/console#pickups');
  const rows=page.locator('#page .list-row'),sheet=page.locator('#sheet');
  await rows.filter({hasText:'#41'}).waitFor();assert.equal(await rows.count(),3);
  if(process.env.PICKUP_SHOTS)await page.screenshot({path:'/tmp/nc-console-pickups-desktop.png',fullPage:true});
  const statusTabs=page.getByRole('tablist',{name:'حالة طلب القبض'}),lastCall=()=>page.evaluate(()=>window.pickupCalls.at(-1));
  await statusTabs.getByRole('tab',{name:/المصروفة\s*1/}).click();
  assert.equal(await rows.count(),1);
  assert.equal(await statusTabs.getByRole('tab',{name:/المصروفة/}).getAttribute('aria-selected'),'true');
  await page.waitForFunction(()=>window.pickupCalls.at(-1)?.p_status==='paid');
  assert.deepEqual(await lastCall(),{p_captain:null,p_province:null,p_status:'paid'},'the status filter runs on the server');
  // The sliding indicator settles under the chosen tab.
  await page.waitForTimeout(350);
  const [mark,chosen]=await Promise.all([statusTabs.locator('.tab-indicator').boundingBox(),statusTabs.getByRole('tab',{name:/المصروفة/}).boundingBox()]);
  assert.ok(Math.abs(mark.x-chosen.x)<1.5&&Math.abs(mark.width-chosen.width)<1.5,'indicator under the selected tab');
  await rows.first().getByRole('button',{name:'تفاصيل طلب القبض'}).click();
  await sheet.getByRole('heading',{name:'إيصال طلب القبض #42'}).waitFor();
  await sheet.getByText('عهدة الكابتن قبل الصرف',{exact:true}).waitFor();
  assert.equal(await sheet.getByRole('button',{name:'صرف من المكتب'}).count(),0);
  await sheet.locator('.sheet-footer').getByRole('button',{name:'إغلاق'}).click();
  await statusTabs.getByRole('tab',{name:/الملغاة/}).click();assert.equal(await rows.count(),1);
  await statusTabs.getByRole('tab',{name:/^الكل/}).click();
  await page.getByLabel('محافظة القبض').selectOption('province-2');assert.equal(await rows.count(),1);
  await page.getByLabel('محافظة القبض').selectOption('');
  await page.getByLabel('كابتن القبض').selectOption('captain-2');assert.equal(await rows.count(),1);
  await page.waitForFunction(()=>window.pickupCalls.at(-1)?.p_captain==='captain-2');
  await page.getByLabel('محافظة القبض').selectOption('province-2');
  await page.waitForFunction(()=>window.pickupCalls.at(-1)?.p_province==='province-2');
  assert.deepEqual(await lastCall(),{p_captain:'captain-2',p_province:'province-2',p_status:null});
  await page.getByRole('button',{name:'مسح الفلاتر'}).click();
  await rows.nth(2).waitFor();assert.equal(await rows.count(),3);
  assert.equal(await page.getByLabel('كابتن القبض').inputValue(),'');
  const search=page.getByLabel('البحث برقم القبض أو المستلم أو الموبايل…');
  // A nonempty page search coalesces keystrokes. Wait for the filtered list itself.
  await search.fill('0933000011');
  await rows.nth(1).waitFor({state:'detached',timeout:3000});
  assert.equal(await rows.count(),1);
  assert.match(await rows.first().innerText(),/#41/);
  assert.equal(await search.inputValue(),'0933000011');
  await rows.first().getByRole('button',{name:'تفاصيل طلب القبض'}).click();
  await sheet.getByText('ريم المستلمة',{exact:true}).waitFor();await sheet.getByText('الطابق الأول',{exact:true}).waitFor();
  await sheet.getByRole('button',{name:'إسناد لكابتن'}).click();
  await sheet.getByLabel('الكابتن',{exact:true}).selectOption('captain-1');
  await sheet.getByRole('button',{name:'حفظ التعديل'}).click();
  await rows.first().getByText(/الكابتن سامي/).waitFor();
  const write=await page.evaluate(()=>window.pickupWrites.at(-1));assert.equal(write.args.p_captain,'captain-1');
  await rows.first().getByRole('button',{name:'تفاصيل طلب القبض'}).click();
  await sheet.getByRole('button',{name:'رفض الطلب'}).click();
  const confirm=page.locator('#confirm');await confirm.getByLabel(/السبب|الملاحظة/).fill('إلغاء بناء على طلب المستلمة');
  await confirm.getByRole('button',{name:'رفض الطلب',exact:true}).click();
  await rows.first().getByText('مرفوض',{exact:true}).waitFor();
  assert.equal((await page.evaluate(()=>window.pickupWrites.at(-1))).args.p_paid,false);
  await search.fill('');
  await rows.nth(2).waitFor();
  assert.equal(await rows.count(),3);
  await page.evaluate(()=>window.pickupRows.unshift({...window.pickupRows[0],id:'request-4',request_no:44,status:'pending',captain:null,captain_id:null,note:null}));
  await page.getByRole('button',{name:'تحديث القبض',exact:true}).click();
  const officeRow=rows.filter({hasText:'#44'});await officeRow.waitFor();
  await officeRow.getByRole('button',{name:'تفاصيل طلب القبض'}).click();
  await sheet.getByRole('button',{name:'صرف من المكتب'}).click();
  await confirm.getByRole('button',{name:'تأكيد الصرف',exact:true}).click();
  await officeRow.getByText('تم الصرف',{exact:true}).waitFor();
  assert.equal((await page.evaluate(()=>window.pickupWrites.at(-1))).args.p_paid,true);
  await page.getByRole('button',{name:'قواعد القبض',exact:true}).click();
  await sheet.getByLabel('القبض مفعّل في التطبيقات').waitFor();
  assert.equal(await sheet.getByLabel('أجرة توصيل طلب القبض للكابتن (ل.س)').inputValue(),'5000');
  await sheet.getByRole('button',{name:'رجوع',exact:true}).click();
  if(process.env.PICKUP_SHOTS){await page.setViewportSize({width:390,height:840});await page.screenshot({path:'/tmp/nc-console-pickups-mobile.png',fullPage:true});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
  await page.evaluate(()=>window.pickupMode='offline');await page.getByRole('button',{name:'تحديث القبض',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'تعذر الوصول لخدمة القبض'}).waitFor();assert.equal(await rows.count(),4);
  await page.evaluate(()=>window.pickupMode='legacy');await page.getByRole('button',{name:'إعادة المحاولة'}).click();
  await page.getByText(/يحتاج سجل الطلبات السابقة إلى تحديث خدمة القبض/).waitFor();
  await page.setViewportSize({width:390,height:840});
  await page.locator('.tabbar').getByRole('button',{name:'المزيد',exact:true}).click();
  await page.locator('.sidebar a[href="/console#pickups"]').waitFor();
  assert.deepEqual(errors,[]);await context.close();
  console.log('Console pickup route passed history, filters, recipient details, receipt, assignment, rejection, stale data and pre-migration fallback.');
 }finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exit(1);});
