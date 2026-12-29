// «إشعارات على هذا الهاتف» (console-push.js) in the notification centre, its worker (console-push-sw.js), and the way from a
// pressed notice to its work, against the synthetic server of console-live-harness.cjs: node tests/console-push-browser.cjs
// Real here: the worker's file, its registration and scope, its `push` and its `notificationclick`. Stubbed: the permission and
// the subscription of the browser (there is no push service), the server, and what brings a window forward.
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
// Playwright's headless shell refuses every notice, a granted permission or not, so the worker's real one needs the whole browser.
// It is downloaded beside the shell, and this is its path.
process.env.BROWSER_BINARY||=require('playwright').chromium.executablePath();
const {open,reads,weakText,uuid,DESK,PHONE}=require('./console-live-harness.cjs');

const KINDS=[['decision','طلب قرار من كابتن',1],['escalated','متابعة تحتاج تدخل الإدارة',1],['payment','دفعة أو مصروف بانتظار التأكيد',1],['price','طلب تعديل سعر',1],['withdrawal','طلب قبض بلا كابتن',1],
 ['status','حركة الطلبات'],['exchange','طلبات التبديل'],['round','جولات الكباتن'],['supply','التزويد والتوفّر'],['teams','المشرفات والفرق'],['money','الأرصدة والاستثمار']].map(([id,label,main])=>({id,label,main:!!main,on:!!main}));
