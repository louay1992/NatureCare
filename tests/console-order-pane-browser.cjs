// The order beside its list on the desktop, and the console from the keyboard:
// node tests/console-order-pane-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,DESK,PHONE}=require('./console-live-harness.cjs');
const balances=()=>{window.balances=[1,2].map(n=>({captain_id:'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),name:n===1?'سامي':'نور',balance:1000*n,shipping_balance:0,delivered_total:5000*n,paid_total:4000*n}));};
/** The record's own entrance is over. */
const still=page=>page.waitForFunction(()=>!document.querySelector('#sheet').getAnimations({subtree:true}).some(a=>a.playState==='running'));

describe('the order beside its list, and the keyboard',{concurrency:2},()=>{
test('every heading stands over its own cells, with and without an open record',async t=>{
 /** The start and end of each heading and of the first row's cell in the same column; null where it does not show. */
 const columns=page=>page.locator('#page .wt-table').evaluate(table=>{
  const box=cell=>{const r=cell?.getClientRects()[0];return r?[Math.round(r.right),Math.round(r.left)]:null;};
  return [...table.tHead.rows[0].cells].sort((a,b)=>a.dataset.wtCol-b.dataset.wtCol).map(th=>[th.textContent.trim(),box(th),box(table.tBodies[0].querySelector(`[data-wt-col="${th.dataset.wtCol}"]`))]);
 });
 for(const [route,opener] of [['orders','[data-row-order] [data-action="order"]'],['transfers','[data-action="transfer-view"]'],['finance','[data-action="finance-captain"]']]){
  const page=await open(t,route,{setup:balances});
  await page.locator('#page .wt-table '+opener).first().waitFor();
  for(const opened of [false,true]){
   if(opened){await page.locator('#page .wt-table '+opener).first().click();await page.locator('#sheet.docked').waitFor();}
   const all=await columns(page);
   for(const [name,head,cell] of all)assert.deepEqual(head,cell,`${route}, ${opened?'record open':'list alone'}: «${name}»`);
   assert.ok(all.filter(c=>c[1]).length>=3,route+' keeps its main columns');
  }
 }
});

test('opening an order leaves the pressed row under the pointer, and the toolbar on its one line',async t=>{
 const page=await open(t,'home');
 // Rows of unequal height: notes, a long name and several products are what a narrower list folds or hides.
 await page.evaluate(()=>server.orders.forEach((o,i)=>{if(i%2)Object.assign(o,{note:'الاتصال قبل الوصول بساعة، والبناء خلف الحديقة العامة قرب الصيدلية المناوبة في الطابق الثالث',captain_note:'لم يرد مرتين',customer_name:'عبد الرحمن محمد أبو الخير الطباع'});}));
 await page.locator('.nav-item[href$="#orders"]').click();
 const row=page.locator('#page .orders-table tbody tr').nth(5),bar=page.locator('#page .orders-bar');
 await row.waitFor();
 const seen=async()=>({y:(await row.boundingBox()).y,bar:(await bar.boundingBox()).height});
 for(const width of [1280,1366,1440,1600,1920]){
  await page.setViewportSize({width,height:900});
  const before=await seen(),box=await row.boundingBox(),at=[box.x+box.width/2,box.y+box.height/2];
  assert.ok(before.bar<64,`${width}: one line before, ${before.bar}`);
  await page.mouse.click(...at);
  await page.locator('#sheet.docked .order-manage').waitFor();
  const after=await seen();
  assert.equal(after.bar,before.bar,`${width}: the toolbar keeps its height`);
  assert.ok(Math.abs(after.y-before.y)<2,`${width}: the row moved from ${before.y} to ${after.y}`);
  assert.equal(await page.evaluate(([x,y])=>document.elementFromPoint(x,y).closest('tr')?.hasAttribute('data-current'),at),true,`${width}: the pointer is still on the order it opened`);
  assert.equal(await bar.evaluate(b=>b.scrollWidth-b.clientWidth),0,`${width}: nothing sticks out of the toolbar`);
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  assert.ok(Math.abs((await seen()).y-before.y)<2,`${width}: closing it moves nothing either`);
 }
 // What the short toolbar has no room for is in the menu at its end.
 await page.setViewportSize({width:1280,height:900});
 await row.click();
 await page.locator('#sheet.docked .order-manage').waitFor();
 const menu=page.locator('.orders-bar [data-popover="more"]');
 await menu.locator('summary').click();
 await menu.getByRole('button',{name:'طلبات التبديل'}).click();
 await page.locator('#exchange-desk[open]').waitFor();
 await page.keyboard.press('Escape');
 await page.locator('#exchange-desk[open]').waitFor({state:'hidden'});
 await menu.locator('summary').click();
 await menu.getByRole('button',{name:'الأقدم أولًا'}).click();
 await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_order_directory').at(-1)[1].p_filters.sort==='oldest');
 assert.equal(await menu.getByRole('button',{name:'الأقدم أولًا'}).getAttribute('aria-pressed'),'true');
});

test('the details of an order come in below what is already being read',async t=>{
 for(const size of [DESK,PHONE]){
  const page=await open(t,'orders',{size}),phone=size===PHONE;
  await page.evaluate(()=>{window.holdDetails=true;});
  await page.locator(phone?'.order-card':'.orders-table tbody tr').nth(2).click();
  await page.locator('#sheet .nc-sequence').waitFor();
  await page.waitForFunction(()=>window.answerDetails);
  await still(page);
  // Every element with words of its own, and where it stands.
  const shown=await page.evaluate(()=>{
   window.read=[...document.querySelectorAll('#sheet :is(h2,h3,b,dt,dd,a,time,span,button,bdi)')].filter(n=>n.getClientRects().length&&[...n.childNodes].some(c=>c.nodeType===3&&c.data.trim())&&!n.closest('.sr-only'));
   window.was=read.map(n=>[n.textContent.trim(),n.getBoundingClientRect().x,n.getBoundingClientRect().y]);
   return was.map(w=>w[0]);
  });
  for(const text of ['السابق','التالي','الطلب #158، 3 من 60','ملف الكابتن','ملف المسوّقة','زبون 158','0933000158','المزة، شارع 158'])assert.ok(shown.includes(text),`${text} is there before the details: ${shown}`);
  await page.evaluate(()=>answerDetails());
  await page.locator('#sheet .order-shares').waitFor();
  const moved=await page.evaluate(()=>read.map((n,i)=>{const r=n.getBoundingClientRect();return [was[i][0],n.isConnected?Math.hypot(r.x-was[i][1],r.y-was[i][2]):'gone'];}).filter(m=>m[1]!==0));
  assert.deepEqual(moved,[],phone?'phone':'desktop');
 }
});

test('five quick presses move five orders, and a late answer never replaces a newer order',async t=>{
 for(const size of [DESK,PHONE]){
  const page=await open(t,'orders',{size}),sheet=page.locator('#sheet'),phone=size===PHONE;
  const title=n=>sheet.locator('#sheet-title',{hasText:'الطلب #'+n}).waitFor();
  await page.locator(phone?'.order-card':'.orders-table tbody tr').nth(46).click();
  await title(114);
  // The profits are folded until she opens them, and stay open from one order to the next.
  await sheet.locator('.order-shares > summary').click();
  await sheet.getByText('صافي الشركة من المنتجات').waitFor();
  await sheet.evaluate(s=>s.scrollTo(0,0));
  await page.evaluate(()=>{window.serverDelay=700;});
  await still(page);
  const next=await sheet.locator('.nc-sequence button').last().boundingBox();
  // The last two are on the next page of the list, which is read on the way.
  for(let i=0;i<5;i++){
   await page.mouse.click(next.x+next.width/2,next.y+next.height/2);
   await page.waitForTimeout(90);
   assert.deepEqual(await sheet.locator('.nc-sequence button').last().boundingBox(),next,'the button stays under the finger');
  }
  await title(109);
  await sheet.getByText('صافي الشركة من المنتجات').waitFor();
  assert.equal(await sheet.locator('.nc-sequence b').textContent(),'الطلب #109، 52 من 60');
  assert.equal(await sheet.getByText('زبون 109',{exact:true}).count(),1);
  // Back one: its answer is slow; forward again: that one is quick. The slow answer arrives last and is dropped.
  await sheet.locator('.nc-sequence button').first().click();
  await title(110);
  await page.waitForFunction(()=>window.calls.at(-1)[1]?.p_order===uuid(110));
  await page.evaluate(()=>{window.serverDelay=0;});
  await sheet.locator('.nc-sequence button').last().click();
  await title(109);
  await page.waitForTimeout(900);
  assert.equal(await sheet.locator('#sheet-title').textContent(),'الطلب #109');
  assert.equal(await sheet.getByText('زبون 110',{exact:true}).count(),0);
 }
});

test('back from a second order returns a bar and shortcuts that work',async t=>{
 const page=await open(t,'orders'),sheet=page.locator('#sheet');
 await page.evaluate(()=>{server.order(158).duplicates=[{id:uuid(120),order_no:120}];document.querySelector('[data-action="refresh"]').click();});
 await page.locator('.orders-table .duplicate-flag, .orders-table [data-row-order="'+'00000000-0000-4000-8000-000000000158'+'"]').first().waitFor();
 await page.locator('.orders-table tr',{hasText:'#158'}).click();
 await sheet.getByRole('button',{name:/فتح الطلب/}).click();
 await sheet.locator('#sheet-title',{hasText:'#120'}).waitFor();
 await page.goBack();
 await sheet.locator('#sheet-title',{hasText:'#158'}).waitFor();
 await sheet.locator('.nc-sequence button').last().click();
 await sheet.locator('#sheet-title',{hasText:'#157'}).waitFor();
});

test('an order opened for editing before its details arrive waits for its products',async t=>{
 const page=await open(t,'orders'),sheet=page.locator('#sheet');
 await page.evaluate(()=>{window.holdDetails=true;});
 await page.locator('.orders-table tbody tr').nth(2).click();
 await sheet.getByRole('button',{name:'تعديل الطلب'}).click();
 await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_order_details').length===2);
 assert.equal(await sheet.locator('#editor').count(),0);
 await page.evaluate(()=>answerDetails());
 await sheet.locator('#editor .oe-line').waitFor();
 assert.equal(await sheet.locator('#editor .oe-line').count(),1);
});

test('the chosen states show as a chip with its own clearing, and stay after a reload',async t=>{
 const page=await open(t,'orders'),chip=page.locator('.filter-chip',{hasText:'الحالة'});
 const asked=()=>page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_order_directory').at(-1)[1].p_filters.statuses||[]);
 await page.locator('.orders-table tbody tr').first().waitFor();
 assert.equal(await page.locator('.filter-chips').count(),0);
 await page.locator('[data-popover="status"] > summary').click();
 await page.locator('.order-facets [data-value="assigned"]').click();
 await page.locator('.order-facets [data-value="new"]').click();
 await chip.waitFor();
 assert.match(await chip.textContent(),/^الحالة: جديد، مسند|^الحالة: مسند، جديد/);
 await page.reload();
 await chip.waitFor();
 assert.deepEqual((await asked()).sort(),['assigned','new']);
 await chip.getByRole('button',{name:'إزالة فلتر الحالة'}).click();
 await chip.waitFor({state:'detached'});
 await page.waitForFunction(()=>!window.calls.filter(c=>c[0]==='admin_order_directory').at(-1)[1].p_filters.statuses?.length);
 assert.equal(await page.locator('.filter-chips').count(),0);
});

test('from the keyboard, an open order gives way to the next one at once',async t=>{
 const page=await open(t,'orders'),title=page.locator('#sheet-title'),at=n=>page.waitForFunction(n=>document.querySelector('#sheet-title')?.textContent==='الطلب #'+n,n);
 // A press on a keyboard that writes Arabic.
 const press=(key,code,more={})=>page.evaluate(init=>{const e=new KeyboardEvent('keydown',{bubbles:true,cancelable:true,...init});document.activeElement.dispatchEvent(e);return e.defaultPrevented;},{key,code,...more});
 await page.locator('.orders-table tbody tr').nth(2).locator('td').nth(1).click();
 await at(158);
 assert.equal(await title.evaluate(h=>h===document.activeElement),true,'a screen reader is taken to the order');
 await page.keyboard.press('ArrowDown');await at(157);
 assert.match(await page.locator('#sheet .nc-sequence [role=status]').textContent(),/^الطلب #157، 4 من 60$/,'and hears each next one');
 await press('ت','KeyJ');await at(156);
 await press('ن','KeyK');await at(157);
 await page.keyboard.press('k');await at(158);
 await page.keyboard.press('ArrowUp');await at(159);
 assert.equal(await page.locator('.orders-table tr[data-current]').getAttribute('data-row-order'),await page.evaluate(()=>uuid(159)));
 // Closed, the focus is on the order that was open; Enter opens it again and the arrows go on from it.
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('#sheet').open);
 await page.waitForFunction(()=>document.activeElement.dataset.value===uuid(159));
 await page.keyboard.press('Enter');await at(159);
 await page.keyboard.press('ArrowDown');await at(158);
 // After «التالي» too.
 await page.locator('#sheet .nc-sequence button').last().click();await at(157);
 assert.equal(await page.evaluate(()=>document.activeElement.textContent),'التالي','the focus stays on the pressed button');
 await page.keyboard.press('ArrowDown');await at(156);
 // Fields and menus keep the keys.
 await page.locator('.orders-bar input[type=search]').focus();
 await page.keyboard.press('ArrowDown');await press('ت','KeyJ');
 await page.locator('[data-popover="status"] > summary').click();
 await page.keyboard.press('ArrowDown');
 await page.keyboard.press('Escape');
 await page.waitForTimeout(200);
 assert.equal(await title.textContent(),'الطلب #156');
 assert.equal(await page.locator('[data-popover="status"][open]').count(),0,'Escape closed the menu alone');
 // Arrows scroll inside the order; the letters still move on.
 await page.locator('#sheet').getByRole('button',{name:'تعديل الطلب'}).focus();
 await page.keyboard.press('ArrowDown');
 assert.equal(await title.textContent(),'الطلب #156');
 await page.keyboard.press('j');await at(155);
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>document.activeElement.dataset.value===uuid(155));
 assert.equal(await press('ن','KeyK',{ctrlKey:true}),true);
 await page.locator('#command[open]').waitFor();
});

test('the arrows go on from an open record in the other lists beside their records too',async t=>{
 for(const [hash,row] of [['transfers','data-transfer-row'],['finance','data-finance-row']]){
  const page=await open(t,hash,{setup:balances});
  await page.locator(`#page tbody tr[${row}]`).nth(1).waitFor();
  const ids=await page.locator(`#page tbody tr[${row}]`).evaluateAll((rows,row)=>rows.map(r=>r.getAttribute(row)),row);
  const at=id=>page.waitForFunction(([row,id])=>document.querySelector('#page tr[data-current]')?.getAttribute(row)===id,[row,id]);
  await page.locator(`#page tbody tr[${row}]`).first().locator('[data-action]').first().click();await at(ids[0]);
  await page.locator('#sheet').getByRole('heading').first().waitFor();
  await page.waitForTimeout(400);
  await page.keyboard.press('ArrowDown');await at(ids[1]);
  await page.keyboard.press('ArrowUp');await at(ids[0]);
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!document.querySelector('#sheet').open);
 }
});

test('the quick search opens over an order and finds numbers, sections and commands',async t=>{
 const page=await open(t,'orders'),field=page.locator('#global-search'),rows=page.locator('#search-results .search-result'),title=page.locator('#sheet-title');
 const ask=async q=>{await page.keyboard.press('Control+k');await field.fill(q);await rows.first().waitFor();};
 await page.locator('.orders-table tbody tr').nth(2).click();
 await page.waitForFunction(()=>document.querySelector('#sheet-title')?.textContent==='الطلب #158');
 await ask('#15');
 // Every one of them is an order whose number begins with 15: no phone that holds it.
 for(const text of await rows.locator('b').allTextContents())assert.match(text,/^#15/);
 await field.fill('#155');
 await page.waitForFunction(()=>document.querySelectorAll('#search-results .search-result').length===1);
 // Escape in the empty search closes it alone (with words in it, the browser clears them first).
 await field.fill('');await page.keyboard.press('Escape');
 await page.locator('#command').waitFor({state:'hidden'});
 assert.equal(await title.textContent(),'الطلب #158');
 await ask('155');await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.querySelector('#sheet-title').textContent==='الطلب #155');
 assert.equal(await page.locator('#command').evaluate(d=>d.open),false);
 // A section by another name, from over the order, which closes with its list.
 await ask('المؤجلة');
 assert.match(await rows.first().textContent(),/متابعة الكباتن/);
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>location.hash==='#followups'&&!document.querySelector('#sheet').open);
 // A command takes her to its section and starts there.
 await ask('طلب جديد');await page.keyboard.press('Enter');
 await page.locator('#sheet #order-create').waitFor();
 assert.equal(await page.evaluate(()=>location.hash),'#orders');
 // What is being written is asked about first, and kept when she stays.
 await page.locator('#order-create [name=phone]').fill('0933000111');
 await ask('المخزن');await page.keyboard.press('Enter');
 await page.locator('#confirm[open]').getByRole('button',{name:'مغادرة'}).waitFor();
 await page.keyboard.press('Control+k');
 assert.equal(await page.locator('#command').evaluate(d=>d.open),false,'a question is answered first');
 await page.keyboard.press('Escape');
 await page.locator('#confirm').waitFor({state:'hidden'});
 assert.equal(await page.locator('#order-create [name=phone]').inputValue(),'0933000111');
 assert.equal(await page.evaluate(()=>location.hash),'#orders');
});

test('the quick search lists only what the account may open and start',async t=>{
 const setup=()=>{window.access={role:'staff',perms:['console:orders:read','console:stock:write']};};
 const page=await open(t,'orders',{setup}),field=page.locator('#global-search'),rows=page.locator('#search-results .search-result');
 await page.locator('.orders-table tbody tr').first().waitFor();
 await page.keyboard.press('Control+k');await field.waitFor();
 const all=(await rows.locator('b').allTextContents()).map(s=>s.trim());
 assert.ok(all.includes('مستودع جديد')&&all.includes('المستودعات والمخزون'),all.join());
 for(const none of ['طلب جديد','منتج جديد','التحصيل والحسابات'])assert.equal(all.includes(none),false,none);
 await field.fill('المالية');
 await page.locator('#search-results').getByText('لا نتائج مطابقة').waitFor();
});

test('a section opens in a new tab from the sidebar with Ctrl, Cmd, Shift or the middle button',async t=>{
 const page=await open(t,'orders'),link=page.locator('.nav-item[href$="#stock"]').last();
 await link.waitFor();
 // The browser opens the tab by itself, as long as the console leaves the click alone.
 const left=init=>link.evaluate((a,init)=>new Promise(done=>{
  addEventListener(init.button===1?'auxclick':'click',e=>{done(!e.defaultPrevented);e.preventDefault();},{once:true});
  a.dispatchEvent(new MouseEvent(init.button===1?'auxclick':'click',{bubbles:true,cancelable:true,...init}));
 }),init);
 for(const init of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{button:1}])assert.equal(await left(init),true,JSON.stringify(init));
 assert.equal(await page.evaluate(()=>location.hash),'#orders');
 const [tab]=await Promise.all([page.context().waitForEvent('page'),link.click({modifiers:['ControlOrMeta']})]);
 await tab.waitForLoadState();
 assert.equal(new URL(tab.url()).hash,'#stock');
 assert.equal(await page.evaluate(()=>location.hash),'#orders','this tab stays where it was');
 await tab.close();
 // A plain click still changes the section here.
 await link.click();
 await page.waitForFunction(()=>location.hash==='#stock');
});

test('after a filter or a tab chosen from the keyboard, the focus stays on it',async t=>{
 const page=await open(t,'home');
 const act=action=>`[data-action="${action}"]`,on=(action,value)=>`${act(action)}[data-value="${value}"]`;
 const places={coverage:[on('province-filter','00000000-0000-4000-8000-000000000900'),'select[name=coverageType]',act('gaps-toggle')],
  pickups:[on('pickup-status','paid'),'select[name=captain]','select[name=province]',act('pickups-refresh')],
  stock:[on('supply-tab','holds')],
  shipping:[on('ship-tab','settlements'),on('ship-tab','orders')],
  'wait-supply':[on('wsup-tab','direct'),act('wsup-refresh')],
  'peer-stock':[on('peer-mode','operations'),on('peer-status','overdue'),'.section-tab[href="/console#peer-stock"]'],
  'captain-requests':[on('creq-tab','approved'),'select[data-creq-field=kind]'],
  incentives:['select[data-inc-field=status]',act('inc-refresh')],
  rounds:['select[data-ops-field=captain]'],decisions:[on('ops-tab','answered')]};
 for(const [route,controls] of Object.entries(places)){
  await page.evaluate(r=>{location.hash='#'+r;},route);
  for(const name of controls){
   // The tabs above the page stand beside it, not in it (finding 72).
   const control=name.startsWith('.section-tab')?name:'#page '+name,field=page.locator(control).first();
   await field.waitFor();await page.waitForTimeout(150);
   await field.focus();
   if(name.startsWith('select'))await field.evaluate(el=>{el.selectedIndex=el.options.length-1;for(const type of ['input','change'])el.dispatchEvent(new Event(type,{bubbles:true}));});
   else await page.keyboard.press('Enter');
   await page.waitForTimeout(250);
   assert.equal(await page.evaluate(c=>!!document.activeElement?.matches(c),control),true,route+' '+name);
  }
 }
 // Whoever has moved on is not called back, and another section starts from its own top.
 await page.locator('#page '+on('ops-tab','closed')).focus();
 await page.evaluate(()=>document.activeElement.blur());
 await page.locator('#page '+on('ops-tab','open')).evaluate(b=>b.click());await page.waitForTimeout(250);
 assert.equal(await page.evaluate(()=>document.activeElement===document.body),true);
});

test('on a phone a filter chosen by touch lets go of the focus, so the bottom bar comes back',async t=>{
 const page=await open(t,'coverage',{size:PHONE}),filter=page.locator('#page select[name=coverageType]');
 await filter.waitFor();
 await filter.tap();
 assert.equal(await filter.evaluate(el=>el===document.activeElement),true);
 await filter.evaluate(el=>{el.selectedIndex=el.options.length-1;el.dispatchEvent(new Event('change',{bubbles:true}));});
 await page.waitForTimeout(400);
 assert.equal(await page.evaluate(()=>document.activeElement===document.body),true);
 assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('kb-open')),false);
});
});
