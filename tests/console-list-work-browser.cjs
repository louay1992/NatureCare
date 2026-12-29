// Working through a list: ticking, the bar of actions, one step on several records, «تراجع», the keyboard and the commands of the
// quick search, proven in the orders: node tests/console-list-work-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,reads,DESK,PHONE,uuid}=require('./console-live-harness.cjs');
const tidy=text=>text.replace(/\s+/g,' ').trim(),ASSIGN='إسناد لكابتن المنطقة';
/** The orders list, with server.orders as the test wants them. #160 is the newest, and so the first row. */
async function orders(t,change=()=>{},{size=DESK,setup,options,rows=true}={}){
 const page=await open(t,'home',{size,options,...(setup?{setup}:{})});await page.locator('.nav-item,.tab-item').first().waitFor({state:'attached'});
 await page.evaluate(change);await page.locator(':is(.nav-item,.tab-item)[href$="#orders"]').locator('visible=true').first().click();
 await page.locator(size.width>760?'[data-row-order]':'#page .order-card').first().waitFor();
 if(rows)await page.locator(size.width>760?'#page [data-pick]':'[data-pick-mode]').first().waitFor();
 return page;
}
const box=(page,n)=>page.locator(`[data-pick="${uuid(n)}"]`),line=(page,n)=>page.locator(`#page [data-row-order="${uuid(n)}"]`);
const bar=page=>page.locator('.nc-pickbar[data-state=shown]'),said=(page,text)=>page.locator('.nc-message',{hasText:text});
const count=page=>page.locator('.nc-pickbar-count b').innerText(),picked=page=>page.locator('#page [data-picked]').count();
const act=page=>bar(page).getByRole('button',{name:ASSIGN});
/** Where the keyboard is. */
const at=page=>page.evaluate(()=>document.activeElement.closest('[data-row-order]')?.querySelector('.order-number').textContent||document.activeElement.id||document.activeElement.nodeName);
const still=page=>page.waitForFunction(()=>!document.getAnimations().some(a=>a.playState==='running'&&a.effect.getTiming().iterations!==Infinity));
const waiting=()=>{for(const n of [160,159,158])Object.assign(server.order(n),{status:'new',captain_id:null,captain:null,captain_phone:null});
 Object.assign(server.order(157),{status:'delivered'});Object.assign(server.order(156),{captain_id:uuid(2),captain:'نور'});};
/** The pager's own buttons. */
const turn=(page,to)=>page.locator(`.pager-step[data-value=${to}]`).click();
const calls=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).map(c=>c[1]),name);

