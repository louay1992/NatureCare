// «يحتاج تدخلك» counts the work outside the orders list too (console-waiting.js, admin_waiting_work): exchanges, fast delivery,
// incentives, shipping, telecom and Sham Cash. Against the synthetic server of console-live-harness.cjs:
// node tests/console-waiting-work-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,reads,uuid,DESK,PHONE,weakText}=require('./console-live-harness.cjs');

const HOUR=36e5,ago=hours=>new Date(Date.now()-hours*HOUR).toISOString(),P1=uuid(81),P2=uuid(82);
const item=(id,route,filter,x={})=>({id,tone:'amber',count:2,oldest:ago(30),route,filter,...x});
const ITEMS=[
 item('exchanges_due','orders',{page:'exchanges',mode:'urgent'},{tone:'red',count:3,late:2,due:ago(5)}),
 item('exchanges_action','orders',{page:'exchanges',mode:'action'}),
 item('exchanges_review','orders',{page:'exchanges',mode:'pending'},{tone:'blue',count:5}),
 item('express','coverage',{page:'express',task:'waiting'},{tone:'red',count:3,parts:{risk:1,issue:1,receipt:0,call:1}}),
 item('incentives_ready','incentives',{status:'ready'},{count:1,names:'هالة الشامي'}),
 item('incentives_objections','incentives',{status:'objections'},{tone:'red',count:1,names:'سامي الخطيب'}),
 item('shipping_due','shipping',{tab:'orders',waiting:'due'},{count:4,late:1}),
 item('shipping_payments','shipping',{tab:'orders',waiting:'payment'},{amount:120000}),
 item('shipping_fees','shipping',{tab:'settlements'},{amount:90000,names:'سامي، نور، رامي، هالة، عمر، ليلى'}),
 item('telecom_review','telecom',{provider:P1,waiting:'review'},{amount:50000,names:'المزوّد الأول'}),
 item('telecom_review','telecom',{provider:P2,waiting:'review'},{amount:70000,names:'المزوّد الثاني'}),
 item('tsa_review','tsa',{status:'review'},{amount:30000}),
 item('tsa_links','tsa',{section:'links'},{count:1,names:'ليلى'}),
];
// What the server answers, before the page starts. `hold`: the answer waits for window.go().
const setup=({items,hold=false,fail=0,missing=[],answers={},access=null})=>{
 window.missing=missing;if(access)window.access=access;let left=fail;
 const gate=hold?new Promise(go=>{window.go=go;}):null;
 window.replies={admin_waiting_work:async()=>{await gate;if(left-->0)throw Object.assign(Error('تعذّرت القراءة الآن.'),{code:'57014'});return {items:window.waiting??items};},
  ...Object.fromEntries(Object.entries(answers).map(([name,value])=>[name,args=>typeof value==='string'&&value.startsWith('=>')?Function('args','return '+value.slice(2))(args):value]))};
};
const list=page=>page.locator('[data-attention-list]');
const rows=page=>page.locator('.attention-group>.attention-row').evaluateAll(all=>all.map(r=>r.dataset.attentionKey));
const row=(page,key)=>page.locator(`[data-attention-key="waiting-open:${key}"]`);
const counted=page=>page.locator('[data-attention-count]').innerText().then(t=>Number(t.match(/\d+/)?.[0]??0));
const ready=page=>page.locator('.attention-group>.attention-row').first().waitFor();
const calls=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).map(c=>c[1]),name);
const home=async(t,size,arg)=>{const page=await open(t,'home',{size,setup,arg:{items:ITEMS,...arg}});await ready(page);return page;};
// Where each row of the list stands, by its name.
const places=page=>page.evaluate(()=>Object.fromEntries([...document.querySelectorAll('.attention-group>.attention-row')].map(r=>[r.dataset.attentionKey,Math.round(r.getBoundingClientRect().top+scrollY)])));

