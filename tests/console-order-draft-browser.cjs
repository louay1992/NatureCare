// A new order waits on the device until it is created (orderDrafts in console-order-create.js, wired in console-app.js): a page that
// is reloaded or closed gives it back with a word about it and a way to start empty, and it is erased when the order is created,
// when it is left on purpose, at sign-out and when another account signs in.
const assert=require('node:assert/strict');
const {withConsole,json}=require('./console-real-client.cjs');

withConsole(async open=>{
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const {page,context,mode,faults,settle}=await open({viewport}),name=viewport.width+': ';
  const data={categories:[],provinces:[{id:'p1',name:'دمشق',active:true}],areas:[{id:'a1',province_id:'p1',name:'المزة',delivery_fee:7,active:true,captain_id:'c1'}],audit:[],teams:[],memberships:[],media:[],settings:{}};
  const quote={items:[{product_id:'x1',name:'وردة',qty:12,unit_price:100}],items_total:1200,delivery_fee:7,total:1207,revision:'v1'};
  Object.assign(mode.answers,{commerce_admin_data:data,admin_products:[{id:'x1',name:'وردة',price:100,active:true}],commerce_admin_quote_direct_order:quote,commerce_admin_submit_direct_order:'new1'});
  const kept=()=>page.evaluate(()=>localStorage.getItem('naturecare-new-order'));
  const field=n=>page.locator('#order-create [name='+n+']'),note=page.locator('#order-create .order-kept');
  const start=async()=>{await page.getByRole('button',{name:'طلب جديد'}).locator('visible=true').first().click();await field('name').waitFor();};
  const again=async()=>{await page.reload();await page.waitForSelector('#page>*');await settle();await start();};
  // The empty form has no product line: the first one comes with the first product (27 December 2026).
  const values=()=>page.evaluate(()=>Object.fromEntries(['province','area','name','phone','address','product','qty'].map(n=>[n,document.querySelector('#order-create [name='+n+']')?.value??''])));
  const full={province:'p1',area:'a1',name:'سمر الحلبي',phone:'0944123456',address:'المزة، شارع 7',product:'x1',qty:'12'},empty={province:'',area:'',name:'',phone:'',address:'',product:'',qty:''};
  const write=async()=>{for(const n of ['province','area'])await field(n).selectOption(full[n]);await page.locator('[data-pick=product] input').fill('وردة');await page.locator('[data-pick=product] [role=option]').first().click();for(const n of ['name','phone','address','qty'])await field(n).fill(full[n]);};

  await page.evaluate(()=>{location.hash='orders';});await settle();await again();
  assert.equal(await note.count(),0,name+'a first form says nothing of a draft');assert.equal(await kept(),null);
  await write();await again();
  assert.deepEqual(await values(),full,name+'a reload gives everything back');
  assert.match(await note.textContent(),/أُعيدت مسودة/,name+'and the form says so');

  // ---- an empty form instead, and the draft one press away ----
  await note.getByRole('button',{name:'بدء طلب فارغ'}).click();
  assert.deepEqual(await values(),empty,name+'the form is empty');assert.equal(await kept(),null,name+'and nothing stays on the device');
  await page.getByRole('button',{name:'تراجع'}).click();
  assert.deepEqual(await values(),full,name+'a press by mistake is taken back');assert.ok(await kept());
  // The empty form was closed before the undo: the draft opens the form again.
  await again();await note.getByRole('button',{name:'بدء طلب فارغ'}).click();await page.keyboard.press('Escape');await page.locator('#sheet').waitFor({state:'hidden'});
  await page.getByRole('button',{name:'تراجع'}).click();await page.locator('#sheet').waitFor();
  assert.deepEqual(await values(),full,name+'the undo opens the form with the draft');assert.ok(await kept(),name+'and it is on the device again');

  // ---- left on purpose ----
  await page.keyboard.press('Escape');await page.locator('#confirm').getByRole('button',{name:'مغادرة'}).click();
  await page.locator('#sheet').waitFor({state:'hidden'});
  assert.equal(await kept(),null,name+'what is left on purpose is erased');
  await start();assert.deepEqual(await values(),empty);

  // ---- the reply is lost: the draft comes back as one that may have been created, with the same request ----
  const ready=async()=>{await page.locator('#order-quote:not(.is-loading) .quote-box').waitFor();await page.waitForFunction(()=>!document.querySelector('#order-create [type=submit]').hasAttribute('aria-disabled'));};
  await write();await ready();
  const sent=[];mode.fail=async route=>{if(!route.request().url().endsWith('/commerce_admin_submit_direct_order'))return route.fulfill(json(200,mode.reply(route)));sent.push(route.request().postDataJSON());return route.abort('connectionreset');};
  await page.locator('#order-create [type=submit]').click();await page.waitForFunction(()=>document.querySelector('#order-form-error').textContent);
  assert.deepEqual(await values(),full);
  mode.fail=null;await again();
  assert.match(await note.textContent(),/فقد يكون الطلب موجودًا/,name+'it says that the order may exist');
  await ready();
  const [second]=await Promise.all([page.waitForRequest(q=>q.url().endsWith('/commerce_admin_submit_direct_order')),page.locator('#order-create [type=submit]').click()]);
  assert.deepEqual(second.postDataJSON(),sent[0],name+'the same request, so the server never makes it twice');
  await settle();assert.equal(await kept(),null,name+'a created order leaves no draft');

  // ---- half a day later, with the console still open ----
  await page.evaluate(()=>{for(const d of document.querySelectorAll('dialog[open]'))d.close();});await start();await write();
  await page.evaluate(()=>{for(const d of document.querySelectorAll('dialog[open]'))d.close();});await page.clock.fastForward(11*3600e3);await settle();
  assert.ok(await kept(),name+'before its age it stays');
  await page.clock.fastForward(2*3600e3);await settle();assert.equal(await kept(),null,name+'past its age it is erased from the device by itself');

  // ---- another account, and sign-out ----
  await page.evaluate(()=>{for(const d of document.querySelectorAll('dialog[open]'))d.close();});await start();await write();await settle();
  // The form is shut before the account is changed on the device: an open one may still write what it holds, as this account.
  // Shutting it steps back in the browser's history, and a reload in the middle of that step never comes.
  await page.evaluate(()=>{document.activeElement.blur();for(const d of document.querySelectorAll('dialog[open]'))d.close();});await settle();
  await page.evaluate(()=>{const x=JSON.parse(localStorage.getItem('naturecare-new-order'));localStorage.setItem('naturecare-new-order',JSON.stringify({...x,user:'someone-else'}));});
  await page.reload();await page.waitForSelector('#page>*');await settle();
  assert.equal(await kept(),null,name+'the draft of another account is erased at sign-in, before any form is opened');
  await start();assert.deepEqual(await values(),empty);await write();assert.ok(await kept());
  await page.evaluate(()=>{for(const d of document.querySelectorAll('dialog[open]'))d.close();document.querySelector('[data-action="profile"]').click();});await page.locator('#sheet [data-action="logout"]').click();
  await page.locator('#confirm').getByRole('button',{name:'تسجيل الخروج'}).click();await page.locator('.login-page').waitFor();
  // The page loads again right after the sign-out, so the wait goes over that load.
  await page.waitForFunction(()=>localStorage.getItem('naturecare-new-order')===null,null,{timeout:10_000}).catch(()=>assert.fail(name+'sign-out erases it'));
  assert.deepEqual(faults,[]);await context.close();
 }
 // ---- the account is refused while the console is open: the login page, and no customer's data behind it ----
 {const {page,mode,settle,context}=await open(),kept=()=>page.evaluate(()=>localStorage.getItem('naturecare-new-order'));
  await page.evaluate(()=>{location.hash='orders';});await settle();await page.getByRole('button',{name:'طلب جديد'}).locator('visible=true').first().click();
  await page.locator('#order-create [name=name]').fill('سمر الحلبي');assert.ok(await kept());
  mode.answers.my_access={role:'none',perms:[]};await page.evaluate(()=>dispatchEvent(new Event('focus')));await settle();
  await page.locator('.login-page').waitFor();assert.equal(await kept(),null,'a refusal erases it');await context.close();}
 // ---- the access period ends by itself while the form is open ----
 {const {page,mode,settle,context}=await open(),kept=()=>page.evaluate(()=>localStorage.getItem('naturecare-new-order'));
  const now=await page.evaluate(()=>Date.now());mode.answers.subscription_access={schema:1,allowed:true,configured:true,checked_at:new Date(now).toISOString(),expires_at:new Date(now+30e3).toISOString()};
  await page.evaluate(()=>{location.hash='orders';});await settle();await page.getByRole('button',{name:'طلب جديد'}).locator('visible=true').first().click();
  await page.locator('#order-create [name=name]').fill('سمر الحلبي');await page.evaluate(()=>dispatchEvent(new Event('focus')));await page.waitForTimeout(300);assert.ok(await kept());
  await page.clock.fastForward(31e3);await page.locator('.login-page').getByText('انتهت مدة الوصول').waitFor();
  assert.equal(await kept(),null,'the end of the access period erases it');await context.close();}
 // ---- the same account may only read orders now: its form is gone, and what was written in it goes with it ----
 {const {page,mode,settle,context}=await open(),kept=()=>page.evaluate(()=>localStorage.getItem('naturecare-new-order'));
  await page.evaluate(()=>{location.hash='orders';});await settle();await page.getByRole('button',{name:'طلب جديد'}).locator('visible=true').first().click();
  await page.locator('#order-create [name=name]').fill('سمر الحلبي');assert.ok(await kept());
  mode.answers.my_access={role:'staff',perms:['console:orders:read'],is_owner:false};
  await page.reload();await page.waitForSelector('#page>*');await settle();
  assert.equal(await kept(),null,'nobody can open or erase it here any more');await context.close();}
 // ---- a half-written return waits in the tab: its words go with the session, the packet that was already sent stays for its answer ----
 {const {page,mode,settle,context}=await open(),keys=()=>page.evaluate(()=>Object.keys(sessionStorage).filter(k=>/-return:/.test(k)).sort());
  await page.evaluate(()=>{for(const kind of ['order','personal']){sessionStorage.setItem('naturecare-'+kind+'-return:u1:o1:typed',JSON.stringify({quantities:{i1:1},reason:'أعادتها سمر الحلبي'}));sessionStorage.setItem('naturecare-'+kind+'-return:u1:o2',JSON.stringify({p_request:'r1'}));}});
  mode.answers.my_access={role:'none',perms:[]};await page.evaluate(()=>dispatchEvent(new Event('focus')));await settle();await page.locator('.login-page').waitFor();
  assert.deepEqual(await keys(),['naturecare-order-return:u1:o2','naturecare-personal-return:u1:o2']);await context.close();}
 console.log('console order draft browser: passed');
}).catch(error=>{console.error(error);process.exit(1);});
