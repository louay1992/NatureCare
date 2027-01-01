// A customer calls: her order is found by what is typed or pasted, says when it goes out, and the people around it are one press
// away: node tests/console-customer-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,DESK,PHONE}=require('./console-live-harness.cjs');
const NOON={time:'2026-12-27T09:00:00Z'}; // a Sunday, noon in Damascus
const nav=(page,route)=>page.locator(`:is(.nav-item,.tab-item)[href$="#${route}"]`).locator('visible=true').first().click();
/** The appointments a server with 20261231031000_console_order_appointment.sql sends: null on every other order. */
const postponed=page=>page.evaluate(()=>{
 const p=(day,confirmed,more)=>({id:uuid(400),deliver_from:day+'T11:00:00Z',deliver_to:day+'T14:00:00Z',remind_at:day+'T10:00:00Z',confirmed,reason:'no_answer',outcome:null,postpone_count:1,version:1,...more});
 for(const o of server.orders)o.postponed=null;
 server.order(160).postponed=p('2026-12-28',true);
 server.order(159).postponed=p('2026-12-26',false);
 server.order(158).postponed=p('2026-12-30',false,{postpone_count:3});
 for(const n of [160,159,158,157])server.order(n).stale=true;
});
/** Three captains with their numbers. */
const people=()=>{window.replies={admin_user_directory:()=>({role:'captain',total:3,offset:0,counts:{captain:3},rows:[1,2,3].map(n=>({id:'00000000-0000-4000-8000-00000000000'+n,name:'كابتن '+n,phone:'094400000'+n,active:true,linked:true,warehouse:'مستودع المزة',areas:2,delivered:5,due:0}))})};};
// A live redraw can reuse a flag between resolving a handle and reading it.
// Resolve the locator and read the same node's text in one browser operation.
const said=async place=>(await place.textContent()).replace(/\s+/g,' ').trim();

