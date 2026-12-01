// Drives the real console balances page against synthetic server responses: attention items, the negative-balance
// alert with person, amount and reason, withdrawal decisions, deductions and rewards with a reason, withdrawal and
// share settings, and a person's statement. Totals come from the server; per-person balances live on the users page.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];
const answer=data=>Promise.resolve({data,error:null}),failure=message=>Promise.resolve({data:null,error:{message}});
const earnings={
 totals:{positive:40,people:2,held:15},
 negative:[{id:'u1',name:'مسوّقة <b>أولى</b>',role:'marketer',balance:-3,cause:{kind:'order_return',amount:-20,reason:'مرتجع طلب رقم 12',at:'2026-11-29T10:00:00Z'}}],
 withdrawals:[{id:'w1',user_id:'u2',name:'مشرفة',amount:15,requested_at:'2026-11-29T08:00:00Z',balance:40}],
 settings:{personal_orders_enabled:false,enabled:false,min:0,note:'',manager_rate:0,deputy_rate:0}
};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const q={then:(ok,err)=>Promise.resolve({data:[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 rpc:(name,args)=>{
  window.calls.push([name,args]);
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_products')return answer([{id:'p1',name:'مجموعة العناية',price:100,active:true}]);
  if(name==='earnings_admin_overview')return answer(earnings);
  if(name==='earnings_admin_statement')return answer({name:'مسوّقة <b>أولى</b>',balance:-3,held:0,entries:[{id:1,kind:'order_return',amount:-20,order_no:12,reason:'مرتجع طلب رقم 12',at:'2026-11-29T10:00:00Z'},{id:2,kind:'admin_deduction',amount:-3,reason:'<i>تأخر</i>',at:'2026-11-29T09:00:00Z'}],withdrawals:[],settings:earnings.settings});
  if(name==='earnings_admin_withdrawal'){earnings.withdrawals=[];return answer(null);}
  if(name==='earnings_admin_adjust'){if(!args.p_reason)return failure('اكتب السبب');return answer(null);}
  if(name==='earnings_save_settings'){Object.assign(earnings.settings,args.p_data);return answer(null);}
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
  const sheet=page.locator('#sheet'),confirm=page.locator('#confirm');
  const last=name=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).map(c=>c[1]).pop(),name);

  // 1) The home page alerts the administration: negative balance (person, amount, reason) and withdrawals.
  await page.goto(origin+'/console#home');
  const home=page.locator('main');
  await home.getByText('1 رصيد سالب').waitFor();
  const homeText=await home.textContent();
  assert.ok(homeText.includes('مرتجع طلب رقم 12')&&homeText.includes('-3'),'the alert names the amount and the reason');
  assert.ok(homeText.includes('طلب سحب بانتظار قرار'));
  assert.equal(await home.locator('b b').count(),0,'names are text, never markup');

  // 2) The balances page.
  await page.goto(origin+'/console#rewards');
  await page.getByRole('heading',{name:'أرصدة سالبة'}).waitFor();
  const pageText=await page.locator('main').textContent();
  assert.ok(pageText.includes('السحب غير مفعّل')&&pageText.includes('15')&&pageText.includes('2 حساب له حركات'),'totals come from the server');
  assert.ok(pageText.includes('من سعر المنتج في لوحة التحكم قبل أي إضافات')&&pageText.includes('على الطلبات الجديدة فقط'),'the rate basis and its effect are explained');

  // 3) Rejecting a withdrawal needs a reason; the decision reaches the server once.
  await page.locator('[data-action="earn-wd"][data-value="w1:reject"]').click();
  await confirm.locator('[data-action="confirm-yes"]').click();
  await confirm.locator('#prompt-error').getByText('اكتب الملاحظة').waitFor();
  await confirm.locator('#prompt-note').fill('بيانات ناقصة');
  await confirm.locator('[data-action="confirm-yes"]').click();
  await page.getByRole('heading',{name:'طلبات السحب'}).waitFor({state:'detached'});
  assert.deepEqual(await last('earnings_admin_withdrawal'),{p_id:'w1',p_paid:false,p_note:'بيانات ناقصة'});

  // 4) A deduction with its reason.
  await page.locator('[data-action="edit"][data-value="earn-adjust:u1"]').click();
  const form=sheet.locator('#editor');
  await form.locator('[name=kind]').selectOption('deduction');
  await form.locator('[name=amount]').fill('2.5');
  await form.locator('[name=reason]').fill('فقدان عينة');
  await form.locator('button[type=submit]').click();
  await form.waitFor({state:'hidden'});
  const adj=await last('earnings_admin_adjust');
  assert.deepEqual([adj.p_user,adj.p_kind,adj.p_amount,adj.p_reason],['u1','deduction',2.5,'فقدان عينة']);
  assert.match(adj.p_id,/^[0-9a-f-]{36}$/,'each adjustment carries its own id so it cannot count twice');

  // 5) Withdrawal rules and leader shares, saved from the console for the apps.
  await page.locator('[data-action="edit"][data-value="earn-settings"]').click();
  const settings=sheet.locator('#editor');
  assert.equal(await settings.locator('[name=personal_orders_enabled]').isChecked(),false,'personal purchases stay off until the compatible apps are accepted');
  await settings.locator('[name=enabled]').check();
  await settings.locator('[name=min]').fill('5000');
  await settings.locator('[name=note]').fill('يُصرف نقداً عبر المشرفة');
  await settings.locator('[name=manager_rate]').fill('2');
  await settings.locator('[name=deputy_rate]').fill('1');
  await settings.locator('[name=fee]').fill('5000');
  await settings.locator('button[type=submit]').click();
  await settings.waitFor({state:'hidden'});
  assert.deepEqual(await last('earnings_save_settings'),{p_data:{personal_orders_enabled:false,enabled:true,min:5000,note:'يُصرف نقداً عبر المشرفة',manager_rate:2,deputy_rate:1,fee:5000}},'the withdrawal delivery fee is set from the console');
  await page.locator('main').getByText('السحب مفعّل',{exact:true}).waitFor();
  // Personal purchases have their own switch; changing withdrawal rules never turns them on implicitly.
  await page.locator('main').getByText('الشراء من الرصيد غير مفعّل',{exact:true}).waitFor();
  await page.locator('[data-action="edit"][data-value="earn-settings"]').click();
  await settings.locator('[name=personal_orders_enabled]').check();
  await settings.locator('button[type=submit]').click();
  await settings.waitFor({state:'hidden'});
  assert.equal((await last('earnings_save_settings')).p_data.personal_orders_enabled,true);
  await page.locator('main').getByText('الشراء من الرصيد مفعّل',{exact:true}).waitFor();
  await page.locator('[data-action="edit"][data-value="earn-settings"]').click();
  assert.equal(await settings.locator('[name=personal_orders_enabled]').isChecked(),true,'the saved purchase setting is restored');
  await settings.locator('[name=personal_orders_enabled]').uncheck();
  await settings.locator('button[type=submit]').click();
  await settings.waitFor({state:'hidden'});
  assert.equal((await last('earnings_save_settings')).p_data.personal_orders_enabled,false);
  assert.equal((await last('earnings_save_settings')).p_data.enabled,true,'disabling purchases keeps withdrawals enabled');
  await page.locator('main').getByText('الشراء من الرصيد غير مفعّل',{exact:true}).waitFor();


  // 5b) Purchase offers from the balance: the examples the owner gave, saved as tiers; blank rows are dropped.
  await page.locator('[data-action="edit"][data-value="personal-offers"]').click();
  const offers=page.locator('form[data-kind="personal-offers"]');
  await offers.waitFor();
  for(const [i,min,kind,value,free] of [[0,'100000','amount','5000',false],[1,'200000','amount','20000',false],[2,'500000','percent','10',false],[3,'1000000','none','',true]]){
   await offers.locator('[name=offer_min_'+i+']').fill(min);await offers.locator('[name=offer_kind_'+i+']').selectOption(kind);
   if(value)await offers.locator('[name=offer_value_'+i+']').fill(value);
   if(free)await offers.locator('[name=offer_free_'+i+']').check();
  }
  await offers.locator('[name=poffer_product_0]').selectOption('p1');await offers.locator('[name=poffer_qty_0]').fill('3');await offers.locator('[name=poffer_value_0]').fill('3000');
  await offers.locator('button[type=submit]').click();
  await offers.waitFor({state:'hidden'});
  assert.deepEqual((await last('earnings_save_settings')).p_data.personal_offers,[
   {scope:'order',min:100000,kind:'amount',value:5000,free_delivery:false,label:''},{scope:'order',min:200000,kind:'amount',value:20000,free_delivery:false,label:''},
   {scope:'order',min:500000,kind:'percent',value:10,free_delivery:false,label:''},{scope:'order',min:1000000,kind:'none',value:0,free_delivery:true,label:''},
   {scope:'product',product_id:'p1',min_qty:3,kind:'amount',value:3000,free_delivery:false,label:''}],'four tiers saved; empty rows dropped');
  await page.getByText('عند شراء 1,000,000 ل.س فأكثر: توصيل مجاني',{exact:false}).first().waitFor();
  await page.getByText('خصم 5,000',{exact:false}).first().waitFor();
  await page.getByText('عند شراء 3 قطعة فأكثر من',{exact:false}).first().waitFor();

  // 6) A person's statement lists each movement with its reason, as text.
  await page.locator('[data-action="earn-statement"][data-value="u1"]').first().click();
  await sheet.getByText('مرتجع طلب رقم 12').waitFor();
  assert.ok((await sheet.textContent()).includes('<i>تأخر</i>'),'reasons are shown as text');
  assert.equal(await sheet.locator('i').filter({hasText:'تأخر'}).count(),0);
  await sheet.getByRole('button',{name:'إغلاق'}).click();

  assert.equal(errors.length,0,'no page errors: '+errors.join('; '));
  console.log('Console earnings passed: alerts, withdrawals, deductions, settings and statement.');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