describe('the work outside the orders list',{concurrency:2},()=>{
for(const [name,size] of [['a desktop',DESK],['a phone',PHONE]])test('what comes after the list keeps its place and moves no row, on '+name,async t=>{
 const page=await home(t,size,{hold:true});
 const kept=page.locator('.attention-wait');
 assert.ok(await kept.count()>0,'places are kept for the rows on the way');
 assert.match(await list(page).locator('[role="status"]').innerText(),/جارٍ تحميل/);
 const before=await places(page),names=await rows(page);assert.equal(await counted(page),names.length);
 await page.evaluate(()=>window.go());await row(page,'exchanges_due').waitFor();
 const after=await places(page);
 for(const key of names)assert.equal(after[key],before[key],key+' stood still');
 assert.equal(await kept.count(),0);
 assert.deepEqual((await rows(page)).slice(0,names.length),names,'the rows that were there stay first');
 assert.equal(await counted(page),names.length+ITEMS.length,'the headline counts them');
 const badge=size===PHONE?'.tabbar [data-tab="home"]':'.nav-item[href$="#home"]';
 assert.match(await page.locator(badge).first().innerText(),new RegExp(String(names.length+ITEMS.length)),'the menu counts them too');
 // Drawn anew, they stand among the others by urgency.
 await page.evaluate(()=>{location.hash='stock';});await page.locator('[data-attention-list]').waitFor({state:'detached'});
 await page.evaluate(()=>{location.hash='home';});await row(page,'exchanges_due').waitFor();
 const now=await rows(page);assert.ok(now.indexOf('waiting-open:exchanges_due')<now.indexOf(names.at(-1)),now.join(' '));
 assert.equal(await counted(page),names.length+ITEMS.length);
});

// The rows on the screen, and the button that shows the rest of them in their place.
const seen=page=>page.locator('.attention-group>.attention-row >> visible=true').evaluateAll(all=>all.map(r=>r.dataset.attentionKey));
const more=page=>page.locator('[data-action="attention-more"]');
const whole=async page=>{await row(page,'exchanges_due').waitFor();if(await more(page).getAttribute('aria-expanded')==='false')await more(page).click();};
for(const [name,size] of [['a desktop',DESK],['a phone',PHONE]])test('the seven most urgent lead, and the rest open in their place and stay open after Back, on '+name,async t=>{
 const page=await home(t,size);await row(page,'exchanges_due').waitFor();
 const total=await counted(page),all=await rows(page),button=more(page);
 assert.equal(total,all.length);assert.ok(total>=16);
 assert.equal((await seen(page)).length,7);assert.equal((await button.innerText()).trim(),`عرض البقية (${total-7})`);
 assert.equal(await page.locator('.attention-row.tone-red').count(),await page.locator('.attention-row.tone-red >> visible=true').count(),'nothing urgent is behind the button');
 assert.ok((await button.boundingBox()).height>=44);
 // Drawn anew by urgency: the seven are still the most urgent, and no other source changes that.
 await page.evaluate(()=>{location.hash='stock';});await page.locator('[data-attention-list]').waitFor({state:'detached'});
 await page.evaluate(()=>{location.hash='home';});await row(page,'exchanges_due').waitFor();
 assert.deepEqual(await seen(page),(await rows(page)).slice(0,7));
 const first=(await rows(page))[7],top=await page.locator(`[data-attention-key="${(await seen(page))[6]}"]`).evaluate(r=>{r.scrollIntoView({block:'center',behavior:'instant'});return r.getBoundingClientRect().top;});
 await button.click();
 assert.equal((await seen(page)).length,total);assert.equal(await button.getAttribute('aria-expanded'),'true');assert.equal(await counted(page),total,'the number is the same');
 assert.equal(await page.evaluate(()=>document.activeElement.closest('.attention-row')?.dataset.attentionKey),first,'the first of them is next');
 assert.ok(Math.abs(await page.locator(`[data-attention-key="${(await rows(page))[6]}"]`).evaluate(r=>r.getBoundingClientRect().top)-top)<2,'what she reads stands still');
 // One of the rest opens its list; Back finds it.
 await row(page,'exchanges_review').locator('button').first().scrollIntoViewIfNeeded();await page.evaluate(()=>{location.hash='stock';});await page.locator('[data-attention-list]').waitFor({state:'detached'});
 await page.goBack();await page.locator('[data-attention-list]').waitFor();
 assert.equal((await seen(page)).length,total);
 await page.waitForFunction(()=>{const b=document.querySelector('[data-attention-key="waiting-open:exchanges_review"]').getBoundingClientRect();return b.top<innerHeight&&b.bottom>0;});
 await button.click();assert.equal((await seen(page)).length,7);assert.equal(await page.evaluate(()=>document.activeElement.dataset.action),'attention-more');
 const at=await button.boundingBox();assert.ok(at.y>=0&&at.y+at.height<=size.height,'the button stays in sight '+JSON.stringify(at));
});

test('what is read under the list stands still while the rows arrive and the rest folds',async t=>{
 const page=await home(t,PHONE,{hold:true}),top=()=>page.locator('.journey-panel').evaluate(e=>e.getBoundingClientRect().top);
 // Safari has no scroll anchoring to put it right.
 await page.evaluate(()=>{document.documentElement.style.overflowAnchor=document.body.style.overflowAnchor='none';});
 await page.locator('.journey-panel').evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));const before=await top();
 await page.evaluate(()=>window.go());await more(page).waitFor({state:'attached'});await page.waitForFunction(()=>!document.querySelector('[data-attention-more]').hidden);
 assert.ok(Math.abs(await top()-before)<2,`${before} → ${await top()}`);
});

