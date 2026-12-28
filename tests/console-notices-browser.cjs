// The notification centre (console-notices.js, admin_notifications) and its bell, against the synthetic server of
// console-live-harness.cjs: node tests/console-notices-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,reads,uuid,DESK,PHONE,weakText}=require('./console-live-harness.cjs');

// A server that keeps its notices: window.notices, newest first. `waits` are the records that still wait for a decision.
const setup=({count=70,unread=12,waits=[4,45],missing=[],access=null,hold=false,fail=0,many=0})=>{
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),noon=new Date();noon.setHours(noon.getHours(),0,0,0);
 window.missing=missing;if(access)window.access=access;
 const LEVEL=['info','success','warn','danger','strange'];
 window.make=(n,x={})=>({id:id(900+n),kind:'status',level:LEVEL[n%5],title:'إشعار '+n,body:'تفاصيل الإشعار رقم '+n+' مع نص طويل يصف ما جرى للطلب ومن أجراه.',created_at:new Date(noon-n*3*36e5).toISOString(),
  read:n>=unread,needs_action:waits.includes(n),target:n%7===3?null:{route:'orders',id:id(160-n%5),order_id:id(160-n%5)},...x});
 window.notices=Array.from({length:count},(_,n)=>window.make(n));
 if(count>8)window.notices[8].target={route:'stock',page:'supply',id:id(330)};
 if(count>4)Object.assign(window.notices[4],{kind:'price_request',title:'طلب تعديل سعر'});
 const gate=hold?new Promise(go=>{window.go=go;}):null;let left=fail;
 const refuse=()=>Promise.reject(Object.assign(Error('x'),{code:'57014'}));
 window.replies={
  admin_notifications:async a=>{if(gate&&a.p_limit)await gate;if(a.p_limit&&left-->0)return refuse();
   const all=window.notices,of={all:()=>true,unread:x=>!x.read,action:x=>x.needs_action},rows=all.filter(of[a.p_filter]),action=all.filter(x=>x.needs_action);
   return structuredClone({at:new Date().toISOString(),filter:a.p_filter,total:rows.length,unread:many||all.filter(x=>!x.read).length,action_count:action.length,
    action:a.p_filter==='all'&&a.p_offset===0?action.slice(0,20):[],rows:rows.slice(a.p_offset,a.p_offset+a.p_limit)});},
  admin_notifications_read:async a=>{if(window.refuse){window.refuse=false;return refuse();}
   let marked=0;for(const x of window.notices)if(!x.read&&(a.p_ids?a.p_ids.includes(x.id):Date.parse(x.created_at)<=Date.parse(a.p_until))){x.read=true;marked++;}
   return {marked,unread:window.notices.filter(x=>!x.read).length};},
  admin_stock_attention:()=>({requests:[{id:id(330),request_no:1,status:'open',captain_name:'سامي',warehouse_name:'مستودع المزة',urgent:0,created_at:noon.toISOString(),items:[{product_id:id(700),name:'زيت',qty:2}],lines:[],note:''}],holds:[],counts:{open_requests:1,urgent_requests:0,held_orders:0},settings:{}}),
 };
};
const bell=page=>page.locator('.topbar [data-action="notifications"]'),badge=page=>page.locator('.bell-count');
const centre=page=>page.locator('#sheet[open] .notice-centre'),line=(page,n)=>centre(page).locator(`[data-notice="${uuid(900+n)}"]`);
const start=(t,size=DESK,arg={},route='home')=>open(t,route,{size,setup,arg});
const come=async(t,size,arg)=>{const page=await start(t,size,arg);await badge(page).waitFor();await bell(page).click();await line(page,0).waitFor();await page.waitForFunction(()=>!document.querySelector('#sheet').getAnimations().some(a=>a.playState==='running'));return page;};
const order=page=>centre(page).locator('[data-notice]').evaluateAll(all=>all.map(x=>Number(x.dataset.notice.slice(-12))-900));
const top=page=>page.locator('#sheet').evaluate(d=>d.scrollTop);
// A line in the middle of the window, and where the window stands then.
const centred=async(page,n)=>{await line(page,n).evaluate(x=>x.scrollIntoView({block:'center',behavior:'instant'}));return top(page);};
const said=page=>page.locator('.nc-message').last().innerText();

