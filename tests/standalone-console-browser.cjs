// Exercise the published HTML and standalone console with synthetic server responses.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=role=>`
window.DELIVERY_CONFIG=window.DELIVERY_CONFIG||{};
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
const captain={id:'e0000000-0000-4000-8000-123456789012',name:'كابتن الاختبار'};
const payments=[];
const ledger=()=>({captain_id:captain.id,name:captain.name,delivered_total:100,paid_total:payments.length?40:0,balance:payments.length?60:100});
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const q={then:(ok,err)=>Promise.resolve({data:({captain_balances:[ledger()],captain_payments:payments,captains:[captain]})[table]||[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq','in','or','gte','lte','lt','gt','abortSignal','maybeSingle','neq','is','not'])q[k]=()=>q;return q;},
 rpc:(name,args)=>{
  if(name==='receive_captain_payment'){
   if(args.p_captain!==captain.id||args.p_amount!=='40'||!args.p_id)throw Error('Unexpected receipt');
   payments.push({id:args.p_id,captain_id:captain.id,amount:40,note:args.p_note,created_at:new Date().toISOString()});
   return Promise.resolve({data:args.p_id,error:null});
  }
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
     const accounts=['supervisor','manager','deputy'].map((role,i)=>({id:'00000000-0000-4000-8000-00000000000'+i,name:role,role}));
     const teams=[];
     await page.route('**/api/training',async route=>{
       const body=route.request().postDataJSON();
       if(body.action==='save-team'){
         const old=teams.findIndex(t=>t.id===body.id);
         if(old<0)teams.push(body);else teams[old]=body;
       }
       await route.fulfill({json:body.action==='team-directory'?{accounts,teams}:{id:body.id}});
     });
     await page.locator('.sidebar a[href="/console#teams"]').click();
     await page.getByRole('button',{name:'فريق جديد',exact:true}).click();
     const teamForm=page.locator('#editor');
     await teamForm.getByLabel('اسم الفريق').fill('فريق الاختبار');
     await teamForm.getByLabel('كود انضمام المسوّقات').fill('aaa123');
     await teamForm.getByLabel('حساب مشرفة الفريق').selectOption('practice:'+accounts[0].id);
     await teamForm.getByLabel('حساب مديرة المبيعات').selectOption('practice:'+accounts[1].id);
     assert.equal(await teamForm.locator('input[type=email],input[name=default_margin]').count(),0);
     await teamForm.getByRole('button',{name:'حفظ التغييرات'}).click();
     const card=page.locator('.team-card').filter({hasText:'فريق الاختبار'});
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
     assert.equal(await page.locator('#page').getByText('مكافآت المشرفات').count(),0);
     await page.locator('.sidebar a[href="/console#rewards"]').click();
     await page.getByRole('heading',{name:'مكافآت المشرفات'}).waitFor();
     await page.getByRole('heading',{name:'الخصومات الإدارية'}).waitFor();
     const links=page.locator('.sidebar nav .nav-item');
     await links.first().waitFor();
     const destinations=await links.evaluateAll(items=>items.map(item=>item.getAttribute('href')));
     assert.equal(new Set(destinations).size,destinations.length);
     for(const url of destinations){
       assert.match(url,/^\/console#[a-z]+$/);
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
