// The bar at the foot of a record's window (console-record-bar.js): one main button that names the step that comes next, the
// others behind «إجراءات أخرى» on a phone and beside it on a desktop, and «إغلاق» as a quiet way out.
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,DESK,PHONE,uuid}=require('./console-live-harness.cjs');

const setup=()=>{
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),T='2026-12-20T08:00:00Z';
 const request=(n,more)=>({id:id(300+n),request_no:70+n,status:'pending',name:'ريم الخطيب '+n,phone:'0933111222',amount:95000,fee:5000,requested_at:T,province:'دمشق',...more});
 const requests=[request(1),request(2,{captain_id:id(1),captain:'سامي',stage:'no_answer'}),request(3,{captain_id:id(1),captain:'سامي',stage:'in_progress'}),request(4,{status:'paid',decided_at:T})];
 const cases=[{id:id(321),request_no:1,revision:1,order_id:id(160),order_no:160,item_id:'i1',product_id:'p1',product_name:'كريم الترطيب',qty:1,remaining:1,held:1,returned:0,reason:'wrong',shipping:false,status:'review',leg:'exchange',solution:'wait',
  marketer_name:'سارة',customer_name:'ليان',note:'',photos:[],owner_name:'عمر',due_at:T,created_at:T,customer_delta:0,history:[],quote:null}];
 window.replies={
  earnings_admin_pickups:()=>({requests,captains:[{id:id(1),name:'سامي'}],provinces:[],settings:{},counts:{all:4,pending:3,unassigned:1,paid:1,rejected:0,cancelled:0,pending_amount:95000,pending_net:90000}}),
  exchange_api:a=>a.p_action==='options'?{captains:[],warehouses:[]}:a.p_action==='context'?{order:{id:id(160),order_no:160},cases,items:[]}:cases,
  admin_exchange_queue:()=>({total:cases.length,counts:{all:cases.length,pending:0,urgent:0,action:0},rows:cases}),
 };
};
const bar=(page,box='#sheet')=>page.locator(box+' .sheet-footer.order-manage');
// What is seen in the bar, in its order: the green one with a star.
const seen=(page,box)=>bar(page,box).evaluate(f=>[...f.querySelectorAll('.button')].filter(b=>b.offsetParent).map(b=>(b.classList.contains('primary')?'*':'')+b.textContent.trim()));
const inView=async(page,box='#sheet')=>{await page.waitForFunction(s=>{const r=document.querySelector(s).getBoundingClientRect();return r.height&&r.y>=0&&r.bottom<=innerHeight+1&&r.x>=-1&&r.right<=innerWidth+1;},box+' .sheet-footer.order-manage').catch(()=>assert.fail('the bar is on the screen'));
 // Not a green button that only closes, anywhere in the window.
 assert.equal(await page.locator(box+' .button.primary:is([data-action=close],[data-ex=exit])').count(),0);};
const pickup=async(page,n)=>{await page.locator(`[data-action="pickup-details"][data-value="${uuid(300+n)}"]`).locator('visible=true').first().click();await page.locator('#sheet[open] #sheet-title').waitFor();};
const back=async page=>{await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').open);};

describe('the next step',{concurrency:3},()=>{
for(const size of [DESK,PHONE,{width:320,height:640}]){
 const phone=size.width<760;
 test(`a payout says what it waits for, ${size.width}`,async t=>{
  const page=await open(t,'pickups',{size,setup});
  await pickup(page,1);assert.deepEqual(await seen(page),phone?['*إسناد لكابتن','إجراءات أخرى']:['*إسناد لكابتن','صرف من المكتب','رفض الطلب','إغلاق']);await inView(page);
  if(phone){
   // The others open in a sheet, each does what its own button does, and Back closes the sheet alone.
   await bar(page).getByRole('button',{name:'إجراءات أخرى'}).click();const menu=page.locator('#order-more[open]');await menu.waitFor();
   assert.deepEqual((await menu.locator('[data-order-way]').allTextContents()).map(s=>s.trim()),['صرف من المكتب','رفض الطلب']);
   for(const way of await menu.locator('[data-order-way]').all())assert.ok((await way.boundingBox()).height>=44);
   await menu.getByRole('button',{name:'رفض الطلب'}).click();
  }else await bar(page).getByRole('button',{name:'رفض الطلب'}).click();
  await page.locator('#confirm').getByRole('heading',{name:/رفض طلب قبض/}).waitFor();await page.locator('#confirm').getByRole('button',{name:'رجوع'}).click();
  await bar(page).getByRole('button',{name:'إسناد لكابتن'}).click();await page.locator('#sheet select[name=captain_id]').waitFor();await back(page);
  await pickup(page,2);assert.equal((await seen(page))[0],'*إعادة الإسناد');await back(page);
  // He is on his way with it: only his own delivery lowers his custody, so nothing is green.
  await pickup(page,3);assert.equal((await seen(page))[0],'إعادة الإسناد');await inView(page);
  if(!phone){await bar(page).getByRole('button',{name:'صرف من المكتب'}).click();await page.locator('#confirm').getByText('الصرف من المكتب لا يُخصم من عهدته').waitFor();await page.locator('#confirm').getByRole('button',{name:'رجوع'}).click();}
  await back(page);
  await pickup(page,4);assert.deepEqual(await seen(page),['إغلاق']);await inView(page);
  await bar(page).getByRole('button',{name:'إغلاق'}).click();await page.waitForFunction(()=>!document.querySelector('#sheet').open);
 });
 test(`a transfer and an exchange have the same bar, ${size.width}`,async t=>{
  const page=await open(t,'transfers',{size,setup});await page.locator('[data-action=transfer-view]').locator('visible=true').first().click();await bar(page).waitFor();
  const names=await seen(page);assert.match(names[0],/^\*/);if(phone)assert.deepEqual(names.slice(1),['إجراءات أخرى']);else assert.equal(names.at(-1),'إغلاق');await inView(page);await back(page);
  await page.evaluate(()=>{location.hash='orders';});await page.locator('[data-row-order]').first().waitFor();
  await page.evaluate(()=>document.querySelector('#page [data-action=exchanges]').click());await page.locator('#exchange-desk [data-ex=view]').locator('visible=true').first().click();
  await bar(page,'#exchange-desk').waitFor();const steps=await seen(page,'#exchange-desk');assert.equal(steps[0],'*تقديم الحل');await inView(page,'#exchange-desk');
  if(phone){assert.deepEqual(steps.slice(1),['إجراءات أخرى']);await bar(page,'#exchange-desk').getByRole('button',{name:'إجراءات أخرى'}).click();await page.locator('#order-more[open]').getByRole('button',{name:'رفض'}).click();}
  else await page.locator('#exchange-desk .order-actions').getByRole('button',{name:'رفض'}).click();
  await page.locator('#exchange-desk [name=note]').waitFor();
 });
}
test('an account that reads only has the way out alone',async t=>{
 for(const size of [DESK,PHONE]){
  const page=await open(t,'transfers',{size,setup:()=>{window.access={role:'staff',perms:['console:transfers:read']};}});await page.locator('[data-action=transfer-view]').locator('visible=true').first().click();
  await bar(page).waitFor();const names=await seen(page);assert.deepEqual(names,['إغلاق']);
 }
});
});