test('a list of eight stands whole: the button would hide a single row',async t=>{
 const page=await home(t,DESK);await row(page,'exchanges_due').waitFor();const base=await counted(page)-ITEMS.length;
 await page.evaluate(n=>{window.waiting=window.replies.admin_waiting_work&&n;},ITEMS.slice(0,8-base));
 await page.locator('[data-action="refresh"]').first().click();await row(page,'tsa_links').waitFor({state:'detached'});
 assert.equal(await counted(page),8);assert.equal((await seen(page)).length,8);assert.equal(await more(page).isVisible(),false);
});

test('each row says what waits, how late, and who acts',async t=>{
 const page=await home(t,DESK);await whole(page);
 const text=async key=>(await row(page,key).innerText()).replace(/\s+/g,' ');
 assert.match(await text('exchanges_due'),/3 طلبات تبديل بمهلة قريبة أو منتهية.*انتهت مهلتها: 2/);
 assert.match(await text('express'),/3 طلبات توصيل سريع بحاجة لمتابعة.*مهلة تكاد تنتهي: 1.*اعتراض أو مراجعة: 1.*طلب اتصال: 1/);
 assert.doesNotMatch(await text('express'),/بلاغ استلام/,'nothing is said of what is not there');
 assert.match(await text('incentives_ready'),/هالة الشامي/);
 assert.match(await text('shipping_payments'),/120,000 ل\.س/);
 assert.match(await text('shipping_fees'),/سامي، نور، رامي و3 غيرهم/);
 assert.match(await text('telecom_review:'+P2),/المزوّد الثاني/);
 assert.match(await text('shipping_due'),/المسؤول: الشحن · الأقدم/);
 assert.deepEqual(await weakText(page,'.attention-row'),[]);
});

test('a failed reading leaves the list as it is, says so in its place, and is tried again',async t=>{
 const page=await home(t,PHONE,{fail:1});
 const fault=page.locator('.waiting-fault');await fault.waitFor();
 const names=await rows(page),before=await places(page);assert.equal(await counted(page),names.length);
 assert.equal(await page.locator('.attention-empty').isVisible(),false);
 await fault.getByRole('button',{name:'إعادة المحاولة'}).click();
 await row(page,'exchanges_due').waitFor();assert.equal(await fault.count(),0);
 const after=await places(page);for(const key of names)assert.equal(after[key],before[key]);
 assert.equal(await page.evaluate(()=>document.activeElement!==document.body),true,'the focus has a place');
});

