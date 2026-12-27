// The connection drops while someone works (console-access.js, wired in console-app.js): the console, the open window and what was
// typed stay, a strip says so, nothing but the account check is sent, and the work goes on by itself once the account has been
// checked again. A refusal by the server closes the console at once, connection or not.
const assert=require('node:assert/strict');
const {withConsole,json}=require('./console-real-client.cjs');

withConsole(async open=>{
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const {page,context,mode,faults,settle}=await open({viewport}),name=viewport.width+': ';
  const go=async hash=>{await page.evaluate(h=>{location.hash=h;},hash);await settle();};
  const now=()=>page.evaluate(()=>({login:Boolean(document.querySelector('.login-page')),strip:Boolean(document.querySelector('.nc-offline')),windows:[...document.querySelectorAll('dialog[open]')].map(d=>d.id)}));
  mode.access=false;

  await go('coverage');await page.locator('#page').getByRole('button',{name:'محافظة جديدة'}).first().click();
  const field=page.locator('#sheet form input:not([type=checkbox]):not([type=hidden])').first();await field.fill('كفرسوسة');

  // ---- no answer: the one-minute check, then the window getting its focus back ----
  mode.fail=route=>route.abort('internetdisconnected');
  await page.clock.fastForward(61000);await settle();
  assert.deepEqual(await now(),{login:false,strip:true,windows:['sheet']},name+'a minute without a connection keeps the console, and says so');
  await page.evaluate(()=>dispatchEvent(new Event('focus')));await settle();
  assert.deepEqual(await now(),{login:false,strip:true,windows:['sheet']},name+'and so does coming back to the window');
  assert.equal(await field.inputValue(),'كفرسوسة',name+'what was typed is still there');

  // ---- while nobody answers, no read and no write leaves; the check is asked again by itself, more and more rarely ----
  // The fault report is a script of its own, without the client and without the account's data.
  const CHECK=/^(subscription_access|my_access|ads_partner_access|telecom_access)$|app-diagnostics$/,others=()=>mode.sent.filter(n=>!CHECK.test(n));
  mode.sent.length=0;
  await page.locator('#sheet form button[type=submit]').click();await settle();
  assert.deepEqual(others(),[],name+'the save did not leave');
  assert.match(await page.locator('#sheet .form-error').first().textContent(),/اتصال/,name+'and the form says why');
  assert.equal(await field.inputValue(),'كفرسوسة');
  const asked=async ms=>{const before=mode.sent.filter(n=>n==='my_access').length;for(let i=0;i<ms/1000;i++){await page.clock.fastForward(1000);await page.waitForTimeout(8);}await page.waitForTimeout(120);return mode.sent.filter(n=>n==='my_access').length-before;};
  const often=await asked(120000);assert.ok(often>=2&&often<=5,name+'the pauses grow: '+often+' checks in two minutes');

  // ---- it answers again: the account first, then the console goes on where it was ----
  mode.fail=null;mode.sent.length=0;
  await page.evaluate(()=>dispatchEvent(new Event('online')));await settle();
  assert.deepEqual(await now(),{login:false,strip:false,windows:['sheet']},name+'the strip leaves by itself');
  assert.equal(await field.inputValue(),'كفرسوسة',name+'and the form is as it was left');
  mode.sent.length=0;await page.locator('#sheet form button[type=submit]').click();await settle();
  assert.ok(others().length>0,name+'and now the save leaves');
  await page.evaluate(()=>{for(const d of document.querySelectorAll('dialog[open]'))d.close();});

  // ---- the browser itself says the line was cut, however shortly: the account is asked before anything else ----
  await go('finance');mode.sent.length=0;
  await page.evaluate(()=>dispatchEvent(new Event('offline')));
  await page.locator('[data-action="refresh"]').locator('visible=true').first().click();await settle();
  const first=mode.sent.findIndex(n=>!CHECK.test(n));
  assert.ok(first>0&&mode.sent.slice(0,first).includes('my_access'),name+'the refresh waited for the check: '+mode.sent.slice(0,6));

  // ---- a part of the check without an answer is no refusal ----
  mode.fail=route=>/\/rpc\/my_access$/.test(route.request().url())?route.abort('timedout'):route.fulfill(json(200,mode.reply(route)));
  await page.evaluate(()=>dispatchEvent(new Event('focus')));await settle();
  assert.deepEqual(await now(),{login:false,strip:true,windows:[]},name+'the subscription answered, the permissions did not');
  // The training accounts and the download page answer on addresses of their own, with the same session: they wait as well.
  mode.sent.length=0;await go('teams');await go('staff');await go('downloads');assert.deepEqual(others(),[],name+'no section reads on a grant that was not checked');
  mode.fail=null;await page.clock.fastForward(61000);await settle();
  assert.deepEqual(await now(),{login:false,strip:false,windows:[]},name+'the check returned by itself');

  // ---- a refusal closes at once: on the return of the connection, and before anything that waited is sent ----
  await go('coverage');await page.locator('#page').getByRole('button',{name:'محافظة جديدة'}).first().click();await field.fill('كفرسوسة');
  mode.fail=route=>route.abort('internetdisconnected');await page.evaluate(()=>dispatchEvent(new Event('focus')));await settle();
  assert.equal((await now()).strip,true);
  mode.fail=null;mode.answers.my_access={role:'none',perms:[]};mode.sent.length=0;
  await page.locator('#sheet form button[type=submit]').click();await settle();
  assert.deepEqual(await now(),{login:true,strip:false,windows:[]},name+'the account lost its access while the line was down');
  assert.deepEqual(others(),[],name+'and nothing that waited left the page');
  assert.match(await page.locator('.login-page').textContent(),/غير مخوّل/);
  assert.deepEqual(faults,[]);await context.close();
 }

 // ---- each refusal by the server closes the console at once, as before ----
 const signedOut=()=>localStorage.removeItem('naturecare-console-auth');
 const expired=()=>{const key='naturecare-console-auth',s=JSON.parse(localStorage.getItem(key));localStorage.setItem(key,JSON.stringify({...s,expires_at:1}));};
 for(const [say,act,words] of [
  ['the account is refused',({mode})=>{mode.answers.my_access={role:'none',perms:[]};},/غير مخوّل/],
  ['the subscription has ended',({mode})=>{mode.answers.subscription_access={schema:1,allowed:false,reason:'expired'};},/الاشتراك غير متاح/],
  ['the owner became an administrator',({mode})=>{mode.answers.my_access={role:'full',perms:[]};},/تغيّرت صلاحيات/],
  ['the function refuses',({mode})=>{mode.fail=route=>route.fulfill(json(400,{code:'P0001',message:'غير مسموح'}));},/غير مسموح/],
  ['signed out in another tab, with no connection to say so',async({mode,page})=>{await page.evaluate(signedOut);mode.fail=route=>route.abort('internetdisconnected');},/دخول الإدارة/],
  ['the session was ended by the server',async({mode,page})=>{await page.evaluate(expired);mode.fail=route=>/\/auth\/v1\//.test(route.request().url())?route.fulfill(json(400,{error:'invalid_grant',error_description:'Invalid Refresh Token',code:'refresh_token_not_found'})):route.fulfill(json(200,mode.reply(route)));},/دخول الإدارة/],
 ]){
  const it=await open();it.mode.access=false;await act(it);
  await it.page.evaluate(()=>dispatchEvent(new Event('focus')));await it.settle();
  assert.equal(await it.page.locator('.login-page').count(),1,say);assert.match(await it.page.locator('.login-page').textContent(),words,say);
  assert.equal(await it.page.locator('.nc-offline').count(),0,say+': not told as a lost connection');await it.context.close();
 }
 // A question that is saving when the account is refused closes with the console: the login page stays free, and nothing written shows on it.
 {const it=await open(),order={id:'00000000-0000-4000-8000-000000000041',order_no:41,status:'assigned',order_source:'marketer_app',customer_name:'سمر',customer_phone:'0944000410',total:55,delivery_fee:5,created_at:'2026-12-20T10:00:00Z',changed_at:'2026-12-20T10:00:00Z',items:[],order_items:[],events:[]};
  Object.assign(it.mode.answers,{admin_order_directory:{total:1,amount:55,offset:0,limit:50,rows:[order],facets:{all:1,assigned:1}},working_orders:[order]});
  let sent=false;it.mode.fail=route=>/cancel_order$/.test(route.request().url())?new Promise(()=>{sent=true;}):route.fulfill(json(200,it.mode.reply(route)));
  await it.page.evaluate(()=>{location.hash='orders';});await it.settle();await it.page.locator('.orders-table [data-action=order]').first().click();
  await it.page.locator('#sheet [data-action=order-act][data-value*=":cancel"]').click();await it.page.locator('#prompt-note').fill('اتصلت سمر الحلبي');await it.page.locator('#confirm [data-action=confirm-yes]').click();
  await it.page.waitForTimeout(200);assert.equal(sent,true);
  it.mode.answers.my_access={role:'none',perms:[]};await it.page.evaluate(()=>dispatchEvent(new Event('focus')));await it.page.locator('.login-page').waitFor();await it.page.waitForTimeout(200);
  assert.deepEqual(await it.page.evaluate(()=>[[...document.querySelectorAll('dialog[open]')].map(d=>d.id),/سمر/.test(document.body.textContent)]),[[],false]);
  await it.page.locator('#login-form [name=email]').click({timeout:2000});await it.context.close();}
 // The session could not be renewed for want of a connection: a request would go out as a stranger's and be refused as one.
 {const it=await open();it.mode.access=false;await it.page.evaluate(expired);
  it.mode.fail=route=>/\/auth\/v1\//.test(route.request().url())?route.abort('internetdisconnected'):route.fulfill(json(401,{code:'42501',message:'permission denied for function my_access'}));
  // The client tries to renew it for half a minute.
  await it.page.evaluate(()=>dispatchEvent(new Event('focus')));for(let i=0;i<45;i++){await it.page.clock.fastForward(1000);await it.page.waitForTimeout(8);}await it.settle();
  assert.deepEqual([await it.page.locator('.login-page').count(),await it.page.locator('.nc-offline').count()],[0,1]);await it.context.close();}
 // Opened while nobody answers: the login page says why, and the console opens by itself.
 {const it=await open();it.mode.access=false;it.mode.fail=route=>route.abort('internetdisconnected');
  await it.page.reload();await it.settle();assert.equal(await it.page.locator('.login-page').count(),1);assert.equal(await it.page.locator('.nc-offline').count(),1);
  it.mode.fail=null;await it.page.evaluate(()=>dispatchEvent(new Event('online')));await it.settle();
  assert.deepEqual([await it.page.locator('.login-page').count(),await it.page.locator('.nc-offline').count(),await it.page.locator('#page').count()],[0,0,1]);await it.context.close();}
 console.log('console connection browser: passed');
}).catch(error=>{console.error(error);process.exit(1);});