describe('the notification centre',{concurrency:2},()=>{
for(const size of [DESK,PHONE])test(`what waits comes first, then the days; nothing is drawn twice, ${size.width}`,async t=>{
 const page=await come(t,size);
 assert.equal(await badge(page).innerText(),'12');assert.equal(await bell(page).getAttribute('aria-label'),'الإشعارات: 12 غير مقروء');
 const heads=await centre(page).locator('h3').allInnerTexts();
 assert.match(heads[0],/^يحتاج إجراء/);assert.ok(/^(اليوم|أمس)/.test(heads[1]),heads[1]);assert.ok(heads.length>3,heads.join(' | '));
 const seen=await order(page);
 assert.deepEqual(seen.slice(0,2),[4,45],'the ones that wait, an old one too');
 assert.equal(new Set(seen).size,seen.length,'once each');
 const rest=seen.slice(2);assert.deepEqual(rest,[...rest].sort((a,b)=>a-b),'the newest first');
 // Read and unread: a word and the weight of the title, not the colour alone.
 const look=n=>line(page,n).evaluate(x=>({word:/غير مقروء/.test(x.innerText),weight:Number(getComputedStyle(x.querySelector('h4')).fontWeight)}));
 const [fresh,old]=[await look(0),await look(20)];assert.ok(fresh.word&&!old.word);assert.ok(fresh.weight>old.weight);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
 const small=await centre(page).locator('button').evaluateAll(all=>all.filter(b=>!b.matches('.notice-open')&&b.getBoundingClientRect().height<44).map(b=>b.className));assert.deepEqual(small,[]);
 if(size===DESK)assert.deepEqual(await weakText(page,'.notice,.notice-filter,.notice-day>h3,.topbar [data-action="notifications"]'),[]);
});

for(const size of [DESK,PHONE])test(`a notice opens its record, is read, and Back returns to the same line, ${size.width}`,async t=>{
 const page=await come(t,size);
 const before=await centred(page,9);assert.ok(before>200);
 assert.match(await line(page,9).innerText(),/غير مقروء/);
 // Anywhere on the line opens it.
 const box=await line(page,9).locator('p').boundingBox();await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
 await page.locator('#sheet[open] #sheet-title',{hasText:'الطلب #156'}).waitFor();
 assert.equal(await badge(page).innerText(),'11');
 await page.goBack();await line(page,9).waitFor();
 assert.ok(Math.abs(await top(page)-before)<3,`${before} and ${await top(page)}`);
 assert.doesNotMatch(await line(page,9).innerText(),/غير مقروء/,'read meanwhile');
 assert.equal(await page.evaluate(()=>document.activeElement.closest('[data-notice]')?.dataset.notice),uuid(909));
 assert.deepEqual(await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_notifications_read').map(c=>c[1])),[{p_ids:[uuid(909)]}]);
});

test('a notice of a section opens there, and Back brings the centre at its line',async t=>{
 const page=await come(t,PHONE);
 const before=await centred(page,8);await line(page,8).locator('.notice-open').click();
 await page.waitForFunction(()=>location.hash==='#stock'&&!document.querySelector('#sheet').open);
 await page.goBack();await line(page,8).waitFor();
 assert.equal(await page.evaluate(()=>location.hash),'#home');assert.ok(Math.abs(await top(page)-before)<3);
 assert.doesNotMatch(await line(page,8).innerText(),/غير مقروء/);
 await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').open);assert.equal(await page.evaluate(()=>location.hash),'#home');
});

test('one is marked read in its line; a refusal puts it back and says so',async t=>{
 const page=await come(t,DESK);const seen=await order(page);
 await page.evaluate(()=>{window.refuse=true;});
 await line(page,3).getByRole('button',{name:/تعليم كمقروء/}).click();
 await page.locator('.nc-message',{hasText:'إعادة المحاولة آمنة'}).waitFor();
 assert.match(await line(page,3).innerText(),/غير مقروء/);assert.equal(await badge(page).innerText(),'12');
 await line(page,3).getByRole('button',{name:/تعليم كمقروء/}).click();
 await page.waitForFunction(()=>document.querySelector('.bell-count').textContent==='11');
 assert.doesNotMatch(await line(page,3).innerText(),/غير مقروء/);assert.deepEqual(await order(page),seen,'no line moves');
 assert.equal(await line(page,3).locator('.notice-open').count(),0,'a notice without a target is words, not a link');
});

test('all are marked read up to the newest shown; what came meanwhile stays unread',async t=>{
 const page=await come(t,PHONE);
 await page.evaluate(()=>{window.notices.unshift({...window.make(0),id:'00000000-0000-4000-8000-000000000899',title:'وصل الآن',created_at:new Date(Date.now()+6e4).toISOString()});});
 const all=centre(page).getByRole('button',{name:'تعليم الكل كمقروء'});
 await page.locator('#sheet').evaluate(d=>{d.scrollTop=900;});const box=await all.boundingBox();assert.ok(box&&box.y>=0&&box.y<300,'it stays in reach');
 await all.click();await page.waitForFunction(()=>document.querySelector('.bell-count')?.textContent==='1');
 assert.match(await said(page),/عُلّمت الإشعارات كمقروءة\. وصل بعدها إشعار جديد/);
 assert.equal(await centre(page).locator('.notice.unread').count(),0);assert.ok(await top(page)>500,'the list stays where it was');
 const until=await page.evaluate(()=>window.calls.find(c=>c[0]==='admin_notifications_read')[1].p_until);assert.equal(until,await page.evaluate(()=>window.notices[1].created_at));
});

test('the filters, their numbers, and older pages',async t=>{
 const page=await come(t,DESK);
 const filter=name=>centre(page).locator('.notice-filter',{hasText:name});
 assert.match(await filter('غير المقروء').innerText(),/12/);assert.match(await filter('يحتاج إجراء').innerText(),/2/);
 await centre(page).getByRole('button',{name:'عرض إشعارات أقدم'}).click();await line(page,59).waitFor();
 let seen=await order(page);assert.equal(new Set(seen).size,seen.length);assert.equal(seen.length,60);
 assert.equal(await page.evaluate(()=>document.activeElement.closest('[data-notice]')?.dataset.notice),uuid(930),'the focus goes on from the first of them');
 await centre(page).getByRole('button',{name:'عرض إشعارات أقدم'}).click();await line(page,69).waitFor();
 assert.equal(await centre(page).getByRole('button',{name:'عرض إشعارات أقدم'}).count(),0);
 await filter('غير المقروء').click();await line(page,20).waitFor({state:'detached'});await line(page,0).waitFor();
 seen=await order(page);assert.deepEqual(seen,Array.from({length:12},(_,n)=>n));assert.equal(await filter('غير المقروء').getAttribute('aria-pressed'),'true');
 // A line that was read stays in its place until the list is asked for again.
 await line(page,0).getByRole('button',{name:/تعليم كمقروء/}).click();await page.waitForFunction(()=>document.querySelector('.bell-count').textContent==='11');assert.equal((await order(page)).length,12);
 await filter('يحتاج إجراء').click();await line(page,45).waitFor();assert.deepEqual(await order(page),[4,45]);
});

test('a page that failed is tried again without losing the ones that are there',async t=>{
 const page=await come(t,PHONE);
 await page.evaluate(()=>{const was=window.replies.admin_notifications;let once=true;window.replies.admin_notifications=a=>a.p_offset&&once?(once=false,Promise.reject(Object.assign(Error('x'),{code:'57014'}))):was(a);});
 await centre(page).getByRole('button',{name:'عرض إشعارات أقدم'}).click();
 const more=centre(page).locator('.notice-more');await more.locator('[role=alert]').waitFor();assert.ok((await order(page)).length>=30);
 await more.getByRole('button',{name:'إعادة المحاولة'}).click();await line(page,59).waitFor();
});

test('loading, a failure and an empty centre each say so',async t=>{
 const page=await start(t,PHONE,{hold:true,fail:1});await badge(page).waitFor();await bell(page).click();
 await centre(page).locator('.notice-wait').waitFor();assert.match(await centre(page).locator('[role=status]').innerText(),/جارٍ تحميل/);
 await page.evaluate(()=>window.go());await centre(page).getByRole('alert').waitFor();
 await centre(page).getByRole('button',{name:'إعادة المحاولة'}).click();await line(page,0).waitFor();
 const none=await start(t,DESK,{count:0});await bell(none).click();await centre(none).getByText('لا إشعارات بعد').waitFor();
 assert.equal(await badge(none).count(),0);assert.equal(await bell(none).getAttribute('aria-label'),'الإشعارات');
});

test('the bell says 99+, and is read on sign-in, on return to the tab and after an action',async t=>{
 const page=await start(t,DESK,{many:214});await badge(page).waitFor();
 assert.equal(await badge(page).innerText(),'99+');assert.match(await bell(page).getAttribute('aria-label'),/214/);
 assert.deepEqual(await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_notifications').map(c=>c[1])),[{p_filter:'all',p_offset:0,p_limit:0}],'one light reading');
 await page.evaluate(()=>{const now=Date.now;Date.now=()=>now()+60000;document.dispatchEvent(new Event('visibilitychange'));});
 await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_notifications').length===2);
});

test('an action of the account reads the bell again, and the line it settled says so in its place',async t=>{
 const page=await come(t,DESK),seen=await order(page);
 await line(page,4).locator('.notice-open').click();await page.locator('#sheet[open] #sheet-title',{hasText:'الطلب #'}).waitFor();
 await page.evaluate(()=>{window.notices[4].needs_action=false;window.notices.unshift({...window.make(0),id:'00000000-0000-4000-8000-000000000899',created_at:new Date(Date.now()+6e4).toISOString()});});
 // Her own write, on its way through the console's one door to the server.
 await page.evaluate(()=>{window.replies.admin_save_marketer_programme=()=>true;});
 await page.goBack();await line(page,4).waitFor();
 await page.evaluate(()=>{const now=Date.now;Date.now=()=>now()+60000;document.dispatchEvent(new Event('visibilitychange'));});
 await line(page,4).getByText('انتهى الإجراء').waitFor();
 assert.deepEqual(await order(page),seen,'no line comes in or leaves by itself');
 await centre(page).locator('.notice-fresh').click();await page.waitForFunction(()=>document.querySelector('.notice-centre [data-notice="00000000-0000-4000-8000-000000000899"]'));
 assert.equal((await order(page))[0],45);
});

test('a limited account has the bell when the server has the centre',async t=>{
 const page=await start(t,PHONE,{access:{role:'staff',perms:['console:orders:read']}},'orders');await badge(page).waitFor();
 await bell(page).click();await line(page,0).waitFor();
 await line(page,0).getByRole('button',{name:/تعليم كمقروء/}).click();await page.waitForFunction(()=>document.querySelector('.bell-count').textContent==='11');
});

test('a server without the centre keeps the window of today, and gives a limited account no bell',async t=>{
 const missing=['admin_notifications','admin_notifications_read'],page=await start(t,DESK,{missing});
 await page.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_notifications'));await bell(page).click();
 await page.locator('#sheet[open] .notification-list').waitFor();assert.match(await page.locator('#sheet').innerText(),/آخر 100 إشعار/);assert.equal(await badge(page).count(),0);
 const small=await start(t,PHONE,{missing,access:{role:'staff',perms:['console:orders:read']}},'orders');await small.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_notifications'));
 assert.equal(await bell(small).isVisible(),false);
});
});