test('a server without the function keeps the home page of today, with no line about it',async t=>{
 const page=await home(t,DESK,{missing:['admin_waiting_work']});
 await page.waitForFunction(()=>!document.querySelector('.attention-wait'));
 assert.equal(await page.locator('.waiting-fault,[data-attention-key^="waiting-open"]').count(),0);
 assert.equal(await counted(page),(await rows(page)).length);
 await page.evaluate(()=>{location.hash='incentives';});await page.locator('[data-inc-filter="status"],#page select').first().waitFor();
 assert.equal(await page.locator('#page option[value="objections"]').count(),0,'a filter this server refuses is not offered');
});

test('the account\'s own action reads them again, and «تحديث» does; opening a list does not',async t=>{
 const page=await home(t,DESK,{answers:{admin_save_payment_settings:true}});await row(page,'exchanges_due').waitFor();
 const before=await reads(page,'admin_waiting_work');
 await page.evaluate(()=>{window.waiting=[];location.hash='activity';});await page.locator('[data-attention-list]').waitFor({state:'detached'});
 await page.evaluate(()=>{location.hash='home';});await row(page,'exchanges_due').waitFor();
 assert.equal(await reads(page,'admin_waiting_work'),before);
 await page.locator('[data-action="refresh"]').first().click();
 await row(page,'exchanges_due').waitFor({state:'detached'});
 assert.equal(await reads(page,'admin_waiting_work'),before+1);
});

test('a decision taken on the home page reads them again, once',async t=>{
 const page=await open(t,'home',{setup:arg=>{
  window.waiting=arg.items;window.replies={admin_waiting_work:()=>({items:window.waiting}),admin_decide_order_edit:()=>true,
   admin_attention:()=>({items:[{id:'order_edits',tone:'amber',count:1,rows:[{id:'e1',order_id:'o1',order_no:88,items:'كريم',captain:'علي',marketer:'ريم',created_at:arg.at}]}]})};
 },arg:{items:ITEMS,at:ago(2)}});
 await whole(page);const before=await reads(page,'admin_waiting_work');
 await page.evaluate(()=>{window.waiting=window.waiting.slice(1);});
 await page.locator('[data-sub-row="e1"]').getByRole('button',{name:'رفض'}).click();
 await page.locator('dialog[open]').getByRole('button',{name:'رفض',exact:true}).click();
 await row(page,'exchanges_due').waitFor({state:'detached'});
 assert.equal(await reads(page,'admin_waiting_work'),before+1);
});

const CYCLE=(id,no,state)=>({id,cycle_no:no,starts_at:ago(900),ends_at:ago(20),sla_hours:48,running:false,state});
const BOARD={captains:[],total:0,rows:[],currency:'ل.س',provinces:[],totals:{captains:4,delivered:0,accrued:0,paid:0,remaining:0,expected:0,tiers:{},states:{open:1,ready:1,review:2,approved:0,paid:0},needs_review:0,objections:1,near_threshold:1}};
test('the incentives page counts the cycles that wait for a decision',async t=>{
 const page=await open(t,'incentives',{setup,arg:{items:ITEMS,answers:{admin_incentive_board:BOARD}}});
 const card=page.locator('.incentive-hero>*,#page article,#page .metric',{hasText:'تحتاج قرارك'}).last();await card.waitFor();
 await page.waitForFunction(()=>/تحتاج قرارك\s*4/.test(document.querySelector('#page').innerText));
 const said=await page.locator('#page').innerText();
 assert.match(said,/دورة واحدة بانتظار الكشف · كشفان بانتظار الاعتماد · اعتراض واحد/);
 assert.doesNotMatch(said,/طلب.{0,6} بلا تصنيف/);
});