describe('answering a customer',{concurrency:2},()=>{
test('a postponed order says when it goes out beside its status, on the desk and the phone, and follows the day',async t=>{
 for(const size of [DESK,PHONE]){
  const page=await open(t,'home',{size,clock:NOON});await page.locator('.nav-item,.tab-item').first().waitFor({state:'attached'});
  await postponed(page);await nav(page,'orders');
  const row=n=>page.locator(size===DESK?`[data-row-order="${'00000000-0000-4000-8000-'+String(n).padStart(12,'0')}"] .status-cell`:'#page .order-card').filter(size===DESK?{}:{hasText:'#'+n});
  await row(160).waitFor();
  assert.equal(await said(row(160).locator('.flag.postponed')),'مؤجل إلى الغد، من 2 إلى 5');
  assert.equal(await said(row(159).locator('.flag.postponed')),'فات موعد التأجيل: أمس من 2 إلى 5');
  assert.equal(await said(row(158).locator('.flag.postponed')),'مؤجل إلى الأربعاء، من 2 إلى 5 · مقترح');
  // Old, and still not late before the appointment that was agreed.
  assert.deepEqual(await Promise.all([160,159,157].map(n=>row(n).locator('.flag.stale').count())),[0,1,1]);
  // The status itself stays, and an order that is not postponed says nothing.
  assert.match(await said(row(160)),/مسند/);assert.equal(await row(157).locator('.postponed').count(),0);
  await page.locator(size===DESK?'[data-row-order] [data-action="order"]':'#page .order-card').nth(2).click();
  const note=page.getByTestId('order-postponed');await note.waitFor();
  for(const part of ['مؤجل إلى الأربعاء، من 2 إلى 5 · مقترح','30 كانون الأول','لم يؤكّده الزبون بعد','سبب التأجيل: لم يرد','أُجّل 3 مرات'])assert.ok((await said(note)).includes(part),part);
  assert.equal(await page.locator('#sheet').evaluate(s=>s.scrollWidth-s.clientWidth),0,'nothing sticks out');
  // The console stays open over midnight; then the appointment passes.
  await page.clock.fastForward('13:00:00');
  await page.waitForFunction(()=>/إلى اليوم/.test(document.querySelector('#page .flag.postponed').textContent));
  await page.clock.fastForward('17:00:00');
  await page.waitForFunction(()=>document.querySelector('#page .flag.postponed').hasAttribute('data-missed'));
  assert.equal(await said(row(160).locator('.flag.postponed')),'فات موعد التأجيل: اليوم من 2 إلى 5');
 }
});

test('in a narrow table an appointment takes two lines at most, broken between its day and its hours, and the day of an order stays in its column',async t=>{
 const late=()=>page.evaluate(()=>{const p=(from,to,confirmed)=>({id:uuid(400),deliver_from:from,deliver_to:to,remind_at:from,confirmed,reason:'no_answer',outcome:null,postpone_count:1,version:1});
  for(const o of server.orders)Object.assign(o,{postponed:null,created_at:'2026-11-27T07:29:00Z'});
  Object.assign(server.order(160),{postponed:p('2026-12-28T15:00:00Z','2026-12-28T18:00:00Z',false),order_no:5});server.order(159).postponed=p('2027-01-06T11:00:00Z','2027-01-06T14:00:00Z',false);server.order(158).postponed=p('2026-12-26T11:00:00Z','2026-12-26T14:00:00Z',true);
 });let page;
 for(const [width,record] of [[768,false],[1024,false],[1280,true],[1440,true]]){
  page=await open(t,'home',{size:{width,height:900},clock:NOON});await page.locator('.nav-item,.tab-item').first().waitFor({state:'attached'});await late();await nav(page,'orders');
  await page.locator('#page .flag.postponed').first().waitFor();
  if(record){await page.locator('[data-row-order] [data-action="order"]').first().click();await page.locator('#sheet .order-manage').waitFor();}
  const flags=await page.locator('#page .status-cell .flag.postponed').evaluateAll(all=>all.map(f=>[...new Set([...f.querySelectorAll('[data-postponed]>span')].map(s=>Math.round(s.getBoundingClientRect().top)))].length+' '+[...f.querySelectorAll('[data-postponed]>span')].every(s=>s.getBoundingClientRect().height<1.6*parseFloat(getComputedStyle(s).fontSize))));
  assert.deepEqual(flags,['2 true','2 true','2 true'],width+' px');
  const out=()=>page.locator('#page tr[data-row-order]').evaluateAll(all=>all.filter(r=>r.querySelector('.order-date>span').getBoundingClientRect().left<r.cells[0].getBoundingClientRect().left).length);
  assert.equal(await out(),0,width+' px');
  // Alone in the list, a short number leaves its column nothing else to be as wide as.
  if(record){await page.locator('[data-order-filter="search"]').fill('زبون 160');await page.waitForFunction(()=>document.querySelectorAll('#page tr[data-row-order]').length===1);assert.equal(await out(),0,width+' px, alone');}
 }
});

test('an older server says nothing of appointments, and the orders are as they were',async t=>{
 const page=await open(t,'orders');await page.locator('[data-row-order]').first().waitFor();
 assert.equal(await page.locator('.postponed').count(),0);
 await page.locator('[data-row-order] [data-action="order"]').first().click();await page.locator('#sheet .order-manage').waitFor();
 assert.equal(await page.locator('#sheet .postponed').count(),0);
});

test('a number in the list opens a call, WhatsApp and a copy, and not the order',async t=>{
 const page=await open(t,'orders',{options:{permissions:['clipboard-read','clipboard-write']}});
 const number=page.locator('[data-row-order]').first().getByRole('button',{name:'0944000001، التواصل مع الكابتن سامي'}),menu=page.getByRole('dialog',{name:'الكابتن سامي'});
 await number.click();await menu.waitFor();
 assert.equal(await page.locator('#sheet').evaluate(s=>s.open),false,'the order stays closed');
 assert.equal(await menu.getByRole('link',{name:'اتصال بالكابتن سامي'}).getAttribute('href'),'tel:+963944000001');
 const [opened]=await Promise.all([page.context().waitForEvent('request',r=>r.url().includes('wa.me')),menu.getByRole('link',{name:'مراسلة الكابتن سامي على واتساب'}).click()]);
 assert.equal(opened.url(),'https://wa.me/963944000001');
 await menu.waitFor({state:'hidden'});await page.bringToFront();
 await page.evaluate(()=>navigator.clipboard.writeText(''));
 await number.click();await menu.getByRole('button',{name:'نسخ رقم الكابتن سامي'}).click();
 await page.getByText('نُسخ رقم الكابتن سامي.').waitFor();
 assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'0944000001');
 assert.equal(await page.getByText('نُسخ رقم الكابتن سامي.').count(),1,'said once');
});

test('Escape over a record closes only the ways to reach a person',async t=>{
 const page=await open(t,'orders'),row=page.locator('[data-row-order]');await row.first().waitFor();
 await row.first().locator('[data-action="order"]').click();await page.locator('#sheet.docked .order-manage').waitFor();
 const number=row.nth(1).locator('.contact-open').first();await number.click();
 const menu=page.locator('#contact-menu');await menu.waitFor();await page.keyboard.press('Escape');await menu.waitFor({state:'hidden'});
 assert.equal(await page.locator('#sheet').evaluate(s=>s.open),true);
 // Under the number, inside the page, wherever it is.
 for(const at of [row.nth(1),row.last()]){
  const from=at.locator('.contact-open').first();await from.scrollIntoViewIfNeeded();await from.click();await menu.waitFor();
  const box=await menu.boundingBox(),by=await from.boundingBox();
  assert.ok(box.y>=0&&box.y+box.height<=DESK.height&&box.x>=0,JSON.stringify(box));
  assert.ok(Math.min(Math.abs(box.y-by.y-by.height),Math.abs(by.y-box.y-box.height))<12,'beside its number');
  await page.mouse.click(5,5);await menu.waitFor({state:'hidden'});
 }
});

test('every person of an order is one press away on a phone, with room for a finger',async t=>{
 const page=await open(t,'home',{size:PHONE,options:{permissions:['clipboard-read','clipboard-write']}});await page.locator('.tab-item').first().waitFor();
 await page.evaluate(()=>{Object.assign(server.order(160),{marketer_phone:'+963 966 000 001',supervisor:{name:'آلاء',phone:'0955000001'},manager:{name:'رشا',phone:null},deputy:null});});
 await nav(page,'orders');await page.locator('#page .order-card').first().click();await page.locator('#sheet .order-manage').waitFor();
 for(const name of ['اتصال بالزبون زبون 160','اتصال بالكابتن سامي','اتصال بالمسوّقة ميرا','اتصال بالمشرفة آلاء'])await page.getByRole('link',{name}).waitFor();
 assert.equal(await page.locator('#sheet').getByRole('link',{name:/رشا/}).count(),0,'no number, no buttons');
 const ways=page.locator('#sheet .contact-way');assert.equal(await ways.count(),12);
 for(const box of await ways.evaluateAll(all=>all.map(el=>{const r=el.getBoundingClientRect();return [r.width,r.height].map(Math.round);})))assert.ok(box[0]>=44&&box[1]>=44,box.join(' x '));
 assert.equal(await page.locator('#sheet').evaluate(s=>s.scrollWidth-s.clientWidth),0);
 await page.getByRole('button',{name:'نسخ رقم المسوّقة ميرا'}).click();await page.getByText('نُسخ رقم المسوّقة ميرا.').waitFor();
 assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'0966000001');
});

