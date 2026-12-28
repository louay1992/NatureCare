// The steps on orders: who takes them (his load, whose area it is and his goods), a new appointment, the state pressed in its row,
// and the next order that waits, for one order and for several, with the functions of the server and without them:
// node tests/console-order-steps-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,weakText,DESK,PHONE,uuid}=require('./console-live-harness.cjs');
const tidy=text=>text.replace(/[‎‏⁦-⁩]/g,'').replace(/\s+/g,' ').trim(),SMALL={width:320,height:640};
const wide=size=>size.width>760;
/** The orders list, with server.orders as the test wants them (`change`). */
async function orders(t,change=()=>{},{size=DESK,setup,options,ready=true}={}){
 const page=await open(t,'home',{size,options,...(setup?{setup}:{})});await page.locator('.nav-item,.tab-item').first().waitFor({state:'attached'});
 await page.evaluate(change);await page.locator(':is(.nav-item,.tab-item)[href$="#orders"]').locator('visible=true').first().click();
 await page.locator(wide(size)?'#page [data-row-order]':'#page .order-card').first().waitFor();
 if(ready)await page.locator(wide(size)?'#page [data-pick]':'[data-pick-mode]').first().waitFor();
 return page;
}
/** Three wait (#101 is the oldest), one is with نور, one is delivered, one belongs to the marketer herself. */
const some=()=>{for(const n of [160,130,101])Object.assign(server.order(n),{status:'new',captain_id:null,captain:null,captain_phone:null});
 Object.assign(server.order(159),{captain_id:uuid(2),captain:'نور'});Object.assign(server.order(157),{status:'delivered'});Object.assign(server.order(156),{order_source:'personal_wallet'});
 // Shown as it is written: a name from outside is never markup.
 server.captains=[{id:uuid(1),name:'سامي',phone:'0944000001',open:12,late:4,area:true,short:2},{id:uuid(2),name:'نور',phone:'0944000002',open:3,late:0},{id:uuid(3),name:'عمر <b>',phone:'0944000003',open:9,late:1,short:1,warehouse:'مستودع كفرسوسة'}];};
const card=(page,n)=>page.locator(`#page [data-action=order][data-value="${uuid(n)}"]`).locator('visible=true').first();
const box=(page,n)=>page.locator(`[data-pick="${uuid(n)}"]`),state=(page,n)=>page.locator(`#page [data-status-menu="${uuid(n)}"]`);
const bar=page=>page.locator('.nc-pickbar[data-state=shown]'),said=(page,text)=>page.locator('.nc-message',{hasText:text}),undo=page=>page.getByRole('button',{name:'تراجع',exact:true});
const calls=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).map(c=>c[1]),name),of=(page,n)=>page.evaluate(n=>{const o=server.order(n);return [o.status,o.captain];},n);
const title=(page,text)=>page.locator('#sheet-title',{hasText:text}),captains=page=>page.locator('.nc-captains[open]'),option=(page,name)=>captains(page).locator('.cap-option',{hasText:name}),send=page=>page.locator('.nc-step[open] [type=submit]');
const menu=page=>page.locator('#status-menu[open]'),choice=(page,name)=>menu(page).getByRole('button',{name,exact:true}),footer=page=>page.locator('#sheet .order-manage');
const still=page=>page.waitForFunction(()=>!document.getAnimations().some(a=>a.playState==='running'&&a.effect.getTiming().iterations!==Infinity));
const NEXT='التالي بانتظار الإسناد';
/** A step of the open order: in the footer, or behind «إجراءات أخرى» on a phone. */
async function more(page,name){
 const there=page.locator('#sheet').getByRole('button',{name,exact:true}).locator('visible=true');
 if(await there.count())return there.first().click();
 await footer(page).getByRole('button',{name:'إجراءات أخرى'}).click();await page.locator('#order-more[open]').getByRole('button',{name,exact:true}).click();
}
/** What is too small for a finger, or sticks out of the window. */
const badFit=page=>page.evaluate(()=>{
 const d=[...document.querySelectorAll('dialog[open]')].at(-1),out=[],w=innerWidth;
 if(document.documentElement.scrollWidth>w)out.push('the page scrolls sideways');
 for(const el of d.querySelectorAll('button,label:has([type=radio]),input:not([type=radio]),textarea')){
  if(!el.getClientRects().length)continue;const b=el.getBoundingClientRect();
  if(b.left<-1||b.right>w+1)out.push('out: '+el.textContent.trim().slice(0,30));
  if(w<=760&&Math.min(b.height,b.width)<43.5)out.push(`${Math.round(b.width)}x${Math.round(b.height)}: ${el.textContent.trim().slice(0,30)||el.name}`);
  if(w<=760&&el.matches('input,textarea')&&parseFloat(getComputedStyle(el).fontSize)<16)out.push('small letters: '+el.name);
 }
 return out;
});