// Each row, the list it opens and what that list is asked for.
const opens=(key,{answers={},more=null,seen=null,see})=>test(`«${key.split(':')[0]}» opens its list with its filter`,async t=>{
 const page=await home(t,DESK,{items:more?[...ITEMS,more]:ITEMS,answers:{owner_has_strong_session:true,...answers},access:{role:'full',perms:[],is_owner:true}});
 await whole(page);if(seen)seen(await row(page,key).innerText());await row(page,key).locator('button').first().click();await see(page);
});
const asked=(page,name,match)=>page.waitForFunction(([name,match])=>window.calls.some(([n,args])=>n===name&&JSON.stringify(args).includes(match)),[name,match]);
const SHIP={admin_shipping_orders:{total:4,rows:[],offset:0,limit:50},admin_shipping_overview:{companies:[],officers:[],officer_fees:[{captain_id:'c1',name:'سامي',orders:2,total:90000}],return_losses:[],reimbursements:[]},admin_shipping_settlements:{rows:[]}};
for(const [key,waits] of [['shipping_due','due'],['shipping_payments','payment']])opens(key,{answers:SHIP,async see(page){
 await asked(page,'admin_shipping_orders',`"waiting":"${waits}"`);
 assert.equal(await page.locator('[data-ship-filter="waiting"]').inputValue(),waits,'the filter is seen');
 await page.locator('[data-action="ship-clear"]').first().click();
 await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_shipping_orders').at(-1)[1].p_filters.waiting==='');
}});
opens('shipping_fees',{answers:SHIP,async see(page){
 await page.locator('[data-ship-owed="shipping_fees"].way-here').waitFor();
 assert.match(await page.locator('[data-ship-owed="shipping_fees"]').innerText(),/90,000/);
}});
for(const [key,status] of [['incentives_ready','ready'],['incentives_objections','objections']])opens(key,{answers:{admin_incentive_board:BOARD},async see(page){
 await asked(page,'admin_incentive_board',`"p_status":"${status}"`);
 assert.equal(await page.locator('#page select').filter({has:page.locator('option[value="ready"]')}).first().inputValue(),status);
}});
const PANEL={owner:true,providers:[{id:P1,name:'المزوّد الأول',mode:'credit'},{id:P2,name:'المزوّد الثاني',mode:'credit'}],provider_id:P2,orders:[],entries:[],summary:{due:0,charges:0,credits:0,payments:0,pending_credit:0},total:0};
opens('telecom_review:'+P2,{answers:{telecom_panel:PANEL},async see(page){
 await asked(page,'telecom_panel','"waiting":"review"');await asked(page,'telecom_panel',P2);
 assert.equal(await page.locator('.tc-filters [name="waiting"]').inputValue(),'review');
}});
const TSA={items:[],paid:0,review:2,pending:0,ready:true,enabled:true,links:[{id:uuid(71),name:'ليلى',phone:'0933000001',at:ago(3)}],unmatched:[],last_ok:ago(1),auto_limit:0};
opens('tsa_review',{answers:{owner_tsa:TSA},async see(page){await asked(page,'owner_tsa','"status":"review"');assert.equal(await page.locator('.tr-search [name="status"]').inputValue(),'review');}});
opens('tsa_links',{answers:{owner_tsa:TSA},async see(page){await page.locator('details[data-link][open]').waitFor();}});