test('from the keyboard the number of a person is reached, opened and come back to; an order is one step',async t=>{
 const page=await open(t,'staff',{setup:people}),row=page.locator('.users-table tbody tr').first();
 await row.locator('.record-link').focus();await page.keyboard.press('Tab');
 const number=row.locator('.contact-open');assert.equal(await number.evaluate(el=>el===document.activeElement),true);
 await page.keyboard.press('Enter');const menu=page.locator('#contact-menu');await menu.waitFor();
 assert.equal(await menu.evaluate(m=>m.contains(document.activeElement)),true);
 await page.keyboard.press('Escape');await menu.waitFor({state:'hidden'});
 assert.equal(await number.evaluate(el=>el===document.activeElement),true);
 await nav(page,'orders');await page.locator('[data-row-order]').first().locator('.record-link').focus();await page.keyboard.press('Tab');
 assert.equal(await page.locator('[data-row-order]').nth(1).locator('.record-link').evaluate(el=>el===document.activeElement),true);
});

test('on a phone the number of a card opens a sheet, and the press beside it only closes the sheet',async t=>{
 const page=await open(t,'staff',{size:PHONE,setup:people});
 const card=page.locator('[data-user-row]').first(),number=card.locator('.contact-open');await number.waitFor();
 // The place of the finger is 44 px high around a small text.
 const at=await number.boundingBox();
 for(const dy of [-21,21])assert.equal(await page.evaluate(([x,y])=>!!document.elementFromPoint(x,y).closest('.contact-open'),[at.x+at.width/2,at.y+at.height/2+dy]),true,'at '+dy);
 await number.tap();const menu=page.locator('#contact-menu');await menu.waitFor();
 await menu.evaluate(m=>Promise.all(m.getAnimations().map(a=>a.finished)));
 const box=await menu.boundingBox();assert.deepEqual([box.x,box.width,Math.round(box.y+box.height)],[0,PHONE.width,PHONE.height]);
 for(const h of await menu.locator('.contact-choice').evaluateAll(all=>all.map(el=>el.offsetHeight)))assert.ok(h>=44,h+' px');
 const other=await page.locator('[data-user-row]').nth(1).boundingBox();await page.touchscreen.tap(other.x+40,other.y+40);
 await menu.waitFor({state:'hidden'});
 assert.equal(await page.locator('#sheet').evaluate(s=>s.open),false,'the card under it stays closed');
 await page.locator('[data-user-row]').nth(1).locator('.pl-card-hit').click();await page.waitForFunction(()=>document.querySelector('#sheet').open);
});