describe('steps on orders',{concurrency:2},()=>{
for(const size of [DESK,PHONE,SMALL])test(`another captain is chosen by his load, his area and his goods, and the order stays open, at ${size.width} px`,async t=>{
 const page=await orders(t,some,{size});
 await card(page,160).click();await title(page,'#160').waitFor();await more(page,'إسناد لكابتن آخر');
 const list=captains(page);await list.locator('.cap-option').first().waitFor();
 // The captain of the area first, then who can deliver, as the server gives them.
 assert.deepEqual((await list.locator('.cap-option').allInnerTexts()).map(tidy),['سامي كابتن المنطقة مستودع المزة 12 طلبًا مفتوحًا 4 طلبات متأخرة ينقصه زيت × 2',
  'نور مستودع المزة 3 طلبات مفتوحة البضاعة كاملة','عمر <b> مستودع كفرسوسة 9 طلبات مفتوحة طلب متأخر واحد ينقصه زيت × 1']);
 assert.match(tidy(await list.innerText()),/إسناد الطلب #160 زبون 160 المطلوب: زيت × 3/);assert.doesNotMatch(await list.innerText(),/يُحرَّر/);
 assert.deepEqual(await badFit(page),[]);
 // Nobody is chosen beforehand, and the button says what is missing.
 assert.equal(await list.locator('input:checked').count(),0);await send(page).click();assert.match(await list.innerText(),/يلزم اختيار كابتن أولًا/);
 // The captain of the area needs no reason; another one does, with one press.
 await option(page,'سامي').click();assert.equal(tidy(await send(page).innerText()),'إسناد إلى سامي');assert.equal(await list.locator('.cap-why').isVisible(),false);
 await option(page,'نور').click();assert.equal(tidy(await send(page).innerText()),'إسناد إلى نور');await list.locator('.cap-why').waitFor();
 await send(page).click();assert.match(tidy(await list.innerText()),/يلزم سبب/);assert.equal((await calls(page,'admin_orders_assign')).length,0);
 await list.getByRole('button',{name:'كابتن المنطقة مشغول'}).click();assert.equal(await list.locator('textarea').inputValue(),'كابتن المنطقة مشغول');
 // Another ready reason takes its place, and follows what she wrote herself.
 await list.getByRole('button',{name:'أقرب إلى عنوان الزبون'}).click();assert.equal(await list.locator('textarea').inputValue(),'أقرب إلى عنوان الزبون');
 await list.locator('textarea').fill('بطلب الإدارة');await list.getByRole('button',{name:'كابتن المنطقة مشغول'}).click();assert.equal(await list.locator('textarea').inputValue(),'بطلب الإدارة، كابتن المنطقة مشغول');
 assert.deepEqual(await badFit(page),[]);
 await send(page).click();await said(page,'أُسند الطلب #160 إلى نور.').waitFor();
 const [sent]=await calls(page,'admin_orders_assign');assert.deepEqual([sent.p_items,sent.p_reason],[[{order_id:uuid(160),captain_id:uuid(2)}],'بطلب الإدارة، كابتن المنطقة مشغول']);
 // The order stays, with its captain, and offers the next one that waits.
 await page.locator('#sheet .sheet-body',{hasText:'نور'}).waitFor();assert.equal(await title(page,'#160').isVisible(),true);await footer(page).getByRole('button',{name:NEXT}).waitFor();
 await undo(page).click();await said(page,'عاد الطلب #160 كما كان.').waitFor();assert.deepEqual(await of(page,160),['new',null]);
});

test('several orders go to one captain, with whose area it is, who has them already, and the answer of each',async t=>{
 const page=await orders(t,some);
 for(const n of [160,159,157])await box(page,n).check();
 await bar(page).getByRole('button',{name:'إسناد لكابتن…'}).click();
 const list=captains(page);await option(page,'سامي').waitFor();assert.match(tidy(await list.innerText()),/إسناد طلبين انتهى التوصيل في طلب واحد \(تسليم أو إلغاء أو مرتجع\)، ولا إسناد بعده\. المطلوب: زيت × \d/);
 assert.match(tidy(await option(page,'نور').innerText()),/معه منها طلب واحد/);
 await option(page,'نور').click();await list.getByRole('button',{name:'طلب الزبون كابتنًا آخر'}).click();await send(page).click();
 await said(page,'أُسند طلب واحد، وطلب واحد بلا تغيير، ورُفض طلب واحد.').waitFor();
 assert.match(tidy(await bar(page).innerText()),/الطلب #157 .*لا يمكن إسناد هذا الطلب/);
 // The one who has them all is not offered.
 await page.locator('[data-bar-clear]').click();await box(page,155).check();await box(page,154).check();
 await bar(page).getByRole('button',{name:'إسناد لكابتن…'}).click();await option(page,'نور').waitFor();assert.equal(await option(page,'سامي').count(),0);
});

test('a captain is found by his name, a slow answer keeps the window still, and a failed one is asked for again',async t=>{
 const page=await orders(t);
 await page.evaluate(()=>{window.replies={admin_order_captains:args=>new Promise((yes,no)=>{window.held={yes,no,args};})};window.many=n=>({orders:1,without_products:0,products:[{product_id:uuid(11),product:'زيت',qty:3}],captains:Array.from({length:n},(_,i)=>({id:uuid(20+i),name:'كابتن '+'أبجدهوزحط'[i],phone:'09440000'+i,warehouse:'مستودع '+i,open:i,late:0,area_orders:0,with_him:0,stock:i?'enough':'unknown',missing:[]}))});});
 await box(page,155).check();await page.keyboard.press('c');await captains(page).waitFor();const top=(await captains(page).boundingBox()).y;
 assert.equal(await captains(page).locator('.cap-wait').isVisible(),true);assert.equal(await send(page).isDisabled(),true,'nothing to send before the list is read');
 await page.waitForFunction(()=>window.held);await page.evaluate(()=>{const {no}=window.held;window.held=null;no(new Error('Failed to fetch'));});
 await captains(page).getByRole('button',{name:/إعادة/}).click();await page.waitForFunction(()=>window.held);await page.evaluate(()=>window.held.yes(window.many(8)));
 const find=captains(page).getByRole('searchbox',{name:'بحث باسم الكابتن'});await find.waitFor();
 // The answer moves neither the title nor the way out, and its search is a field like the others.
 assert.equal((await captains(page).boundingBox()).y,top);
 assert.deepEqual(await find.evaluate(el=>[el,el.form.elements.reason].map(x=>{const s=getComputedStyle(x);return [s.borderTopWidth,s.borderTopStyle,s.borderTopLeftRadius].join(' ');})).then(([a,b])=>a===b||[a,b]),true);
 assert.match(tidy(await option(page,'كابتن أ').innerText()),/كفاية البضاعة غير معروفة/);
 // The place to type is ready with a mouse and a keyboard; Enter takes the first one found.
 assert.equal(await find.evaluate(el=>el===document.activeElement),true);await page.keyboard.type('كابتن د');
 assert.equal(await captains(page).locator('.cap-option:visible').count(),1);
 // Nobody of these is known to lack the goods, so that is no reason to offer.
 assert.equal(await captains(page).locator('[data-why]',{hasText:'البضاعة غير كاملة'}).isVisible(),false);await page.keyboard.press('Enter');assert.equal(tidy(await send(page).innerText()),'نقل إلى كابتن د');
 await find.fill('زز');assert.equal(await captains(page).getByText('لا كابتن بهذا الاسم.').isVisible(),true);
 // Escape empties the search, then closes the window alone: the order is still ticked.
 await page.keyboard.press('Escape');assert.equal(await captains(page).locator('.cap-option:visible').count(),8);
 await page.keyboard.press('Escape');await captains(page).waitFor({state:'detached'});assert.equal(await box(page,155).isChecked(),true);assert.equal((await calls(page,'admin_orders_assign')).length,0);
});

test('the way back of a phone closes the window of the captains and keeps the order',async t=>{
 const page=await orders(t,some,{size:PHONE});
 await page.evaluate(()=>{server.order(155).status='in_delivery';signal('orders','order',uuid(155));});await state(page,155).filter({hasText:'قيد التوصيل'}).waitFor();
 await card(page,155).locator('.record-card-title').click();await title(page,'#155').waitFor();await more(page,'إسناد لكابتن آخر');await option(page,'نور').waitFor();
 assert.match(tidy(await captains(page).innerText()),/نقل الطلب #155 إلى كابتن آخر زبون 155 · الكابتن الحالي: سامي/);
 // What the move does to an order that already left is told before it is done.
 assert.match(tidy(await captains(page).innerText()),/يعود الطلب من «قيد التوصيل» إلى «مسند»، ويُحرَّر أي مخزون محجوز له ليحجزه الكابتن الجديد/);
 await still(page);const shape=await captains(page).evaluate(d=>{const r=d.getBoundingClientRect(),f=d.querySelector('.nc-step-foot').getBoundingClientRect();return [r.width===innerWidth,Math.abs(r.height-innerHeight)<2,Math.abs(f.bottom-innerHeight)<2];});assert.deepEqual(shape,[true,true,true]);
 // With the keyboard up on a small phone the field and the button are both seen, and the window ends where the screen ends.
 await option(page,'نور').click();await captains(page).locator('textarea').click();await page.setViewportSize({width:320,height:330});
 await page.waitForFunction(()=>{const d=document.querySelector('.nc-captains'),[field,foot]=['textarea','.nc-step-foot'].map(x=>d.querySelector(x).getBoundingClientRect());return innerHeight===330&&d.scrollTop===0&&field.top>=0&&field.bottom<=foot.top+1&&foot.bottom<=331;});
 await captains(page).getByRole('button',{name:'رجوع'}).click();await captains(page).waitFor({state:'detached'});assert.equal(await title(page,'#155').isVisible(),true);
});

for(const size of [DESK,PHONE])test(`the browser’s Back closes the window alone, over an order and over the list, at ${size.width} px`,async t=>{
 const page=await orders(t,some,{size});
 await (wide(size)?page.locator(`[data-row-order="${uuid(155)}"] .order-number`):card(page,155).locator('.record-card-title')).first().click();await title(page,'#155').waitFor();
 const there=await page.evaluate(()=>location.hash);await more(page,'إسناد لكابتن آخر');await option(page,'نور').click();
 await page.goBack();await captains(page).waitFor({state:'detached'});await still(page);
 assert.equal(await title(page,'#155').isVisible(),true);assert.equal(await page.evaluate(()=>location.hash),there);
 // The next one leaves the order, as if the window had never been there.
 await page.goBack();await title(page,'#155').waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>location.hash),'#orders');
 if(wide(size)){await box(page,155).check();await bar(page).getByRole('button',{name:'تأجيل'}).click();}
 else{await page.locator('[data-pick-mode]').click();await box(page,155).check();await bar(page).locator('.nc-pickbar-more summary').click();await bar(page).locator('.popover-panel').getByRole('button',{name:'تأجيل'}).click();}
 const asked=page.locator('dialog.nc-step[open]');await asked.waitFor();
 await page.goBack();await asked.waitFor({state:'detached'});assert.equal(await page.evaluate(()=>location.hash),'#orders');assert.equal(await box(page,155).isChecked(),true);
});

for(const size of [DESK,SMALL])test(`orders are postponed with the answer of the customer and what it replaces, at ${size.width} px`,async t=>{
 const page=await orders(t,()=>{Object.assign(server.order(160),{status:'new',captain_id:null,captain:null});
  server.order(158).postponed={reason:'other',deliver_from:'2099-01-01T07:00:00Z',deliver_to:'2099-01-01T10:00:00Z',confirmed:true,postpone_count:1};},{size});
 if(!wide(size))await page.locator('[data-pick-mode]').click();
 for(const n of [160,158,155])await box(page,n).check();
 if(wide(size))await bar(page).getByRole('button',{name:'تأجيل'}).click();
 else{await bar(page).locator('.nc-pickbar-more summary').click();await bar(page).locator('.popover-panel').getByRole('button',{name:'تأجيل'}).click();}
 const form=page.locator('.nc-postpone[open]');await form.waitFor();const words=tidy(await form.innerText());
 assert.match(words,/^تأجيل طلبين/);assert.match(words,/الطلب #158 له موعد متفق عليه مع الزبون. الموعد الجديد يحل محله/);assert.match(words,/طلب واحد بلا كابتن، ولا تأجيل قبل الإسناد/);
 assert.deepEqual(await badFit(page),[]);
 // The answer of the customer is hers to give.
 assert.equal(await form.locator('[name=agreed]:checked').count(),0);await send(page).click();assert.match(await form.innerText(),/يلزم اختيار جواب/);
 await form.locator('[data-window]').nth(1).click();const [day,from,to]=await form.locator('[data-window]').nth(1).evaluate(b=>b.dataset.window.split(' '));
 assert.deepEqual(await form.locator('.call-when input').evaluateAll(all=>all.map(el=>el.value)),[day,from,to]);assert.equal(await form.locator('[data-window][aria-pressed=true]').count(),1);
 // A wrong time is told at its field.
 await form.locator('[name=to]').fill('01:00');await send(page).click();assert.equal(await form.locator('[name=to]').getAttribute('aria-invalid'),'true');await form.locator('[name=to]').fill(to);
 await form.locator('.step-answer',{hasText:'نعم، وافق'}).click();await form.getByRole('button',{name:'طلب الزبون'}).click();await form.locator('[name=note]').fill('بعد العصر');
 await send(page).click();await said(page,'أُجّل طلبان، ورُفض طلب واحد.').waitFor();
 const [sent]=await calls(page,'admin_orders_postpone');assert.deepEqual([sent.p_orders.length,sent.p_reason,sent.p_note,sent.p_confirmed],[3,'customer_request','بعد العصر',true]);assert.ok(Date.parse(sent.p_deliver_to)>Date.parse(sent.p_deliver_from));
 await undo(page).click();await said(page,'شمل التراجع طلبين.').waitFor();assert.equal(await page.evaluate(()=>server.order(158).postponed.deliver_from),'2099-01-01T07:00:00Z');
});

for(const size of [DESK,PHONE,SMALL])test(`an order is postponed from its own page, stays open and can be taken back, at ${size.width} px`,async t=>{
 const page=await orders(t,some,{size});await card(page,155).click();await title(page,'#155').waitFor();
 // On a desk it stands in the bar of the order, inside it; on a phone it is one press behind the action that comes next.
 if(wide(size)){const button=footer(page).getByRole('button',{name:'تأجيل',exact:true});await button.waitFor();
  // Beside the list they keep to one line, on the common laptops too.
  for(const width of [1280,1366,1440]){await page.setViewportSize({width,height:768});assert.equal(await footer(page).evaluate(f=>new Set([...f.querySelectorAll('.button')].filter(b=>b.getClientRects().length).map(b=>Math.round(b.getBoundingClientRect().top))).size),1,width+' px');}
  assert.deepEqual(await footer(page).evaluate(f=>{const box=f.getBoundingClientRect();return [...f.querySelectorAll('.button')].filter(b=>b.getClientRects().length).filter(b=>{const r=b.getBoundingClientRect();return r.left<box.left-1||r.right>box.right+1||b.scrollWidth>b.clientWidth+1;}).map(b=>b.textContent.trim());}),[]);}
 await more(page,'تأجيل');const form=page.locator('.nc-postpone[open]');await form.waitFor();
 assert.match(tidy(await form.innerText()),/^تأجيل الطلب #155 زبون 155/);assert.equal(await form.locator('[name=agreed]:checked').count(),0);assert.deepEqual(await badFit(page),[]);
 await form.locator('.step-answer',{hasText:'نعم، وافق'}).click();await send(page).click();await said(page,'أُجّل الطلب #155').waitFor();
 const [sent]=await calls(page,'admin_orders_postpone');assert.deepEqual([sent.p_orders,sent.p_confirmed],[[uuid(155)],true]);
 // The order stays, says its new appointment, and goes back to what it was.
 assert.equal(await title(page,'#155').isVisible(),true);await page.waitForFunction(id=>server.orders.find(o=>o.id===id).postponed,uuid(155));
 await undo(page).click();await said(page,'عاد الطلب #155 كما كان.').waitFor();assert.equal(await page.evaluate(()=>server.order(155).postponed||null),null);
});

test('«تأجيل» is not offered for an order that nobody has or that ended, nor to an account that only reads',async t=>{
 const page=await orders(t,some),postpone=page.locator('#sheet [data-action=order-postpone]');
 for(const n of [160,157]){await card(page,n).click();await title(page,'#'+n).waitFor();await page.locator('#sheet .order-items,#sheet .detail-block').first().waitFor();assert.equal(await postpone.count(),0,String(n));}
 await card(page,155).click();await title(page,'#155').waitFor();await postpone.waitFor();
 // Opened by its link, before the list was read: the page gets it as soon as the server said what it can do.
 await page.waitForFunction(id=>location.hash.endsWith(id),uuid(155));await page.reload();await title(page,'#155').waitFor();await postpone.waitFor();
 const reads=await orders(t,some,{ready:false,setup:()=>{window.access={role:'staff',perms:['console:orders:read']};}});
 await card(reads,155).click();await title(reads,'#155').waitFor();assert.equal(await reads.locator('#sheet [data-action=order-postpone]').locator('visible=true').count(),0);
});

test('the state in the row opens what the order can become; without money or stock it changes at once and can be taken back',async t=>{
 const page=await orders(t,some);const height=(await page.locator(`[data-row-order="${uuid(155)}"]`).boundingBox()).height;
 await state(page,155).click();await menu(page).waitFor();assert.equal(await page.evaluate(()=>document.querySelector('#sheet').open),false,'the order does not open');
 assert.deepEqual((await menu(page).locator('[data-status-act]').allInnerTexts()).map(tidy),['قيد التوصيل','لم يرد','مغلق','ملاحظة أخرى…','تأجيل إلى موعد…','تم التسليم…','إلغاء الطلب…']);
 // Arrows walk it, Escape leaves it, and nothing was done.
 await page.keyboard.press('ArrowDown');assert.equal(await choice(page,'قيد التوصيل').evaluate(b=>b===document.activeElement||b.nextElementSibling===document.activeElement),true);
 await page.keyboard.press('Escape');await menu(page).waitFor({state:'hidden'});assert.equal((await calls(page,'admin_orders_status')).length,0);
 await state(page,155).click();await choice(page,'لم يرد').click();await said(page,'سُجّل الطلب #155 «لم يرد».').waitFor();
 await state(page,155).filter({hasText:'لم يرد'}).waitFor();assert.equal((await page.locator(`[data-row-order="${uuid(155)}"]`).boundingBox()).height,height);
 await undo(page).click();await said(page,'عاد الطلب #155 كما كان.').waitFor();assert.deepEqual(await of(page,155),['assigned','سامي']);
 // «ملاحظة أخرى» needs its words; the delivery, the cancellation and the return keep their question.
 await state(page,155).click();await choice(page,'ملاحظة أخرى…').click();const ask=page.locator('#confirm[open]');await ask.getByRole('textbox').fill('سافر الزبون');await ask.locator('.button.primary').click();
 await said(page,'سُجّل الطلب #155 «ملاحظة أخرى».').waitFor();assert.equal((await calls(page,'admin_orders_status')).at(-1).p_note,'سافر الزبون');
 await state(page,155).click();await choice(page,'تم التسليم…').click();await ask.waitFor();await page.keyboard.press('Escape');await ask.waitFor({state:'hidden'});assert.equal((await calls(page,'deliver_order')).length,0);
 await state(page,157).click();assert.deepEqual((await menu(page).locator('[data-status-act]').allInnerTexts()).map(tidy),['تسجيل مرتجع…']);await page.keyboard.press('Escape');
 // A personal order takes its stock for good when it leaves, so that is asked first.
 await state(page,156).click();await choice(page,'قيد التوصيل…').click();await ask.waitFor();await page.keyboard.press('Escape');await ask.waitFor({state:'hidden'});
 // One that waits is given to its captain from here.
 await state(page,160).click();assert.deepEqual((await menu(page).locator('[data-status-act]').allInnerTexts()).map(tidy),['إسناد إلى سامي','إسناد لكابتن…','إلغاء الطلب…']);
 await choice(page,'إسناد إلى سامي').click();await said(page,'أُسند الطلب #160 إلى سامي.').waitFor();
 // From the keyboard, in the row it stands on.
 await page.keyboard.press('Escape');await page.keyboard.press('j');await page.keyboard.press('s');await menu(page).waitFor();
});

test('Back closes the menu of a state alone, and an open form says why the state waits',async t=>{
 for(const size of [DESK,PHONE]){
  const page=await orders(t,some,{size});await state(page,155).click();await menu(page).waitFor();
  await page.goBack();await menu(page).waitFor({state:'hidden'});await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>location.hash),'#orders');
  await page.goBack();await page.waitForFunction(()=>location.hash==='#home');
 }
 const page=await orders(t,some);await page.locator(`[data-row-order="${uuid(154)}"] [data-action=order]`).click();await page.locator('#sheet [data-value^="edit:"],#sheet [data-action=order-edit],#sheet button',{hasText:'تعديل الطلب'}).first().click();await page.locator('#sheet form').first().waitFor();
 await state(page,155).click();await said(page,'يلزم حفظ النموذج المفتوح أو إغلاقه قبل تغيير حالة طلب من هنا.').waitFor();assert.equal(await page.locator('.status-menu[open]').count(),0);
});

test('what the server cannot take back says why, and an order that changed meanwhile is refused with its reason',async t=>{
 const page=await orders(t,()=>{server.order(155).final='خرج مخزون الطلب مع الكابتن';});
 await state(page,155).click();await choice(page,'قيد التوصيل').click();await said(page,'سُجّل الطلب #155 «قيد التوصيل». لا تراجع عنه: خرج مخزون الطلب مع الكابتن.').waitFor();assert.equal(await undo(page).count(),0);
 await state(page,154).click();await menu(page).waitFor();await page.evaluate(()=>{server.order(154).status='cancelled';});
 await choice(page,'لم يرد').click();await said(page,'لا يمكن تغيير حالة هذا الطلب').waitFor();
});

for(const size of [PHONE,SMALL])test(`on a phone of ${size.width} px a press on the state opens the states, and beside it the order`,async t=>{
 const page=await orders(t,some,{size});
 const tall=await state(page,155).evaluate(el=>{const s=getComputedStyle(el,'::after'),r=el.getBoundingClientRect();return r.height-parseFloat(s.top)-parseFloat(s.bottom);});assert.ok(tall>=44,'the place of the finger is '+tall);
 await state(page,155).click();await menu(page).waitFor();assert.equal(await page.evaluate(()=>document.querySelector('#sheet').open),false);assert.deepEqual(await badFit(page),[]);
 await choice(page,'مغلق').click();await said(page,'سُجّل الطلب #155 «مغلق».').waitFor();
 await card(page,155).locator('.record-card-title').click();await title(page,'#155').waitFor();await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').open);
 // While choosing, a card is one box.
 await page.locator('[data-pick-mode]').click();assert.equal(await page.locator('#page [data-status-menu]').count(),0);
});

for(const size of [DESK,PHONE])test(`after a captain is given the next order that waits opens, the oldest first, at ${size.width} px`,async t=>{
 const page=await orders(t,some,{size});
 await card(page,160).click();await title(page,'#160').waitFor();await footer(page).getByRole('button',{name:'إسناد إلى سامي'}).click();
 await said(page,'أُسند الطلب #160 إلى سامي.').waitFor();
 // The order stays open, and the next one is under the finger.
 const next=footer(page).getByRole('button',{name:NEXT});await next.waitFor();assert.equal(await title(page,'#160').isVisible(),true);
 await next.click();await title(page,'#101').waitFor();
 // One she leaves is not brought again before the end.
 await more(page,NEXT);await title(page,'#130').waitFor();
 await footer(page).getByRole('button',{name:'إسناد إلى سامي'}).click();await said(page,'أُسند الطلب #130 إلى سامي.').waitFor();
 await footer(page).getByRole('button',{name:NEXT}).click();await said(page,'لا طلب بعد هذا بانتظار الإسناد. بقي طلب واحد بلا كابتن من قبله.').waitFor();assert.equal(await title(page,'#130').isVisible(),true);
 await footer(page).getByRole('button',{name:NEXT}).click();await title(page,'#101').waitFor();
 await footer(page).getByRole('button',{name:'إسناد إلى سامي'}).click();await said(page,'أُسند الطلب #101 إلى سامي.').waitFor();
 await footer(page).getByRole('button',{name:NEXT}).click();await said(page,'لا طلبات أخرى بانتظار الإسناد.').waitFor();
 // One step back is the list, however many were opened.
 if(!wide(size)){await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').open);}
});

test('a server without the functions keeps the form, the question and the plain state, and the next order is there too',async t=>{
 const page=await orders(t,some,{ready:false,setup:()=>{window.missing=['admin_order_captains','admin_orders_assign','admin_orders_postpone','admin_orders_status','admin_orders_undo'];window.replies={admin_order_reassign:()=>null,assign_order:({p_order,p_captain})=>{Object.assign(server.orders.find(o=>o.id===p_order),{status:'assigned',captain_id:p_captain,captain:'سامي'});return null;}};}});
 await card(page,160).click();await title(page,'#160').waitFor();assert.equal(await page.locator('[data-status-menu],[data-pick]').count(),0);
 await footer(page).getByRole('button',{name:'إسناد إلى سامي'}).click();const ask=page.locator('#confirm[open]');await ask.waitFor();await ask.locator('.button.primary').click();
 await said(page,'أُسند الطلب إلى كابتن المنطقة.').waitFor();await footer(page).getByRole('button',{name:NEXT}).click();await title(page,'#101').waitFor();
 await more(page,'إسناد لكابتن آخر');await page.locator('#editor[data-kind=order-captain] select').waitFor();assert.equal(await page.locator('.nc-captains').count(),0);
});

test('a server without the function of the states alone opens their question',async t=>{
 const page=await orders(t,some,{setup:()=>{window.missing=['admin_orders_status'];window.replies={set_order_status:()=>null};}});
 await state(page,155).click();await choice(page,'لم يرد').click();const ask=page.locator('#confirm[open]');await ask.waitFor();assert.match(tidy(await ask.innerText()),/لم يرد/);assert.equal(await page.locator('.nc-message[data-kind=error]').count(),0);
 await ask.locator('.button.primary').click();await page.waitForFunction(()=>window.calls.some(c=>c[0]==='set_order_status'));
});

test('an account that only reads sees the states and no way to change them',async t=>{
 const page=await orders(t,some,{ready:false,setup:()=>{window.access={role:'staff',perms:['console:orders:read']};}});
 await card(page,160).click();await title(page,'#160').waitFor();
 assert.equal(await page.locator('[data-status-menu],[data-pick]').count(),0);assert.equal(await page.locator('#sheet').getByRole('button',{name:NEXT}).locator('visible=true').count(),0);
 assert.equal((await calls(page,'admin_order_captains')).length,0);
});

test('an account that may change orders and does not read the areas gives them all the same, with a reason only where the server asks for one',async t=>{
 const page=await orders(t,some,{setup:()=>{window.access={role:'staff',perms:['console:orders:read','console:orders:write']};
  window.replies={commerce_admin_data:()=>({categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{}})};}});
 await state(page,160).click();await choice(page,'إسناد لكابتن…').click();
 await option(page,'سامي').click();assert.equal(await captains(page).locator('.cap-why').isVisible(),false);
 await option(page,'نور').click();assert.equal(await captains(page).locator('.cap-why').isVisible(),true);
 await option(page,'سامي').click();await send(page).click();await said(page,'أُسند الطلب #160 إلى سامي.').waitFor();assert.equal((await calls(page,'admin_orders_assign'))[0].p_reason,null);
});

test('an order opened from another section, before the list of orders was ever read, offers the same steps',async t=>{
 const page=await open(t,'followups');await page.locator(`#page [data-ops-followup="${uuid(403)}"]`).locator('button').first().click();
 await page.locator('#sheet').getByRole('button',{name:'عرض الطلب'}).click();await title(page,'#103').waitFor();await more(page,'إسناد لكابتن آخر');await option(page,'نور').click();
 await captains(page).getByRole('button',{name:'أقرب إلى عنوان الزبون'}).click();await send(page).click();await said(page,'أُسند الطلب #103 إلى نور.').waitFor();
 await page.locator('#sheet .sheet-body',{hasText:'نور'}).waitFor();assert.equal(await title(page,'#103').isVisible(),true);await undo(page).click();await said(page,'عاد الطلب #103 كما كان.').waitFor();
});

test('a cancelled order comes back with a captain chosen the same way, and a failure stays in its window',async t=>{
 const page=await orders(t,()=>{server.fail=1;Object.assign(server.order(155),{status:'cancelled',can_restore_reassign:true});
  window.replies={admin_restore_reassign_order:({p_order,p_captain})=>{if(server.fail--)return Promise.reject(Error('الكابتن لم يعد فعالًا'));Object.assign(server.orders.find(o=>o.id===p_order),{status:'assigned',captain_id:p_captain,captain:'نور',can_restore_reassign:false});return null;}};});
 await card(page,155).click();await title(page,'#155').waitFor();await more(page,'استرجاع وإسناد لكابتن آخر');
 await option(page,'نور').click();await captains(page).getByRole('button',{name:'أقرب إلى عنوان الزبون'}).click();await send(page).click();
 await captains(page).getByText('الكابتن لم يعد فعالًا').waitFor();assert.equal(await captains(page).locator('textarea').inputValue(),'أقرب إلى عنوان الزبون');
 await send(page).click();await said(page,'استُرجع الطلب #155 وأُسند إلى نور.').waitFor();await captains(page).waitFor({state:'detached'});
 assert.deepEqual((await calls(page,'admin_restore_reassign_order')).at(-1),{p_order:uuid(155),p_captain:uuid(2),p_reason:'أقرب إلى عنوان الزبون'});
});

test('the windows are read in every style and accent, and nothing moves for who asked for less motion',async t=>{
 const page=await orders(t,some,{options:{reducedMotion:'reduce'}});
 await box(page,160).check();await bar(page).getByRole('button',{name:'إسناد لكابتن…'}).click();await option(page,'نور').click();
 assert.equal(await captains(page).evaluate(d=>d.getAnimations({subtree:true}).filter(a=>a.playState==='running').length),0);
 assert.deepEqual(await weakText(page,'.nc-captains :is(.nc-step-head,.nc-step-body)'),[]);
 await page.keyboard.press('Escape');await bar(page).getByRole('button',{name:'تأجيل'}).click();await page.locator('.nc-postpone[open]').waitFor();
 assert.deepEqual(await weakText(page,'.nc-postpone :is(.nc-step-head,.field,.step-note,.step-answer,.step-hint,.call-said)'),[]);
});
});