const EXPRESS=(n,x)=>({id:uuid(500+n),no:500+n,created:ago(2),area_id:uuid(1),captain:'سامي',phase:'accepted',start_by:new Date(Date.now()+9*HOUR).toISOString(),due:new Date(Date.now()+9*HOUR).toISOString(),approval:'approved',response:{},...x});
// A deposit the bell calls «يحتاج إجراء» stands in the list too, and opens the deposits that wait for their transfer to be checked.
opens('invest_deposits',{more:item('invest_deposits','investments',{tab:'deposits',channel:'shamcash',status:'pending_review'},{count:2,amount:750000,currency:'ل.س',oldest:ago(50)}),
 answers:{invest_admin_overview:{settings:{},currency:'ل.س',totals:{},attention:{shamcash_review:2},jobs:{}},invest_admin_deposits:{currency:'ل.س',total:0,offset:0,rows:[]}},
 seen:text=>assert.match(text,/إيداعا شام كاش بانتظار التحقق.*750,000 ل\.س.*المسؤول: المالية.*منذ يومين/s),async see(page){
 await asked(page,'invest_admin_deposits','{"channel":"shamcash","status":"pending_review","q":""}');
 assert.equal(await page.locator('.inv-tab[aria-selected="true"]').getAttribute('data-value'),'deposits');
 assert.equal(await page.locator('select[data-inv-filter="deposits:status"]').inputValue(),'pending_review','the filter is seen');
 assert.equal(await page.evaluate(()=>window.calls.filter(c=>c[0]==='invest_admin_deposits').length),1,'the list is asked once, already filtered');
}});
opens('express',{answers:{express_admin:{paused:false,policies:{},orders:[EXPRESS(1,{response:{risk:true}}),EXPRESS(2,{approval:'dispute'}),EXPRESS(3,{response:{readiness:'call'}}),EXPRESS(4,{})]}},async see(page){
 const window=page.locator('.ex-dialog');await window.waitFor();
 await page.locator('[data-ex-order]').first().waitFor();
 assert.equal(await window.locator('[data-ex-order]').count(),3,'as many as the row said');
 await window.getByRole('button',{name:/إغلاق/}).first().click();await window.waitFor({state:'detached'});
 assert.equal(await row(page,'express').isVisible(),true,'and the home page is under it');
}});

/* ---------- the exchange desk ---------- */
const CASE=(n,x={})=>({id:uuid(700+n),request_no:700+n,revision:1,order_id:uuid(1),order_no:300+n,item_id:uuid(2),product_id:uuid(3),product_name:'كريم',customer_name:'زبونة',captain_name:'علي',qty:1,price:35000,shipping:false,reason:'preference',solution:'same',status:'review',created_at:ago(n),history:[],proofs:[],notes:'',...x});
const LATE=CASE(999,{status:'info',order_no:12,due_at:ago(400)});
const QUEUE=`=>(()=>{const all=window.cases,of={all:()=>true,pending:x=>['review','info'].includes(x.status),urgent:x=>['review','info'].includes(x.status)&&x.due_at&&Date.parse(x.due_at)<Date.now()+864e5,action:x=>x.status==='ready'};
 const mode=args.p_mode,found=all.filter(of[mode]).filter(x=>!args.p_search||String(x.request_no).includes(args.p_search)).filter(x=>!args.p_status||x.status===args.p_status);
 return {total:found.length,counts:Object.fromEntries(Object.keys(of).map(k=>[k,all.filter(of[k]).length])),rows:found.slice(args.p_offset,args.p_offset+args.p_limit)};})()`;