// The browser and the server of one device. What must outlive a reload is in localStorage, as the real subscription does.
const setup=({kinds,allow='default',answers='granted',missing=[],push=true,ios=false,signedOut=false,access=null,foreign=0,mark=''})=>{
 const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 window.missing=missing;if(access)window.access=access;
 const box=(key,value)=>value===undefined?localStorage.getItem('qa-'+key):value===null?localStorage.removeItem('qa-'+key):localStorage.setItem('qa-'+key,value);
 if(!box('seeded')){box('seeded','1');box('allow',allow);if(mark){localStorage.setItem('naturecare-console-push',mark);box('sub','https://push.example.test/first');}if(signedOut)box('out','1');}
 window.signedOut=box('out')==='1';window.box=box;window.asked=0;window.keys=0;window.dropped=[];
 if(!push)delete window.PushManager;
 if(ios)Object.defineProperty(navigator,'userAgent',{get:()=>'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'});
 Object.defineProperty(Notification,'permission',{configurable:true,get:()=>box('allow')});
 Notification.requestPermission=async()=>{window.asked++;await window.think;if(box('allow')==='default'&&answers!=='default')box('allow',answers);return box('allow');};
 if(push){
  const sub=endpoint=>({endpoint,options:{},toJSON:()=>({endpoint,keys:{p256dh:'p'.repeat(87),auth:'a'.repeat(22)}}),unsubscribe:async()=>{window.dropped.push(endpoint);if(box('sub')===endpoint)box('sub',null);return true;}});
  PushManager.prototype.getSubscription=async()=>box('sub')?sub(box('sub')):null;
  PushManager.prototype.subscribe=async options=>{window.subscribed=options;const to='https://push.example.test/'+(Number(box('n')||0)+1);box('n',String(Number(box('n')||0)+1));box('sub',to);return sub(to);};
 }
 const real=window.fetch;window.fetch=(url,...more)=>String(url).endsWith('/functions/v1/send-push')?(window.keys++,Promise.resolve(new Response(JSON.stringify({key:'B'+'A'.repeat(86)})))):real(url,...more);
 const settings=()=>JSON.parse(box('settings')||'null')||{kinds,quiet:{on:true,from:'22:00',to:'08:00',zone:'Asia/Damascus'}};
 const refuse=(code,message)=>Promise.reject(Object.assign(Error(message),{code}));
 let others=foreign;
 const notice=(n,x)=>({id:uuid(900+n),kind:'decision_request',level:'warn',title:'طلب قرار من كابتن',body:'الطلب #'+(100+n),created_at:new Date(Date.now()-n*36e5).toISOString(),read:false,needs_action:n<4,target:{route:'decisions',id:uuid(500+n),order_id:uuid(100+n)},...x});
 const notices=Array.from({length:12},(_,i)=>notice(i+1));
 window.replies={
  admin_notifications:a=>({at:new Date().toISOString(),filter:a.p_filter,total:notices.length,unread:12,action_count:3,action:a.p_filter==='all'&&!a.p_offset?notices.slice(0,3):[],rows:notices.slice(a.p_offset,a.p_offset+a.p_limit)}),
  admin_push_settings:async()=>{await window.late;return settings();},
  admin_push_settings_save:async a=>{
   await window.hold;if(window.refuse){const [code,words]=window.refuse;window.refuse=null;return refuse(code,words);}
   const now=settings(),quiet={...now.quiet,...a.p_quiet};if(quiet.on&&quiet.from===quiet.to)return refuse('PT400','بداية ساعات الهدوء ونهايتها متساويتان');
   const next={kinds:now.kinds.map(k=>({...k,on:a.p_kinds?.[k.id]??k.on})),quiet};box('settings',JSON.stringify(next));return next;},
  save_admin_push_subscription:async()=>{await window.hold;if(window.refuse){const [code,words]=window.refuse;window.refuse=null;return refuse(code,words);}if(others-->0)return refuse('P0001','اشتراك الإشعارات مرتبط بحساب أو جلسة أخرى');return null;},
  remove_push_subscription:async()=>{await window.hold;return null;}
 };
};
const start=(t,size=PHONE,arg={},route='home',options={})=>open(t,route,{size,setup,arg:{kinds:KINDS,...arg},options:{serviceWorkers:'allow',...options}});
const sheet=page=>page.locator('#sheet[open]'),centre=page=>sheet(page).locator('.notice-centre'),bar=page=>sheet(page).locator('.push-bar'),gear=page=>sheet(page).locator('[data-action="push-settings"]'),box=page=>sheet(page).locator('.push-settings');
const still=page=>page.waitForFunction(()=>!document.getAnimations().some(a=>a.playState==='running'&&a.effect?.getComputedTiming().iterations!==Infinity));
async function toCentre(page){await page.locator('.topbar [data-action="notifications"]').click();await centre(page).locator('[data-notice]').first().waitFor();await still(page);}
async function toSettings(page){if(!await centre(page).count())await toCentre(page);await gear(page).click();await box(page).waitFor();await still(page);}
const flip=(page,name)=>box(page).locator(`[data-push="${name}"]`).click();
const on=(page,name)=>box(page).locator(`[data-push="${name}"]`).isChecked();
const said=page=>page.locator('.nc-message').last().innerText();
const sent=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).map(c=>c[1]),name);
const hold=(page,name='hold')=>page.evaluate(n=>{window[n]=new Promise(go=>{window.go=()=>{window[n]=null;go();};});},name);
const back=async page=>{await page.evaluate(()=>history.back());await still(page);};
/** A press on a notice, as the worker tells an open console of it. */
const press=(page,url)=>page.evaluate(url=>navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{type:'naturecare-console-open',url}})),url);

