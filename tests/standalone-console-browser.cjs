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
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const q={then:(ok,err)=>Promise.resolve({data:({captain_balances:[ledger()],captain_payments:payments,captains:[captain,dual]})[table]||[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq','in','or','gte','lte','lt','gt','abortSignal','maybeSingle','neq','is','not'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:path=>({data:{publicUrl:'https://assets.example/'+path}})})},
 rpc:(name,args)=>{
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
  return Promise.resolve({data:name==='team_directory'?{accounts:[],teams:[]}:name==='my_access'?{role:'${role}',perms:['view_orders']}:name==='subscription_access'?{schema:1,allowed:true,configured:false}:name==='commerce_admin_data'?{categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[]}:name==='commerce_operations_summary'?{waiting:[],waiting_count:0,reservations:[]}:[],error:null});},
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
  for(const role of ['full','staff']){
   const context=await browser.newContext({serviceWorkers:'block',viewport:{width:role==='full'?1280:390,height:840}});
   const errors=[];await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture(role)}):r.request().url().startsWith(origin)?r.continue():r.abort());
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/console');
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
     await form.locator('[name=media_file]').setInputFiles(picture);
     await form.locator('[type=submit]').click();await form.waitFor({state:'hidden'});
     const write=await page.evaluate(()=>window.lastWrite);
     assert.equal(write.name,'commerce_save_product');assert.equal(write.args.p_create,true);
     assert.equal(write.args.p_data.description,'ماء ورد');assert.equal(write.args.p_data.max_order_qty,'3');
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
     await teamForm.getByRole('button',{name:'حفظ التغييرات'}).click();
     const card=page.locator('#page tr.practice-team').filter({hasText:'فريق الاختبار'});
     await card.waitFor();
     assert.equal(teams[0].deputy_id,null);
     await card.getByRole('button',{name:'إعداد الفريق'}).click();
     await teamForm.getByLabel('نائبة مديرة المبيعات (اختياري)').selectOption('practice:'+accounts[2].id);
     await teamForm.getByRole('button',{name:'حفظ التغييرات'}).click();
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
     await page.getByRole('heading',{name:'قواعد السحب والحصص'}).waitFor();
     await page.getByRole('heading',{name:'أرصدة الأشخاص'}).waitFor();
     await page.locator('.sidebar a[href="/console#staff"]').click();
     const directory=page.locator('#page tbody tr');
     await directory.filter({hasText:'كابتن الاختبار'}).waitFor();
     assert.equal(await directory.filter({hasText:'كابتن مسجّل'}).count(),1);
     assert.ok((await directory.filter({hasText:'كابتن مسجّل'}).textContent()).includes('مستودع دمشق'),'captains are listed with their warehouse');
     const trainingTab=page.getByRole('tab',{name:/حسابات التدريب/});
     for(const accountRole of ['marketer','supervisor']){
       await page.getByRole('button',{name:'إنشاء حساب',exact:true}).click();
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
     await page.getByRole('alert').filter({hasText:'تعذر تحميل حسابات التدريب'}).waitFor();
     await page.getByRole('tab',{name:/كباتن التوصيل/}).click();
     await directory.filter({hasText:'كابتن الاختبار'}).waitFor();
     directoryOffline=false;await trainingTab.click();
     await directory.filter({hasText:'حساب marketer'}).waitFor();
     const links=page.locator('.sidebar nav .nav-item');
     await links.first().waitFor();
     const destinations=await links.evaluateAll(items=>items.map(item=>item.getAttribute('href')));
     assert.equal(new Set(destinations).size,destinations.length);
     for(const url of destinations){
       assert.match(url,/^\/console#[a-z]+(?:-[a-z]+)*$/);
       await page.locator('.sidebar nav a[href="'+url+'"]').click();
       await page.locator('.nav-item[aria-current="page"][href="'+url+'"]').waitFor();
       await page.locator('#page h1').waitFor();
     }
   }else{
     await page.getByRole('alert').filter({hasText:'غير مخوّل'}).waitFor();
     assert.equal(await page.locator('.sidebar').count(),0);
   }
   assert.deepEqual(errors,[]);await context.close();
  }
  console.log('All standalone console sections and the restricted account boundary passed.');
 }finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
