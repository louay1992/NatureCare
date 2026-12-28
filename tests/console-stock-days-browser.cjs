// How many days the stock of a captain's warehouse lasts, and the transfer proposed for it (console-stock.js, console-stock-days.js):
// the list and its order, the quantities for a week, two or a month, what was typed, the draft that is saved, and the servers and
// accounts that have less. Synthetic data in the shapes of 20261231080000_stock_low_rule.sql and 20261231085000_transfer_draft_days.sql.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {open,reads,weakText,PHONE,DESK,uuid}=require('./console-live-harness.cjs');

const W1=uuid(3),MAIN=uuid(4),W3=uuid(5),P=n=>uuid(700+n);
/** A server with a captain's warehouse of ten products, its draft and its transfers. arg: old, no draft with days; plain, no rule at
    all; captains, more than one; few, nothing sells enough; full, nothing is short; many, products that run out; waiting, a draft
    that has not left; packs, a sachet with its box. */
function server({main,w1,w3,old=false,plain=false,captains=1,few=false,full=false,many=0,waiting=false,packs=false,access=null}={}){
 window.access=access;window.missing=plain?['admin_stock_runout']:[];
 const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const good=(n,name,category,available,daily,source,more={})=>({id:uuid(700+n),code:'NC-'+(100+n),name,category,available:full?90:available,daily:few?null:daily,reason:daily==null||few?'few_orders':null,source,reserved:0,incoming:0,preparing:0,pack_of:null,pack_size:null,openable:0,source_openable:0,...more});
 const skin='العناية بالبشرة',hair='العناية بالشعر',health='المكملات';
 const goods=window.goods=[
  good(2,'سيروم فيتامين سي',skin,0,1.2,52),good(6,'كريم الورد الدمشقي',skin,0,1.1,0),good(1,'زيت الأرغان المغربي للشعر والبشرة',hair,3,2,140),
  good(3,'شامبو الغار الحلبي',hair,2,1.5,8,{reserved:1}),good(4,'غسول الشاي الأخضر',skin,1,null,26),good(5,'كبسولات الكولاجين 60 كبسولة',health,4,.9,30,{incoming:5}),
  good(7,'صابون الزيتون البلدي',skin,34,1.4,300),good(8,'ماء الورد المقطر',skin,60,1,90),
  ...packs?[good(20,'ظرف القهوة الخضراء',health,1,2,0,{pack_of:uuid(721),pack_size:10,openable:0,source_openable:40}),good(21,'علبة القهوة الخضراء',health,9,null,4)]:[],
  ...Array.from({length:many},(_,i)=>good(100+i,'منتج كثير '+i,skin,1,1,500))];
 const never=[uuid(790),uuid(791)];
 const state=g=>g.available<1?'out':g.available<4?'low':'ok',left=g=>g.daily==null?null:Math.max(0,Math.floor(g.available/g.daily+1e-9));
 const urgent=()=>[...goods].sort((a,b)=>['out','low','ok'].indexOf(state(a))-['out','low','ok'].indexOf(state(b))||(left(a)??1e9)-(left(b)??1e9)||(b.daily||0)-(a.daily||0));
 window.transfers=waiting?[{id:uuid(860),transfer_no:117,status:'draft',items:[{product_id:uuid(702),qty:4}]}]:[];
 if(waiting)goods[0].preparing=4;
 const cell=g=>({id:w1,available:g.available,reserved:g.reserved,state:state(g),incoming:g.incoming,openable:g.openable,sold_28:Math.round((g.daily||0)*28),days_left:left(g)});
 const line=g=>({product_id:g.id,name:g.name,state:state(g),available:g.available,incoming:g.incoming,preparing:g.preparing,pack_of:g.pack_of,pack_size:g.pack_size,openable:g.openable,daily:g.daily,days_left:left(g),days_reason:g.reason,source_available:g.source,source_openable:g.source_openable,suggested:Math.max(0,4-g.available)});
 const people=[{id:uuid(1),name:'عبد الرحمن الخطيب',active:true,warehouse_id:w1},{id:uuid(2),name:'سامر الحلبي',active:true,warehouse_id:w1}].slice(0,captains);
 const places=[[main,'المستودع الرئيسي',true,'دمشق',''],[w1,'مستودع حلب',false,'حلب',people.map(c=>c.name).join('، ')],[w3,'مستودع حمص',false,'حمص','نور']];
 const listed=a=>{
  const all=(a.p_warehouse===main?[]:urgent()).filter(g=>(g.name+g.code+g.id).includes(a.p_search||'')&&(!a.p_category||a.p_category===g.category));
  const rows=[...all.map(g=>({product_id:g.id,name:g.name,code:g.code,category:g.category,published:true,sold_7:0,nearest_days:left(g),days_reason:g.reason,short_in:state(g)==='ok'?0:1,out_in:state(g)==='out'?1:0,...cell(g),id:g.id,warehouses:[cell(g)]})),
   ...a.p_search?[]:never.map((id,i)=>({product_id:id,name:'لم يصل '+i,code:'NC-9'+i,category:skin,published:true,sold_7:0,sold_28:0,days_left:null,nearest_days:null,days_reason:'no_sales',short_in:0,out_in:0,available:0,reserved:0,state:'none',incoming:0,openable:0,warehouses:[]}))];
  const take=s=>rows.filter(r=>s==='all'||r.state===s||s==='short'&&['out','low'].includes(r.state)),counts=Object.fromEntries(['all','short','out','low','none','ok'].map(s=>[s,take(s).length])),list=take(a.p_state);
  if(a.p_sort==='name')list.sort((x,y)=>x.name.localeCompare(y.name,'ar'));
  return {today:'2026-12-27',threshold:3,total:list.length,counts,warehouses:places.filter(p=>!a.p_warehouse||p[0]===a.p_warehouse).map(([id,name,isMain])=>({id,name,main:isMain})),rows:list.slice(a.p_offset,a.p_offset+a.p_limit)};
 };
 const low=()=>urgent().filter(g=>state(g)!=='ok');
 window.replies={
  admin_stock_runout:a=>{if(window.fails)throw Error('انقطع الاتصال بالخادم');return listed(a);},
  admin_low_stock_draft:a=>{
   if(window.draftFails)throw Error('انقطع الاتصال بالخادم');
   const items=low().slice(0,150),more=[...low().slice(150),...urgent().filter(g=>state(g)==='ok'&&left(g)<30&&g.daily!=null)],boxes=goods.filter(g=>[...items,...more].some(x=>x.pack_of===g.id)&&![...items,...more].includes(g));
   const all={threshold:3,max_cover:30,warehouse_id:w1,warehouse:'مستودع حلب',source_id:main,source:'المستودع الرئيسي',captains:people.map(({id,name})=>({id,name})),total:low().length,items:items.map(line),more:more.map(line),boxes:boxes.map(line),
    waiting:window.transfers.filter(t=>t.status==='draft').map(({id,transfer_no,status})=>({id,transfer_no,status})),...window.draftMore};
   if(!old&&!plain)return window.draftLate?new Promise(r=>setTimeout(r,window.draftLate,all)):all;
   const {max_cover,more:_,boxes:__,waiting:___,...before}=all;return {...before,items:before.items.map(({product_id,name,available,source_available,suggested})=>({product_id,name,available,source_available,suggested}))};
  },
  admin_inventory_warehouses:()=>places.map(([id,name,isMain,province,captains])=>({id,name,main:isMain,province,captains,products:id===w1?goods.filter(g=>g.available>0).length:3,low:id===w1?low().length:0,...plain?{}:{out:id===w1?goods.filter(g=>state(g)==='out').length:0,none:id===w1?never.length:0}})),
  admin_inventory_page:a=>{
   if(window.fails)throw Error('انقطع الاتصال بالخادم');
   const here=a.p_warehouse===main,free=g=>here?g.source:g.available;
   const rows=goods.filter(g=>(g.name+g.code+g.id).includes(a.p_search||'')).map(g=>({product_id:g.id,name:g.name,code:g.code,category:g.category,qty:Math.max(0,free(g))+(here?0:g.reserved),reserved:here?0:g.reserved,available:free(g),last_movement:'2026-12-20T08:00:00Z',archived:false,stock_state:free(g)<1?'out':free(g)<4?'low':'ok',...plain?{}:{state:free(g)<1?'out':free(g)<4?'low':'ok'},
    ...g.pack_of?{pack:{role:'sachet',size:g.pack_size,can_open:2,can_assemble:0,box:{id:g.pack_of,name:'علبة القهوة الخضراء',on_hand:9,free:9},sachet:{id:g.id,name:g.name,on_hand:g.available,free:g.available}}}:{}}))
    .filter(r=>!a.p_state||a.p_state==='all'||r.stock_state===a.p_state||a.p_state==='short'&&r.stock_state!=='ok'||a.p_state==='available'&&r.available>0);
   rows.sort((x,y)=>a.p_sort==='quantity'?y.available-x.available:x.name.localeCompare(y.name,'ar'));
   return {total:rows.length,rows:rows.slice(a.p_offset||0,(a.p_offset||0)+(a.p_limit||50))};
  },
  stock_transfer_action:a=>{
   if(window.saveFails){const message=window.saveFails;throw Error(message);}
   const known=window.transfers.find(t=>t.id===a.p_id);if(!known){window.transfers.unshift({id:a.p_id,transfer_no:118,status:'draft',note:a.p_payload.note,items:a.p_payload.items});for(const i of a.p_payload.items)goods.find(g=>g.id===i.product_id).preparing+=i.qty;}
   if(window.answerLost){window.answerLost=false;throw Error('Failed to fetch');}
   return {id:a.p_id,status:'draft',revision:1};
  },
  stock_transfer_details:a=>{const t=window.transfers.find(x=>x.id===a.p_id);
   return {id:t.id,transfer_no:t.transfer_no,source_id:main,source_name:'المستودع الرئيسي',destination_id:w1,destination_name:'مستودع حلب',captain_id:uuid(1),captain_name:people[0].name,status:t.status,note:t.note||'',revision:1,shipping_reference:null,events:[{revision:1,action:'create',date:'2026-12-27T08:00:00Z',actor:'الإدارة',payload:{items:[]}}],
    items:t.items.map(i=>({product_id:i.product_id,name:goods.find(g=>g.id===i.product_id).name,requested:i.qty,prepared:0,shipped:0,received:0,remaining:0,damaged:0,missing:0,excess:0,returned:0,written_off:0}))};},
  commerce_admin_data:()=>({categories:[{id:skin,name:skin},{id:hair,name:hair},{id:health,name:health}],provinces:[],areas:[],audit:[],teams:[],memberships:[],settings:{},media:[]}),
  console_section_data:()=>({warehouses:places.map(([id,name,is_main])=>({id,name,is_main})),captains:people,categories:[{id:skin,name:skin},{id:hair,name:hair},{id:health,name:health}]})
 };
 window.tables={warehouses:places.map(([id,name,is_main])=>({id,name,is_main})),captains:people};
}
const start=(t,arg={},{hash='stock',...options}={})=>open(t,hash,{setup:server,arg:{main:MAIN,w1:W1,w3:W3,...arg},...options});
const rows=page=>page.locator('#page [data-stock-row]'),fill=page=>page.locator('#page [data-action=transfer-low]'),form=page=>page.locator('#restock-form');
const last=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).at(-1)?.[1],name);
const said=async at=>(await at.innerText()).replace(/\s+/g,' ').trim();
const wide=page=>page.evaluate(()=>{const e=document.scrollingElement;return e.scrollWidth-e.clientWidth;});
/** The screen has finished coming in: its short slide is no width of the page. */
const settled=page=>page.waitForFunction(()=>document.getAnimations().every(a=>a.playState!=='running'||a.effect.getTiming().iterations===Infinity));
const names=page=>rows(page).evaluateAll(l=>l.map(e=>e.dataset.stockRow));
async function enter(page){await page.locator(`#page [data-action=inventory-warehouse][data-value="${W1}"]`).first().click();await rows(page).first().waitFor();}
async function propose(page){await fill(page).click();await form(page).waitFor();}
const quantity=(page,n)=>form(page).locator(`[data-rs-line="${P(n)}"] input`);
const line=(page,n)=>form(page).locator(`[data-rs-line="${P(n)}"]`);
const cover=(page,n)=>form(page).locator(`.offer-seg-opt:has([value="${n}"])`).click();
const amounts=page=>form(page).locator('[data-rs-line]').evaluateAll(l=>Object.fromEntries(l.map(e=>[Number(e.dataset.rsLine.slice(-2)),Number(e.querySelector('input').value)])));
const scales=(page,n)=>line(page,n).locator('.rs-meter i').evaluateAll(l=>l.map(e=>Number(/scaleX\(([\d.]+)\)/.exec(e.style.transform)[1])));