test('the quick search asks with what was pasted, and an older server is asked once more in the form it knows',async t=>{
 const order={id:'00000000-0000-4000-8000-000000000260',order_no:260,customer:'هبة قاسم',phone:'0933000260',status:'assigned'};
 for(const newer of [true,false]){
  const page=await open(t,'home',{setup:([order,newer])=>{
   // A server without 20261231030000_console_search.sql finds the text as it stands only.
   window.replies={admin_search:({p_query:q})=>({orders:(newer?['+963 933 000 260','#260','٢٦٠']:['0933000260','260']).includes(q)?[order]:[],products:[],people:[],teams:[]})};
  },arg:[order,newer]});
  const queries=()=>page.evaluate(()=>calls.filter(c=>c[0]==='admin_search').map(c=>c[1].p_query));
  // The search opens once the account is known, which may be after the page has loaded.
  await page.locator('.topbar').waitFor();await page.keyboard.press('Control+k');const box=page.locator('#global-search');await box.waitFor();
  for(const [typed,plain] of [['+963 933 000 260','0933000260'],['#260','260'],['٢٦٠','260']]){
   await page.evaluate(()=>{calls.length=0;});await box.fill('');await box.fill(typed);
   await page.locator('#command').getByText('هبة قاسم').waitFor();
   assert.deepEqual(await queries(),newer?[typed]:[typed,plain],typed);
   assert.equal(await box.inputValue(),typed,'the field keeps what was typed');
   await box.fill('');await page.locator('#command').getByText('هبة قاسم').waitFor({state:'hidden'});
  }
 }
});
});
