// The other orders of a number, under the phone of an open order (console-number-orders.js): how many and how they ended, opened
// in place, with a way to each, to all of them and to a new one: node tests/console-number-orders-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,weakText,DESK,PHONE}=require('./console-live-harness.cjs');
const NOON={time:'2026-12-27T09:00:00Z'},HER='0944123456',uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const tidy=text=>text.replace(/\s+/g,' ').trim(),said=place=>place.evaluate(el=>el.innerText).then(tidy);
// Her orders, the newest first. #160 is the one she calls about; #158 has not arrived either.
const HERS=[[160,'in_delivery',26],[158,'assigned',25],[151,'delivered',12],[140,'returned',2],[133,'delivered',-9],[120,'delivered',-40],[110,'delivered',-300]];
/** What the server answers about a number (admin_customer_by_phone, 20261231034000), counted from its orders, and the list searched by one. */
function lookup(){
 window.byPhone=phone=>{
  const all=server.orders.filter(o=>o.customer_phone===phone).sort((a,b)=>a.created_at<b.created_at?1:-1),n=s=>all.filter(o=>o.status===s).length,past={delivered:n('delivered'),returned:n('returned'),cancelled:n('cancelled')};
  return !all.length?{known:false,phone}:{known:true,phone,name:all[0].customer_name,first_order_at:all.at(-1).created_at,last_order_at:all[0].created_at,open:all.length-past.delivered-past.returned-past.cancelled,past,
   orders:all.slice(0,5).map(({id,order_no,status,created_at,total,products})=>({id,order_no,status,created_at,total,products}))};
 };
 // Held until the test lets it go, or failed, by the test itself.
 window.replies={admin_customer_by_phone:({p_phone})=>window.answerNumber?window.answerNumber(p_phone):byPhone(p_phone),
  admin_order_directory({p_filters:f={},p_offset:from,p_limit:size}){
   const rows=server.orders.filter(o=>(!f.statuses?.length||f.statuses.includes(o.status)||f.statuses.includes('followup')&&['no_answer','closed','other'].includes(o.status))&&(!f.search||(o.customer_name+o.order_no+o.customer_phone).includes(f.search)));
   if(f.sort==='total_desc')rows.sort((a,b)=>b.total-a.total);
   return {total:rows.length,amount:0,offset:from,limit:size,rows:rows.slice(from,from+size),facets:{all:server.orders.length}};
  }};
}
/** The console on `route`, with her orders on the server. `change` runs in the page before the list is read. */
async function console_(t,{size=DESK,route='orders',hers=HERS,change,setup,access,options}={}){
 const page=await open(t,'home',{size,clock:NOON,options,setup:`(${lookup})();${access?`window.access=${JSON.stringify(access)};`:''}${setup?`(${setup})();`:''}`});
 await page.locator('.nav-item,.tab-item').first().waitFor({state:'attached'});
 await page.evaluate(([hers,HER])=>{for(const [n,status,day] of hers)Object.assign(server.order(n),{status,customer_phone:HER,customer_name:'سمر الحلبي',created_at:new Date(Date.UTC(2026,11,day,8)).toISOString(),delivered_at:null,products:[{name:n%2?'كريم الورد':'سيروم فيتامين سي',qty:n%3+1}]});},[hers,HER]);
 if(change)await page.evaluate(change);
 if(route!=='home')await page.locator(`:is(.nav-item,.tab-item)[href$="#${route}"]`).locator('visible=true').first().click();
 if(route==='orders')await page.locator('[data-row-order]').first().waitFor();
 return page;
}
const sheet=page=>page.locator('#sheet'),line=page=>page.locator('#sheet .number-orders-line'),slot=page=>page.locator('#sheet [data-number-orders]'),body=page=>page.locator('#sheet .number-orders-body');
const title=(page,n)=>page.locator('#sheet-title',{hasText:'#'+n}).waitFor();
/** Opens an order of the list, and waits for its details. */
async function show(page,n,{whole=true}={}){
 const row=page.locator(`[data-row-order="${uuid(n)}"]`).first();
 await (await row.evaluate(el=>el.nodeName==='TR')?row.locator('[data-action="order"]'):row).click();
 await title(page,n);if(whole)await page.locator('#sheet .order-shares').waitFor();
}
const still=page=>page.waitForFunction(()=>!document.querySelector('#sheet').getAnimations({subtree:true}).some(a=>a.playState==='running'));
const asked=page=>page.evaluate(()=>calls.filter(c=>c[0]==='admin_customer_by_phone').map(c=>c[1].p_phone));
const kept=page=>page.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.includes('order'))));
/** Where the order stood at the next press: the press itself may scroll to the button first. */
const pressedAt=page=>page.evaluate(()=>addEventListener('click',()=>{window.pressedAt=document.querySelector('#sheet').scrollTop;},{capture:true,once:true}));
/** The answer about a number waits for release(value) or refuse(code). */
const hold=page=>page.evaluate(()=>{window.waiting=[];window.answerNumber=phone=>new Promise((done,no)=>waiting.push({phone,done,no}));});
/** The details of `n` wait for letGo(page): an order that is not in the loaded list is read before it opens. */
const holdOrder=(page,n)=>page.evaluate(id=>{const answer=window.replies.admin_order_details;window.held=[];window.replies.admin_order_details=function mine(args){
 // The fixture's own answer, for any order.
 const read=()=>{delete replies.admin_order_details;const said=supabase.createClient().rpc('admin_order_details',args).then(x=>x.data);replies.admin_order_details=mine;return said;};
 return args.p_order===id&&window.held?new Promise(done=>held.push(()=>done(read()))):answer?answer(args):read();};},uuid(n));
const letGo=page=>page.evaluate(()=>{const all=held;window.held=null;all.forEach(f=>f());});
/** An order made after the page was read: the console knows it from the answer about the number alone. */
const later=(page,n,more={})=>page.evaluate(([n,more,HER])=>server.add(n,{status:'delivered',customer_phone:HER,created_at:'2026-12-20T08:00:00Z',...more}),[n,more,HER]);
const chips=page=>page.locator('.filter-chips').innerText({timeout:3000}).then(tidy).catch(()=>'');
const chip=(page,text)=>page.waitForFunction(text=>(document.querySelector('.filter-chips')?.innerText||'').replace(/\s+/g,' ').includes(text),text);
/** From the open line to the list of the number, once its rows are there. */
async function toList(page,n=7,name='كل طلبات الرقم'){
 await body(page).getByRole('button',{name}).click();
 await page.waitForFunction(n=>!document.querySelector('#sheet').open&&document.querySelectorAll('[data-row-order]').length===n&&!document.querySelector('#page .is-loading'),n);
}
/** Her own list on one status. */
async function own(page,status='assigned',label='مسند'){
 await page.locator('[data-popover="status"]>summary').click();await page.locator(`[data-action="order-status"][data-value="${status}"]`).click();await chip(page,'الحالة: '+label);await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('#page .is-loading'));
}
const back=(page,n=160)=>page.getByRole('button',{name:'العودة إلى الطلب #'+n});
const release=page=>page.evaluate(()=>{window.answerNumber=null;for(const w of waiting.splice(0))w.done(byPhone(w.phone));});