describe('the notices of a phone',{concurrency:2},()=>{
for(const size of [PHONE,DESK])test(`turned on from the centre: asked only after the press, on only once the server took it, ${size.width}`,async t=>{
 const page=await start(t,size);await toCentre(page);
 await bar(page).waitFor();assert.match(await bar(page).innerText(),size===PHONE?/إشعارات على هذا الهاتف/:/إشعارات على هذا الجهاز/);
 assert.match(await bar(page).innerText(),/دون اسم أو مبلغ أو رقم طلب/);
 assert.equal(await page.evaluate(()=>window.asked),0,'nothing is asked before a press');
 // The list under the bar never moves for it.
 await bar(page).getByRole('button',{name:'تشغيل'}).focus();assert.equal(await sheet(page).evaluate(d=>d.scrollTop),0);
 // Near the thumb: the whole button is in the last fifth of the screen.
 const at=await bar(page).getByRole('button',{name:'تشغيل'}).boundingBox();const edge=await bar(page).boundingBox();assert.ok(at.x>=edge.x+12&&at.x+at.width<=edge.x+edge.width-12,JSON.stringify([at,edge]));assert.ok(at.y+at.height<=size.height+1&&at.height>=44);if(size===PHONE)assert.ok(at.y>size.height*.8,JSON.stringify(at));
 await hold(page);await bar(page).getByRole('button',{name:'تشغيل'}).click();
 await page.waitForFunction(()=>window.calls.some(c=>c[0]==='save_admin_push_subscription'));
 assert.match(await bar(page).innerText(),/جارٍ التشغيل/);assert.equal(await page.locator('.nc-message').count(),0,'nothing is said before the server answered');
 await gear(page).click();await box(page).waitFor();
 assert.equal(await on(page,'device'),false);assert.equal(await box(page).locator('[data-push="device"]').getAttribute('aria-busy'),'true');
 await page.evaluate(()=>window.go());await page.waitForFunction(()=>document.querySelector('[data-push="device"]').checked);
 assert.match(await said(page),size===PHONE?/مشغّلة على هذا الهاتف/:/مشغّلة على هذا الجهاز/);
 assert.deepEqual(await sent(page,'save_admin_push_subscription'),[{p_endpoint:'https://push.example.test/1',p_p256dh:'p'.repeat(87),p_auth:'a'.repeat(22)}]);
 assert.deepEqual(await page.evaluate(()=>[window.asked,window.subscribed.userVisibleOnly,window.subscribed.applicationServerKey.length]),[1,true,65]);
 assert.equal(await page.evaluate(async()=>(await navigator.serviceWorker.getRegistration('/console')).scope),new URL('/console',page.url()).href);
 await back(page);await centre(page).waitFor();await bar(page).waitFor({state:'detached'});
});

test('«ليس الآن» is kept on this device, and the settings still turn it on and off',async t=>{
 const page=await start(t);await toCentre(page);await bar(page).getByRole('button',{name:'ليس الآن'}).click();await bar(page).waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>document.activeElement?.dataset.action),'push-settings');
 await page.reload();await toCentre(page);await gear(page).waitFor();assert.equal(await bar(page).count(),0);
 await toSettings(page);await flip(page,'device');await page.waitForFunction(()=>document.querySelector('[data-push="device"]').checked);
 await flip(page,'device');await page.waitForFunction(()=>window.calls.some(c=>c[0]==='remove_push_subscription')&&!document.querySelector('[data-push="device"]').checked&&!document.querySelector('.is-waiting'));
 assert.deepEqual(await page.evaluate(()=>[window.dropped.length,window.box('sub')]),[1,null]);
 // Turned off on purpose: the centre does not offer it again, on this visit or the next.
 assert.equal(await page.evaluate(()=>localStorage.getItem('naturecare-console-push')),'later:'+'f0000000-0000-4000-8000-123456789012');
 await back(page);await centre(page).waitFor();assert.equal(await bar(page).count(),0);
});

