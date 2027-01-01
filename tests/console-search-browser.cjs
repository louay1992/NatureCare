// The searches of the console: a result of the quick search answers «وين طلبي؟» in its own line, and what is pasted in any
// search box is asked for as it was pasted: node tests/console-search-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,weakText,DESK,PHONE,uuid}=require('./console-live-harness.cjs');
const NOON={time:'2026-12-27T09:00:00Z'}; // a Sunday, noon in Damascus
const postponed=(day,confirmed)=>({id:uuid(400),deliver_from:day+'T11:00:00Z',deliver_to:day+'T14:00:00Z',remind_at:day+'T10:00:00Z',confirmed,reason:'no_answer',outcome:null,postpone_count:1,version:1});
const LONG='مؤسسة الياسمين الدمشقي للعناية الطبيعية ومستحضرات البشرة والشعر';
/** The orders of one customer as admin_search answers them since 20261231032000_quick_search_answer.sql. */
const ORDERS=[
 {order_no:905,customer:'هبة قاسم',status:'in_delivery',captain:'سامي',total:1250000,created_at:'2026-12-26T09:00:00Z',postponed:postponed('2026-12-28',true)},
 {order_no:904,customer:'هبة قاسم',status:'no_answer',captain:'عبد الرحمن الأحمد المصطفى',total:300,created_at:'2026-12-24T09:00:00Z',postponed:postponed('2026-12-26',false)},
 {order_no:903,customer:LONG,status:'in_delivery',captain:'نور',total:105,created_at:'2026-12-20T09:00:00Z',postponed:null},
 {order_no:902,customer:'هبة قاسم',status:'new',captain:null,total:200,created_at:'2026-12-19T09:00:00Z',postponed:null},
 {order_no:901,customer:'هبة قاسم',status:'delivered',captain:'سامي',total:99,created_at:'2025-12-26T09:00:00Z',postponed:null},
].map(o=>({id:uuid(o.order_no),phone:'0933000001',currency:'ل.س',...o}));
/** A server that finds `orders` for whatever is asked. */
const server=orders=>({setup:orders=>{window.replies={admin_search:()=>({orders,products:[],people:[],teams:[]})};},arg:orders,clock:NOON});
const said=place=>place.evaluate(el=>el.innerText.replace(/\s+/g,' ').trim());
const line=(page,n)=>page.locator(`#search-results [data-value="order:${uuid(n)}"]`);
const orders=page=>page.locator('#search-results [data-value^="order:"]').evaluateAll(rows=>rows.map(r=>/#(\d+)/.exec(r.textContent)[1]));
async function ask(page,typed){
 const field=page.locator('#global-search');
 if(!await field.isVisible()){await page.locator('.topbar [data-action="search"]').first().waitFor({state:'attached'});await page.keyboard.press('Control+k');}
 await field.fill('');await field.fill(typed);
}

describe('what a search finds',{concurrency:2},()=>{
test('the line of an order says where it is: its state and appointment, its captain, its amount and its day',async t=>{
 for(const size of [DESK,PHONE,{width:320,height:640}]){
  const page=await open(t,'home',{size,...server(ORDERS)});await ask(page,'هبه');await line(page,905).waitFor();
  assert.deepEqual(await orders(page),['905','904','903','902','901'],'newest first');
  const has=async(n,...parts)=>{const text=await said(line(page,n));for(const part of parts)assert.ok(text.includes(part),`#${n} at ${size.width}: «${part}» in «${text}»`);return text;};
  await has(905,'#905 · هبة قاسم','قيد التوصيل','مؤجل إلى الغد، من 2 إلى 5','سامي','1,250,000 ل.س','26 كانون الأول','0933000001');
  await has(904,'لم يرد','فات موعد التأجيل: أمس من 2 إلى 5','عبد الرحمن الأحمد المصطفى','300 ل.س');
  assert.doesNotMatch(await has(903,'قيد التوصيل','نور'),/مؤجل|موعد/);
  // Nobody carries it: said once, whether by its state or beside it.
  assert.equal((await has(902)).match(/بلا كابتن/g).length,1);
  // An order of last year does not look like yesterday's.
  await has(901,'تم التسليم','26 كانون الأول 2025');
  const cut=await page.evaluate(()=>[...document.querySelectorAll('#command .search-row :is(.status-pill,.flag,.nc-amount,time)')].filter(el=>{const b=el.getBoundingClientRect(),r=el.closest('button').getBoundingClientRect();return el.scrollWidth>el.clientWidth+1&&el.clientWidth||b.left<r.left-1||b.right>r.right+1;}).map(el=>el.textContent));
  assert.deepEqual(cut,[],'nothing of the answer is cut at '+size.width);
  assert.equal(await page.locator('#command').evaluate(d=>d.scrollWidth-d.clientWidth),0);
  // Two rows on a phone: who and in what state, then the rest. An appointment has a row of its own.
  if(size===PHONE){
   await ask(page,'+963 933 000 001');await line(page,905).waitFor();
   const heights=await page.evaluate(()=>[...document.querySelectorAll('.order-found')].map(a=>[...new Set([a.querySelector('b'),a.querySelector('.flag'),...a.querySelectorAll('small>span')].filter(Boolean).map(el=>Math.round(el.getBoundingClientRect().top)))].length));
   assert.deepEqual(heights,[3,3,2,2,2]);
  }
 }
});

test('an older server says less, and the line shows what there is',async t=>{
 // The six fields before that migration, of an order this page holds as well and of one it does not.
 const page=await open(t,'home',{setup:()=>{
  window.replies={admin_search:()=>({orders:[
   {id:'00000000-0000-4000-8000-000000000160',order_no:160,customer:'زبون 160',phone:'0933000160',status:'assigned',total:265},
   {id:'00000000-0000-4000-8000-000000000007',order_no:7,customer:'زبون قديم',phone:'0933000007',status:'delivered',total:90}],products:[],people:[],teams:[]})};
 },clock:NOON});
 await ask(page,'زبون');await line(page,7).waitFor();
 assert.equal(await said(line(page,7)),'#7 · زبون قديم تم التسليم 90 ل.س 0933000007');
 const known=await said(line(page,160));for(const part of ['مسند','سامي','265 ل.س','29 تشرين الثاني'])assert.ok(known.includes(part),part+' in '+known);
 assert.deepEqual(await orders(page),['160','7']);
 assert.doesNotMatch(await page.locator('#search-results').innerText(),/undefined|null|NaN|بلا كابتن|Invalid/);
});

test('the number of the customer stands in the line unless it is the one that was asked for',async t=>{
 const page=await open(t,'home',server(ORDERS)),number=line(page,905).locator('.contact-number');
 for(const [typed,shown] of [['+963 933 000 001',0],['٠٩٣٣٠٠٠٠٠١',0],['0933-000-001',0],['\u202a+963933000001\u202c',0],['هبه',1],['#905',1],['0933',1]]){
  await ask(page,typed);await line(page,905).waitFor();
  assert.equal(await number.count(),shown,typed);assert.equal(await page.locator('#global-search').inputValue(),typed);
 }
 // The number that was asked for comes first whatever is newer.
 await ask(page,'903');await line(page,903).waitFor();assert.deepEqual(await orders(page),['903','905','904','902','901']);
});

test('with the keyboard alone an order is found, called about and opened',async t=>{
 const page=await open(t,'home',server(ORDERS)),at=()=>page.evaluate(()=>{const a=document.activeElement;return a.id||a.dataset.value||a.getAttribute('href');});
 const row=n=>'order:'+uuid(n),press=async(key,where)=>{await page.keyboard.press(key);assert.equal(await at(),where,key);};
 await ask(page,'هبه');await line(page,905).waitFor();
 await press('ArrowDown',row(905));await press('ArrowDown',row(904));
 // The call is beside the line: on the left, and with Tab.
 await press('ArrowLeft','tel:+963933000001');await press('ArrowRight',row(904));
 await press('Tab','tel:+963933000001');
 assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'اتصال بالزبون هبة قاسم');
 await press('ArrowDown',row(903));await press('ArrowUp',row(904));await press('Home',row(905));await press('End',row(901));await press('Home',row(905));
 await press('ArrowUp','global-search');
 await press('ArrowDown',row(905));await page.keyboard.press('Enter');await page.locator('#command').waitFor({state:'hidden'});
 await page.waitForFunction(id=>calls.some(c=>c[0]==='admin_order_details'&&c[1].p_order===id),uuid(905));
});

test('until the server answers nothing is «not found», and when it cannot the search is asked again',async t=>{
 const page=await open(t,'home',{setup:()=>{window.replies={admin_search:()=>new Promise((yes,no)=>{window.found=yes;window.failed=no;})};}});
 const box=page.locator('#search-results'),none=box.getByText('لا نتائج مطابقة'),asked=n=>page.waitForFunction(n=>calls.filter(c=>c[0]==='admin_search').length===n,n);
 await ask(page,'كلمة نادرة');await asked(1);
 await box.getByText('جارٍ البحث…').waitFor();assert.equal(await none.count(),0);
 await page.evaluate(()=>found({orders:[],products:[],people:[],teams:[]}));await none.waitFor();
 assert.equal(await box.getByText('جارٍ البحث…').count(),0);
 await ask(page,'كلمة أخرى');await asked(2);await page.evaluate(()=>failed(Error('x')));
 await box.getByRole('alert').getByText('تعذّر إكمال البحث.').waitFor();assert.equal(await none.count(),0);
 await box.getByRole('button',{name:'إعادة المحاولة'}).click();await asked(3);
 assert.equal(await page.locator('#global-search').inputValue(),'كلمة أخرى');
 await page.evaluate(order=>found({orders:[order],products:[],people:[],teams:[]}),ORDERS[0]);await line(page,905).waitFor();
 // What this page found is there at once, and the answer does not take the focus from the line or from its call.
 const at=()=>page.evaluate(()=>document.activeElement.closest('.search-row')?.querySelector('button').dataset.value+' '+document.activeElement.localName);
 for(const [i,key] of ['ArrowRight','ArrowLeft'].entries()){
  await ask(page,'زبون 15'+i);await asked(4+i);await line(page,150+i).waitFor();
  await page.keyboard.press('ArrowDown');await page.keyboard.press(key);const held=await at();assert.match(held,i?/ a$/:/ button$/);
  await page.evaluate(order=>found({orders:[order],products:[],people:[],teams:[]}),{...ORDERS[0],id:uuid(150+i),order_no:150+i});
  await line(page,150+i).getByText('هبة قاسم').waitFor();assert.equal(await at(),held);
 }
 // With something found on this page already, a failure is said under it.
 await ask(page,'زبون 160');await asked(6);await page.evaluate(()=>failed(Error('x')));
 await box.getByText('بعض مصادر البحث غير متاحة حاليًا.').waitFor();assert.ok(await line(page,160).isVisible());
 // No more of them than the server will bring, so that nothing under the finger goes away when it answers.
 await ask(page,'زبون');await asked(7);await line(page,160).waitFor();
 assert.deepEqual(await orders(page),['160','159','158','157','156','155']);assert.ok(await box.getByRole('button',{name:/كل الطلبات المطابقة/}).isVisible());
});

test('until the server says when an order goes out its line says that this is being read, and the answer moves nothing',async t=>{
 for(const size of [PHONE,{width:320,height:640},DESK]){
  const page=await open(t,'home',{size,clock:NOON,setup:()=>{window.replies={admin_search:()=>new Promise((yes,no)=>{window.found=yes;window.failed=no;}),
   admin_financial_people:()=>({rows:[{id:'s1',person_type:'captain',role:'captain',name:'زبون سامي'}]})};}});
  const asked=n=>page.waitForFunction(n=>calls.filter(c=>c[0]==='admin_search').length===n,n),box=page.locator('#search-results');
  await ask(page,'زبون');await asked(1);await line(page,159).waitFor();
  // What another question brings first stands under them.
  await box.getByText('كشف الحركات · كابتن').waitFor();
  await page.locator('#command').evaluate(d=>Promise.allSettled(d.getAnimations().map(x=>x.finished)));
  const places=()=>page.locator('#search-results [data-value^="order:"]').evaluateAll(all=>all.map(x=>x.dataset.value+' '+Math.round(x.getBoundingClientRect().top))),before=await places();
  assert.equal(before.length,6);
  const states=await page.locator('#search-results .order-found').evaluateAll(all=>all.map(x=>[x.querySelector('.status-pill').textContent.trim(),x.querySelector('.order-due')?.textContent??'']));
  assert.ok(states.some(([,due])=>due));for(const [state,due] of states)assert.equal(due,/بلا كابتن|جديد|تم التسليم|ملغى|مرتجع/.test(state)?'':'جارٍ قراءة الموعد…',state);
  // The answer has them in another order, with one appointment among them, and brings an account and a product too.
  await page.evaluate(([ids,at])=>found({orders:ids.map((id,i)=>({id,order_no:Number(id.slice(-3)),customer:'زبون '+Number(id.slice(-3)),phone:'0933000001',status:server.order(Number(id.slice(-3))).status,captain:'سامي',total:200,created_at:'2026-12-20T09:00:00Z',postponed:i===2?at:null})).reverse(),
   products:[{id:'p1',name:'زبون الورد'}],people:[{id:'u1',role:'captain',name:'زبون سامي',phone:'0933000009'}],teams:[]}),[before.map(v=>v.slice(6,42)),postponed('2026-12-28',true)]);
  await box.getByText('مؤجل إلى الغد، من 2 إلى 5').waitFor();assert.deepEqual(await places(),before,'no line moved at '+size.width);
  assert.equal(await box.getByText('جارٍ قراءة الموعد…').count(),0);
  assert.deepEqual((await box.locator('h3').allTextContents()).map(x=>x.split(' ')[0]),['الطلبات','المنتجات','الحسابات','السجلات']);
  // The answer does not come: each line says so, with another try beside the name of the group.
  await ask(page,'زبون 14');await asked(2);await line(page,149).waitFor();const held=await places();await page.evaluate(()=>failed(Error('x')));
  await line(page,149).getByText('تعذّرت قراءة الموعد').waitFor();assert.deepEqual(await places(),held,'the failure moves nothing at '+size.width);
  const retry=box.locator('h3').getByRole('button',{name:'إعادة المحاولة'});await retry.click();await asked(3);
  await line(page,149).getByText('جارٍ قراءة الموعد…').waitFor();assert.equal(await retry.count(),0);
 }
});

test('six orders are the most it shows, and the rest are one press away in the orders',async t=>{
 const six=[...ORDERS,{...ORDERS[4],id:uuid(900),order_no:900}],page=await open(t,'home',server(six));
 await ask(page,'هبه');const all=page.getByRole('button',{name:/كل الطلبات المطابقة/});await all.waitFor();
 assert.equal(await said(page.locator('.nc-result-group').filter({has:all}).locator('h3')),'الطلبات أول 6','more of them than it shows');
 await all.click();await page.locator('#command').waitFor({state:'hidden'});
 assert.equal(await page.locator('[data-order-filter="search"]').inputValue(),'هبه');
 await page.waitForFunction(()=>calls.some(c=>c[0]==='admin_order_directory'&&c[1].p_filters.search==='هبه'));
 await page.evaluate(five=>{replies.admin_search=()=>({orders:five,products:[],people:[],teams:[]});},ORDERS);
 await ask(page,'قاسم');await line(page,905).waitFor();assert.equal(await all.count(),0);
});

test('an account of some sections gets the same line from the orders it may read',async t=>{
 const rows=ORDERS.map(({customer,phone,captain,...o})=>({...o,customer_name:customer,customer_phone:phone,captain,captain_id:captain&&uuid(1)}));
 const page=await open(t,'orders',{setup:rows=>{
  window.access={role:'staff',perms:['console:orders:read']};
  window.replies={admin_order_directory:()=>({total:40,amount:0,offset:0,limit:8,rows,facets:{}})};
 },arg:rows,clock:NOON});
 await page.locator('#page [data-row-order]').first().waitFor();await ask(page,'هبه');await line(page,905).waitFor();
 const text=await said(line(page,905));for(const part of ['قيد التوصيل','مؤجل إلى الغد، من 2 إلى 5','سامي','1,250,000 ل.س'])assert.ok(text.includes(part),part+' in '+text);
 assert.ok(await page.getByRole('button',{name:/كل الطلبات المطابقة/}).isVisible());
 assert.equal(await page.evaluate(()=>calls.filter(c=>c[0]==='admin_search').length),0,'only the full administration may ask that');
});

test('the words of a result are read in every style',async t=>{
 const page=await open(t,'home',server(ORDERS));await ask(page,'هبه');await line(page,905).waitFor();
 assert.equal(await page.locator('#command .search-row').count(),ORDERS.length);
 assert.deepEqual(await weakText(page,'#command .search-row'),[]);
});

/** One record in each list, found by `finds` alone, and the number of times it was asked. */
const searched=(rpc,answer)=>({setup:([rpc,answer])=>{
 window.finds=[];
 const typed=a=>a.p_filters?.search??a.p_search??'';
 window.replies={[rpc]:a=>finds.includes(typed(a))||!typed(a)?answer:{...answer,rows:[],total:0},
  admin_shipping_overview:()=>({companies:[],officers:[]}),
  admin_products:()=>[],admin_inventory_warehouses:()=>[{id:uuid(3),name:'مستودع المزة',province:'دمشق',captains:'سامي',main:true,products:1,low:0}]};
 window.sent=()=>calls.filter(c=>c[0]===rpc).map(c=>typed(c[1]));
},arg:[rpc,answer]});
const one=row=>({total:1,offset:0,limit:50,rows:[row]});
const PHONES=['+963 933 000 005','\u202a+963 933 000 005\u202c','٠٩٣٣٠٠٠٠٠٥','0933-000-005'];
const customer={id:uuid(5),order_no:5,customer_name:'هبة قاسم',customer_phone:'0933000005',status:'in_delivery',created_at:'2026-12-26T09:00:00Z',captain_id:uuid(1),captain:'سامي',total:105};
const LISTS=[
 {name:'orders',field:'[data-order-filter="search"]',row:'#page [data-row-order]',typed:[...PHONES,'#5','٥','هبه'],rpc:'admin_order_directory',answer:{...one(customer),amount:105,facets:{all:1}}},
 {name:'teams',field:'[data-teams-search]',row:'#page .teams-table tbody tr',typed:['#5','هبه'],rpc:'admin_team_directory',
  answer:{...one({id:uuid(5),team_no:5,name:'فريق هبة',code:'TEAM0005',active:true,margin:10,capacity:100,marketers:3,pending:0}),summary:{teams:1,active:1,approved:3,pending:0,capacity:100}}},
 {name:'staff',field:'[data-users-search]',row:'#page .users-table tbody tr',typed:[...PHONES,'هبه'],rpc:'admin_user_directory',older:true,
  answer:{...one({id:uuid(5),name:'هبة قاسم',phone:'0933000005',active:true,linked:true,warehouse:'مستودع المزة',areas:2,delivered:5,due:0}),role:'captain',counts:{captain:1}}},
 {name:'stock',field:'[data-stock-search]',row:'#page .panel tbody tr',typed:['زيت الارغان','#5','كريم ٥٠'],rpc:'admin_inventory_page',start:page=>page.locator('[data-action="inventory-warehouse"]').first().click(),
  answer:one({product_id:uuid(5),name:'زيت الأرغان',code:'SKU5',category:'عناية',qty:50,reserved:2,available:48,stock_state:'ok',last_movement:null})},
 {name:'shipping',field:'[data-ship-filter="search"]',row:'#page tbody tr',typed:[...PHONES,'#5','٥','هبه'],rpc:'admin_shipping_orders',
  answer:one({...customer,stage:'in_transit',waybill_no:'ZJ-1',cod_state:'not_due',cod_amount:1,owed_amount:1,items_total:1,delivery_fee:1,collection_fee:1,company_id:'c',company_name:'زاجل',officer_name:'سامي',province:'حلب',area:'الشهباء'})},
];
for(const {name,field,row,typed,rpc,answer,start,older} of LISTS)test('what is pasted in the search of «'+name+'» is sent as it stands, stays in the field and brings its record',async t=>{
 const page=await open(t,name,searched(rpc,answer)),box=page.locator(field),found=page.locator(row).filter({hasText:/هبة|الأرغان/}).first();
 await start?.(page);await box.waitFor();
 for(const text of typed)for(const plain of older&&text!=='هبه'?[text,'0933000005']:[text]){
  // The list is emptied first, so that the record seen next is the answer to this text.
  await page.evaluate(()=>{finds=[];});await box.fill('لا أحد');await found.waitFor({state:'detached'});
  await page.evaluate(plain=>{finds=[plain];calls.length=0;},plain);await box.fill(text);await found.waitFor();
  assert.deepEqual(await page.evaluate(()=>sent()),plain===text?[text]:[text,plain],text);
  assert.equal(await box.inputValue(),text,'the field keeps it');
 }
});

test('a number pasted with its spaces reads from its + to its end in the field',async t=>{
 const page=await open(t,'orders'),box=page.locator('[data-order-filter="search"]'),copy=page.locator('#field-copy');await box.waitFor();
 for(const field of [box,page.locator('#global-search')]){
  if(field!==box)await ask(page,'');
  // A copy in the same place: the list draws its own field again when an answer comes.
  await field.evaluate(el=>{document.querySelector('#field-copy')?.remove();const copy=el.cloneNode();for(const {name} of [...copy.attributes])if(name.startsWith('data-'))copy.removeAttribute(name);
   copy.id='field-copy';copy.style.cssText='position:fixed;top:0;left:0;width:260px;height:44px;z-index:9;transition:none';el.closest('#main,#command').append(copy);});
  const seen=async text=>{await copy.evaluate((el,text)=>{el.value=text;},text);return copy.screenshot({animations:'disabled'});};
  // The same number inside marks that say «left to right» is how it must look.
  const right=await seen(PHONES[1]);assert.ok(right.equals(await seen(PHONES[1])),'the picture itself holds still');
  assert.ok(right.equals(await seen(PHONES[0])),'as it was pasted');assert.ok(!right.equals(await seen('933 000 005')));
  assert.equal(await field.evaluate(el=>getComputedStyle(el).textAlign),'right');
 }
 // The orders repeat it in the chip of the search: its + is on the left there too.
 await page.keyboard.press('Escape');await page.locator('#command').waitFor({state:'hidden'});await box.fill(PHONES[0]);
 const chip=page.locator('.filter-chip').filter({has:page.locator('[data-value="search"]')}).locator('b');await chip.filter({hasText:PHONES[0]}).waitFor();
 const [plus,last]=await chip.evaluate(b=>[0,b.firstChild.length-1].map(i=>{const r=document.createRange();r.setStart(b.firstChild,i);r.setEnd(b.firstChild,i+1);return r.getBoundingClientRect().left;}));
 assert.ok(plus<last,`+ at ${plus}, the last digit at ${last}`);
});

test('«#5» in a list of people is nobody, not everyone whose phone holds a 5',async t=>{
 const {rpc,answer,field,row}=LISTS[2],page=await open(t,'staff',searched(rpc,answer)),box=page.locator(field);await page.locator(row).first().waitFor();
 await page.evaluate(()=>{finds=['5'];calls.length=0;});await box.fill('#5');
 await page.waitForFunction(()=>sent().includes('#5'));await page.locator(row).filter({hasText:'هبة'}).waitFor({state:'detached'});
 assert.deepEqual(await page.evaluate(()=>sent()),['#5']);
});

test('nor in the search of the financial statements, which asks for a pasted number again as an older server knows it',async t=>{
 const page=await open(t,'financial-statements',searched('admin_financial_people',{rows:[{id:'one',person_type:'user',name:'هبة قاسم',phone:'0933000005',role:'marketer',team:'الورد'}],has_more:false}));
 const box=page.locator('[data-finance-search] [name="search"]'),found=page.locator('.finance-person');await box.waitFor();
 for(const [typed,plain,sent,people] of [['+963 933 000 005','0933000005',['+963 933 000 005','0933000005'],1],['#5','5',['#5'],0]]){
  await page.evaluate(plain=>{finds=[plain];calls.length=0;},plain);await box.fill(typed);await box.press('Enter');
  await page.waitForFunction(([typed,people])=>sent().includes(typed)&&document.querySelector('[data-finance-people]').getAttribute('aria-busy')==='false'&&document.querySelectorAll('.finance-person').length===people,[typed,people]).catch(()=>{});
  assert.deepEqual([await page.evaluate(()=>sent()),await found.count()],[sent,people],typed);
 }
});

test('the products are searched on the page by the same rule',async t=>{
 const page=await open(t,'catalogue',{setup:()=>{const product=(n,name)=>({id:uuid(n),name,category_id:uuid(900),category:'عناية',price:100,price_usd:1,cost:40,sales_unit:'قطعة',active:true,app_published:true,archived_at:null,tags:[],media:[],collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:12,reserved:2},sold_30d:7,updated_at:'2026-11-29T08:00:00Z',created_at:'2026-09-01T08:00:00Z'});
  window.replies={admin_catalogue:()=>({rankings:null,tags:[],collections:[],products:[product(1,'زيت الأرغان 50 مل'),product(2,'مجموعة هِبَة'),product(3,'كريم الورد')]})};}});
 const box=page.locator('[data-cat-filter="search"]'),names=()=>page.locator('#page [data-cat-row],#page tbody tr').evaluateAll(rows=>rows.map(r=>/زيت|هِبَة|الورد/.exec(r.textContent)?.[0]).filter(Boolean));
 await box.waitFor();
 for(const [typed,shown] of [['زيت الارغان',['زيت']],['٥٠',['زيت']],['مجموعه هبه',['هِبَة']],['كريم  الورد',['الورد']]]){
  await box.fill('');await page.waitForFunction(()=>document.querySelector('#page').textContent.includes('كريم الورد')&&document.querySelector('#page').textContent.includes('الأرغان'));
  await box.fill(typed);await page.waitForFunction(n=>document.querySelectorAll('#page tbody tr').length===n,shown.length);
  assert.deepEqual(await names(),shown,typed);assert.equal(await box.inputValue(),typed);
 }
});
});