describe('the other orders of a number, in its order',{concurrency:2},()=>{
test('under the phone: how many others, how they ended, and first that one has not arrived',async t=>{
 for(const size of [PHONE,DESK]){
  const page=await console_(t,{size});await show(page,160);
  await line(page).waitFor();
  assert.equal(await said(line(page)),'6 طلبات أخرى بهذا الرقم طلب آخر لم يصل بعد سُلّم 4 · أُرجع 1');
  // Right under the phone, before the address and the products.
  const y=async place=>(await place.boundingBox()).y;
  assert.ok(await y(sheet(page).getByRole('link',{name:/^اتصال بالزبون/}))<await y(line(page))&&await y(line(page))<await y(sheet(page).locator('.order-address')));
  assert.equal(await line(page).getAttribute('aria-expanded'),'false');assert.equal(await body(page).isVisible(),false);
  assert.ok((await line(page).boundingBox()).height>=44);
  // The order on the screen is taken out by its own state: #151 was delivered, and #160 and #158 are the ones on their way.
  if(size===PHONE){await sheet(page).locator('[data-action=record-back]').click();await sheet(page).waitFor({state:'hidden'});}
  await show(page,151);await line(page).waitFor();
  await page.waitForFunction(()=>/طلبان آخران لم يصلا بعد/.test(document.querySelector('.number-orders-line')?.innerText));
  assert.equal(await said(line(page)),'6 طلبات أخرى بهذا الرقم طلبان آخران لم يصلا بعد سُلّم 3 · أُرجع 1');
 }
});

test('it opens in place, the order that has not arrived first; an order opens over it, and «رجوع» comes back to the same place',async t=>{
 for(const size of [PHONE,DESK]){
  const page=await console_(t,{size});await show(page,160);await line(page).click();await body(page).waitFor();await still(page);
  assert.equal(await line(page).getAttribute('aria-expanded'),'true');
  const rows=body(page).locator('.number-order');
  assert.deepEqual((await rows.allInnerTexts()).map(tidy),['#158 25 كانون الأول 2026 مسند سيروم فيتامين سي × 3 265 ل.س','#151 12 كانون الأول 2026 تم التسليم كريم الورد × 2 265 ل.س','#140 2 كانون الأول 2026 مرتجع سيروم فيتامين سي × 3 265 ل.س','#133 21 تشرين الثاني 2026 تم التسليم كريم الورد × 2 265 ل.س']);
  assert.match(await said(body(page)),/أول طلب بهذا الرقم في 3 شباط 2026/);
  assert.equal(await page.locator('dialog[open]:not(#sheet)').count(),0,'no other window');
  assert.equal(await sheet(page).evaluate(s=>s.scrollWidth-s.clientWidth),0);
  for(const h of await body(page).locator('button').evaluateAll(all=>all.map(b=>b.offsetHeight)))assert.ok(h>=44,h+' px');
  await pressedAt(page);await rows.nth(3).click();const top=await page.evaluate(()=>pressedAt);await title(page,133);await line(page).waitFor();
  assert.equal(await line(page).getAttribute('aria-expanded'),'false');
  await page.goBack();await title(page,160);await body(page).waitFor();
  assert.ok(Math.abs(await sheet(page).evaluate(s=>s.scrollTop)-top)<2,'where she was');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.value),uuid(133),'the focus is on the order she came back from');
  // A second press folds it again.
  await line(page).click();await body(page).waitFor({state:'hidden'});
 }
});

test('the first order of a number says so, and an order without a number that can be searched by says nothing',async t=>{
 const page=await console_(t,{size:PHONE,hers:[[160,'in_delivery',26]],change:()=>{server.order(159).customer_phone=null;server.order(158).customer_phone='هاتف المحل';}});
 await show(page,160);await page.getByText('أول طلب بهذا الرقم',{exact:true}).waitFor();
 assert.equal(await slot(page).locator('button,a').count(),0,'nothing to press');
 for(const n of [159,158]){
  await sheet(page).locator('[data-action=record-back]').click();await sheet(page).waitFor({state:'hidden'});await show(page,n);
  assert.deepEqual([await said(slot(page)),await slot(page).evaluate(s=>s.offsetHeight)],['',0]);
 }
 assert.deepEqual(await asked(page),[HER]);
});

test('waiting for the answer keeps its place, a late answer goes to its own order, and one that failed is asked again',async t=>{
 for(const size of [PHONE,{width:320,height:640},DESK]){
  const page=await console_(t,{size});await hold(page);await show(page,160);await still(page);
  assert.equal(await said(slot(page)),'جارٍ قراءة طلبات الرقم…');
  const places=()=>page.locator('#sheet').evaluate(s=>['.number-orders','.order-address','.order-goods','.order-due'].map(q=>{const r=s.querySelector(q).getBoundingClientRect();return Math.round(r.y);})),before=await places();
  await release(page);await line(page).waitFor();assert.deepEqual(await places(),before,size.width+': nothing moved when it came');
  // It fails: said quietly, and the order works on.
  await page.evaluate(()=>{window.answerNumber=()=>Promise.reject(Error('boom'));});
  if(size!==DESK){await sheet(page).locator('[data-action=record-back]').click();await sheet(page).waitFor({state:'hidden'});}
  await page.evaluate(()=>{server.order(159).customer_phone='0955000111';server.order(158).customer_phone='0955000111';signal('orders','order',server.order(159).id);});
  await page.waitForFunction(()=>calls.filter(c=>c[0]==='admin_order_directory').length>1);
  await show(page,159);const again=slot(page).getByRole('button',{name:'إعادة المحاولة'});await again.waitFor();
  assert.equal(await said(slot(page)),'تعذّرت قراءة طلبات الرقم. إعادة المحاولة');
  await sheet(page).locator('.order-manage .button').locator('visible=true').first().waitFor();
  await hold(page);await again.focus();const failed=await places();await page.keyboard.press('Enter');
  await page.waitForFunction(()=>waiting.length);assert.equal(await said(slot(page)),'جارٍ قراءة طلبات الرقم…');assert.deepEqual(await places(),failed);
  await release(page);await line(page).waitFor();assert.deepEqual(await places(),failed);
  assert.equal(await page.evaluate(()=>!!document.activeElement.closest('[data-number-orders]')),true,'the keyboard stays there');
 }
 // Two orders of two numbers: what comes late for the first is not said under the second.
 const page=await console_(t,{change:()=>{server.order(159).customer_phone='0955000111';}});await hold(page);
 await show(page,160,{whole:false});await show(page,159);
 await page.waitForFunction(()=>waiting.length===2);
 await page.evaluate(()=>{const [first]=waiting;first.done(byPhone(first.phone));});await page.waitForTimeout(100);
 assert.equal(await said(slot(page)),'جارٍ قراءة طلبات الرقم…');
 await release(page);await page.getByText('أول طلب بهذا الرقم',{exact:true}).waitFor();
});