for(const size of [PHONE,DESK])test(`the kinds and the quiet hours: only what changed is sent, and the answer is drawn, ${size.width}`,async t=>{
 const page=await start(t,size);await toSettings(page);
 assert.deepEqual(await box(page).locator('.push-toggle:visible b').allInnerTexts(),[size===PHONE?'إشعارات على هذا الهاتف':'إشعارات على هذا الجهاز',...KINDS.slice(0,size===PHONE?5:11).map(k=>k.label),'دون إشعارات ليلًا']);
 assert.match(await box(page).locator('.push-more').innerText(),/متوقفة/);
 if(size===PHONE){await box(page).locator('.push-more').click();await still(page);}
 await hold(page);await flip(page,'kind:money');
 assert.equal(await on(page,'kind:money'),false,'not on before the answer');assert.equal(await box(page).locator('[data-push-row="kind:money"].is-waiting').count(),1);
 await page.evaluate(()=>window.go());await page.waitForFunction(()=>document.querySelector('[data-push="kind:money"]').checked);
 assert.match(await box(page).locator('.push-more').innerText(),/1 من 6 مشغّلة/);
 await flip(page,'kind:withdrawal');await page.waitForFunction(()=>!document.querySelector('[data-push="kind:withdrawal"]').checked&&!document.querySelector('.is-waiting'));
 await box(page).locator('[data-push="from"]').selectOption('23:30');await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_push_settings_save').length===3);
 assert.deepEqual(await sent(page,'admin_push_settings_save'),[{p_kinds:{money:true}},{p_kinds:{withdrawal:false}},{p_quiet:{from:'23:30'}}]);
 // The same hour twice is refused: the hour returns to what it was, with the reason and nothing to send again.
 await box(page).locator('[data-push="to"]').selectOption('23:30');const line=box(page).locator('[data-push-failed="quiet"]');await line.waitFor();
 assert.match(await line.innerText(),/تعذّر الحفظ[\s\S]*متساويتان/);assert.equal(await line.locator('button').count(),0);
 assert.equal(await box(page).locator('[data-push="to"]').inputValue(),'08:00');
 await flip(page,'on');await page.waitForFunction(()=>document.querySelector('[data-push="from"]').disabled);
 assert.equal(await line.isVisible(),false);
});

test('a save that fails puts the switch back, says so, and is sent again',async t=>{
 const page=await start(t);await toSettings(page);
 await page.evaluate(()=>{window.refuse=['57014','x'];});await flip(page,'kind:price');
 const line=box(page).locator('[data-push-failed="kinds"]');await line.waitFor();
 assert.equal(await on(page,'kind:price'),true);assert.match(await line.innerText(),/تعذّر الحفظ/);assert.match(await line.innerText(),/[\u0600-\u06ff]/);
 await line.getByRole('button',{name:'إعادة المحاولة'}).click();await page.waitForFunction(()=>!document.querySelector('[data-push="kind:price"]').checked&&!document.querySelector('.is-waiting'));
 assert.equal(await line.isVisible(),false);
 // The device's own switch too.
 await page.evaluate(()=>{window.refuse=['57014','x'];});await flip(page,'device');const own=box(page).locator('[data-push-failed="device"]');await own.waitFor();
 assert.equal(await on(page,'device'),false);await own.getByRole('button',{name:'إعادة المحاولة'}).click();await page.waitForFunction(()=>document.querySelector('[data-push="device"]').checked);
});

test('blocked by the browser: where to allow it, and another try',async t=>{
 const page=await start(t,PHONE,{answers:'denied'});await toCentre(page);await bar(page).getByRole('button',{name:'تشغيل'}).click();
 await page.waitForFunction(()=>/المتصفح يمنع الإشعارات هنا/.test(document.querySelector('.push-bar')?.textContent));
 assert.match(await bar(page).innerText(),/السماح من إعدادات الموقع بجانب عنوان الصفحة/);
 await gear(page).click();await box(page).getByRole('button',{name:'إعادة المحاولة'}).waitFor();assert.equal(await box(page).locator('[data-push="device"]').count(),0);assert.equal(await box(page).locator('.push-lock').isVisible(),false);
 await box(page).getByRole('button',{name:'إعادة المحاولة'}).click();assert.equal((await sent(page,'save_admin_push_subscription')).length,0);
 await page.evaluate(()=>window.box('allow','granted'));await box(page).getByRole('button',{name:'إعادة المحاولة'}).click();
 await page.waitForFunction(()=>document.querySelector('[data-push="device"]')?.checked);
});