const journeys={
 async 'the warehouse opens in the order of the server, what runs out first, with the days or why they are not known'(t){
  const page=await start(t);await enter(page);
  assert.deepEqual(await names(page),[2,6,1,3,4,5,7,8].map(P));
  assert.deepEqual(await last(page,'admin_stock_runout'),{p_warehouse:W1,p_search:'',p_category:null,p_state:'all',p_sort:'urgent',p_offset:0,p_limit:50});
  assert.equal(await reads(page,'admin_inventory_page'),0,'one list is read, not two');
  const cell=async n=>said(page.locator(`#page [data-stock-row="${P(n)}"] td:nth-child(6)`));
  assert.equal(await cell(2),'يُباع 1.2 يوميًا');assert.equal(await cell(1),'يومًا واحدًا');assert.equal(await cell(5),'4 أيام');assert.equal(await cell(7),'24 يومًا');assert.equal(await cell(8),'60 يومًا');
  assert.equal(await cell(4),'طلبات قليلة لا تكفي للحساب','no number is made up');
  for(const words of await rows(page).allInnerTexts())assert.doesNotMatch(words,/∞|(^|\s)0 (يوم|أيام)/);
  const table=page.locator('#page .rs-table');assert.deepEqual((await table.locator('th').allInnerTexts()).map(x=>x.trim()),['المنتج','الصنف','الموجود','المحجوز','المتاح','يكفي','في الطريق','']);
  assert.match(await said(page.locator(`#page [data-stock-row="${P(3)}"]`)),/العناية بالشعر 3 1 2 · منخفض/);
  assert.equal(await page.locator('#page [data-stock-field=sort]').inputValue(),'urgent');
  // The headings: another order keeps its list, without the days, and the way back.
  await page.locator('#page [data-sort-by="stock:days:quantity"]').click();await page.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_inventory_page'&&c[1].p_sort==='quantity'));
  await page.waitForFunction(id=>document.querySelector('#page [data-stock-row]')?.dataset.stockRow===id,P(8));
  assert.equal(await page.locator('#page .rs-table').count(),0);assert.equal(await page.locator('#page th',{hasText:'يكفي'}).count(),0);
  await page.locator('#page [data-stock-field=sort]').selectOption('urgent');await page.locator('#page .rs-table').waitFor();assert.deepEqual(await names(page),[2,6,1,3,4,5,7,8].map(P));
  // A state that the days do not know: its own list, and its own order.
  await page.locator('#page [data-stock-field=availability]').selectOption('available');await page.waitForFunction(()=>window.calls.at(-1)[0]==='admin_inventory_page'&&window.calls.at(-1)[1].p_state==='available');
  await page.locator('#page .rs-table').waitFor({state:'detached'});assert.equal((await last(page,'admin_inventory_page')).p_sort,'name');assert.equal(await page.locator('#page [data-stock-field=sort]').inputValue(),'name');
 },
 async 'nothing is drawn before the ordered list, and nothing moves after it, on a slow connection'(t){
  for(const delay of [700,4000]){
   const page=await start(t);await page.locator('#page [data-warehouse-row]').first().waitFor();
   await page.evaluate(ms=>{window.serverDelay=ms;window.draftLate=600;const page=document.querySelector('#page');window.seen=[];new MutationObserver(()=>{const l=[...page.querySelectorAll('[data-stock-row]')].map(e=>e.innerText);if(l.length)window.seen.push(l.join('|')+page.querySelector('.warehouse-profile').innerText);}).observe(page,{childList:true,subtree:true,characterData:true});},delay);
   await page.locator(`#page [data-action=inventory-warehouse][data-value="${W1}"]`).click();
   await page.locator('#page .rs-wait').waitFor();assert.equal(await rows(page).count(),0);assert.equal(await page.locator('#page .rs-room').count(),1,'the room of the button is kept');assert.equal(await fill(page).count(),0);
   const head=await page.locator('#page .warehouse-profile').boundingBox();
   await rows(page).first().waitFor({timeout:delay*3+5000});await page.waitForTimeout(400);
   assert.equal(await page.evaluate(()=>new Set(window.seen).size),1,'the first list drawn is the list that stays');
   assert.ok(Math.abs((await page.locator('#page .warehouse-profile').boundingBox()).height-head.height)<=2,'the header keeps its height');
   assert.equal(await reads(page,'admin_low_stock_draft'),1);
   // The proposal waits in the window it will stand in.
   await fill(page).click();await page.locator('#sheet .rs-wait').waitFor();const wide=()=>page.locator('#sheet').evaluate(e=>e.offsetWidth);const was=await wide();
   await form(page).waitFor({timeout:delay+5000});assert.equal(await wide(),was);
  }
 },
 async 'the columns of the days are arranged and hidden like those of the other lists'(t){
  const page=await start(t);await enter(page);await page.locator('#page [data-work-columns]').click();
  const box=page.locator('dialog[open]');await box.waitFor();const words=await said(box);assert.match(words,/في الطريق/);assert.match(words,/يكفي/);
  await box.locator('.wt-option',{hasText:'في الطريق'}).locator('input[type=checkbox]').uncheck();await box.locator('[data-save]').click();
  await page.waitForFunction(()=>document.querySelector('#page .rs-table th[data-wt-col="6"]').hidden);assert.equal(await page.locator('#page .rs-table .rs-lasts:visible').count(),8);
 },
 async 'the button says what a week really sends, and what must be bought'(t){
  const page=await start(t);await enter(page);
  assert.match(await said(page.locator('#page .rs-entry')),/^مناقلة مقترحة لـ4 منتجات ومنتج واحد يحتاج شراء$/);
  await propose(page);
  assert.equal(await form(page).locator('[name=cover]:checked').inputValue(),'7');
  assert.deepEqual(await amounts(page),{2:9,1:11,3:8,4:3});
  assert.match(await said(form(page).locator('.rs-route')),/المستودع الرئيسي إلى مستودع حلب يستلمها الكابتن عبد الرحمن الخطيب/);
  assert.match(await said(form(page).locator('[type=submit]')),/حفظ المسودة · 31 قطعة/);
  assert.match(await said(form(page)),/لا يُحجز شيء من المستودع الرئيسي قبل التجهيز/);
  assert.equal(await reads(page,'admin_low_stock_draft'),2,'read again when it is asked for');
 },
 async 'two weeks and a month: the pictures of the owner, without another request, and why each quantity'(t){
  const page=await start(t);await enter(page);await propose(page);const before=await page.evaluate(()=>window.calls.length);
  await cover(page,14);
  assert.deepEqual(await amounts(page),{2:17,1:25,3:8,4:3,5:4});assert.match(await said(form(page).locator('[type=submit]')),/57 قطعة/);
  assert.match(await said(line(page,3)),/في الرئيسي 8 قطع فقط: ينقص 11\./);assert.match(await said(line(page,4)),/مبيعاته قليلة ولا تكفي للحساب، فالكمية ترفعه فوق حد المنخفض فقط\./);assert.match(await said(line(page,4)),/لا يُحسب/);
  assert.match(await said(line(page,2)),/نفد الآن وبعدها 14 يومًا/);assert.match(await said(line(page,1)),/يكفي الآن يومًا واحدًا وبعدها 14 يومًا/);assert.match(await said(line(page,3)),/وبعدها 6 أيام/);
  const buy=form(page).locator('[data-rs-rest=buy]');assert.match(await said(buy),/يحتاج شراء لا شيء منه في المستودع الرئيسي، فلم يدخل في المناقلة\. كريم الورد الدمشقي يلزم 16 قطعة/);
  await cover(page,30);assert.deepEqual(await amounts(page),{2:36,1:57,3:8,4:3,5:18,7:8});
  await cover(page,7);assert.deepEqual(await amounts(page),{2:9,1:11,3:8,4:3});
  assert.equal(await page.evaluate(()=>window.calls.length),before);
 },
 async 'the bar moves by its scale alone, in 180 ms, and not at all with reduced motion or from the keyboard'(t){
  const page=await start(t);await enter(page);await propose(page);await cover(page,14);
  assert.deepEqual(await scales(page,3),[.4286,.0714]);
  const move=()=>line(page,3).locator('.rs-add').evaluate(e=>{const c=getComputedStyle(e);return [c.transitionProperty,c.transitionDuration];});
  assert.deepEqual(await move(),['transform','0.18s']);
  const widths=()=>line(page,3).locator('.rs-meter i').evaluateAll(l=>l.map(e=>e.offsetWidth+' '+e.style.width));const was=await widths();
  await line(page,3).locator('[data-rs-step="-1"]').click();assert.equal(await quantity(page,3).inputValue(),'7');assert.deepEqual(await widths(),was);assert.match(await said(line(page,3)),/وبعدها 6 أيام/);
  await quantity(page,3).focus();await page.keyboard.press('ArrowDown');assert.equal((await move())[1],'0s');
  const calm=await start(t,{},{options:{reducedMotion:'reduce'}});await enter(calm);await propose(calm);
  assert.equal(await line(calm,3).locator('.rs-add').evaluate(e=>getComputedStyle(e).transitionDuration),'0s');
 },
 async 'a typed quantity stays when the cover changes, says what was proposed, and goes back to it'(t){
  const page=await start(t);await enter(page);await propose(page);
  await quantity(page,1).fill('20');await cover(page,30);
  assert.equal(await quantity(page,1).inputValue(),'20');assert.match(await said(line(page,1)),/معدّلة باليد إرجاع المقترح: 57/);assert.match(await said(line(page,1)),/وبعدها 11 يومًا/);
  assert.match(await said(form(page).locator('[type=submit]')),/93 قطعة/);
  // What a screen reader is told of the field and of the bar.
  assert.equal(await quantity(page,1).getAttribute('aria-label'),'كمية زيت الأرغان المغربي للشعر والبشرة، معدّلة باليد، المقترح 57');
  assert.equal(await line(page,1).getByRole('img').getAttribute('aria-label'),'يكفي الآن يومًا واحدًا، وبعد المناقلة 11 يومًا، والمدة المطلوبة 30 يومًا');
  await page.waitForFunction(()=>/^المجموع 93 قطعة من 6 منتجات$/.test(document.querySelector('[data-rs-said]').textContent));
  await line(page,1).locator('[data-rs-back]').click();
  assert.equal(await quantity(page,1).inputValue(),'57');assert.equal(await line(page,1).locator('[data-rs-back]').count(),0);assert.equal(await quantity(page,1).evaluate(e=>e===document.activeElement),true);
  // A line that this cover does not need stays while it is typed, and leaves with its quantity.
  await quantity(page,7).fill('5');await cover(page,7);assert.equal(await quantity(page,7).inputValue(),'5');await line(page,7).locator('[data-rs-back]').click();assert.equal(await line(page,7).count(),0);
  // Nothing in it: the product is told apart and the draft is not sent.
  await quantity(page,1).fill('');assert.match(await said(line(page,1)),/المطلوب عدد صحيح/);await form(page).locator('[type=submit]').click();
  assert.equal(await quantity(page,1).evaluate(e=>e===document.activeElement),true);assert.equal(await reads(page,'stock_transfer_action'),0);
  // More than the main warehouse has: said, not refused.
  await quantity(page,3).fill('12');assert.match(await said(line(page,3)),/في الرئيسي 8 قطع فقط: ينقص 4\./);
 },
 async 'the draft is saved as it stands on the screen, opens, and the list says it waits'(t){
  const page=await start(t);await enter(page);await propose(page);await cover(page,14);await quantity(page,2).fill('20');await line(page,4).locator('[data-rs-step="-1"]').click();await quantity(page,4).fill('0');
  await form(page).locator('[type=submit]').dblclick();
  await page.locator('#sheet .detail-status').waitFor();
  const calls=await page.evaluate(()=>window.calls.filter(c=>c[0]==='stock_transfer_action').map(c=>c[1]));assert.equal(calls.length,1,'a double press saves one');
  const {p_id,p_request,...sent}=calls[0];assert.match(p_id,/^[0-9a-f-]{36}$/);assert.match(p_request,/^[0-9a-f-]{36}$/);
  assert.deepEqual(sent,{p_revision:0,p_action:'create',p_payload:{source_id:MAIN,captain_id:uuid(1),note:'كميات محسوبة لأسبوعين حسب البيع، عدا: سيروم فيتامين سي (معدّل باليد)، شامبو الغار الحلبي (ينقصه 11)',
   items:[{product_id:P(2),qty:20},{product_id:P(1),qty:25},{product_id:P(3),qty:8},{product_id:P(5),qty:4}]}});
  await page.getByText('حُفظت المسودة. لا يُحجز شيء قبل التجهيز.').waitFor();assert.match(await said(page.locator('#sheet')),/مناقلة 118.*مسودة/);
  // Back at the list: the draft waits, is counted, and can be opened; nothing is asked for twice.
  await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  await page.waitForFunction(()=>/مناقلة 118 لم تُشحن بعد/.test(document.querySelector('#page .rs-entry')?.innerText||''));
  assert.match(await said(page.locator('#page .rs-entry')),/^مناقلة مقترحة لمنتجين/);
  await propose(page);assert.deepEqual(await amounts(page),{3:1,4:3},'what was asked for is not asked for again: the one more that it lacks, and the product put at 0');assert.match(await said(form(page).locator('.rs-waiting')),/57 قطعة في مناقلات إلى هذا المستودع لم تُشحن بعد\. حُسبت مع المتاح، فلا تُطلب مرتين\./);
  await cover(page,30);assert.match(await said(line(page,1)),/في مناقلة لم تُشحن بعد 25 قطعة، وهي محسوبة هنا/);
  await page.locator('#sheet .sheet-head [data-action=close]').click();await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  await page.locator('#page .rs-entry [data-action=transfer-view]').click();await page.locator('#sheet .detail-status').waitFor();assert.match(await said(page.locator('#sheet')),/مناقلة 118/);
 },
 async 'a save that fails keeps every quantity, and the same press again is the same request'(t){
  const page=await start(t);await enter(page);await propose(page);await quantity(page,2).fill('20');
  await page.evaluate(()=>{window.saveFails='اختر المستودع الرئيسي وكابتناً فعالاً مرتبطاً بمستودع وجهة';});
  await form(page).locator('[type=submit]').click();
  const alert=form(page).locator('[data-rs-error]');await alert.getByText('كابتن').waitFor();
  assert.equal(await quantity(page,2).inputValue(),'20');const again=form(page).locator('[type=submit]');assert.match(await said(again),/^إعادة المحاولة · 42 قطعة$/);
  assert.equal(await form(page).locator('.sheet-body').evaluate(e=>e.inert),false);
  // It was saved and the answer was lost: the server is sent the very same thing.
  await page.evaluate(()=>{window.saveFails='';window.answerLost=true;});await again.click();
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='stock_transfer_action').length===2&&!document.querySelector('#restock-form [type=submit]').disabled);
  await again.click();await page.locator('#sheet .detail-status').waitFor();
  const calls=await page.evaluate(()=>window.calls.filter(c=>c[0]==='stock_transfer_action').map(c=>JSON.stringify(c[1])));
  assert.equal(calls.length,3);assert.equal(new Set(calls).size,1);assert.equal(await page.evaluate(()=>window.transfers.length),1);
 },
 async 'another quantity after a failure is another request of the same transfer'(t){
  const page=await start(t);await enter(page);await propose(page);await page.evaluate(()=>{window.saveFails='انقطع الاتصال بالخادم';});
  await form(page).locator('[type=submit]').click();await form(page).locator('[data-rs-error]').getByText('انقطع').waitFor();await quantity(page,2).fill('3');
  assert.equal(await form(page).locator('[data-rs-error]').innerText(),'');assert.match(await said(form(page).locator('[type=submit]')),/^حفظ المسودة/);
  await page.evaluate(()=>{window.saveFails='';});await form(page).locator('[type=submit]').click();await page.locator('#sheet .detail-status').waitFor();
  const [a,b]=await page.evaluate(()=>window.calls.filter(c=>c[0]==='stock_transfer_action').map(c=>c[1]));assert.equal(a.p_id,b.p_id);assert.notEqual(a.p_request,b.p_request);
 },
 async 'a product and a note are added to the proposal'(t){
  const page=await start(t);await enter(page);await propose(page);
  await form(page).locator('[data-rs-open=add]').click();const field=form(page).locator('[name=product_search]');assert.equal(await field.evaluate(e=>e===document.activeElement),true);
  await field.fill('ورد');const found=form(page).locator('[data-transfer-add]');await found.first().waitFor();
  assert.equal(await found.count(),1,'what must be bought is not offered');assert.deepEqual(await last(page,'admin_inventory_page'),{p_warehouse:MAIN,p_search:'ورد',p_limit:8});
  await found.first().click();assert.equal(await quantity(page,8).inputValue(),'1');assert.equal(await quantity(page,8).evaluate(e=>e===document.activeElement),true);await page.keyboard.type('6');
  assert.match(await said(line(page,8)),/أُضيف باليد/);
  await form(page).locator('[data-rs-open=note]').click();await form(page).locator('[name=note]').fill('اتصال قبل الوصول');
  assert.match(await said(form(page).locator('.rs-auto')),/^يُضاف بعدها: كميات محسوبة لأسبوع حسب البيع/);
  await form(page).locator('[type=submit]').click();await page.locator('#sheet .detail-status').waitFor();
  const {p_payload}=await last(page,'stock_transfer_action');assert.deepEqual(p_payload.items.at(-1),{product_id:P(8),qty:6});
  assert.equal(p_payload.note,'اتصال قبل الوصول · كميات محسوبة لأسبوع حسب البيع، عدا: شامبو الغار الحلبي (ينقصه 1)، غسول الشاي الأخضر (مبيعات قليلة)، ماء الورد المقطر (أُضيف باليد)');
 },
 async 'leaving with typed quantities is asked about, and Back returns to the same row, filter and place'(t){
  for(const size of [DESK,PHONE]){
   const page=await start(t,{many:40},{size});await enter(page);
   if(size===PHONE){await page.locator('#page [data-popover=stock-filters]>summary').click();await page.locator('#page [data-stock-field=availability]').selectOption('short');await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_stock_runout').at(-1)[1].p_state==='short');await page.keyboard.press('Escape');}
   else{await page.locator('#page [data-stock-field=availability]').selectOption('short');await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_stock_runout').at(-1)[1].p_state==='short');}
   await page.waitForFunction(()=>!document.querySelector('#page .paged[aria-busy]')&&document.querySelectorAll('#page [data-stock-row]').length===45);
   if(size===PHONE)await page.evaluate(()=>scrollTo(0,900));else await page.locator('#page .stock-data').evaluate(e=>{e.scrollTop=500;});
   const place=()=>page.evaluate(()=>[Math.round(scrollY),document.querySelector('#page .stock-data')?.scrollTop]),was=await place();
   if(size===PHONE)await page.evaluate(()=>document.querySelector('#page [data-action=transfer-low]').click());else await fill(page).click();
   await form(page).waitFor();await quantity(page,1).fill('9');
   await page.goBack();const ask=page.locator('#confirm[open]');await ask.waitFor();await ask.locator('button').filter({hasText:/متابعة|بقاء|رجوع/}).first().click();
   await page.waitForFunction(()=>!document.querySelector('#confirm').open);assert.equal(await quantity(page,1).inputValue(),'9','nothing typed is lost');
   await page.goBack();await ask.waitFor();await ask.getByRole('button',{name:'مغادرة'}).click();await page.waitForFunction(()=>!document.querySelector('#sheet').open);
   assert.equal(await page.evaluate(()=>location.hash),'#stock');assert.equal(await rows(page).count(),45);assert.deepEqual(await place(),was);assert.equal((await last(page,'admin_stock_runout')).p_state,'short');
   // A cover that was only looked at is no loss.
   if(size===DESK){await propose(page);await cover(page,30);await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').open);assert.equal(await ask.count(),0);}
  }
 },
 async 'several captains: one is chosen before it is saved'(t){
  const page=await start(t,{captains:2});await enter(page);await propose(page);const who=form(page).locator('[name=captain_id]');
  assert.equal(await who.inputValue(),'');await form(page).locator('[type=submit]').click();
  await form(page).getByText('يلزم اختيار الكابتن الذي يستلمها.').waitFor();assert.equal(await who.evaluate(e=>e===document.activeElement),true);assert.equal(await reads(page,'stock_transfer_action'),0);
  await who.selectOption(uuid(2));await form(page).locator('[type=submit]').click();await page.locator('#sheet .detail-status').waitFor();assert.equal((await last(page,'stock_transfer_action')).p_payload.captain_id,uuid(2));
 },
 async 'nothing short, few sales, no captain and a proposal that a draft has filled'(t){
  const page=await start(t,{full:true});await enter(page);assert.equal(await page.locator('#page .rs-entry').count(),0);assert.equal(await fill(page).count(),0);
  const few=await start(t,{few:true});await enter(few);assert.match(await said(few.locator(`#page [data-stock-row="${P(2)}"]`)),/طلبات قليلة لا تكفي للحساب/);
  await propose(few);assert.deepEqual(await amounts(few),{2:4,1:1,3:2,4:3});await cover(few,30);assert.deepEqual(await amounts(few),{2:4,1:1,3:2,4:3},'a cover changes nothing without sales');assert.equal(await form(few).locator('.rs-meter:visible').count(),0);
  const alone=await start(t);await enter(alone);await alone.evaluate(()=>{window.draftMore={captains:[]};});await fill(alone).click();await alone.locator('#sheet').getByText('لا كابتن مرتبط بـمستودع حلب').waitFor();
  const waits=await start(t,{waiting:true});await enter(waits);assert.match(await said(waits.locator('#page .rs-entry')),/مناقلة 117 لم تُشحن بعد/);await propose(waits);assert.equal((await amounts(waits))[2],5);
 },
 async 'more than 150 products: the most urgent enter, and the rest are named'(t){
  const page=await start(t,{many:160});await enter(page);assert.match(await said(page.locator('#page .rs-entry')),/^مناقلة مقترحة لـ150 منتجًا/);await propose(page);
  assert.equal(await form(page).locator('[data-rs-line]').count(),150);assert.match(await said(form(page)),/المناقلة تتسع لـ150 منتجًا: دخل فيها الأقرب نفادًا، وبقي 14 منتجًا لمناقلة تالية\./);
  await form(page).locator('[type=submit]').click();await page.locator('#sheet .detail-status').waitFor();const {items,note}=(await last(page,'stock_transfer_action')).p_payload;assert.equal(items.length,150);assert.match(note,/بقي 14 منتجًا لمناقلة تالية$/);
 },
 async 'sachets in unopened boxes of the main warehouse wait for a box to be opened, and are not bought'(t){
  const page=await start(t,{packs:true});await enter(page);assert.match(await said(page.locator('#page .rs-entry')),/ومنتج واحد يحتاج شراء، ومنتج واحد في علب لم تُفتح$/);await propose(page);
  assert.match(await said(form(page).locator('[data-rs-rest=open]')),/يلزم فتح علب أولًا.*ظرف القهوة الخضراء يلزم 13 قطعة · في العلب 40/);assert.doesNotMatch(await said(form(page).locator('[data-rs-rest=buy]')),/القهوة/);
 },
 async 'a box is opened from the list of the days'(t){
  const page=await start(t,{packs:true});await page.evaluate(()=>{const g=window.goods.find(x=>x.pack_of);g.openable=90;});await enter(page);
  const row=page.locator(`#page [data-stock-row="${P(20)}"]`);assert.match(await said(row),/داخل العلب 90 ظرفًا/);await row.locator('[data-action=inventory-pack]').click();
  await page.locator('#pack-form').waitFor();assert.equal((await last(page,'admin_inventory_page')).p_search,P(20));assert.match(await said(page.locator('#sheet')),/علبة القهوة الخضراء/);
 },
 async '«ينفد قريبًا» has the same button for the warehouse chosen in it'(t){
  const page=await start(t);await page.locator('#page [data-action=stock-view][data-value=runout]').click();await page.locator('#page [data-runout-row]').first().waitFor();assert.equal(await fill(page).count(),0);
  await page.locator('#page [data-runout-field=warehouse]').selectOption(W1);await fill(page).waitFor();
  assert.match(await said(page.locator('#page .rs-entry')),/^مناقلة مقترحة لـ4 منتجات ومنتج واحد يحتاج شراء$/);await propose(page);assert.equal((await amounts(page))[2],9);
 },
 async 'who may not write the transfers reads the days and is offered no transfer; who may write them alone is'(t){
  const page=await start(t,{access:{role:'staff',perms:['console:stock:read']}});await enter(page);assert.equal(await page.locator('#page .rs-table').count(),1);assert.equal(await fill(page).count(),0);assert.equal(await page.locator('#page .rs-entry').count(),0);
  const both=await start(t,{access:{role:'staff',perms:['console:stock:read','console:transfers:write']}});await enter(both);await propose(both);await form(both).locator('[type=submit]').click();await both.locator('#sheet .detail-status').waitFor();
 },
 async 'an account of the transfers alone reads the proposal and saves it'(t){
  const page=await start(t,{access:{role:'staff',perms:['console:transfers:write']}},{hash:'transfers'});
  // The buttons that reach it for this account stand elsewhere (the home page, a request of supply): the same action is asked for here.
  await page.locator('#page .page-heading').waitFor();await page.evaluate(w=>{const b=document.createElement('button');b.dataset.action='transfer-low';b.dataset.value=w;b.textContent='مناقلة';document.querySelector('#page').prepend(b);b.click();},W1);await form(page).waitFor();
  assert.deepEqual(await amounts(page),{2:9,1:11,3:8,4:3});await form(page).locator('[type=submit]').click();await page.locator('#sheet .detail-status').waitFor();
  assert.equal((await last(page,'stock_transfer_action')).p_payload.items.length,4);assert.equal(await reads(page,'admin_stock_runout'),0,'the days of the warehouses are not hers to read');
 },
 async 'an older server keeps the console as it was'(t){
  for(const arg of [{old:true},{plain:true}]){
   const page=await start(t,arg);await enter(page);
   assert.equal(await page.locator('#page .rs-table').count(),0);assert.equal(await page.locator('#page th',{hasText:'يكفي'}).count(),0);
   assert.deepEqual(await page.locator('#page [data-stock-field=sort] option').allTextContents(),['الاسم','الأكثر توفرًا','آخر حركة']);
   assert.equal(await said(page.locator('#page .warehouse-counts [data-action=transfer-low]')),'مناقلة للمنخفض');assert.equal((await last(page,'admin_inventory_page')).p_sort,'name');
   await fill(page).click();await page.locator('#sheet [data-transfer-form]').waitFor();assert.equal(await form(page).count(),0);assert.equal(await page.locator(`#sheet [data-transfer-line="${P(2)}"] input`).inputValue(),'4');
   assert.equal(await reads(page,'admin_stock_runout'),arg.old?1:0);
  }
 },
 async 'the draft or the list that could not be read'(t){
  const page=await start(t);await page.evaluate(()=>{window.draftFails=true;});await enter(page);
  assert.equal(await page.locator('#page .rs-table').count(),1,'the days stay');assert.equal(await said(fill(page)),'مناقلة للمنخفض');
  await fill(page).click();const again=page.locator('#sheet [role=alert] ~ [data-action=transfer-low]');await again.waitFor();await page.evaluate(()=>{window.draftFails=false;});await again.click();await form(page).waitFor();
  await page.locator('#sheet .sheet-head [data-action=close]').click();await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  await page.evaluate(()=>{window.fails=true;});await page.locator('#page [data-stock-search]').fill('سيروم');const retry=page.locator('#page .inventory-status [data-action=inventory-retry]');await retry.waitFor();assert.equal(await rows(page).count(),0);
  await page.evaluate(()=>{window.fails=false;});await retry.click();await rows(page).first().waitFor();assert.deepEqual(await names(page),[P(2)]);assert.match(await said(page.locator('#page .rs-entry')),/لـ4 منتجات/);
 },
 async 'a stock that changes by itself is read in the same list, in its place'(t){
  const page=await start(t);await enter(page);const before=await names(page),n=await reads(page,'admin_inventory_page');
  await page.evaluate(id=>{const g=window.goods.find(x=>x.id===id);g.available=1;window.signal('stock','stock','00000000-0000-4000-8000-000000000003');},P(5));
  await page.waitForFunction(id=>/^1 · منخفض/.test(document.querySelector(`#page [data-stock-row="${id}"] td:nth-child(5)`).innerText.trim()),P(5));
  assert.deepEqual(await names(page),before);assert.equal(await reads(page,'admin_inventory_page'),n);
  await page.waitForFunction(()=>/^مناقلة مقترحة لـ5 منتجات/.test(document.querySelector('#page .rs-entry').innerText));
 },
 async 'the pages of the list leave out what was never stocked'(t){
  const page=await start(t,{many:44});await enter(page);assert.equal(await rows(page).count(),50);await page.locator('#page [data-action=inventory-page][data-value=next]').click();
  await page.waitForFunction(()=>document.querySelectorAll('#page [data-stock-row]').length===2);assert.equal((await last(page,'admin_stock_runout')).p_offset,50);assert.doesNotMatch(await said(page.locator('#page .stock-data')),/لم يصل/);
 },
 async 'a phone: cards, the button over the bottom bar, the proposal over the whole screen, from 320 px and with large text'(t){
  for(const [size,scale] of [[{width:320,height:640},1],[PHONE,1],[PHONE,2]]){
   const page=await start(t,{},{size});if(scale>1)await page.addStyleTag({content:`html{font-size:${scale*100}%}`});await enter(page);
   const label=size.width+'x'+scale;await settled(page);assert.equal(await wide(page),0,label);
   assert.match(await said(page.locator(`#page [data-stock-row="${P(1)}"]`)),/زيت الأرغان.*المتاح 3.*يكفي يومًا واحدًا/);assert.match(await said(page.locator(`#page [data-stock-row="${P(2)}"]`)),/نفد.*يُباع 1\.2 يوميًا/);
   const box=await fill(page).boundingBox(),bar=await page.locator('.tabbar').boundingBox();assert.ok(box.height>=44&&box.y+box.height<=bar.y+1&&box.y>size.height/2,label+' '+JSON.stringify([box,bar]));
   await propose(page);await cover(page,14);await quantity(page,1).fill('20');
   const sheet=await page.locator('#sheet').boundingBox();assert.deepEqual([Math.round(sheet.x),Math.round(sheet.width),Math.round(sheet.height)],[0,size.width,size.height]);
   assert.equal(await page.locator('#sheet').evaluate(e=>e.scrollWidth-e.clientWidth),0,label);
   for(const b of await form(page).locator('button:visible,input[type=number]:visible,.offer-seg-opt').all()){const r=await b.evaluate(e=>{const b=e.getBoundingClientRect();return [b.width,b.height,b.left,b.right,e.scrollWidth-e.clientWidth];});assert.ok(r[0]>=44&&r[1]>=43.5&&r[2]>=-.5&&r[3]<=size.width+.5&&r[4]<=1,label+' '+await b.evaluate(e=>e.outerHTML.slice(0,90))+r);}
   assert.ok(await quantity(page,1).evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>=16));
   const save=await form(page).locator('[type=submit]').boundingBox();assert.ok(save.y+save.height<=size.height,label+': the action is in reach');
  }
 },
 async 'a desk: every number the quantity is built on, no sideways page at 1024, the keyboard alone, and words that can be read'(t){
  for(const width of [1024,1440,1920]){
   const page=await start(t,{},{size:{width,height:900}});await enter(page);await settled(page);assert.equal(await wide(page),0);assert.equal(await page.locator('#page .rs-table').evaluate(e=>e.scrollWidth-e.clientWidth<=1),true,width+': the table fits');
   if(width===1440)assert.deepEqual(await weakText(page,'#page .rs-entry,#page .rs-table tbody tr'),[]);
   await fill(page).focus();await page.keyboard.press('Enter');await form(page).waitFor();
   assert.deepEqual((await form(page).locator('.rs-head span').allInnerTexts()),['المنتج','يُباع يوميًا','المتاح','في الطريق','في الرئيسي','الكمية المقترحة','كم يكفي']);
   assert.deepEqual(await line(page,1).locator('.rs-cell').evaluateAll(l=>l.map(e=>e.lastChild.textContent)),['2','3','—','140']);
   assert.equal(await page.locator('#sheet').evaluate(e=>e.scrollWidth-e.clientWidth),0);
   if(width!==1440)continue;
   await form(page).locator('[name=cover]:checked').focus();await page.keyboard.press('ArrowLeft');assert.equal(await form(page).locator('[name=cover]:checked').inputValue(),'14');assert.equal(await quantity(page,2).inputValue(),'17');
   await page.keyboard.press('Tab');await page.keyboard.press('Tab');assert.equal(await quantity(page,2).evaluate(e=>e===document.activeElement),true);await page.keyboard.type('5');
   await quantity(page,2).fill('4');assert.deepEqual(await weakText(page,'#restock-form'),[]);
   await quantity(page,2).focus();await page.keyboard.press('Enter');await page.locator('#sheet .detail-status').waitFor();assert.equal(await reads(page,'stock_transfer_action'),1);
  }
 },
};
// The pictures of the work are taken from the same server (nothing runs here when this file is read by another).
if(require.main===module)for(const [name,run] of Object.entries(journeys))test(name,run);
module.exports={server,start,enter,propose,quantity,line,cover,form,fill,rows,W1,MAIN,W3,P};