test('an account that only reads the orders gets the way to the list instead, and so does one the server refuses',async t=>{
 const reader=await console_(t,{size:PHONE,access:{role:'staff',perms:['console:home:read','console:orders:read']}});await show(reader,160);
 assert.equal(await said(slot(reader)),'كل طلبات الرقم');assert.deepEqual(await asked(reader),[],'and the server is not asked');
 await slot(reader).getByRole('button',{name:'كل طلبات الرقم'}).click();
 await reader.waitForFunction(()=>!document.querySelector('#sheet').open&&document.querySelectorAll('[data-row-order]').length===7);
 await reader.goBack();await title(reader,160);
 const refused=await console_(t,{size:PHONE});await refused.evaluate(()=>{window.answerNumber=()=>Promise.reject(Object.assign(Error('غير مسموح'),{code:'PT403'}));});
 await show(refused,160);await slot(refused).getByRole('button',{name:'كل طلبات الرقم'}).waitFor();assert.equal(await said(slot(refused)),'كل طلبات الرقم');
});

test('a server without the lookup: the order as it was, asked once, and the note about a returning customer is still there',async t=>{
 const page=await console_(t,{change:()=>{for(const n of [160,159])server.order(n).trusted_customer=true;window.answerNumber=()=>Promise.reject(Object.assign(Error('Could not find the function'),{code:'PGRST202'}));}});
 await show(page,160);await page.waitForFunction(()=>!document.querySelector('#sheet [data-number-orders]').textContent.trim());
 await page.getByTestId('order-trusted').waitFor();assert.equal(await slot(page).evaluate(s=>s.offsetHeight),0);
 await show(page,159);assert.equal((await asked(page)).length,1);await page.getByTestId('order-trusted').waitFor();
 // With the lookup the line says it, and the note is not there a second time.
 const now=await console_(t,{change:()=>{server.order(160).trusted_customer=true;}});await show(now,160);await line(now).waitFor();assert.equal(await now.getByTestId('order-trusted').isVisible(),false);
});