test('an iPhone before its icon gets the four steps, and Back returns to the centre',async t=>{
 const page=await start(t,PHONE,{push:false,ios:true});await toCentre(page);await bar(page).getByRole('button',{name:'تشغيل'}).click();
 const steps=sheet(page).locator('.push-steps');await steps.waitFor();assert.equal(await steps.locator('li').count(),4);assert.match(await steps.innerText(),/16\.4/);
 await sheet(page).getByRole('button',{name:'العودة إلى الإشعارات'}).click();await centre(page).waitFor();await bar(page).waitFor();assert.equal(await page.evaluate(()=>window.asked),0);
});

test('a browser without notices, an account without kinds, and a server without the function',async t=>{
 const none=await start(t,PHONE,{push:false});await toSettings(none);assert.match(await box(none).innerText(),/لا يدعم هذا المتصفح الإشعارات/);assert.equal(await none.locator('.push-bar').count(),0);assert.equal(await box(none).locator('[data-push="kind:decision"]').count(),1);
 const empty=await start(t,PHONE,{kinds:[]});await toSettings(empty);assert.match(await box(empty).innerText(),/لا إشعارات لأقسام هذا الحساب/);assert.equal(await box(empty).locator('input').count(),0);
 const old=await start(t,PHONE,{missing:['admin_push_settings']});await toCentre(old);await old.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_push_settings'));await old.waitForTimeout(300);
 assert.equal(await gear(old).count(),0);assert.equal(await bar(old).count(),0);
});

test('an address held by another session is replaced once, never in a loop',async t=>{
 const page=await start(t,PHONE,{foreign:1});await toCentre(page);await bar(page).getByRole('button',{name:'تشغيل'}).click();await bar(page).waitFor({state:'detached'});
 assert.deepEqual((await sent(page,'save_admin_push_subscription')).map(a=>a.p_endpoint.slice(-1)),['1','2']);
 const worse=await start(t,PHONE,{foreign:99});await toCentre(worse);await bar(worse).getByRole('button',{name:'تشغيل'}).click();
 await worse.waitForFunction(()=>/تعذّر الحفظ/.test(document.querySelector('.push-bar')?.textContent));assert.equal((await sent(worse,'save_admin_push_subscription')).length,2);
});

const ME='f0000000-0000-4000-8000-123456789012';
test('saved again at each opening while it is on; another account of the browser starts without it',async t=>{
 const page=await start(t,PHONE,{allow:'granted',mark:'on:'+ME});await page.waitForFunction(()=>window.calls.some(c=>c[0]==='save_admin_push_subscription'));
 assert.equal((await sent(page,'save_admin_push_subscription'))[0].p_endpoint,'https://push.example.test/first');assert.equal(await page.evaluate(()=>window.asked),0);
 await toCentre(page);await gear(page).waitFor();assert.equal(await bar(page).count(),0);
 await page.evaluate(id=>localStorage.setItem('naturecare-console-push','on:'+id),uuid(1));await page.reload();await page.waitForFunction(()=>window.dropped?.length===1);
 assert.equal((await sent(page,'save_admin_push_subscription')).length,0);assert.equal(await page.evaluate(()=>localStorage.getItem('naturecare-console-push')),null);
 await toCentre(page);await bar(page).waitFor();
});

test('a sign-out takes this browser off, and never waits for the answer',async t=>{
 const page=await start(t,DESK,{allow:'granted',mark:'on:'+ME});await page.waitForFunction(()=>window.calls.some(c=>c[0]==='save_admin_push_subscription'));
 await page.waitForFunction(()=>document.querySelector('#page h1,#page h2'));await hold(page);
 await page.evaluate(()=>{sessionStorage.removeItem('qa-removed');const rpc=window.replies.remove_push_subscription;window.replies.remove_push_subscription=a=>{sessionStorage.setItem('qa-removed',a.p_endpoint);return rpc(a);};});
 await page.locator('.topbar [data-action="profile"]').first().click();await sheet(page).locator('[data-action="logout"]').click();
 const gone=page.waitForEvent('load',{timeout:4000});await page.locator('#confirm').getByRole('button',{name:'تسجيل الخروج'}).click();await gone;
 assert.deepEqual(await page.evaluate(()=>[sessionStorage.getItem('qa-removed'),window.box('sub'),localStorage.getItem('naturecare-console-push')]),['https://push.example.test/first',null,null]);
});