const desk=(t,size,arg={})=>open(t,'home',{size,setup:arg=>{
 window.missing=arg.missing||[];window.cases=arg.cases;const pages=Function('args','return '+arg.queue.slice(2));
 window.replies={admin_waiting_work:()=>({items:arg.items}),exchange_api:a=>a.p_action==='options'?{captains:[],warehouses:[]}:a.p_action==='list'?window.cases.slice(a.p_data.offset||0,(a.p_data.offset||0)+100):{},
  admin_exchange_queue:async args=>{if(window.gate)await window.gate;return pages(args);}};
},arg:{items:ITEMS,cases:[...Array.from({length:120},(_,n)=>CASE(n,n?{}:{status:'ready'})),LATE],queue:QUEUE,...arg}});
test('the exchange desk finds the old late case, counts every case, and searches the server',async t=>{
 const page=await desk(t,DESK);await row(page,'exchanges_due').locator('button').first().click();
 const d=page.locator('#exchange-desk'),cards=d.locator('.ex-results [data-id^="00000000"]');await d.getByText('EX-'+LATE.request_no).first().waitFor();
 const pill=mode=>d.locator(`[data-ex="mode"][data-id="${mode}"]`);
 assert.equal(await pill('urgent').getAttribute('aria-pressed'),'true');
 assert.match(await pill('urgent').innerText(),/\b1\b/);assert.match(await pill('').innerText(),/121/);assert.match(await pill('pending').innerText(),/120/);
 assert.match(await d.locator('.ex-results').innerText(),/حالة واحدة/);assert.match(await d.locator('.ex-results').innerText(),/متأخر · المهلة/,'the case says that it is late');
 await pill('pending').click();await d.getByText('120 حالة').first().waitFor();
 await d.getByRole('button',{name:/تحميل|المزيد|عرض/}).last().click();
 await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_exchange_queue').some(c=>c[1].p_offset===100));
 await d.locator('.ex-filters [name="search"]').fill('1699');
 await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_exchange_queue').at(-1)[1].p_search==='1699');
 await d.locator('.ex-results').getByText('حالة واحدة').first().waitFor();assert.equal(await d.getByText('EX-'+LATE.request_no).count(),1,'the server searches every case');
 assert.equal(await d.locator('.ex-filters [name="search"]').evaluate(e=>e===document.activeElement),true,'the field keeps the focus');
 assert.ok((await calls(page,'admin_exchange_queue')).filter(a=>a.p_search).length<4,'a word is asked for once it is typed');
});
test('a decision of the desk moves the case and the counts of the four lists with it',async t=>{
 const page=await desk(t,DESK);await row(page,'exchanges_due').locator('button').first().click();
 const d=page.locator('#exchange-desk');await d.getByText('EX-'+LATE.request_no).first().waitFor();
 await page.evaluate(id=>{const was=window.replies.exchange_api;window.replies.exchange_api=a=>{
  if(a.p_action!=='reject')return was(a);const x=window.cases.find(x=>x.id===id);Object.assign(x,{status:'rejected',revision:2});return {...x};};},LATE.id);
 await d.locator(`[data-ex="view"][data-id="${LATE.id}"]`).first().click();await d.locator('[data-ex="action"][data-id="reject"]').first().click();
 await d.locator('[name="confirmed"]').check();await d.locator('[name="note"]').fill('مضت المهلة ولم تصل المعلومات');await d.locator('button[type=submit]').click();
 await d.locator('[data-ex="back"]').first().click();
 await page.waitForFunction(()=>/\b0\b/.test(document.querySelector('#exchange-desk [data-ex="mode"][data-id="urgent"]')?.innerText));
 assert.equal(await d.getByText('EX-'+LATE.request_no).count(),0,'it is not late any more');
});
test('a slow answer to an earlier filter never covers a later one',async t=>{
 const page=await desk(t,PHONE);await row(page,'exchanges_due').locator('button').first().click();
 const d=page.locator('#exchange-desk');await d.getByText('EX-'+LATE.request_no).first().waitFor();
 await page.evaluate(()=>{window.gate=new Promise(go=>{window.go=go;});});
 await d.locator('[data-ex="mode"][data-id="pending"]').click();
 await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_exchange_queue').at(-1)[1].p_mode==='pending');
 await page.evaluate(()=>{window.gate=null;});
 await d.locator('[data-ex="mode"][data-id="action"]').click();await d.locator('.ex-results').getByText('حالة واحدة').first().waitFor();
 await page.evaluate(()=>window.go());await page.waitForTimeout(150);
 assert.match(await d.locator('.ex-results').innerText(),/حالة واحدة/);
});
test('on a server without the queue the desk narrows what it has loaded, as before',async t=>{
 const page=await desk(t,DESK,{missing:['admin_exchange_queue','admin_waiting_work']});await ready(page);
 await page.evaluate(()=>{location.hash='orders';});
 await page.locator('[data-action="exchanges"],[data-action="exchanges-menu"]').first().evaluate(b=>b.click());
 const d=page.locator('#exchange-desk');await d.locator('.ex-filters').waitFor();
 assert.match(await d.locator('[data-ex="mode"][data-id=""]').innerText(),/100/);
 await d.locator('[data-ex="mode"][data-id="urgent"]').click();
 assert.equal(await d.getByText('EX-'+LATE.request_no).count(),0);
 assert.equal(await reads(page,'admin_exchange_queue'),1,'asked once, then known');
});
});
