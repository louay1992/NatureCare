// The one way to what the server names (console-way.js, openTarget() of console-app.js): a target of a notice, the activity log
// or the home page opens its record over the place she stands on, and Back returns there; the others open in their section.
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,DESK,PHONE,uuid}=require('./console-live-harness.cjs');

const setup=()=>{
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),T='2026-12-20T08:00:00Z';
 const pickup={id:id(300),request_no:77,status:'pending',name:'ريم الخطيب',phone:'0933111222',amount:95000,fee:5000,requested_at:T,province:'دمشق'};
 const round={id:id(310),round_no:4,captain:'سامي',status:'acknowledged',closed_at:T,created_at:T,snapshot:{}};
 const cases=[1,2].map(n=>({id:id(320+n),request_no:n,revision:1,order_id:id(160),order_no:160,item_id:'i'+n,product_id:'p1',product_name:'كريم الترطيب '+n,qty:1,remaining:1,held:1,returned:0,reason:'wrong',shipping:false,status:'review',leg:'exchange',solution:'wait',
  marketer_name:'سارة',customer_name:'ليان',note:'',photos:[],owner_name:'عمر',due_at:T,created_at:T,customer_delta:0,history:[],quote:null}));
 const supply=Array.from({length:12},(_,n)=>({id:id(330+n),request_no:n+1,status:'open',captain_name:'سامي',warehouse_name:'مستودع المزة',urgent:0,created_at:T,items:[{product_id:id(700),name:'زيت',qty:2}],lines:[],note:''}));
 window.replies={
  earnings_admin_pickups:()=>({requests:[pickup],captains:[{id:id(1),name:'سامي'}],provinces:[],settings:{},counts:{all:1,pending:1,unassigned:1,paid:0,rejected:0,cancelled:0,pending_amount:95000,pending_net:90000}}),
  admin_rounds:a=>({rows:a.p_status==='all'?[round]:[],open:0,total:1}),
  exchange_api:a=>a.p_action==='options'?{captains:[],warehouses:[]}:a.p_action==='context'?{order:{id:id(160),order_no:160},cases,items:[]}:cases,
  admin_stock_attention:()=>({requests:supply,holds:[],counts:{open_requests:12,urgent_requests:0,held_orders:0},settings:{}}),
 };
};
// Beside the section and not in it: a section that is drawn again between the two would take the button with it.
const link=(page,target,kind='',into='#main')=>page.evaluate(async([target,kind,into])=>{
 const {wayLink}=await import('/console-way.js');document.querySelector('#the-way')?.remove();document.querySelector(into).insertAdjacentHTML('afterbegin',`<p id="the-way">${wayLink(target,'فتح السجل',{kind})}</p>`);
},[target,kind,into]);
const follow=page=>page.locator('#the-way [data-action=way]').click();
const title=page=>page.locator('#sheet[open] #sheet-title'),hash=page=>page.evaluate(()=>location.hash.slice(1));
const home=async page=>{await page.waitForFunction(()=>!document.querySelector('#sheet').open&&location.hash==='#home');assert.equal(await page.locator('#main').getAttribute('data-route'),'home');};