const decision=n=>`/console?open=decisions&id=${uuid(500+n)}&order_id=${uuid(100+n)}`;
const goTo=(page,address)=>page.goto(new URL(address,page.url()).href);
for(const size of [PHONE,DESK])test(`a pressed notice opens its record over the centre, at the start and in an open console, ${size.width}`,async t=>{
 const page=await start(t,size);await page.locator('#page').waitFor();await goTo(page,decision(2));
 await sheet(page).getByText('سؤال 2').first().waitFor();assert.equal(new URL(page.url()).search,'','the address is taken once');
 await still(page);await back(page);await centre(page).locator('[data-notice]').first().waitFor();await back(page);await page.waitForFunction(()=>!document.querySelector('#sheet').open);
 await press(page,decision(1));await sheet(page).getByText('سؤال 1').first().waitFor();await still(page);await back(page);await centre(page).waitFor();
 // An address that is not the console's, or that names nothing, opens nothing.
 await back(page);for(const bad of ['https://example.test/?open=orders','/captain?open=orders','/console?open=%3Cb%3E','javascript:alert(1)'])await press(page,bad);
 await page.waitForTimeout(300);assert.equal(await sheet(page).count(),0);
 // A section this account does not have, or a word of a newer server: the centre alone.
 await press(page,'/console?open=not-a-section');await centre(page).waitFor();
});

test('several of one kind open their list at what waits, and Back brings the centre',async t=>{
 const page=await start(t,PHONE);await page.locator('#page').waitFor();
 await press(page,'/console?open=decisions');await page.waitForFunction(()=>location.hash==='#decisions'&&document.querySelector('.ops-panel'));
 await page.getByText('سؤال 1').first().waitFor();await back(page);await centre(page).locator('[data-notice]').first().waitFor();
 await back(page);await press(page,'/console?open=orders&page=pricing');await page.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_order_directory'&&JSON.stringify(c[1]).includes('pricing')&&JSON.stringify(c[1]).includes('oldest')));
 await press(page,'/console?open=notifications');await centre(page).waitFor();
});

