// Exercise the published HTML and standalone console with synthetic server responses.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=role=>`
window.DELIVERY_CONFIG=window.DELIVERY_CONFIG||{};
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
const captain={id:'e0000000-0000-4000-8000-123456789012',name:'كابتن الاختبار'};
const dual={id:'d0000000-0000-4000-8000-123456789012',auth_user_id:'a0000000-0000-4000-8000-123456789012',phone:'0912345678',name:'كابتن مسجّل'};
const payments=[];
const ledger=()=>({captain_id:captain.id,name:captain.name,delivered_total:100,paid_total:payments.length?40:0,balance:payments.length?60:100});
const scenario='${role}';
const adsPermission={operations:'ads_operations',finance:'ads_finance'}[scenario];
const adminAccounts=[{email:'full@example.test',name:'مدير الشركة',status:'active',role:'full',permissions:null}];
window.qaOwner=scenario==='owner';
window.qaConsoleCalls=[];window.qaInvites=[];
window.qaPermissions=['console:orders:read','console:catalogue:write'];
let strong=false;
window.qaResetMfa=()=>{strong=false;};
const diagnosticIssue={id:'fixture-issue',app:'console',error_type:'TypeError',operation:'appearance.save',state:'new',occurrences:1};
const canReadDiagnostics=()=>window.qaOwner?strong:window.qaDiagnosticsGrant===true;
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{},mfa:{
   listFactors:async()=>({data:{totp:[{id:'owner-factor',status:'verified'}]}}),
   challengeAndVerify:async({code})=>code==='123456'?(strong=true,{error:null}):{error:Error('Invalid code')}
  }},
 from:table=>{const q={then:(ok,err)=>Promise.resolve({data:({captain_balances:[ledger()],captain_payments:payments,captains:[captain,dual]})[table]||[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq','in','or','gte','lte','lt','gt','abortSignal','maybeSingle','neq','is','not'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:path=>({data:{publicUrl:'https://assets.example/'+path}})})},
 functions:{invoke:async(name,{body})=>{
  if(name!=='owner-invite-admin'||!strong||!window.qaOwner)throw Error('Unexpected invite');
  window.qaInvites.push(body);
  if(window.qaUnconfirmedInvite)return {data:{ok:true,email:body.console_email},error:null};
  adminAccounts.push({email:body.console_email,name:body.name,permissions:body.mode==='full'?null:body.permissions,role:body.mode==='full'?'full':'staff',status:'pending'});
  return {data:{ok:true,email:body.console_email,permissions:body.permissions,mode:body.mode},error:null};
 }},
 rpc:(name,args)=>{
  window.qaConsoleCalls.push(name);
  if(name==='my_access')return Promise.resolve({data:{role:['full','owner'].includes(scenario)?'full':scenario==='legacy-owner'?'none':'staff',perms:scenario==='scoped'?window.qaPermissions:adsPermission?[adsPermission]:['view_orders'],is_owner:window.qaOwner}});
  if(name==='console_section_data')return Promise.resolve({data:{}});
  if(name==='admin_financial_people')return Promise.resolve({data:{rows:[],has_more:false},error:null});
  if(name==='admin_order_directory')return Promise.resolve({data:{rows:[],total:0,facets:{}}});
  if(name==='admin_catalogue')return Promise.resolve({data:{products:[],collections:[],tags:[]}});
  if(name==='owner_admin_invites')return Promise.resolve(window.qaOwner?{data:adminAccounts}:{error:{message:'غير مسموح'}});
  if(name==='owner_has_strong_session')return Promise.resolve({data:strong,error:null});
  if(name==='owner_save_console_permissions'){
   if(!strong||!window.qaOwner)throw Error('Unexpected permission update');
   const account=adminAccounts.find(a=>a.email===args.p_email);
   account.permissions=args.p_mode==='full'?null:args.p_permissions;
   account.role=args.p_mode==='full'?'full':'staff';
   return Promise.resolve({data:{email:args.p_email,mode:args.p_mode,permissions:args.p_permissions},error:null});
  }
  if(name==='diagnostics_permission')return Promise.resolve({data:canReadDiagnostics()});
  if(name==='diagnostics_directory'){
   if(!canReadDiagnostics())return Promise.resolve({error:{message:'يلزم تفويض التشخيص التقني من المالك'}});
   if(window.qaDiagnosticsError)return Promise.resolve({error:{message:'تعذّر الاتصال بخادم التقارير'}});
   return Promise.resolve({data:{total:1,rows:[diagnosticIssue],summary:{new:1,critical:0,issues:1,events:1},can_write:window.qaOwner}});
  }
  if(name==='diagnostics_details')return Promise.resolve({data:{issue:diagnosticIssue,events:[],history:[]}});
  if(name==='ads_partner_owner_workspace')return Promise.resolve(window.qaOwner?{data:{partners:[],accounts:[]},error:null}:{error:{message:'غير مسموح'}});
  if(name==='ads_partner_owner'){
   if(!strong||!window.qaOwner||args.p_action!=='invite'||!args.p_request_id)throw Error('Unexpected agency invite');
   (window.qaPartnerInvites||=[]).push(args.p_payload);
   return Promise.resolve({data:{invite:{token:'ab'.repeat(32),email:args.p_payload.email,partner_name:args.p_payload.partner_name,expires_at:'2026-12-07T10:00:00Z'}},error:null});
  }
  if(name==='ads_admin_workspace')return Promise.resolve({data:{
   enabled:false,can_settings:window.qaOwner||scenario==='legacy-owner',can_operate:window.qaOwner||scenario==='operations',can_finance:window.qaOwner||scenario==='finance',
   pages:[],campaigns:[],settings:{min_budget:1,max_budget:10000},
  }});
  if(name==='staff_directory'){
    const query={order:()=>query,range:async()=>({data:[{id:dual.auth_user_id,name:dual.name,phone:dual.phone,role:'captain'}]})};
    return query;
  }
  if(name==='admin_team_directory')return Promise.resolve({data:{total:0,offset:0,limit:50,rows:[],summary:{teams:0,active:0,approved:0,pending:0}},error:null});
  if(name==='admin_team_filters')return Promise.resolve({data:{supervisors:[],managers:[],deputies:[]},error:null});
  if(name==='admin_user_directory'){
   const rows=args.p_role==='captain'?[{id:captain.id,user_id:null,name:captain.name,phone:null,active:true,linked:false,warehouse:null,province:null,areas:0,due:100,delivered:1,collections:null},
     {id:dual.id,user_id:dual.auth_user_id,name:dual.name,phone:dual.phone,active:true,linked:true,warehouse:'مستودع دمشق',province:'دمشق',areas:2,due:0,delivered:0,collections:null}]:[];
   return Promise.resolve({data:{role:args.p_role,total:rows.length,offset:0,limit:50,rows,counts:{captain:2,marketer:0,supervisor:0,manager:0,deputy:0}},error:null});
  }
  if(name==='receive_captain_payment'){
   if(args.p_captain!==captain.id||args.p_amount!=='40'||!args.p_id)throw Error('Unexpected receipt');
   payments.push({id:args.p_id,captain_id:captain.id,amount:40,note:args.p_note,created_at:new Date().toISOString()});
   return Promise.resolve({data:args.p_id,error:null});
  }
  if(name==='commerce_save_product'||name==='commerce_save'){window.lastWrite={name,args};return Promise.resolve({data:args.p_id});}
  return Promise.resolve({data:name==='team_directory'?{accounts:[],teams:[]}:name==='subscription_access'?{schema:1,allowed:true,configured:false}:name==='commerce_admin_data'?{categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[]}:name==='commerce_operations_summary'?{waiting:[],waiting_count:0,reservations:[]}:[],error:null});},
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;
(async()=>{
 const root=path.resolve('dist');
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'/console.html':pathname==='/console/practice'?'/console-training.html':pathname);
  try{const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.json')?'application/json':'text/html');res.end(bytes);}catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port;
  for(const role of ['full','owner','operations','finance','legacy-owner','scoped','staff']){
   const context=await browser.newContext({serviceWorkers:'block',viewport:{width:role==='full'?1280:390,height:840}});
   const errors=[];await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture(role)}):r.request().url().startsWith(origin)?r.continue():r.abort());
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   const route=['owner','legacy-owner'].includes(role)?'#ad-funding':['operations','finance'].includes(role)?'#staff':'';
   await page.goto(origin+'/console'+route);
   if(role==='full'){
     const accounts=['supervisor','manager','deputy','captain'].map((role,i)=>({id:'00000000-0000-4000-8000-00000000000'+i,name:role,role}));
     const teams=[],created=[];let directoryOffline=false;
     await page.route('**/api/training',async route=>{
       const body=route.request().postDataJSON();
       if(body.action==='users'){
         if(directoryOffline)return route.fulfill({status:503,json:{error:'Unavailable'}});
         return route.fulfill({json:{users:[...accounts,...created.map(a=>({id:a.request_id,name:a.name,phone:a.phone,role:a.role,active:true,approved:false}))]}});
       }
       if(body.action==='create')created.push(body);
       if(body.action==='save-team'){
         const old=teams.findIndex(t=>t.id===body.id);
         if(old<0)teams.push(body);else teams[old]=body;
       }
       await route.fulfill({json:body.action==='team-directory'?{accounts,teams}:{id:body.id}});
     });
     await page.locator('.sidebar a[href="/console#catalogue"]').click();
     await page.getByRole('tab',{name:/الأصناف/}).click();
     await page.getByRole('button',{name:'صنف جديد',exact:true}).first().click();
     const form=page.locator('#editor');
     await form.locator('[name=name]').fill('العناية بالبشرة');
     await form.locator('[name=position]').fill('4');
     await form.locator('[name=active]').uncheck();
     const picture={name:'rose.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64')};
     await form.locator('[name=category_file]').setInputFiles(picture);
     await form.locator('[type=submit]').click();
     await form.waitFor({state:'hidden'});
     const category=await page.evaluate(()=>window.lastWrite.args.p_data);
     assert.equal(category.active,false);assert.equal(category.position,'4');assert.match(category.image_url,/assets\.example/);
     await page.getByRole('tab',{name:/المنتجات/}).click();
     await page.getByRole('button',{name:'منتج جديد',exact:true}).first().click();
     const studioTab=name=>form.getByRole('tab',{name}).click();
     await form.locator('[name=name]').fill('ورد');
     await studioTab('المحتوى');await form.locator('[name=description]').fill('ماء ورد');
     await studioTab('التسعير والحدود');
     for(const [key,value] of Object.entries({price:'100',price_usd:'3.5',cost:'40',cost_usd:'2',max_order_qty:'3',marketer_points:'5',supervisor_points:'2'}))
       await form.locator('[name='+key+']').fill(value);
     await studioTab('الوسائط');
     await form.getByRole('button',{name:'إضافة وسيط'}).click();
     // Force the submit to happen before the browser finishes reading the chosen file.
     await page.evaluate(()=>{
       const slice=File.prototype.slice;
       const gate=new Promise(resolve=>{window.resumeProductRead=resolve;});
       File.prototype.slice=function(...args){
         const blob=slice.apply(this,args);
         if(this.name==='rose.png'){
           File.prototype.slice=slice;
           const read=blob.arrayBuffer.bind(blob);
           blob.arrayBuffer=async()=>{await gate;return read();};
         }
         return blob;
       };
     });
     await form.locator('[name=media_file]').setInputFiles(picture);
     await form.locator('[type=submit]').click();
     await page.evaluate(()=>window.resumeProductRead());
     await form.waitFor({state:'hidden'});
     const write=await page.evaluate(()=>window.lastWrite);
     assert.equal(write.name,'commerce_save_product');assert.equal(write.args.p_create,true);
     assert.equal(write.args.p_data.description,'ماء ورد');assert.equal(write.args.p_data.max_order_qty,'3');
     assert.equal(write.args.p_data.gallery_v1,true);
     assert.equal(write.args.p_data.media[0].gallery_cover.state,'review');
     assert.match(write.args.p_data.media[0].url,/assets\.example/);
     assert.match(write.args.p_data.media[0].thumb_url,/assets\.example/,'a thumbnail is made and uploaded with the image');
     assert.deepEqual([write.args.p_data.media[0].mime,write.args.p_data.media[0].width],['image/png',1]);
     await page.locator('.sidebar a[href="/console#teams"]').click();
     await page.getByRole('button',{name:'فريق جديد',exact:true}).click();
     const teamForm=page.locator('#editor');
     await teamForm.getByLabel('اسم الفريق').fill('فريق الاختبار');
     await teamForm.getByLabel('كود انضمام المسوّقات').fill('aaa123');
     await teamForm.getByLabel('حساب مشرفة الفريق').selectOption('practice:'+accounts[0].id);
     await teamForm.getByLabel('حساب مديرة المبيعات').selectOption('practice:'+accounts[1].id);
     assert.equal(await teamForm.locator('input[type=email],input[name=default_margin]').count(),0);
     await teamForm.getByRole('button',{name:'حفظ التعديل'}).click();
     await page.locator('[data-action="team-tab"][data-value="practice"]').click();
     const card=page.locator('#page tr.practice-team').filter({hasText:'فريق الاختبار'});
     await card.waitFor();
     assert.equal(teams[0].deputy_id,null);
     await card.getByRole('button',{name:'إعداد الفريق'}).click();
     await teamForm.getByLabel('نائبة مديرة المبيعات (اختياري)').selectOption('practice:'+accounts[2].id);
     await teamForm.getByRole('button',{name:'حفظ التعديل'}).click();
     await card.getByText('deputy',{exact:true}).waitFor();
     assert.equal(teams.length,1);assert.equal(teams[0].deputy_id,accounts[2].id);
     await page.locator('.sidebar a[href="/console#finance"]').click();
     const captainRow=page.getByRole('row').filter({hasText:'كابتن الاختبار'});
     await captainRow.getByRole('button',{name:'استلام دفعة'}).click();
     await page.getByLabel('المبلغ المستلم (ل.س)').fill('40');
     await page.getByLabel('ملاحظة (اختيارية)').fill('دفعة اختبار');
     await page.getByRole('button',{name:'تأكيد استلام الدفعة'}).click();
     await captainRow.getByText('60 ل.س',{exact:true}).waitFor();
     await page.locator('.list-row').getByText(/دفعة اختبار/).waitFor();
     assert.equal(await page.locator('#page').getByText('أرصدة الأشخاص').count(),0);
     await page.locator('.sidebar a[href="/console#rewards"]').click();
     await page.getByRole('heading',{name:'قواعد القبض والحصص'}).waitFor();
     await page.getByRole('heading',{name:'أرصدة الأشخاص'}).waitFor();
     await page.locator('.sidebar a[href="/console#staff"]').click();
     const directory=page.locator('#page tbody tr');
     await directory.filter({hasText:'كابتن الاختبار'}).waitFor();
     assert.equal(await directory.filter({hasText:'كابتن مسجّل'}).count(),1);
     assert.ok((await directory.filter({hasText:'كابتن مسجّل'}).textContent()).includes('مستودع دمشق'),'captains are listed with their warehouse');
     const trainingTab=page.getByRole('tab',{name:/حسابات التدريب/});
     for(const accountRole of ['marketer','supervisor']){
       await page.getByRole('button',{name:'حساب جديد',exact:true}).click();
       await form.locator('[name=role]').selectOption(accountRole);
       await form.locator('[name=team_id]').selectOption({label:'فريق الاختبار'});
       await form.locator('[name=name]').fill('حساب '+accountRole);await form.locator('[name=phone]').fill('٠٩٣٤٥٦٧٨٩٠');
       await form.locator('[name=password]').fill('Training-Only');await form.locator('[name=province_id]').selectOption({label:'دمشق'});
       if(accountRole==='marketer')assert.equal(await form.locator('[name=captain]').count(),0);
       else{await form.locator('[name=previous_supervisor]').check();await form.locator('[name=margin]').fill('4.5');}
       await form.locator('[type=submit]').click();await form.waitFor({state:'hidden'});
       await trainingTab.click();
       const row=directory.filter({hasText:'حساب '+accountRole});
       await row.waitFor();assert.equal(await row.getByRole('link',{name:'دخول الحساب'}).getAttribute('href'),'/console/practice');
       assert.equal(await row.getByRole('button',{name:'تحديد الفريق'}).count(),0);
       assert.equal(created.at(-1).phone,'0934567890');assert.equal(created.at(-1).captain,undefined);assert.equal(created.at(-1).team_id,teams[0].id);assert.equal(created.at(-1).role,accountRole);
     }
     await page.reload();await trainingTab.click();await directory.filter({hasText:'حساب marketer'}).waitFor();
     await directory.filter({hasText:'حساب supervisor'}).waitFor();
     directoryOffline=true;
     await page.getByRole('button',{name:'تحديث البيانات'}).click();
     await page.getByRole('alert').filter({hasText:'تعذّر تحميل حسابات التدريب'}).waitFor();
     await page.getByRole('tab',{name:/كباتن التوصيل/}).click();
     await directory.filter({hasText:'كابتن الاختبار'}).waitFor();
     directoryOffline=false;await trainingTab.click();
     await directory.filter({hasText:'حساب marketer'}).waitFor();
     const links=page.locator('.sidebar nav .nav-item');
     await links.first().waitFor();
     const destinations=await links.evaluateAll(items=>items.flatMap(item=>item.dataset.routes.split(' ').map(id=>'/console#'+id)));
     assert.equal(new Set(destinations).size,destinations.length);
     assert.ok(destinations.includes('/console#downloads'));
     let downloadsReads=0;
     await page.route('**/api/download-page', async r=>{
       assert.equal(r.request().postDataJSON().p_action,'read');
       if(!downloadsReads++)return r.fulfill({status:503,json:{error:'temporarily unavailable'}});
       return r.fulfill({json:{revision:0,draft:{},live:{},history:[],stats:[]}});
     });
     for(const url of destinations){
       assert.match(url,/^\/console#[a-z]+(?:-[a-z]+)*$/);
       // A section that shares an entry of the menu is opened from the tabs above the page.
       const own=page.locator('.sidebar nav a[href="'+url+'"]');
       await (await own.count()?own:page.locator('#section-tabs a[href="'+url+'"]')).click();
       await page.locator('.nav-item[aria-current="page"][href="'+url+'"]').waitFor();
       await page.locator('#page h1').waitFor();
       if(url==='/console#downloads'){
         const editor=page.locator('#nc-downloads');
         const error=editor.getByRole('alert');
         await error.getByRole('heading',{name:'إدارة صفحة تحميل التطبيقات'}).waitFor();
         await error.getByRole('button',{name:'إعادة المحاولة'}).click();
         await editor.locator('[name="headline"]').waitFor();
         assert.equal(downloadsReads,2);
         const row=editor.locator('[data-zone="journeys"]');
         const eye=row.locator('[data-dl-act="visibility"]');
         assert.equal(await editor.locator('[data-zone]').count(),8);
         assert.equal(await eye.getAttribute('aria-label'),'إظهار التحدّيات');
         await eye.press('Enter');
         assert.equal(await eye.getAttribute('aria-label'),'إخفاء التحدّيات');
         assert.equal(await eye.getAttribute('aria-pressed'),'true');
         assert.equal(await eye.evaluate(el=>el===document.activeElement),true);
         await row.locator('[data-dl-act="down"]').click();
         assert.equal(await editor.locator('[data-zone]').nth(1).getAttribute('data-zone'),'journeys');
         await row.locator('[data-dl-act="up"]').click();
         await eye.click();
         assert.equal(await eye.getAttribute('aria-pressed'),'false');
         assert.equal(await editor.locator('[data-dl-act="publish"]').isDisabled(),true);
       }
     }
     await page.locator('.sidebar a[href="/console#staff"]').click();
     await page.getByRole('tab',{name:/كباتن التوصيل/}).waitFor();
     assert.equal(await page.getByRole('tab',{name:/حسابات اللوحة/}).count(),0,'a company administrator does not see owner invitations');
     await page.locator('.sidebar a[data-routes~="diagnostics"]').click();await page.locator('#section-tabs a[href="/console#diagnostics"]').click();
     const reports=page.locator('#diagnostics-center');
     await reports.getByRole('alert').filter({hasText:'تفويض التشخيص التقني'}).waitFor();
     assert.equal(await reports.locator('.diagnostic-empty,[data-diagnostic-action="verify"]').count(),0);
     await page.evaluate(()=>{window.qaDiagnosticsGrant=true;});
     const refreshReports=reports.getByRole('button',{name:'تحديث التقارير'});
     await refreshReports.click();
     await reports.getByRole('button',{name:/TypeError/}).click();
     await reports.locator('.diagnostic-detail').getByRole('heading',{name:'TypeError'}).waitFor();
     assert.equal(await reports.locator('[data-diagnostic-status]').count(),0,'a delegated reader cannot update status');
     await page.evaluate(()=>{window.qaDiagnosticsError=true;});
     await refreshReports.click();
     await reports.getByRole('alert').filter({hasText:'تعذّر الاتصال بخادم التقارير'}).waitFor();
     assert.equal(await reports.locator('.diagnostic-empty,.diagnostic-row,[data-diagnostic-status]').count(),0);
   }else if(role==='owner'){
     // Phones with the bottom bar reach every other section through «المزيد».
     await page.locator('.tabbar').getByRole('button',{name:'المزيد',exact:true}).click();
     assert.ok(await page.locator('.sidebar nav .nav-item').count()>20);
     for(const id of ['home','orders','staff','ad-funding'])await page.locator('.sidebar nav a[href="/console#'+id+'"]').waitFor();
     await page.locator('.sidebar a[href="/console#staff"]').click();
     await page.getByRole('tab',{name:/حسابات اللوحة/,selected:true}).waitFor();
     await page.getByText('full@example.test').waitFor();
     await page.getByRole('button',{name:'دعوة مستخدم'}).click();
     const form=page.locator('#admin-invite-form');
     await form.getByLabel('البريد الإلكتروني').fill('Scoped@example.test');
     await form.getByLabel('الاسم (اختياري)').fill('مسؤولة الكتالوج');
     // On a phone what the account will see is a step before the invitation is sent.
     const submit=form.getByRole('button',{name:'إرسال الدعوة'}),preview=form.getByRole('button',{name:'معاينة ما سيراه'});
     await preview.click();
     await submit.click();
     await form.getByRole('alert').filter({hasText:'يلزم اختيار قسم واحد على الأقل'}).waitFor();
     await form.getByRole('button',{name:'تعديل الاختيار'}).click();
     await form.getByText('اختيار قسم بقسم',{exact:true}).click();
     await form.getByLabel('بحث في الأقسام').fill('المنتجات');
     await form.getByLabel('المنتجات والأصناف',{exact:true}).selectOption('write');
     await form.getByLabel('بحث في الأقسام').clear();
     await form.getByLabel('الطلبات',{exact:true}).selectOption('read');
     await page.setViewportSize({width:390,height:432});
     await preview.click();
     assert.ok((await submit.boundingBox()).y+48<=432,'invitation actions fit the reduced viewport');
     await submit.click();
     const mfa=page.getByRole('dialog',{name:'تأكيد هوية المالك'});
     await mfa.waitFor();
     await mfa.getByRole('button',{name:'رجوع'}).click();
     await mfa.waitFor({state:'hidden'});
     assert.equal(await form.getByLabel('البريد الإلكتروني').inputValue(),'Scoped@example.test');
     assert.equal(await page.evaluate(()=>window.qaInvites.length),0);
     await submit.click();
     await mfa.getByLabel('رمز المصادقة').fill('111111');
     const confirm=mfa.getByRole('button',{name:'تحقق ومتابعة'});
     assert.ok((await confirm.boundingBox()).y+48<=432,'MFA submission fits the reduced viewport');
     await confirm.click();
     await mfa.getByRole('status').filter({hasText:'تعذّر تأكيد الرمز'}).waitFor();
     await page.evaluate(()=>{window.qaUnconfirmedInvite=true;});
     await mfa.getByLabel('رمز المصادقة').fill('١٢٣٤٥٦');
     await confirm.click();
     await form.getByRole('alert').filter({hasText:'تعذّر تأكيد إرسال الدعوة'}).waitFor();
     await page.evaluate(()=>{window.qaUnconfirmedInvite=false;});
     await page.setViewportSize({width:390,height:840});
     await form.getByRole('button',{name:'إعادة المحاولة'}).click();
     await form.waitFor({state:'hidden'});
     await page.locator('#toast').filter({hasText:'أُرسلت الدعوة إلى scoped@example.test'}).waitFor();
     const result=page.locator('.admin-account-row,.admin-account-card').filter({hasText:'scoped@example.test'});
     await result.getByText('بانتظار التفعيل').waitFor();
     await result.getByText('1 قراءة فقط · 1 قراءة وتعديل').waitFor();
     const sent={console_email:'scoped@example.test',name:'مسؤولة الكتالوج',mode:'custom',permissions:['console:orders:read','console:catalogue:write']};
     assert.deepEqual(await page.evaluate(()=>window.qaInvites),[sent,sent]);
     // The journey is on a phone here: the card of the account opens its permissions.
     await result.click();
     assert.equal(await form.getByLabel('الطلبات',{exact:true}).inputValue(),'read');
     await form.getByText('كل الأقسام',{exact:true}).click();
     await preview.click();
     await form.getByRole('button',{name:'حفظ الصلاحيات'}).click();
     await form.waitFor({state:'hidden'});
     await result.getByText('قراءة وتعديل لكل الأقسام').waitFor();
     // The same sheet invites an ads funding agency's representative: the owner receives the link and sends it personally.
     await page.getByRole('button',{name:'دعوة مستخدم'}).click();
     await form.getByText('وسيط تمويل إعلاني',{exact:true}).click();
     const create=form.getByRole('button',{name:'إنشاء رابط الدعوة'});
     await create.waitFor();
     assert.equal(await form.getByLabel('البريد الإلكتروني',{exact:true}).isVisible(),false,'the console user fields leave the form');
     await form.getByLabel('اسم الجهة الجديدة').fill('وكالة الضياء');
     await form.getByLabel('بريد ممثل الجهة').fill('Rep@Diaa.example');
     await create.click();
     await form.getByText('رابط الدعوة جاهز').waitFor();
     assert.equal(await form.locator('[data-ap-link]').inputValue(),origin+'/account-setup.html#partner-invite='+'ab'.repeat(32));
     assert.deepEqual(await page.evaluate(()=>window.qaPartnerInvites),[{partner_name:'وكالة الضياء',email:'rep@diaa.example'}]);
     assert.equal(await page.evaluate(()=>window.qaInvites.length),2,'an agency invite never goes through the console user invite');
     await form.locator('[data-ap-close]').click();
     await form.waitFor({state:'hidden'});
     await page.getByRole('tab',{name:/كباتن التوصيل/}).click();
     await page.getByRole('button',{name:'حساب جديد',exact:true}).click();
     await page.locator('#editor [name=role]').waitFor();
     await page.locator('#sheet').getByRole('button',{name:'إغلاق',exact:true}).click();
     await page.evaluate(()=>window.qaResetMfa());
     await page.locator('.tabbar').getByRole('button',{name:'المزيد',exact:true}).click();
     await page.locator('.sidebar a[data-routes~="diagnostics"]').click();await page.locator('#section-tabs a[href="/console#diagnostics"]').click();
     const reports=page.locator('#diagnostics-center');
     const verify=reports.getByRole('button',{name:'التحقق وعرض التقارير'});
     await verify.waitFor();
     assert.equal(await reports.locator('.diagnostic-empty,.diagnostic-row').count(),0);
     assert.ok(!await page.evaluate(()=>window.qaConsoleCalls.includes('diagnostics_directory')));
     await verify.click();
     await mfa.getByLabel('رمز المصادقة').fill('123456');
     await confirm.click();
     await reports.getByRole('button',{name:/TypeError/}).click();
     await reports.locator('[data-diagnostic-status]').waitFor();
     await page.evaluate(()=>{window.qaOwner=false;window.dispatchEvent(new Event('focus'));});
     await page.getByRole('alert').filter({hasText:'تغيّرت صلاحيات الحساب'}).waitFor();
   }else if(role==='scoped'){
     await page.locator('#page').getByText('قراءة فقط',{exact:true}).waitFor();
     assert.equal(await page.locator('.sidebar nav .nav-item').count(),2);
     assert.equal(await page.locator('#page [data-action="order-new"]').isVisible(),false);
     await page.evaluate(()=>{location.hash='#finance';});
     await page.waitForFunction(()=>location.hash==='#orders');
     // An account of a few sections has them in the phone's bar, and its menu under «المزيد».
     assert.deepEqual(await page.locator('.tabbar .tab-label').allTextContents(),['الطلبات','المنتجات','المزيد']);
     await page.locator('.tabbar').getByRole('button',{name:'المزيد',exact:true}).click();
     await page.locator('.sidebar a[href="/console#catalogue"]').click();
     await page.locator('#page [data-action="edit"][data-value="new-product"]').waitFor();
     assert.ok((await page.evaluate(()=>window.qaConsoleCalls)).every(name=>!['commerce_admin_data','owner_admin_invites','admin_payment_breakdown'].includes(name)));
     await page.evaluate(()=>{window.qaPermissions=['console:orders:read'];window.dispatchEvent(new Event('focus'));});
     await page.waitForFunction(()=>location.hash==='#orders');
     assert.equal(await page.locator('.sidebar a[href="/console#catalogue"]').count(),0);
   }else if(['operations','finance','legacy-owner'].includes(role)){
     await page.getByRole('button',{name:'القائمة',exact:true}).click();
     await page.locator('.sidebar a[href="/console#ad-funding"][aria-current="page"]').waitFor();
     assert.equal(await page.locator('.sidebar nav .nav-item').count(),1);
     assert.equal(await page.getByRole('button',{name:'دعوة مستخدم'}).count(),0);
     assert.equal(await page.evaluate(()=>location.hash),'#ad-funding');
     const calls=await page.evaluate(()=>window.qaConsoleCalls);
     assert.ok(!calls.includes('commerce_admin_data')&&!calls.includes('owner_admin_invites'));
   }else{
     await page.getByRole('alert').filter({hasText:'غير مخوّل'}).waitFor();
     assert.equal(await page.locator('.sidebar').count(),0);
   }
   assert.deepEqual(errors,[]);await context.close();
  }
  console.log('All standalone console sections and the restricted account boundary passed.');
 }finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