const RECORDS=[
 ['an order',{route:'orders',id:uuid(160),order_id:uuid(160)},'status','الطلب #160','orders/'+uuid(160)],
 ['a decision',{route:'decisions',id:uuid(502),order_id:uuid(102)},'decision_request','#102','decisions/'+uuid(502)],
 ['a follow-up',{route:'followups',id:uuid(402),order_id:uuid(102)},'followup_escalated','متابعة الطلب #102','followups/'+uuid(402)],
 ['a request of a captain',{route:'captain-requests',id:'r2'},'payment_request','#2','captain-requests/r2'],
 ['a payout',{route:'pickups',id:uuid(300),search:'77'},'withdrawal','#77','pickups/'+uuid(300)],
 ['a closed round, in the list that holds it',{route:'rounds',id:uuid(310)},'round_closed','#4','rounds/'+uuid(310)],
];
describe('the way to a record',{concurrency:3},()=>{
for(const size of [DESK,PHONE])for(const [name,target,kind,words,address] of RECORDS)test(`${name} opens over the home page, and Back returns to it, ${size.width}`,async t=>{
 const page=await open(t,'home',{size,setup});await page.locator('.attention-list,[data-home-attention],#page h2').first().waitFor();
 await link(page,target,kind);await page.evaluate(()=>{const p=document.querySelector('#the-way');p.style.marginTop='900px';p.scrollIntoView({block:'center'});});
 const top=await page.evaluate(()=>scrollY);await follow(page);
 await title(page).filter({hasText:words}).waitFor();assert.equal(await page.locator('#main').getAttribute('data-route'),'home','the place under it stays');
 await page.waitForFunction(a=>location.hash==='#'+a,address).catch(async()=>assert.equal(await hash(page),address));
 await page.goBack();await home(page);assert.ok(Math.abs(await page.evaluate(()=>scrollY)-top)<3,'the same place of the page');
 // Its address is one to send: it opens there again.
 await page.evaluate(h=>{location.hash=h;},address);await title(page).filter({hasText:words}).waitFor();
});

for(const size of [DESK,PHONE])test(`from a window, Back brings the window again as it was, ${size.width}`,async t=>{
 const page=await open(t,'home',{size,setup});await page.locator('[data-action=notifications]').locator('visible=true').first().click();await title(page).filter({hasText:'مركز الإشعارات'}).waitFor();
 const plain=await page.locator('#sheet').evaluate(d=>d.classList.contains('record'));
 await link(page,{route:'orders',id:uuid(160)},'status','#sheet .sheet-body');await follow(page);await title(page).filter({hasText:'الطلب #160'}).waitFor();
 await page.goBack();await title(page).filter({hasText:'مركز الإشعارات'}).waitFor();assert.equal(await page.locator('#sheet').evaluate(d=>d.classList.contains('record')),plain);
 // A record that is gone: the window stays, with a word about it.
 await page.evaluate(()=>{window.replies.admin_order_details=()=>Promise.reject(Error('الطلب غير موجود'));});await follow(page);
 await page.locator('.nc-message',{hasText:'الطلب غير موجود'}).waitFor();await title(page).filter({hasText:'مركز الإشعارات'}).waitFor();
 // The arrow of the record does the same as Back.
 await page.evaluate(()=>{delete window.replies.admin_order_details;});await follow(page);await title(page).filter({hasText:'الطلب #160'}).waitFor();
 await page.locator('#sheet .record-back').click();await title(page).filter({hasText:'مركز الإشعارات'}).waitFor();await page.goBack();await home(page);
});

for(const size of [DESK,PHONE])test(`an exchange opens on its case, ${size.width}`,async t=>{
 const page=await open(t,'home',{size,setup});await page.locator('#page h2').first().waitFor();
 await link(page,{route:'orders',page:'exchanges',id:uuid(322),order_id:uuid(160)},'order_exchange');await follow(page);
 await page.locator('#exchange-desk #ex-title',{hasText:'EX-2'}).waitFor();await page.locator('#exchange-desk [data-ex=exit]').click();await page.locator('#exchange-desk').waitFor({state:'detached'});await home(page);
});

for(const size of [DESK,PHONE])test(`a supply request is found in the warehouses, ${size.width}`,async t=>{
 const page=await open(t,'home',{size,setup});await page.locator('#page h2').first().waitFor();
 await link(page,{route:'stock',page:'supply',id:uuid(341)},'supply_request');await follow(page);
 const row=page.locator(`[data-supply="${uuid(341)}"]`);await page.waitForFunction(id=>document.activeElement?.dataset.supply===id,uuid(341));
 const box=await row.boundingBox();assert.ok(box.y>=0&&box.y+box.height<=size.height,'in sight');await page.goBack();await home(page);
});

test('a limited account goes to the section first, and what it cannot open is words',async t=>{
 const page=await open(t,'transfers',{setup:()=>{window.access={role:'staff',perms:['console:transfers:read','console:orders:read']};}});await page.locator('[data-action=transfer-view]').first().waitFor();
 await link(page,{route:'orders',id:uuid(160)},'status');await follow(page);await title(page).filter({hasText:'الطلب #160'}).waitFor();assert.equal(await page.locator('#main').getAttribute('data-route'),'orders');
 await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').open);await page.goBack();await page.waitForFunction(()=>location.hash==='#transfers');
 await page.locator('[data-action=transfer-view]').first().waitFor();await page.waitForLoadState('networkidle');
 // A button left from before the account changed: nothing opens.
 await link(page,{route:'finance'},'');await follow(page);await page.waitForTimeout(150);assert.equal(await hash(page),'transfers');
});
});