test('an account of a few sections has the same: its kinds, its record at the start, and nothing outside them',async t=>{
 const page=await start(t,PHONE,{access:{role:'staff',perms:['console:decisions:write']},kinds:KINDS.slice(0,1)},'decisions');await page.locator('#page').waitFor();
 await goTo(page,decision(2));await sheet(page).getByText('سؤال 2').first().waitFor();await still(page);await back(page);await centre(page).locator('[data-notice]').first().waitFor();
 await toSettings(page);assert.deepEqual(await box(page).locator('[data-push^="kind:"]').evaluateAll(all=>all.map(i=>i.dataset.push)),['kind:decision']);assert.equal(await box(page).locator('.push-more').count(),0);
 await back(page);await back(page);await press(page,'/console?open=orders&page=pricing');await centre(page).waitFor();assert.equal(await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_order_directory').length),0);
});

test('the address waits for the sign-in',async t=>{
 const page=await start(t,PHONE,{signedOut:true});await page.locator('#login-form').waitFor();await goTo(page,decision(3));await page.locator('#login-form').waitFor();
 assert.equal(new URL(page.url()).search,'');
 await page.evaluate(()=>window.box('out',null));await page.locator('#login-form [name=email]').fill('qa@example.test');await page.locator('#login-form [name=password]').fill('x'.repeat(10));await page.locator('#login-form button[type=submit]').click();
 await sheet(page).getByText('سؤال 3').first().waitFor();
});

test('a form that is open is never left: the notice is offered and waits',async t=>{
 const page=await start(t,DESK,{},'orders');await page.locator('[data-action="order-new"]').first().click();
 const field=sheet(page).locator('input[name="customer_name"],input[name="name"]').first();await field.waitFor();await field.fill('اسم مكتوب');
 await press(page,decision(1));const offer=page.locator('.nc-message',{hasText:'إشعار الهاتف'});await offer.waitFor();
 assert.equal(await field.inputValue(),'اسم مكتوب');
 await offer.getByRole('button',{name:'فتح الإشعار'}).click();
 // What is typed is asked about first, and a no leaves everything.
 await page.locator('#confirm[open]').waitFor();await page.locator('#confirm [value=cancel],#confirm .button.secondary').first().click();
 assert.equal(await field.inputValue(),'اسم مكتوب');
});

test('the real worker: one line for each kind, a press goes to an open console, and it keeps and intercepts nothing',async t=>{
 const page=await start(t,PHONE,{allow:'granted',mark:'on:'+ME},'home',{permissions:['notifications']});await page.waitForFunction(()=>window.calls.some(c=>c[0]==='save_admin_push_subscription'));
 const worker=page.context().serviceWorkers().find(w=>w.url().endsWith('/console-push-sw.js'))||await page.context().waitForEvent('serviceworker');
 const cdp=await page.context().newCDPSession(page);found=new Promise(yes=>cdp.on('ServiceWorker.workerRegistrationUpdated',e=>{const r=e.registrations.find(r=>r.scopeURL.endsWith('/console'));if(r)yes(r);}));
 await cdp.send('ServiceWorker.enable');const registration=await found;
 // Chromium drops a notice from its own list when the list is read while that notice is still being shown (measured: 14 of 30
 // fresh browsers, and none of 30 when read after). So a delivery ends when the worker's showNotification has answered.
 await worker.evaluate(()=>{const real=self.registration.showNotification;self.done=0;self.registration.showNotification=function(...a){return real.apply(this,a).catch(e=>{self.refused=e.message;throw e;}).finally(()=>{self.done++;});};});
 const deliver=async data=>{
  const before=await worker.evaluate(()=>self.done);
  await cdp.send('ServiceWorker.deliverPushMessage',{origin:new URL(page.url()).origin,registrationId:registration.registrationId,data});
  for(let i=0;i<100;i++){if(await worker.evaluate(()=>self.done)>before){assert.equal(await worker.evaluate(()=>self.refused||''),'');return;}await page.waitForTimeout(50);}
  assert.fail('the worker showed nothing');
 };
 const shown=()=>worker.evaluate(async()=>(await self.registration.getNotifications()).map(n=>({title:n.title,body:n.body,tag:n.tag,url:n.data?.url,renotify:n.renotify})));
 const until=async(want)=>{for(let i=0;i<50;i++){const now=await shown();if(want(now))return now;await page.waitForTimeout(100);}assert.fail(JSON.stringify(await shown()));};
 const line=(body,url)=>JSON.stringify({title:'NatureCare',body,tag:'console:decision',kind:'decision',count:1,url,icon:'/icons/admin-192.png'});
 await deliver(line('طلب قرار بانتظارك',decision(1)));await until(n=>n.length===1);
 await deliver(line('طلبا قرار بانتظارك','/console?open=decisions'));
 assert.deepEqual(await until(n=>n[0]?.body.startsWith('طلبا')),[{title:'NatureCare',body:'طلبا قرار بانتظارك',tag:'console:decision',url:'/console?open=decisions',renotify:true}]);
 // A payload that is not ours still shows the general line, and never leads out of the console.
 await deliver('nothing');await until(n=>n.length===2&&n.some(x=>x.tag==='console:notice'&&x.url==='/console?open=notifications'));
 await deliver(JSON.stringify({body:'x',tag:'console:bad',url:'https://example.test/console?open=orders'}));await until(n=>n.some(x=>x.tag==='console:bad'&&x.url==='/console?open=notifications'));
 // The press. A window is brought forward only after a real one, so that part is a stub; the message to the page is not.
 await worker.evaluate(async url=>{self.WindowClient.prototype.focus=async function(){self.focused=this.url;return this;};
  await self.registration.showNotification('NatureCare',{tag:'console:press',data:{url}});const [n]=await self.registration.getNotifications({tag:'console:press'});
  self.dispatchEvent(new NotificationEvent('notificationclick',{notification:n}));},decision(2));
 await sheet(page).getByText('سؤال 2').first().waitFor();assert.ok(await worker.evaluate(()=>self.focused));
 assert.equal((await until(n=>!n.some(x=>x.tag==='console:press'))).length,3);
 // With no console open it opens the address itself.
 await worker.evaluate(async url=>{self.clients.matchAll=async()=>[];self.clients.openWindow=async to=>{self.opened=to;return null;};await self.registration.showNotification('NatureCare',{tag:'console:press',data:{url}});
  const [n]=await self.registration.getNotifications({tag:'console:press'});self.dispatchEvent(new NotificationEvent('notificationclick',{notification:n}));},decision(3));
 for(let i=0;i<30&&!await worker.evaluate(()=>self.opened);i++)await page.waitForTimeout(100);assert.equal(await worker.evaluate(()=>self.opened),decision(3));
 assert.deepEqual(await page.evaluate(()=>caches.keys()),[]);assert.equal(await page.evaluate(()=>navigator.serviceWorker.controller),null);
});

for(const width of [320,390,430,1440])test(`nothing is cut, small or faint at ${width}`,async t=>{
 const size=width===1440?{width,height:900}:{width,height:width===320?640:844},page=await start(t,size);
 const right=async where=>{
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,where);
  assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#sheet *')].filter(n=>n.getClientRects().length&&!n.closest('.icon-button,.notice-filters,.push-fold:not(.is-open)')&&n.scrollWidth>n.clientWidth+1&&getComputedStyle(n).overflowX!=='visible').map(n=>n.className||n.nodeName)),[],where);
  assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#sheet :is(.push-bar,.push-settings,.push-steps) :is(button,select,.push-toggle),#sheet .push-gear')].filter(n=>n.getClientRects().length&&!n.closest('.push-fold:not(.is-open)')&&Math.min(n.offsetHeight,n.offsetWidth)<44).map(n=>n.textContent)),[],where);
 };
 await toCentre(page);await bar(page).waitFor();await still(page);await right('bar');
 await toSettings(page);if(width<760){await box(page).locator('.push-more').click();await still(page);}await right('settings');
 assert.ok(await box(page).locator('select').first().evaluate(s=>parseFloat(getComputedStyle(s).fontSize))>=16);
 if(width===390){assert.deepEqual(await weakText(page,'.push-settings'),[]);await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});await still(page);await right('200%');
  // The hour is read whole: its text, the arrow's room and the paddings fit in the box.
  assert.deepEqual(await box(page).locator('select').evaluateAll(all=>all.filter(s=>{const c=getComputedStyle(s),d=document.createElement('canvas').getContext('2d');d.font=`${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;return d.measureText('22:00').width>s.clientWidth-parseFloat(c.paddingLeft)-parseFloat(c.paddingRight);}).map(s=>s.clientWidth)),[]);}
});

test('with reduced motion nothing slides, and the bar is gone at once',async t=>{
 const page=await start(t,PHONE,{},'home',{reducedMotion:'reduce'});await toCentre(page);await bar(page).waitFor();
 assert.equal(await page.evaluate(()=>document.querySelector('.push-bar').getAnimations().length),0);
 await bar(page).getByRole('button',{name:'ليس الآن'}).click();assert.equal(await bar(page).count(),0);
});
});