describe('working through a list',{concurrency:2},()=>{
test('what is ticked stays through paging, a live change and a repaint, and goes with a filter or the section',async t=>{
 const page=await orders(t,waiting);
 assert.equal(await page.locator('.nc-pickbar').isVisible(),false);
 const height=await line(page,155).boundingBox();
 await box(page,160).check();await box(page,158).check();
 await bar(page).waitFor();assert.equal(tidy(await count(page)),'طلبان محددان');
 assert.deepEqual(await line(page,155).boundingBox(),height,'the bar pushes no row');
 const all=page.getByRole('checkbox',{name:'تحديد الكل في الصفحة'});
 assert.equal(await all.evaluate(b=>b.indeterminate),true);
 // A signal changes one row in place.
 await page.evaluate(()=>{server.order(160).customer_name='اسم جديد';signal('orders','order',uuid(160));});
 await line(page,160).filter({hasText:'اسم جديد'}).waitFor();assert.equal(await box(page,160).isChecked(),true);assert.equal(await picked(page),2);
 // The next page has none of them, and the bar says so.
 await turn(page,'next');await box(page,110).waitFor();
 assert.equal(await picked(page),0);assert.match(tidy(await bar(page).innerText()),/طلبان محددان منها طلبان خارج هذه الصفحة/);
 await turn(page,'prev');await box(page,160).waitFor();assert.equal(await picked(page),2);
 await all.check();assert.equal(tidy(await count(page)),'50 طلبًا محددًا');assert.equal(await picked(page),50);
 // A second page is more than the server takes at once.
 await turn(page,'next');await box(page,110).waitFor();await box(page,110).click();
 await said(page,'الحد في المرة الواحدة 50 طلبًا.').waitFor();assert.equal(await box(page,110).isChecked(),false);
 await page.locator('[data-bar-clear]').click();await page.locator('.nc-pickbar').waitFor({state:'hidden'});
 // A search finds them one by one: what is ticked stays, and the bar says that it is not all on screen.
 const one=async n=>{await page.locator('[data-order-filter=search]').fill('زبون '+n);await line(page,n).waitFor();await page.waitForFunction(()=>document.querySelectorAll('#page [data-row-order]').length===1);await box(page,n).check();};
 await one(159);await one(158);assert.match(tidy(await bar(page).innerText()),/طلبان محددان منها طلب واحد خارج هذه الصفحة/);
 await page.locator('[data-order-filter=search]').fill('');await box(page,159).waitFor();assert.equal(await picked(page),2);
 // Another filter is another list, and it says what went.
 await page.locator('[data-popover="status"]>summary').click();await page.locator('[data-action="order-status"][data-value="delivered"]').click();await page.keyboard.press('Escape');
 await said(page,'أُلغي تحديد طلبين: القائمة تغيّرت بالفلتر.').waitFor();await page.locator('.nc-pickbar').waitFor({state:'hidden'});assert.equal(await picked(page),0);
 await page.locator('[data-popover="status"]>summary').click();await page.locator('[data-action="order-status"][data-value="delivered"]').click();await page.keyboard.press('Escape');
 await box(page,159).waitFor();await box(page,159).check();await bar(page).waitFor();
 await page.locator('.nav-item[href$="#home"]').locator('visible=true').first().click();await page.locator('.nc-pickbar-slot').waitFor({state:'detached'});
 await page.locator('.nav-item[href$="#orders"]').locator('visible=true').first().click();await box(page,159).waitFor();assert.equal(await picked(page),0);
});

test('one step tells what was done, what was so already and what was refused, asks one reason, and keeps only the refused',async t=>{
 const page=await orders(t,waiting);
 for(const n of [160,159,157,156,155])await box(page,n).check();
 await act(page).click();
 // The order that is with another captain needs a reason; the others are not asked about.
 const ask=page.locator('#confirm[open]');await ask.waitFor();
 assert.match(tidy(await ask.innerText()),/#156/);assert.doesNotMatch(await ask.innerText(),/#160/);
 await ask.getByRole('textbox').fill('قرب العنوان');await ask.locator('.button.primary').click();
 await said(page,'أُسندت 3 طلبات، وطلب واحد بلا تغيير، ورُفض طلب واحد.').waitFor();
 const sent=await calls(page,'admin_orders_assign');assert.equal(sent.length,2);
 assert.deepEqual(sent.map(c=>c.p_items.length),[5,1]);assert.equal(sent[1].p_reason,'قرب العنوان');assert.notEqual(sent[0].p_request,sent[1].p_request);
 assert.equal(await picked(page),1);assert.equal(await box(page,157).isChecked(),true);
 const report=bar(page).getByRole('group',{name:'طلب مرفوض واحد'});assert.match(tidy(await report.innerText()),/الطلب #157 .*لا يمكن إسناد هذا الطلب/);
 // The whole step goes back, the last request first.
 await page.getByRole('button',{name:'تراجع'}).click();await said(page,'شمل التراجع 3 طلبات.').waitFor();
 assert.deepEqual((await calls(page,'admin_orders_undo')).map(c=>c.p_request),[sent[1].p_request,sent[0].p_request]);
 assert.equal(await page.evaluate(()=>[160,159,156].map(n=>server.order(n).captain).join()),',,نور');
 // The way to the refused one opens it, and the reasons go with it.
 await report.getByRole('button',{name:'الطلب #157'}).click();await page.locator('#sheet-title',{hasText:'#157'}).waitFor();
});

test('a lost answer is sent again as the same request, and nothing is said to be done before it is',async t=>{
 const page=await orders(t,waiting);
 await page.evaluate(()=>{window.replies={admin_orders_assign:()=>new Promise((_,no)=>{window.lose=()=>no(Object.assign(new Error('Failed to fetch'),{name:'TypeError'}));})};});
 await box(page,160).check();await act(page).click();await page.waitForFunction(()=>window.lose);
 // Locked meanwhile, and it says so.
 assert.equal(await page.locator('.nc-pickbar button[aria-busy=true]').count(),1);
 await box(page,159).click();assert.equal(await box(page,159).isChecked(),false);
 await page.evaluate(()=>{const lose=window.lose;window.replies=null;lose();});
 const retry=page.getByRole('button',{name:'إعادة المحاولة'});await retry.waitFor();assert.equal(await said(page,'أُسند').count(),0);assert.equal(await box(page,160).isChecked(),true);
 await retry.click();await said(page,'أُسند الطلب #160 إلى سامي.').waitFor();
 const sent=await calls(page,'admin_orders_assign');assert.equal(sent.length,2);assert.equal(sent[0].p_request,sent[1].p_request);
 assert.equal(await picked(page),0);await page.locator('.nc-pickbar').waitFor({state:'hidden'});
});

test('a lost answer to «تراجع» is not told as an undo that did not happen, and the same one goes out again',async t=>{
 const page=await orders(t,waiting);await box(page,160).check();await act(page).click();await said(page,'أُسند الطلب #160 إلى سامي.').waitFor();
 // The server did it; its answer is lost.
 await page.evaluate(()=>{window.replies={admin_orders_undo:()=>{throw Object.assign(new Error('Failed to fetch'),{name:'TypeError'});}};});
 await page.keyboard.press('z');const lost=said(page,'لم يصل جواب الخادم، وقد يكون التراجع حدث. إعادة المحاولة آمنة: لا يتكرر شيء.');await lost.waitFor();
 assert.doesNotMatch(await lost.innerText(),/لم يحدث التراجع|يلزم تحديث القسم/);
 await page.evaluate(()=>{window.replies=null;});await page.getByRole('button',{name:'إعادة المحاولة'}).click();await said(page,'عاد الطلب #160 كما كان.').waitFor();
 const sent=await calls(page,'admin_orders_undo');assert.equal(sent.length,2);assert.deepEqual(sent[0],sent[1]);
});

test('an answer that comes after the session ended says nothing and frees nothing in the next one',async t=>{
 const page=await orders(t,waiting);
 await page.evaluate(()=>{window.go=[];const lost=()=>new Promise((_,no)=>window.go.push(()=>no(Object.assign(Error('Failed to fetch'),{name:'TypeError'}))));window.replies={...window.replies,admin_orders_assign:lost,admin_orders_status:lost};});
 const out=()=>page.evaluate(()=>{window.signedOut=true;window.authChange('SIGNED_OUT',null);}),again=async()=>{
  await page.locator('#login-form input[type=email]').fill('qa@example.test');await page.locator('#login-form input[type=password]').fill('password-1');await page.locator('#login-form button[type=submit]').click();
  await page.locator('.nav-item[href$="#orders"]').click();await box(page,159).waitFor();};
 // A state pressed in its row, and the session ends before the words that it is on its way.
 await line(page,156).locator('[data-status-menu]').first().click();await page.locator('[data-status-act]').locator('visible=true').filter({hasText:'لم يرد'}).first().click();await page.waitForFunction(()=>go.length===1);
 await out();await page.locator('#login-form').waitFor();await page.waitForTimeout(600);assert.equal(await page.locator('.nc-message').count(),0);
 await again();await box(page,159).check();await act(page).click();await page.waitForFunction(()=>go.length===2);
 await page.evaluate(()=>go[0]());await page.waitForTimeout(300);
 // The step of this session is still on its way: nothing else is ticked or sent meanwhile.
 await box(page,158).click({timeout:1500}).catch(()=>{});assert.equal(await box(page,158).isChecked(),false);
 await act(page).click({timeout:1500}).catch(()=>{});assert.equal((await calls(page,'admin_orders_assign')).length,1);
});

test('too many orders for the same products go out in parts, and «تراجع» takes every part back',async t=>{
 const page=await orders(t,waiting);
 await page.evaluate(()=>{window.replies={admin_orders_assign:()=>{window.replies=null;return Promise.reject(Object.assign(new Error('طلبات كثيرة تنتظر المنتجات نفسها؛ الحد الآن في المرة الواحدة: 2'),{code:'PT409'}));}};});
 for(const n of [160,159,158])await box(page,n).check();
 await act(page).click();await said(page,'أُسندت 3 طلبات.').waitFor();
 const sent=await calls(page,'admin_orders_assign');assert.deepEqual(sent.map(c=>c.p_items.length),[3,2,1]);assert.equal(new Set(sent.map(c=>c.p_request)).size,3);
 await page.keyboard.press('z');await said(page,'شمل التراجع 3 طلبات.').waitFor();assert.equal(await reads(page,'admin_orders_undo'),2);
});

test('«تراجع» stays 7 seconds, longer under the pointer, and a refusal of the server is told as it is',async t=>{
 const page=await orders(t,waiting);
 await box(page,160).check();await act(page).click();
 const message=said(page,'أُسند الطلب #160 إلى سامي.'),undo=message.getByRole('button',{name:'تراجع'});await undo.waitFor();const from=Date.now();
 assert.equal(await undo.getAttribute('aria-keyshortcuts'),'Z');
 await undo.hover();await page.waitForTimeout(8000);assert.equal(await undo.isVisible(),true);
 await page.mouse.move(700,500);await message.waitFor({state:'detached'});assert.ok(Date.now()-from>=8000);
 // Somebody else moved the order meanwhile.
 await box(page,159).check();await act(page).click();await said(page,'أُسند الطلب #159 إلى سامي.').waitFor();
 await page.evaluate(()=>Object.assign(server.order(159),{status:'in_delivery'}));await page.keyboard.press('z');
 await said(page,'تغيّر الطلب بعد هذا الإجراء؛ لا يمكن التراجع عنه').waitFor();assert.equal(await said(page,'كما كان').count(),0);
 assert.equal(await page.evaluate(()=>server.order(159).captain),'سامي');
});

test('the keyboard walks, opens, ticks, assigns and takes back, on an Arabic layout too, without motion',async t=>{
 const page=await orders(t,waiting);await still(page);
 // What an Arabic layout sends for the key in the place of a letter.
 const arabic=(code,key)=>page.evaluate(([code,key])=>{const el=document.activeElement;for(const type of ['keydown','keyup'])el.dispatchEvent(new KeyboardEvent(type,{code,key,bubbles:true,cancelable:true}));},[code,key]);
 await page.keyboard.press('j');assert.equal(await at(page),'#160');await page.keyboard.press('j');assert.equal(await at(page),'#159');
 await arabic('KeyJ','ت');assert.equal(await at(page),'#158');await arabic('KeyK','ن');assert.equal(await at(page),'#159');
 assert.equal(await line(page,159).getAttribute('data-wt-last'),'');
 await arabic('KeyX','ء');await bar(page).waitFor();assert.equal(await box(page,159).isChecked(),true);assert.equal(await at(page),'#159');
 assert.equal(await page.evaluate(()=>document.querySelector('.nc-pickbar').getAnimations().length),0,'the bar is there at once');
 await arabic('KeyA','ش');await said(page,'أُسند الطلب #159 إلى سامي.').waitFor();
 await page.waitForFunction(()=>document.querySelector('.nc-pickbar').hidden);assert.equal(await at(page),'#159','the focus stays on the row');
 await arabic('KeyZ','ئ');await said(page,'عاد الطلب #159 كما كان.').waitFor();
 // A shortcut with a modifier is not ours, and a held key ticks once.
 await page.keyboard.press('Control+x');assert.equal(await picked(page),0);
 await page.keyboard.press('Enter');await page.locator('#sheet-title',{hasText:'#159'}).waitFor();
 await page.keyboard.press('j');await page.locator('#sheet-title',{hasText:'#158'}).waitFor();
 await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#sheet').open);
 // The window tells that it is closed a moment after it is, and then the row of the open order has the keyboard.
 await page.waitForFunction(()=>document.activeElement.closest('[data-row-order]'));await page.waitForTimeout(60);assert.equal(await at(page),'#158');
 // The row that is stepped to stays above the bar.
 await page.keyboard.press('x');for(let i=0;i<30;i++)await page.keyboard.press('j');
 assert.equal(await at(page),'#128');const row=await line(page,128).boundingBox(),over=await page.locator('.nc-pickbar').boundingBox();
 assert.ok(row.y+row.height<=over.y+1,JSON.stringify([row,over]));
 // Escape closes one thing at a time.
 await page.keyboard.press('?');const keys=page.getByRole('dialog',{name:'اختصارات لوحة المفاتيح'});await keys.waitFor();assert.match(tidy(await keys.innerText()),/X تحديد الطلب A إسناد لكابتن المنطقة C إسناد لكابتن… P تأجيل… S تغيير حالة الطلب Z تراجع/);
 await page.keyboard.press('x');assert.equal(await picked(page),1,'nothing works behind an open window');
 await page.keyboard.press('Escape');await keys.waitFor({state:'detached'});assert.equal(await picked(page),1);
 await page.keyboard.press('Escape');assert.equal(await picked(page),0);
 // While typing a letter is a letter.
 await arabic('Slash','ظ');assert.equal(await page.evaluate(()=>document.activeElement.dataset.orderFilter),'search');
 await page.keyboard.type('xaz');assert.equal(await page.locator('[data-order-filter=search]').inputValue(),'xaz');assert.equal(await picked(page),0);
 assert.equal((await calls(page,'admin_orders_assign')).length,1);
});

test('the quick search offers the steps of what is ticked or open, the sections and the ready filters',async t=>{
 const page=await orders(t,waiting),search=page.locator('#global-search'),results=page.locator('#search-results');
 await box(page,160).check();await page.keyboard.press('Control+k');await search.waitFor();
 const steps=results.locator('.nc-result-group[aria-label="إجراءات متاحة الآن"]'),step=steps.getByRole('button',{name:ASSIGN});
 assert.match(tidy(await step.innerText()),/طلب محدد واحد/);
 // Enter after the name of a section goes there and changes nothing.
 await search.fill('طلبات');assert.match(tidy(await results.locator('.search-result').first().innerText()),/^الطلبات/);
 await search.fill('إسناد');await step.click();await said(page,'أُسند الطلب #160 إلى سامي.').waitFor();
 // Without a tick, those of the record that is open.
 await line(page,155).locator('[data-action=order]').click();await page.locator('#sheet-title',{hasText:'#155'}).waitFor();
 await page.keyboard.press('Control+k');await search.fill('ملاحظة');await steps.getByRole('button',{name:/^كتابة ملاحظة/}).click();
 await page.locator('#confirm[open]',{hasText:'#155'}).waitFor();await page.keyboard.press('Escape');
 await page.keyboard.press('Control+k');await search.fill('بلا كابتن');await results.getByRole('button',{name:/^طلبات بلا كابتن/}).click();
 await page.locator('.filter-chips',{hasText:'بلا كابتن'}).waitFor();assert.equal(await page.evaluate(()=>document.querySelector('#sheet').open),false);
 await page.keyboard.press('Control+k');await search.fill('متأخرة');
 // What the words themselves ask for already is not offered twice.
 const titles=await results.locator('.search-result b:first-of-type').allInnerTexts();assert.ok(titles.includes('الطلبات المتأخرة')&&titles.includes('متابعات متأخرة'),titles.join());assert.equal(new Set(titles).size,titles.length,titles.join());
 await results.getByRole('button',{name:/^متابعات متأخرة/}).click();await page.waitForFunction(()=>location.hash==='#followups'&&window.calls.some(c=>c[0]==='admin_followups'&&c[1].p_filter==='overdue'));
 await page.keyboard.press('Control+k');await search.fill('اختصارات');await results.getByRole('button',{name:/^اختصارات لوحة المفاتيح/}).click();await page.getByRole('dialog',{name:'اختصارات لوحة المفاتيح'}).waitFor();
});

for(const size of [PHONE,{width:320,height:640}])test(`on a phone of ${size.width} px «تحديد» shows the boxes, and the bar stands over the end of the list`,async t=>{
 const page=await orders(t,waiting,{size}),start=page.getByRole('button',{name:'تحديد',exact:true});
 for(const b of [start,page.locator('#page .page-search')])assert.ok((await b.boundingBox()).height>=44);
 assert.equal(await page.locator('[data-pick]').count(),0);
 await start.click();await bar(page).waitFor();assert.equal(tidy(await count(page)),'لا طلبات محددة');assert.equal(await act(page).isDisabled(),true);
 await page.locator('.nc-tick').nth(0).click();await page.locator('.nc-tick').nth(2).click();assert.equal(tidy(await count(page)),'طلبان محددان');
 const tick=await page.locator('.nc-tick').first().boundingBox();assert.ok(tick.width>=44&&tick.height>=44);
 await still(page);
 const over=await page.locator('.nc-pickbar').boundingBox(),tabs=await page.locator('.tabbar').boundingBox();
 assert.ok(over.y+over.height<=tabs.y,JSON.stringify([over,tabs]));
 for(const b of await page.locator('.nc-pickbar button').locator('visible=true').all()){const r=await b.boundingBox();assert.ok(r.height>=44&&r.width>=44&&r.x>=0&&r.x+r.width<=size.width,JSON.stringify(r));}
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
 // At the end of the list nothing is left under the bar.
 // Offscreen cards initially use an estimated height. Reach the real end again if layout grew after the jump.
 await page.evaluate(async()=>{await document.fonts.ready;});
 await page.waitForFunction(()=>{
  const root=document.scrollingElement;
  if(root.scrollHeight-root.clientHeight-root.scrollTop>1){
   root.scrollTo({top:root.scrollHeight,behavior:'instant'});return false;
  }
  return document.querySelector('.pager').getBoundingClientRect().bottom<=document.querySelector('.nc-pickbar').getBoundingClientRect().top;
 });
 await bar(page).getByRole('button',{name:'تحديد الكل في الصفحة'}).click();assert.equal(tidy(await count(page)),'50 طلبًا محددًا');
 await bar(page).getByRole('button',{name:'إلغاء تحديد الصفحة'}).click();assert.equal(tidy(await count(page)),'لا طلبات محددة');
 await bar(page).getByRole('button',{name:'إلغاء التحديد'}).click();await page.locator('[data-pick]').first().waitFor({state:'detached'});await page.locator('.nc-pickbar').waitFor({state:'hidden'});
});

test('a long press starts choosing with that card and opens nothing; a short one opens the order as before',async t=>{
 const page=await orders(t,waiting,{size:PHONE}),card=line(page,159),cdp=await page.context().newCDPSession(page);
 const b=await card.boundingBox(),point={x:Math.round(b.x+b.width/2),y:Math.round(b.y+40)};
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});await bar(page).waitFor();
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 assert.equal(await box(page,159).isChecked(),true);assert.equal(tidy(await count(page)),'طلب محدد واحد');await page.waitForTimeout(500);
 assert.equal(await page.evaluate(()=>document.querySelector('#sheet').open),false);
 // The whole card is its box while they are chosen.
 await line(page,158).tap();assert.equal(await box(page,158).isChecked(),true);assert.equal(await page.evaluate(()=>document.querySelector('#sheet').open),false);
 await line(page,158).tap();assert.equal(await box(page,158).isChecked(),false);await box(page,158).tap();assert.equal(await box(page,158).isChecked(),true);
 await bar(page).getByRole('button',{name:'إلغاء التحديد'}).click();await page.locator('[data-pick]').first().waitFor({state:'detached'});
 await card.tap();await page.locator('#sheet-title',{hasText:'#159'}).waitFor();
});

test('without the functions, or for an account that only reads, the list is as before; without «تراجع» alone it says so once',async t=>{
 const none=await orders(t,waiting,{rows:false,setup:()=>{window.missing=['admin_order_captains','admin_orders_assign','admin_orders_undo'];}});
 await none.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_order_captains'));await none.locator('.nc-tick-cell').first().waitFor({state:'detached'});
 assert.equal(await none.locator('[data-pick],[data-pick-all],.nc-pickbar-slot').count(),0);
 for(const key of ['j','x','a','z'])await none.keyboard.press(key);assert.equal(await at(none),'#160');assert.equal(await reads(none,'admin_orders_assign'),0);
 await none.keyboard.press('?');const keys=await none.getByRole('dialog',{name:'اختصارات لوحة المفاتيح'}).innerText();assert.doesNotMatch(keys,/تحديد الطلب|إسناد/);assert.match(keys,/فتح الطلب/);
 const reader=await orders(t,waiting,{rows:false,setup:()=>{window.access={role:'staff',perms:['console:home:read','console:orders:read']};}});
 assert.equal(await reader.locator('[data-pick],.nc-tick-cell').count(),0);assert.equal(await reads(reader,'admin_order_captains'),0,'and it asks for nothing it may not have');
 const half=await orders(t,waiting,{setup:()=>{window.missing=['admin_orders_undo'];}});
 await box(half,160).check();await act(half).click();await said(half,'أُسند الطلب #160 إلى سامي.').waitFor();
 await half.getByRole('button',{name:'تراجع'}).click();await said(half,'التراجع غير متاح على الخادم حاليًا، وبقي الإجراء كما هو.').waitFor();
 await box(half,159).check();await act(half).click();await said(half,'أُسند الطلب #159 إلى سامي.').waitFor();assert.equal(await half.getByRole('button',{name:'تراجع'}).count(),0);
});

for(const size of [DESK,PHONE])test(`more than three actions stand in «المزيد», which opens upwards and closes by itself, at ${size.width} px`,async t=>{
 const page=await open(t,'followups',{size});await page.locator('[data-ops-followup]').first().waitFor();await still(page);
 // Another list than the orders, with five actions of its own.
 await page.evaluate(async()=>{
  const {createListWork}=await import('/console-list-work.js'),nothing=()=>{},id=document.querySelector('[data-ops-followup]').dataset.opsFollowup;window.sent=[];
  const item={id,title:'المتابعة 1'},spec=n=>({id:'a'+n,label:'إجراء '+n,icon:'truck',words:{did:['عُدّل','عُدّلت'],not:'لم يُعدَّل',was:'التعديل قائم من قبل'},
   send:async(ids,request)=>{window.sent.push([n,ids,request]);return {done:1,already:0,refused:0,undo_until:null,results:ids.map(order_id=>({order_id,state:'done'}))};}});
  window.work=createListWork({notify:text=>{window.told=text;},ask:nothing,working:()=>nothing,held:()=>false,setBusy:nothing,session:()=>1,verifyAccess:async()=>true,here:()=>'x',repaint:nothing,record:()=>null,open:nothing,after:nothing,undo:nothing,
   lists:{x:{noun:'طلب',many:'الطلبات',kind:'followup',row:'data-ops-followup',open:'followup',ready:()=>true,key:()=>'',rows:()=>[item],item:r=>r,find:()=>item,actions:()=>[1,2,3,4,5].map(spec)}}});
  window.work.toggle(item);
 });
 const actions=bar(page).locator('.nc-pickbar-actions>.button').locator('visible=true'),more=bar(page).locator('.nc-pickbar-more');await bar(page).waitFor();
 assert.equal(await actions.count(),size===DESK?3:2);
 await more.locator('summary').click();const panel=more.locator('.popover-panel');await panel.waitFor();await still(page);
 assert.equal(await panel.getByRole('button').count(),size===DESK?2:3);
 const menu=await panel.boundingBox(),from=await more.boundingBox();assert.ok(menu.y>=0&&menu.y+menu.height<=from.y+1&&menu.x>=0&&menu.x+menu.width<=size.width,JSON.stringify([menu,from]));
 for(const b of await panel.getByRole('button').all())assert.ok((await b.boundingBox()).height>=(size===DESK?36:44));
 // Escape closes the menu and not what is ticked; an action closes it and is sent once.
 await page.keyboard.press('Escape');await panel.waitFor({state:'hidden'});assert.equal(tidy(await count(page)),'طلب محدد واحد');
 await more.locator('summary').click();await panel.getByRole('button',{name:'إجراء 5'}).click();
 await page.waitForFunction(()=>window.told);assert.deepEqual(await page.evaluate(()=>[window.told,window.sent.length,window.sent[0][0]]),['عُدّل المتابعة 1.',1,5]);
});
});
