// The order beside its list on the desktop, and the console from the keyboard:
// node tests/console-order-pane-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,live,DESK}=require('./console-live-harness.cjs');
const balances=()=>{window.balances=[1,2].map(n=>({captain_id:'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),name:n===1?'سامي':'نور',balance:1000*n,shipping_balance:0,delivered_total:5000*n,paid_total:4000*n}));};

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
 await menu.getByRole('button',{name:'الأقدم أولاً'}).click();
 await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_order_directory').at(-1)[1].p_filters.sort==='oldest');
 assert.equal(await menu.getByRole('button',{name:'الأقدم أولاً'}).getAttribute('aria-pressed'),'true');
});
});