test('more than the last five: the newest are shown, and one on its way that is not among them has its own way',async t=>{
 const many=[[160,'delivered',26],[159,'delivered',25],[158,'delivered',24],[157,'cancelled',23],[156,'delivered',22],[155,'delivered',21],[154,'new',20],...Array.from({length:8},(_,i)=>[150-i,'delivered',10-i])];
 const page=await console_(t,{size:PHONE,hers:many});await page.evaluate(()=>Object.assign(server.order(154),{captain_id:null,captain:null}));
 await show(page,160);await line(page).click();await body(page).waitFor();
 assert.match(await said(line(page)),/^14 طلبًا آخر بهذا الرقم طلب آخر لم يصل بعد سُلّم 12 · أُلغي 1$/);
 assert.equal(await body(page).locator('.number-order').count(),4);
 assert.match(await said(body(page)),/^طلب آخر لم يصل بعد عرضه #159/);
 // The answer names no captain: a new order is «جديد» there, never «بلا كابتن».
 const fresh=await console_(t,{hers:[[160,'delivered',26],[154,'new',20]],change:()=>Object.assign(server.order(154),{captain_id:null,captain:null})});
 await show(fresh,160);assert.equal(await said(line(fresh)),'طلب آخر بهذا الرقم لم يصل بعد');await line(fresh).click();assert.match(await said(body(fresh).locator('.number-order')),/#154 .* جديد /);
});

test('«كل طلبات الرقم» leaves her own filters as they were, and «رجوع» gives back the same order in the same list',async t=>{
 for(const size of [PHONE,DESK]){
  const page=await console_(t,{size,hers:[...HERS,[150,'assigned',20]]}),status=page.locator('[data-action="order-status"][data-value="assigned"]');
  // Her own list: one status, further down.
  await page.locator('[data-popover="status"]>summary').click();await status.click();await page.waitForFunction(()=>/مسند/.test(document.querySelector('.filter-chips')?.innerText));
  await page.keyboard.press('Escape');const before=await kept(page);
  await page.evaluate(id=>document.querySelector(`[data-row-order="${id}"]`).scrollIntoView({block:'center',behavior:'instant'}),uuid(150));const place=await page.evaluate(()=>scrollY);
  await show(page,150);await line(page).click();await body(page).waitFor();
  // Closing the order steps back through the history, a little later on a slow device: the place that her own list had there is
  // not the place of the number's.
  await page.evaluate(()=>{const go=history.go.bind(history);history.go=n=>setTimeout(()=>go(n));});
  // On a wide screen the dock's close event can land after the new rows. Release it only once they are there.
  if(size===DESK)await page.evaluate(()=>{
   const dock=document.querySelector('#sheet');
   dock.addEventListener('close',e=>{e.stopImmediatePropagation();window.finishClose=()=>dock.dispatchEvent(new Event('close'));},{capture:true,once:true});
  });
  await pressedAt(page);await body(page).getByRole('button',{name:'كل طلبات الرقم'}).click();const top=await page.evaluate(()=>pressedAt);assert.ok(top>0);
  await page.waitForFunction(n=>!document.querySelector('#sheet').open&&document.querySelectorAll('[data-row-order]').length===n&&!document.querySelector('#page .is-loading'),8);
  if(size===DESK){await page.waitForFunction(()=>!!window.finishClose);await page.evaluate(()=>window.finishClose());}
  await page.waitForFunction(()=>history.state?.list);await page.waitForTimeout(100);
  assert.match(tidy(await page.locator('.filter-chips').innerText()),/^بحث: 0944123456/);assert.equal(await page.evaluate(()=>scrollY),0,'from its top');
  assert.deepEqual(await kept(page),before,'the filters kept on the device');
  // Another filter on it is not hers either.
  await page.locator('[data-popover="status"]>summary').click();await page.locator('[data-action="order-status"][data-value="delivered"]').click();
  await page.waitForFunction(()=>document.querySelectorAll('[data-row-order]').length===4);assert.deepEqual(await kept(page),before);
  await page.goBack();await title(page,150);await body(page).waitFor();
  await page.waitForFunction(()=>/الحالة: مسند/.test(document.querySelector('.filter-chips')?.innerText.replace(/\s+/g,' ')));
  await page.locator('#sheet .order-shares').waitFor();
  await page.waitForFunction(top=>Math.abs(document.querySelector('#sheet').scrollTop-top)<3,top);
  assert.deepEqual(await kept(page),before);
  await sheet(page).locator(size===PHONE?'[data-action=record-back]':'.sheet-head [data-action=close]').click();await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  await page.waitForFunction(place=>Math.abs(scrollY-place)<3,place);assert.ok(place>0);
  assert.equal(await page.evaluate(()=>[...document.querySelectorAll('[data-row-order]')].length>8),true,'her list, not the number\'s');
  // Read anew, the page has her own filters. The step back of the closed order, late here, is over first.
  await page.waitForFunction(()=>location.hash==='#orders');await page.reload();await page.waitForFunction(()=>/الحالة: مسند/.test(document.querySelector('.filter-chips')?.innerText.replace(/\s+/g,' ')));
 }
});

test('from another section the list of the number is a step of its own: back is that section with the order open, and «الطلبات» is her own list',async t=>{
 const page=await console_(t,{size:DESK,route:'home'});
 await page.locator('[data-home-order]').first().waitFor();
 await page.locator(`[data-home-order="${uuid(160)}"] [data-action=order]`).first().click();await title(page,160);
 await line(page).click();await body(page).getByRole('button',{name:'كل طلبات الرقم'}).click();
 await page.waitForFunction(()=>location.hash==='#orders'&&!document.querySelector('#sheet').open&&document.querySelectorAll('[data-row-order]').length===7);
 await page.goBack();await title(page,160);await address(page,160);assert.equal(await page.locator('#main').getAttribute('data-route'),'home');await body(page).waitFor();
 await body(page).getByRole('button',{name:'كل طلبات الرقم'}).click();await page.waitForFunction(()=>location.hash==='#orders'&&!document.querySelector('#sheet').open&&document.querySelectorAll('[data-row-order]').length===7);
 await page.locator('.nav-item[href$="#home"]').click();await page.waitForFunction(()=>location.hash==='#home');
 await page.locator('.nav-item[href$="#orders"]').click();await page.waitForFunction(()=>document.querySelectorAll('[data-row-order]').length>7);
 assert.equal(await page.locator('.filter-chips').count(),0,'her own list has no number in it');
 await page.goBack();await page.goBack();await page.waitForFunction(()=>location.hash==='#orders'&&document.querySelectorAll('[data-row-order]').length===7);
 // «الطلبات» from the number's list is her own as well.
 await page.locator('.nav-item[href$="#orders"]').click();await page.waitForFunction(()=>document.querySelectorAll('[data-row-order]').length>7&&!document.querySelector('.filter-chips'));
});

test('«طلب جديد بالرقم» opens the form with the phone and what is known of it, and never writes over an order that waits',async t=>{
 const page=await console_(t);const form=page.locator('#order-create'),value=name=>form.locator(`[name=${name}]`).inputValue();
 await show(page,160);await line(page).click();await body(page).getByRole('button',{name:'طلب جديد بالرقم'}).click();await form.waitFor();
 assert.equal(await value('phone'),HER);await page.waitForFunction(()=>document.querySelector('#order-create [name=name]').value==='سمر الحلبي');
 assert.match(await said(form.locator('#order-known')),/^7 طلبات أخرى بهذا الرقم، آخرها أمس/,'the same words as in the order');
 // It is kept on the device: from the order of another number she is asked before it goes.
 await form.locator('[name=address]').fill('المزة، بناء 12');
 await page.locator('#sheet .sheet-head [data-action=close]').click();await page.locator('#confirm').getByRole('button',{name:'مغادرة'}).click();await title(page,160);
 await sheet(page).locator('.sheet-head [data-action=close]').click();await sheet(page).waitFor({state:'hidden'});
 await page.getByRole('button',{name:'طلب جديد'}).locator('visible=true').first().click();await form.waitFor();await form.locator('[name=phone]').fill('0933000222');await form.locator('[name=name]').fill('هدى');
 await page.reload();await page.locator('[data-row-order]').first().waitFor();await page.evaluate(([hers,HER])=>{for(const [n,status] of hers)Object.assign(server.order(n),{status,customer_phone:HER});signal('orders','order',server.order(160).id);},[HERS,HER]);
 await page.locator('.nav-item[href$="#home"]').click();await page.locator('.nav-item[href$="#orders"]').click();await page.locator('[data-row-order]').first().waitFor();
 await show(page,160);await line(page).click();const fresh=body(page).getByRole('button',{name:'طلب جديد بالرقم'});await fresh.click();
 const question=page.locator('#confirm');await question.getByText('طلب لم يُرسل').first().waitFor();
 await question.getByRole('button',{name:'رجوع'}).click();await title(page,160);
 await fresh.click();await question.getByRole('button',{name:'حذف المسودة وبدء طلب جديد'}).click();await form.waitFor();assert.equal(await value('phone'),HER);
});

test('an account that has some of the sections writes the new order in «الطلبات», where its provinces and products are',async t=>{
 // It opens the order from a question of the captain; what the server gives it there has no provinces.
 const page=await console_(t,{route:'decisions',access:{role:'staff',perms:['console:orders:write','console:decisions:write']},setup:()=>{
  window.replies.console_section_data=({p_section})=>p_section==='orders'?{provinces:[{id:'p1',name:'دمشق',active:true}],areas:[],products:[{id:'x1',name:'زيت',price:50,active:true}]}:{};
  window.replies.admin_decisions=()=>({rows:[{id:'d1',order_id:server.order(160).id,order_no:160,reason:'address',note:'العنوان غير واضح',status:'open',answer:null,captain:'سامي',customer:'سمر الحلبي',total:265,order_status:'in_delivery',created_at:'2026-12-27T08:00:00Z'}],counts:{open:1,answered:0,closed:0}});
 }});
 await page.locator('#page [data-action="ops-decision"]').first().click();await sheet(page).getByRole('button',{name:'عرض الطلب'}).click();await title(page,160);
 await line(page).click();await body(page).getByRole('button',{name:'طلب جديد بالرقم'}).click();await page.locator('#order-create').waitFor();
 assert.equal(await page.locator('#order-create [name=phone]').inputValue(),HER);assert.match(await page.locator('#order-create [name=province]').innerText(),/دمشق/);
 assert.equal(new URL(page.url()).hash,'#orders');
});

test('the order changes while it is open: its own part of the numbers follows, and what was opened stays open',async t=>{
 const page=await console_(t,{hers:[[160,'in_delivery',26],[158,'assigned',25],[151,'delivered',12]]});
 // One that was made after the page was read: the console knows it from this answer alone.
 await page.evaluate(HER=>server.add(170,{status:'delivered',customer_phone:HER,created_at:'2026-12-02T08:00:00Z'}),HER);await show(page,160);await line(page).click();await body(page).waitFor();
 await page.evaluate(()=>{const o=server.order(160);o.status='delivered';o.delivered_at=new Date().toISOString();signal('orders','order',o.id);});
 await page.waitForFunction(()=>/تم التسليم/.test(document.querySelector('#sheet .detail-status').innerText));
 await page.waitForFunction(()=>calls.filter(c=>c[0]==='admin_customer_by_phone').length===2);
 assert.equal(await said(line(page)),'3 طلبات أخرى بهذا الرقم طلب آخر لم يصل بعد سُلّم 2');assert.equal(await body(page).isVisible(),true);
 // Someone else was faster: an order that cannot be opened any more is said, and the record stays.
 await page.evaluate(()=>{window.replies.admin_order_details=()=>Promise.reject(Error('boom'));});
 await body(page).locator('.number-order',{hasText:'#170'}).click();
 await page.getByText('تعذّر فتح الطلب #170',{exact:false}).first().waitFor();await title(page,160);
});

test('the list of a number says where it came from, and its way back is on the screen',async t=>{
 for(const size of [PHONE,{width:320,height:640},DESK]){
  const page=await console_(t,{size});assert.equal(await page.locator('[data-action="number-orders-back"]').count(),0,'her own list has none');
  await show(page,160);await line(page).click();await toList(page);
  const box=await back(page).boundingBox();assert.ok(box&&box.y<size.height/2&&box.height>=44,size.width+': '+JSON.stringify(box));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  await back(page).click();await title(page,160);await body(page).waitFor();
  // With another order open beside the list as well.
  if(size!==DESK)continue;
  await toList(page);await show(page,133);await back(page).click();await title(page,160);await body(page).waitFor();assert.equal(await chips(page),'');
  await sheet(page).locator('.sheet-head [data-action=close]').click();await page.waitForFunction(()=>!document.querySelector('#sheet').open);assert.equal(await back(page).count(),0);
 }
});

test('without its number the list is over: her own list comes back with its filters, and what she chooses there is kept',async t=>{
 const ends={'the chip':page=>page.locator('.filter-chip',{hasText:'بحث'}).getByRole('button').click(),'«مسح الفلاتر»':page=>page.locator('.filter-chips').getByRole('button',{name:'مسح الفلاتر'}).click(),
  'the search field':async page=>{const field=page.locator('.page-search input');await field.fill('');}};
 for(const [way,end] of Object.entries(ends))for(const size of way==='the chip'?[PHONE,DESK]:[DESK]){
  const page=await console_(t,{size});await own(page);await show(page,158);await line(page).click();await toList(page);assert.match(await chips(page),/^بحث: 0944123456/);
  await end(page);await chip(page,'الحالة: مسند');assert.doesNotMatch(await chips(page),/0944/,way);assert.equal(await page.locator('[data-action="number-orders-back"]').count(),0,way);
  if(way==='the search field')assert.equal(await page.evaluate(()=>document.activeElement.dataset.orderFilter),'search','the caret stays in the field');
  await page.locator('[data-popover="status"]>summary').click();await page.locator('[data-action="order-status"][data-value="delivered"]').click();await chip(page,'تم التسليم');
  await page.reload();await chip(page,'مسند، تم التسليم');
 }
 // Another search is typed in her own list, and a ready view opens there. The view is kept; what is searched for never reaches the device.
 const page=await console_(t);await show(page,160);await line(page).click();await toList(page);
 const field=page.locator('.page-search input');await field.focus();await page.keyboard.press('End');await page.keyboard.type('7');await chip(page,'بحث: 09441234567');
 assert.deepEqual(await page.evaluate(()=>[document.activeElement.value,document.activeElement.selectionStart]),['09441234567',11]);
 assert.doesNotMatch(JSON.stringify(await page.evaluate(()=>({...localStorage}))),/0944/);assert.equal(await page.locator('[data-action="number-orders-back"]').count(),0);
 await page.goBack();await chip(page,'بحث: 0944123456');await back(page).waitFor();
 // In the middle of the number as well.
 await field.focus();await page.keyboard.press('Home');await page.keyboard.type('5');await chip(page,'بحث: 50944123456');assert.equal(await page.evaluate(()=>document.activeElement.selectionStart),1);
 await page.goBack();await chip(page,'بحث: 0944123456');await back(page).waitFor();
 await page.locator('[data-popover="views"]>summary').click();await page.locator('[data-action="order-view"][data-value="trusted"]').click();await page.waitForFunction(()=>!/0944/.test(document.querySelector('.filter-chips').innerText));
 assert.match(JSON.stringify(await kept(page)),/trusted\\+":true/);
});

test('an order opened over another comes back over it from the list of the number',async t=>{
 for(const size of [PHONE,DESK]){
  const page=await console_(t,{size});await show(page,160);await line(page).click();await still(page);await body(page).waitFor();
  const first=await sheet(page).evaluate(s=>s.scrollTop=120);await body(page).locator('.number-order',{hasText:'#133'}).click();await title(page,133);await line(page).click();
  await toList(page);await page.goBack();await title(page,133);await body(page).waitFor();
  await page.goBack();await title(page,160);await body(page).waitFor();assert.equal(await body(page).locator('.number-order').first().innerText().then(x=>/#158/.test(x)),true);
  assert.ok(await sheet(page).evaluate(s=>s.scrollTop)>0,'where she was: '+first);await page.locator('#sheet .order-shares').waitFor();
  await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').open);assert.ok(await page.locator('[data-row-order]').count()>7,'and then her own list');
 }
 // The follow-up an order was opened from is under it as well.
 const page=await console_(t,{route:'followups',change:()=>{Object.assign(server.followups[0],{order_id:server.order(160).id,order_no:160,customer:'سمر الحلبي'});}});
 await page.locator('#page [data-action="ops-followup"]').first().click();const name=await page.locator('#sheet-title').innerText();await sheet(page).locator('[data-action="order"]').first().click();await title(page,160);await line(page).click();
 await toList(page);await page.goBack();await title(page,160);await body(page).waitFor();await page.goBack();await page.waitForFunction(name=>document.querySelector('#sheet').open&&document.querySelector('#sheet-title').innerText===name,name);
});

/** The numbers of the rows on screen, once the list is read. */
const rows=async page=>{await page.waitForFunction(()=>!document.querySelector('#page .is-loading'));return (await page.locator('#page [data-row-order] .order-number').allInnerTexts()).map(tidy);};
const hash=page=>page.evaluate(()=>location.hash),box=(page,n)=>page.locator(`#page [data-pick="${uuid(n)}"]`);
const gone=page=>page.waitForFunction(()=>!document.querySelector('#sheet').open),address=(page,n)=>page.waitForFunction(at=>location.hash===at,'#orders/'+uuid(n));

test('her own list keeps its rows when it cannot be read again on the way back from the number\'s',async t=>{
 const page=await console_(t);await own(page);const mine=await rows(page);
 await show(page,158);await line(page).click();await toList(page);
 await page.evaluate(()=>{window.replies.admin_order_directory=()=>{window.refusedList=true;return Promise.reject(Error('boom'));};});
 await back(page,158).click();await title(page,158);await page.waitForFunction(()=>window.refusedList&&!document.querySelector('#page .is-loading'));
 assert.deepEqual(await rows(page),mine);
});

test('the number\'s list has its own order from the headings, and hers and its filters stay as they were',async t=>{
 const page=await console_(t,{change:()=>{server.order(133).total=9000;server.order(150).total=700;}});await page.locator('#page [data-sort-by="orders:total"]').waitFor();
 await own(page);await page.locator('#page [data-sort-by="orders:customer"]').click();await page.waitForFunction(()=>/customer_asc/.test(JSON.stringify({...localStorage})));
 const before=await kept(page),mine=page.locator('#page th[aria-sort]');
 await show(page,158);await line(page).click();await toList(page);assert.equal(await mine.locator('[data-sort-by="orders:number"]').count(),1,'it starts from the newest');
 await page.locator('#page [data-sort-by="orders:total"]').click();await page.waitForFunction(()=>document.querySelector('#page .order-number').textContent==='#133');
 assert.equal((await rows(page)).length,7);assert.match(await chips(page),/^بحث: 0944123456/);assert.deepEqual(await kept(page),before,'nothing of it is kept on the device');
 // «All» of the same number is this list, in whatever order it stands.
 const steps=await page.evaluate(()=>history.length);await show(page,133);await line(page).click();await toList(page);assert.equal((await rows(page))[0],'#133');await page.waitForFunction(n=>!history.state.ncSheet&&history.length<=n+1,steps);
 // A ready view leaves the number, and takes nothing of its order along.
 await page.locator('[data-popover="views"]>summary').click();await page.locator('[data-action="order-view"][data-value="trusted"]').click();await page.waitForFunction(()=>!/0944/.test(document.querySelector('.filter-chips').innerText));
 assert.equal(await mine.locator('[data-sort-by="orders:customer"]').count(),1);assert.match(JSON.stringify(await kept(page)),/customer_asc/);
 await page.goBack();await chip(page,'بحث: 0944123456');assert.equal((await rows(page))[0],'#133','the number\'s list as it was left');
 await page.goBack();await title(page,158);assert.equal(await mine.locator('[data-sort-by="orders:customer"]').count(),1);
});

test('what is ticked goes with the list it was ticked in: nothing off the screen is assigned or postponed',async t=>{
 const page=await console_(t);await box(page,159).waitFor();await box(page,159).check();await box(page,160).check();const bar=page.locator('.nc-pickbar[data-state=shown]');await bar.waitFor();
 await show(page,160);await line(page).click();await toList(page);assert.equal(await bar.count(),0);assert.equal(await page.locator('#page [data-picked]').count(),0);
 // It can be ticked as any list, and back in hers there is nothing of it.
 await box(page,158).check();await box(page,133).check();await bar.waitFor();assert.match(tidy(await bar.innerText()),/^طلبان محددان/);assert.doesNotMatch(tidy(await bar.innerText()),/خارج/);
 // Back closes the window of a step alone: the number's list is still there, with what is ticked in it.
 await bar.getByRole('button',{name:'تأجيل'}).click();await page.locator('.nc-postpone[open]').waitFor();await page.goBack();await page.locator('.nc-postpone[open]').waitFor({state:'detached'});await page.waitForTimeout(100);
 assert.match(await chips(page),/^بحث: 0944123456/);assert.equal(await page.locator('#page [data-picked]').count(),2);assert.ok(await page.evaluate(()=>history.state.list),'the step names the list');
 await page.locator('.filter-chip',{hasText:'بحث'}).getByRole('button').click();await page.waitForFunction(()=>document.querySelectorAll('#page [data-row-order]').length>7);await rows(page);
 assert.deepEqual([await bar.count(),await page.locator('#page [data-picked]').count(),await page.locator('.nc-message:visible').count()],[0,0,0]);
 await page.goBack();await chip(page,'بحث: 0944123456');assert.equal(await page.locator('#page [data-picked]').count(),0);
});

test('an order over the number\'s list has its address: back, forward and a link keep the list, and a reload opens the order over her own',async t=>{
 for(const size of [PHONE,DESK]){
  const page=await console_(t,{size});await own(page);const before=await kept(page);await show(page,158);await address(page,158);await line(page).click();await toList(page);assert.equal(await hash(page),'#orders');
  const ofNumber=async()=>{await gone(page);await chip(page,'بحث: 0944123456');await back(page,158).waitFor();assert.equal(await page.locator('[data-row-order]').count(),7);assert.equal(await hash(page),'#orders');};
  await show(page,133);await address(page,133);await page.goBack();await ofNumber();
  await page.goForward();await title(page,133);await address(page,133);assert.match(await chips(page),/0944123456/,'forward: the order over the same list');await page.goBack();await ofNumber();
  // A link to another order opens over the list that is there, and leads back to it.
  await page.evaluate(id=>{location.hash='#orders/'+id;},uuid(151));await title(page,151);await address(page,151);assert.match(await chips(page),/0944123456/);
  await page.goBack();await ofNumber();
  // The step the link made, and then the order the list was opened from, in her own list.
  await page.goBack();await ofNumber();await page.goBack();await title(page,158);await address(page,158);await chip(page,'الحالة: مسند');assert.deepEqual(await kept(page),before);
  await body(page).waitFor();await toList(page);await show(page,140);await address(page,140);
  // Read anew: the number was never written, so her own list stands under the order.
  await page.reload();await title(page,140);await address(page,140);await chip(page,'الحالة: مسند');assert.doesNotMatch(await chips(page),/0944/);assert.equal(await page.locator('[data-action="number-orders-back"]').count(),0);
  await page.goBack();await gone(page);assert.equal(await hash(page),'#orders');await chip(page,'الحالة: مسند');assert.deepEqual(await kept(page),before);
 }
});

test('«عرضه» beside the alert opens what has not arrived, and «كل طلبات الرقم» is all of them whatever was filtered before',async t=>{
 const many=[[160,'delivered',26],[159,'delivered',25],[158,'delivered',24],[157,'cancelled',23],[156,'delivered',22],[155,'delivered',21],[154,'no_answer',20],[150,'delivered',10]];
 const page=await console_(t,{size:PHONE,hers:many});await show(page,160);await line(page).click();
 assert.match(await said(body(page)),/^طلب آخر لم يصل بعد عرضه #159/);await toList(page,1,'عرضه');
 await page.locator('[data-row-order]').getByText('#154').first().waitFor();assert.match(await page.locator('[data-row-order]').innerText(),/#154/);assert.match(await chips(page),/متابعة/);await back(page).click();await title(page,160);
 const two=await console_(t,{size:PHONE,hers:[...many,[149,'assigned',9]]});await show(two,160);await line(two).click();assert.match(await said(body(two)),/^طلبان آخران لم يصلا بعد عرضهما #159/);
 // In the number's own list, filtered on: «all» is all, and back is the order in the list as it was.
 const list=await console_(t);await show(list,160);await line(list).click();await toList(list);
 await list.locator('[data-popover="status"]>summary').click();await list.locator('[data-action="order-status"][data-value="delivered"]').click();await list.waitForFunction(()=>document.querySelectorAll('[data-row-order]').length===4);await list.keyboard.press('Escape');
 await show(list,151);await line(list).click();await toList(list,7);assert.doesNotMatch(await chips(list),/التسليم/);
 await list.goBack();await title(list,151);assert.match(await chips(list),/تم التسليم/);
 // Nothing filtered: the list is there already.
 await list.goBack();await list.waitForFunction(()=>!document.querySelector('#sheet').open);
});

test('«طلب جديد بالرقم» that is left as it came is not a change, and leads back to the order',async t=>{
 for(const size of [PHONE,DESK]){
  const page=await console_(t,{size}),form=page.locator('#order-create');await show(page,160);await line(page).click();await body(page).waitFor();
  await pressedAt(page);await body(page).getByRole('button',{name:'طلب جديد بالرقم'}).click();const top=await page.evaluate(()=>pressedAt);await form.waitFor();
  await page.waitForFunction(()=>document.querySelector('#order-create [name=name]').value==='سمر الحلبي');await page.waitForTimeout(100);
  assert.doesNotMatch(JSON.stringify(await kept(page)),/سمر/,'nothing of it is kept on the device');
  await (size===PHONE?page.goBack():sheet(page).locator('.sheet-head [data-action=close]').click());
  await title(page,160);await body(page).waitFor();assert.equal(await page.locator('#confirm').isVisible(),false,'and nothing is asked');
  await page.waitForFunction(top=>Math.abs(document.querySelector('#sheet').scrollTop-top)<3,top);
  // What she writes is hers: it is kept, and she is asked. Left all the same, the order is there again.
  await body(page).getByRole('button',{name:'طلب جديد بالرقم'}).click();await form.waitFor();await page.waitForFunction(()=>document.querySelector('#order-create [name=name]').value==='سمر الحلبي');
  await form.locator('[name=address]').fill('المزة، بناء 12');assert.match(JSON.stringify(await kept(page)),/بناء 12/);
  await sheet(page).locator('.sheet-head [data-action=close]').click();await page.locator('#confirm').getByRole('button',{name:'مغادرة'}).click();await title(page,160);
 }
});

test('the question before an order that waits on the device is deleted says what it is, in red',async t=>{
 for(const sent of [false,true]){
  const page=await console_(t,{size:PHONE});
  await page.getByRole('button',{name:'طلب جديد'}).locator('visible=true').first().click();const form=page.locator('#order-create');await form.waitFor();await form.locator('[name=phone]').fill('0933000222');await form.locator('[name=name]').fill('هدى');
  // Written as the page comes back: the form that is left writes its own words last.
  await page.addInitScript(sent=>{for(const [k,v] of Object.entries(localStorage))if(/هدى/.test(v)){const x=JSON.parse(v);x.draft.sent=sent;localStorage.setItem(k,JSON.stringify(x));}},sent);
  await page.reload();await page.locator('[data-row-order]').first().waitFor();await page.evaluate(([hers,HER])=>{for(const [n,status] of hers)Object.assign(server.order(n),{status,customer_phone:HER});},[HERS,HER]);
  await page.locator('.tab-item[href$="#home"]').click();await page.locator('.tab-item[href$="#orders"]').click();await page.waitForFunction(()=>calls.filter(c=>c[0]==='admin_order_directory').length>1&&!document.querySelector('#page .is-loading'));
  await show(page,160);await line(page).click();await body(page).getByRole('button',{name:'طلب جديد بالرقم'}).click();
  const question=page.locator('#confirm');await question.waitFor();const words=await said(question);
  if(sent){assert.match(words,/لم يصل رد الخادم/);assert.match(words,/قد يكون موجودًا في القائمة/);assert.doesNotMatch(words,/لم يُرسل/);}else assert.match(words,/طلب لم يُرسل باسم «هدى»/);
  const yes=question.getByRole('button',{name:'حذف المسودة وبدء طلب جديد'});assert.match(await yes.getAttribute('class'),/danger/);
  await yes.click();await form.waitFor();assert.equal(await form.locator('[name=phone]').inputValue(),HER);
 }
});

test('on a phone a section that is entered from an open order starts from its top, never where the list under the order stood',async t=>{
 const page=await console_(t,{size:PHONE});await page.addStyleTag({content:'#page{min-height:3000px}'});
 await page.evaluate(id=>document.querySelector(`[data-row-order="${id}"]`).scrollIntoView({block:'center',behavior:'instant'}),uuid(158));
 await show(page,158);assert.ok(await page.evaluate(()=>scrollY)>200);
 await page.evaluate(()=>{location.hash='#finance';});await page.waitForFunction(()=>!document.querySelector('#sheet').open&&document.querySelector('#main').dataset.route==='finance');
 await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>scrollY),0);
});

test('the note about a returning customer stays while the reading of the number fails',async t=>{
 const page=await console_(t,{size:PHONE,change:()=>{server.order(160).trusted_customer=true;window.answerNumber=()=>Promise.reject(Error('boom'));}});
 await show(page,160);await slot(page).getByRole('button',{name:'إعادة المحاولة'}).waitFor();await page.getByTestId('order-trusted').waitFor();
 // Asked again, nothing moves until the line can say it.
 await hold(page);await still(page);const y=()=>page.locator('#sheet .order-address').evaluate(n=>Math.round(n.getBoundingClientRect().y)),before=await y();await slot(page).getByRole('button',{name:'إعادة المحاولة'}).click();
 await page.waitForFunction(()=>waiting.length);assert.equal(await page.getByTestId('order-trusted').isVisible(),true);assert.equal(await y(),before);
 await release(page);await line(page).waitFor();assert.equal(await page.getByTestId('order-trusted').isVisible(),false);
});

test('an order that is still being read says so in its row, and another press takes its place',async t=>{
 for(const size of [PHONE,DESK]){
  const page=await console_(t,{size});await later(page,170);await show(page,160);await line(page).click();await body(page).waitFor();await holdOrder(page,170);
  const row=body(page).locator('.number-order',{hasText:'#170'}),height=async()=>Math.round((await row.boundingBox()).height*100),high=await height();await row.click();
  assert.match(await said(row),/جارٍ فتح الطلب…/);assert.equal(await row.getAttribute('aria-busy'),'true');assert.equal(await height(),high);assert.equal(await row.evaluate(b=>getComputedStyle(b).opacity),'1');
  await page.locator('.live-said',{hasText:'جارٍ فتح الطلب #170'}).first().waitFor({state:'attached'});
  await body(page).locator('.number-order',{hasText:'#151'}).click();await title(page,151);
  await letGo(page);await page.waitForTimeout(150);await title(page,151);assert.equal(await sheet(page).locator('.toast:visible').count(),0);
  await page.goBack();await title(page,160);await body(page).waitFor();assert.equal(await body(page).locator('[aria-busy]').count(),0);
 }
});

test('an order that comes after she went on to another section stays closed',async t=>{
 const page=await console_(t);await later(page,170);await show(page,160);await line(page).click();await body(page).waitFor();await holdOrder(page,170);
 await body(page).locator('.number-order',{hasText:'#170'}).click();await page.waitForFunction(()=>held.length);
 await page.locator('.nav-item[href$="#finance"]').click();await page.waitForFunction(()=>location.hash==='#finance'&&!document.querySelector('#sheet').open);const steps=await page.evaluate(()=>history.length);
 await letGo(page);await page.waitForTimeout(250);assert.deepEqual(await page.evaluate(()=>[document.querySelector('#sheet').open,history.length]),[false,steps]);
 // Back from the number's list to an order that is not in the loaded one: it is there at once, as it was left.
 for(const size of [PHONE,DESK]){
  const page=await console_(t,{size});await later(page,170);await show(page,160);await line(page).click();await body(page).locator('.number-order',{hasText:'#170'}).click();await title(page,170);await page.locator('#sheet .order-shares').waitFor();
  await line(page).click();await toList(page,8);await show(page,151);if(size===PHONE){await sheet(page).locator('[data-action=record-back]').click();await sheet(page).waitFor({state:'hidden'});}
  else{await sheet(page).locator('.sheet-head [data-action=close]').click();await page.waitForFunction(()=>!document.querySelector('#sheet').open);}
  await holdOrder(page,170);await page.goBack();await title(page,170);await letGo(page);await page.locator('#sheet .order-shares').waitFor();
 }
});

test('Back in the same breath as the closing of an order is not lost',async t=>{
 const page=await console_(t);await show(page,160);await line(page).click();await toList(page);await show(page,151);
 // Before the page has heard that the order is closed, which is where a busy device takes the press.
 await page.evaluate(async()=>{document.querySelector('#sheet .sheet-head [data-action=close]').click();for(let i=0;i<99&&document.querySelector('#sheet').open;i++)await Promise.resolve();history.back();});
 await title(page,160);assert.match(await page.evaluate(()=>location.hash),/160$/);
});

test('another order of the number changes while this one is open: the line follows, quietly and in its place',async t=>{
 for(const size of [PHONE,DESK]){
  const page=await console_(t,{size});await show(page,160);await line(page).click();await body(page).waitFor();const n=()=>asked(page).then(a=>a.length),once=await n();
  const numbers=()=>body(page).locator('.number-order bdi').allInnerTexts(),order=await numbers();
  await page.evaluate(()=>{const o=server.order(158);o.status='delivered';o.delivered_at=new Date().toISOString();signal('orders','order',o.id);});
  await page.waitForFunction(()=>!/لم يصل/.test(document.querySelector('.number-orders-line').innerText));
  assert.equal(await said(line(page)),'6 طلبات أخرى بهذا الرقم سُلّم 5 · أُرجع 1');assert.deepEqual(await numbers(),order,'no row moves under her finger');
  await page.waitForTimeout(1200);const after=await n();assert.ok(after-once<=2,'asked '+(after-once)+' times for one change');
  // Another number's order is no reason to ask.
  await page.evaluate(()=>signal('orders','order',server.order(155).id));await page.waitForTimeout(700);assert.equal(await n(),after);
 }
 // The refresh asks, whatever the console heard; a failure then leaves what was read.
 const page=await console_(t);await show(page,160);await line(page).waitFor();await page.evaluate(()=>{server.order(151).status='cancelled';});
 await page.locator('.topbar [data-action="refresh"]').click();await page.waitForFunction(()=>/أُلغي 1/.test(document.querySelector('.number-orders-line').innerText));
 await page.evaluate(()=>{window.answerNumber=()=>Promise.reject(Error('boom'));});const was=(await asked(page)).length;await page.locator('.topbar [data-action="refresh"]').click();await page.waitForFunction(n=>calls.filter(c=>c[0]==='admin_customer_by_phone').length>n,was);
 assert.match(await said(line(page)),/أُلغي 1/);
});

test('quick steps from order to order ask only about the number she stops at',async t=>{
 const page=await console_(t,{change:()=>{for(let n=150;n<=160;n++)server.order(n).customer_phone='0955000'+n;}});
 await show(page,160);await page.waitForFunction(()=>calls.some(c=>c[0]==='admin_customer_by_phone'));await page.waitForTimeout(450);await page.evaluate(()=>{calls.length=0;});
 await page.evaluate(async()=>{for(let i=0;i<6;i++){document.querySelector('.nc-sequence button:last-child').click();await new Promise(done=>setTimeout(done,60));}});
 await title(page,154);await page.getByText('أول طلب بهذا الرقم',{exact:true}).waitFor();assert.ok((await asked(page)).length<=2,JSON.stringify(await asked(page)));assert.equal((await asked(page)).at(-1),'0955000154');
});

test('a note saved in the order leaves the page where it stood, with the line open',async t=>{
 // Safari does not hold the place by itself (overflow-anchor), so neither does this page.
 const page=await console_(t);await page.addStyleTag({content:'*{overflow-anchor:none!important}'});await show(page,160);await line(page).click();await body(page).waitFor();await still(page);
 const act=page.locator('#sheet [data-action="order-act"]').locator('visible=true').first();await act.scrollIntoViewIfNeeded();await sheet(page).evaluate(s=>{s.scrollTop=s.scrollHeight;});
 const marks=()=>sheet(page).evaluate(s=>[s.scrollTop,Math.round(s.querySelector('.order-shares').getBoundingClientRect().y)]);const before=await marks();assert.ok(before[0]>300,String(before));
 await page.evaluate(id=>{const b=document.createElement('button');b.hidden=true;b.dataset.action='order-reread';b.dataset.value=id;document.querySelector('#sheet .order-sheet').append(b);window.reading=calls.filter(c=>c[0]==='admin_order_details').length;},uuid(160));
 await page.locator('.topbar [data-action="refresh"]').click();await page.waitForFunction(()=>calls.filter(c=>c[0]==='admin_order_details').length>reading&&!document.querySelector('#sheet [data-action="order-reread"]'));await page.waitForTimeout(150);
 assert.equal(await body(page).isVisible(),true);assert.deepEqual(await marks(),before);
});

test('from 320 to 1920 with long names and large letters nothing sticks out, every text is readable, and reduced motion moves nothing',async t=>{
 const long=()=>Object.assign(server.order(158),{products:[{name:'كريم الورد الدمشقي المرطب للبشرة الحساسة والجافة بخلاصة الصبار وزيت الأرغان',qty:12},{name:'زيت',qty:1},{name:'ماسك',qty:1}],total:12500000});
 for(const width of [320,390,768,1440,1920]){
  const size={width,height:width<700?640:900},page=await console_(t,{size,change:long});if(width===320)await page.evaluate(()=>document.documentElement.dataset.type='large');
  // The line has its height from the start, whatever the width and the letters are.
  const high=()=>slot(page).evaluate(s=>s.offsetHeight);await hold(page);await show(page,160);const waiting=await high();await release(page);await line(page).waitFor();assert.equal(await high(),waiting,width+' px');
  await line(page).click();await body(page).waitFor();await still(page);
  assert.deepEqual(await sheet(page).evaluate(s=>{const box=s.querySelector('.number-orders').getBoundingClientRect();return [s.scrollWidth-s.clientWidth,[...s.querySelectorAll('.number-orders *')].filter(n=>{const r=n.getBoundingClientRect();return r.width&&(r.left<box.left-1||r.right>box.right+1);}).map(n=>n.className||n.nodeName)];}),[0,[]],width+' px');
  const cut=await body(page).locator('.number-order').first().evaluate(row=>[...row.querySelectorAll('bdi,small,.status-pill,b')].filter(n=>n.scrollWidth>n.clientWidth+1&&getComputedStyle(n).display!=='inline').map(n=>n.className||n.nodeName));
  assert.deepEqual(cut,[],width+' px: only the name of the product gives way');
  if(width===1440)assert.deepEqual(await weakText(page,'.number-orders'),[]);
 }
 const page=await console_(t,{size:PHONE,options:{reducedMotion:'reduce'}});await show(page,160);await line(page).click();
 assert.deepEqual(await slot(page).evaluate(s=>s.getAnimations({subtree:true}).length),0);
 // With motion it is a short one, and the keyboard's press has none.
 const moving=await console_(t);await show(moving,160);await still(moving);await line(moving).focus();await moving.keyboard.press('Enter');
 assert.equal(await body(moving).evaluate(b=>b.getAnimations().length),0);
});
});
