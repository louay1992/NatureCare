// Drives the real console balances page against synthetic server responses: attention items, the negative-balance
// alert with person, amount and reason, withdrawal decisions, deductions and rewards with a reason, withdrawal and
// share settings, a person's statement, and booking an order delivered before the ledger existed.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];
const answer=data=>Promise.resolve({data,error:null}),failure=message=>Promise.resolve({data:null,error:{message}});
const earnings={
 people:[{id:'u1',name:'مسوّقة <b>أولى</b>',phone:'0933000111',role:'marketer',balance:-3,held:0,last_at:'2026-11-29T10:00:00Z'},
         {id:'u2',name:'مشرفة',phone:'0911000002',role:'supervisor',balance:40,held:15,last_at:'2026-11-29T09:00:00Z'}],
 negative:[{id:'u1',name:'مسوّقة <b>أولى</b>',role:'marketer',balance:-3,cause:{kind:'order_return',amount:-20,reason:'مرتجع طلب رقم 12',at:'2026-11-29T10:00:00Z'}}],
 withdrawals:[{id:'w1',user_id:'u2',name:'مشرفة',amount:15,requested_at:'2026-11-29T08:00:00Z',balance:40}],
 settings:{enabled:false,min:0,note:'',manager_rate:0,deputy_rate:0},
 unbooked:[{id:'o9',order_no:9,delivered_at:'2026-11-27T10:00:00Z'}]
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
  if(name==='earnings_admin_overview')return answer(earnings);
  if(name==='earnings_admin_statement')return answer({name:'مسوّقة <b>أولى</b>',balance:-3,held:0,entries:[{id:1,kind:'order_return',amount:-20,order_no:12,reason:'مرتجع طلب رقم 12',at:'2026-11-29T10:00:00Z'},{id:2,kind:'admin_deduction',amount:-3,reason:'<i>تأخر</i>',at:'2026-11-29T09:00:00Z'}],withdrawals:[],settings:earnings.settings});
  if(name==='earnings_admin_withdrawal'){earnings.withdrawals=[];return answer(null);}
  if(name==='earnings_admin_adjust'){if(!args.p_reason)return failure('اكتب السبب');return answer(null);}
  if(name==='earnings_save_settings'){Object.assign(earnings.settings,args.p_data);return answer(null);}
  if(name==='earnings_book_delivered'){earnings.unbooked=[];return answer(null);}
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

  // 1) The home page alerts the administration: negative balance (person, amount, reason), withdrawals, unbooked orders.
  await page.goto(origin+'/console#home');
  const home=page.locator('main');
  await home.getByText('1 رصيد سالب').waitFor();
  const homeText=await home.textContent();
  assert.ok(homeText.includes('مرتجع طلب رقم 12')&&homeText.includes('-3'),'the alert names the amount and the reason');
  assert.ok(homeText.includes('طلب سحب بانتظار قرار')&&homeText.includes('مسلَّم قبل تفعيل الأرصدة'));
  assert.equal(await home.locator('b b').count(),0,'names are text, never markup');

  // 2) The balances page.
  await page.goto(origin+'/console#rewards');
  await page.getByRole('heading',{name:'أرصدة سالبة'}).waitFor();
  assert.ok((await page.locator('main').textContent()).includes('السحب غير مفعّل'));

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
  await settings.locator('[name=enabled]').check();
  await settings.locator('[name=min]').fill('5000');
  await settings.locator('[name=note]').fill('يُصرف نقداً عبر المشرفة');
  await settings.locator('[name=manager_rate]').fill('2');
  await settings.locator('[name=deputy_rate]').fill('1');
  await settings.locator('button[type=submit]').click();
  await settings.waitFor({state:'hidden'});
  assert.deepEqual(await last('earnings_save_settings'),{p_data:{enabled:true,min:5000,note:'يُصرف نقداً عبر المشرفة',manager_rate:2,deputy_rate:1}});
  await page.locator('main').getByText('السحب مفعّل',{exact:true}).waitFor();

  // 6) A person's statement lists each movement with its reason, as text.
  await page.locator('[data-action="earn-statement"][data-value="u1"]').first().click();
  await sheet.getByText('مرتجع طلب رقم 12').waitFor();
  assert.ok((await sheet.textContent()).includes('<i>تأخر</i>'),'reasons are shown as text');
  assert.equal(await sheet.locator('i').filter({hasText:'تأخر'}).count(),0);
  await sheet.getByRole('button',{name:'إغلاق'}).click();

  // 7) Booking an order delivered before the ledger is an explicit, confirmed decision.
  await page.locator('[data-action="earn-book"][data-value="o9"]').click();
  await confirm.locator('[data-action="confirm-yes"]').click();
  await page.getByRole('heading',{name:'طلبات سُلّمت قبل تفعيل الأرصدة'}).waitFor({state:'detached'});
  assert.deepEqual(await last('earnings_book_delivered'),{p_order:'o9'});

  assert.equal(errors.length,0,'no page errors: '+errors.join('; '));
  console.log('Console earnings passed: alerts, withdrawals, deductions, settings, statement and booking.');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
