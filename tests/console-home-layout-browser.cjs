// The home page on the first screen (findings 48 and 52 of the December review): the numbers of today lead, «يحتاج تدخلك»
// stands beside the chart, and each question has one chart. Run after npm run build: node tests/console-home-layout-browser.cjs
const {test}=require('node:test'),assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');

const uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const day=i=>new Date(Date.now()-i*864e5).toISOString().slice(0,10);
const names=Array.from({length:60},(_,i)=>`زيت الأرغان المغربي للشعر والبشرة ${i+1}`).join('، ');
const orders=Array.from({length:7},(_,i)=>({id:uuid(600+i),order_no:600+i,status:'assigned',captain_id:uuid(1),captain:'سامي',customer_name:'زبونة '+i,province:'دمشق',area:'المزة',total:1000+i,created_at:new Date(Date.now()-i*36e5).toISOString()}));
const series=Array.from({length:14},(_,i)=>({day:day(13-i),created:6+i%5,delivered:4+i%4,collected:i*1000}));
const total=key=>series.reduce((sum,row)=>sum+row[key],0);
const answers=items=>({
 commerce_admin_data:{categories:[],provinces:[{id:'p1',name:'دمشق',active:true}],areas:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15},
  audit:Array.from({length:8},(_,i)=>({entity_kind:'products',entity_name:'منتج '+i,action:'UPDATE',created_at:new Date().toISOString()}))},
 working_orders:orders,
 admin_attention:{at:new Date().toISOString(),items},
 admin_waiting_work:{at:new Date().toISOString(),items:[]},
 admin_home_trends:{days:14,from:day(13),to:day(0),currency:'ل.س',series,totals:{created:total('created'),created_delivered:60,delivered:total('delivered'),collected:total('collected'),payments:9},
  split:{delivered:42,moving:30,postponed:18,ended:15},yesterday:{created:9,delivered:7,collected:8500}},
 admin_pending_inventory_invoices:{total:0,offset:0,limit:3,rows:[]},
 peer_transfer_attention:{pending:0,overdue:0,disputed:0,failed:0,reconciliation_required:0},
 admin_profitability_report:{totals:{qty:5,revenue:500,profit:-14704,missing:0},currency:'ل.س',rows:[]},
});
const three=[{id:'low_stock',tone:'red',count:60,names,route:'stock'},{id:'not_ready',tone:'amber',count:63,names,route:'catalogue',filter:{status:'published_issues'}},{id:'captain_due',tone:'blue',count:1,amount:159960,route:'finance'}];
// The home page at a size, its numbers and lists read.
async function home(open,viewport,items=three){
 const it=await open({viewport});
 Object.assign(it.mode.answers,answers(items));
 await it.page.reload();
 await it.page.locator('.nc-home-line').waitFor();await it.page.locator('.attention-row').first().waitFor();await it.settle();
 it.box=selector=>it.page.locator(selector).first().evaluate(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top+scrollY,bottom:r.bottom+scrollY,height:r.height};});
 return it;
}

test('on a desktop what needs the administration stands beside the chart on the first screen',async()=>{
 await withConsole(async open=>{
  for(const viewport of [{width:1440,height:900},{width:1920,height:1000}]){
   const at=viewport.width+': ',{page,box}=await home(open,viewport);
   const [today,queue,chart,first]=[await box('.today-grid'),await box('.action-home'),await box('.nc-home-line'),await box('.attention-row')];
   assert.ok(today.bottom<=Math.min(queue.top,chart.top),at+'the numbers of today lead the page');
   assert.ok(Math.abs(queue.top-chart.top)<=2&&queue.right<=chart.left,at+'the list stands beside the chart, at its left');
   assert.ok(first.bottom<=viewport.height&&chart.bottom<=viewport.height,at+'its first row and the whole chart are on the first screen');
   assert.equal((await page.locator('[data-attention-key="attention-open:low_stock"] p').textContent()).split('، ').length,3,at+'three names, not sixty');
  }
 });
});

test('the names of a line take two lines at most, and its number stays',async()=>{
 await withConsole(async open=>{
  const long=['زيت الأرغان المغربي للشعر والبشرة والأظافر بتركيبة مركّزة من الدرجة الأولى','صابون الغار الحلبي التقليدي بزيت الزيتون البكر الممتاز','كريم الورد الدمشقي للعناية الليلية المكثّفة بالبشرة الجافة والحساسة','سيروم فيتامين سي'].join('، ');
  for(const width of [320,390,1440]){
   const it=await home(open,{width,height:800},[{...three[0],names:long,out:12},{...three[1],names:long}]);
   for(const id of ['low_stock','not_ready']){
    const row=it.page.locator(`[data-attention-key="attention-open:${id}"]`),lines=await row.locator('.attention-copy>p').last().evaluate(p=>p.getBoundingClientRect().height/parseFloat(getComputedStyle(p).lineHeight));
    assert.ok(lines<2.1,`${id} at ${width}: ${lines}`);assert.match(await row.innerText(),/زيت الأرغان المغربي/);
   }
   assert.match(await it.page.locator('[data-attention-key="attention-open:low_stock"]').innerText(),/نفد 12 منتجًا منها من كل المستودعات/);
   // «المهام» has a mark of its own: the bell above is the notices, with another number.
   const mark=at=>it.page.locator(at).first().getAttribute('href');
   assert.notEqual(await mark('.nc-home-jump use'),await mark('.topbar [data-action="notifications"] use'));
  }
 });
});

test('on a phone the numbers lead, then what needs the administration, then the chart',async()=>{
 await withConsole(async open=>{
  for(const viewport of [{width:390,height:844},{width:320,height:640}]){
   const at=viewport.width+': ',{page,box}=await home(open,viewport);
   const tops=[];for(const part of ['.today-grid','.action-home','.nc-home-line','.work-sales','.nc-open-orders','.split-panel','.trends-panel','.work-activity'])tops.push([part,(await box(part)).top]);
   assert.deepEqual([...tops].sort((a,b)=>a[1]-b[1]).map(([part])=>part),tops.map(([part])=>part),at+'the order of the page');
   assert.ok((await box('#attention-title')).bottom<=viewport.height-64,at+'the list begins on the first screen, above the bottom bar');
   // The keyboard and a screen reader meet the parts in the order they stand.
   const read=await page.evaluate(()=>[...document.querySelectorAll('.home-workspace :is(.today-kpi,.attention-row,.nc-line-plot input,.work-sales button,.nc-open-link,.split-legend button)')].filter(e=>e.getClientRects().length).map(e=>{const r=e.getBoundingClientRect();return Math.round((r.top+r.bottom)/2);}));
   assert.deepEqual(read,[...read].sort((a,b)=>a-b),at+'reading order');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),at+'nothing slides sideways');
  }
 });
});

test('each question of the home page has one chart, and the page is about half as long as it was',async()=>{
 await withConsole(async open=>{
  const {page}=await home(open,{width:1440,height:900});
  // The movement of the orders is the line; their distribution the ring; the bars are the captains' cash alone.
  assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.home-workspace :is(.nc-home-line,.nc-order-ring,.split-bar,[data-chart-plot])')].filter(e=>e.getClientRects().length).map(e=>e.dataset.chartPlot||e.classList[e.classList.length-1])),['nc-home-line','nc-order-ring','cash']);
  assert.equal(await page.locator('[data-chart-plot="cash"] .bar').count(),13,'one bar a day with cash');
  // The table keeps the numbers of all of them.
  await page.locator('.nc-line-table').click();
  assert.equal(await page.locator('.chart-table[open] tbody tr').count(),14);
  await page.locator('.chart-table summary').click();
  // 3344 pixels at this size before the change, with the same three items and sixty names.
  const height=Math.round(await page.locator('.home-workspace').evaluate(e=>e.getBoundingClientRect().height));
  assert.ok(height<1750,height+' pixels');
 });
});

test('in the operations mode what needs the administration comes first and the charts are folded',async()=>{
 await withConsole(async open=>{
  const {page,box}=await home(open,{width:1440,height:900});
  await page.locator('[data-work-mode="operations"]').click();
  const [queue,orders]=[await box('.action-home'),await box('.nc-open-orders')];
  assert.ok(queue.left>=orders.right&&Math.abs(queue.top-orders.top)<=2,'the list first, at the right, and the latest orders beside it');
  for(const chart of ['.nc-home-line','.split-panel','.trends-panel','.work-sales'])assert.equal(await page.locator(chart).isVisible(),false,chart);
  await page.locator('[data-work-toggle]').click();
  for(const chart of ['.nc-home-line','.split-panel','.trends-panel'])assert.equal(await page.locator(chart).isVisible(),true,chart);
  // The choice stays with this browser.
  await page.reload();await page.locator('.nc-home-line').waitFor();
  assert.equal(await page.locator('[data-work-mode="operations"]').getAttribute('aria-pressed'),'true');
 });
});

test('a long list has the rest of the page beside it, and an empty page leaves no hole beside the list',async()=>{
 const ids=['stale','negative','low_stock','waiting','pricing','withdrawals','not_ready','memberships','captain_due','campaigns_ending'];
 await withConsole(async open=>{
  const long=await home(open,{width:1440,height:900},ids.map(id=>({id,tone:'amber',count:3,amount:900,names:'زيت، ورد، سيروم',oldest:new Date().toISOString()})));
  const [queue,ring]=[await long.box('.action-home'),await long.box('.split-panel')];
  assert.ok(ring.left>=queue.right&&ring.bottom<queue.bottom,'the distribution stands beside the long list, not under it');
  const {page,mode,settle}=await open();
  const none=answers([]);none.working_orders=[];none.commerce_admin_data.audit=[];
  Object.assign(none.admin_home_trends,{series:series.map(row=>({...row,created:0,delivered:0,collected:0})),totals:{created:0,created_delivered:0,delivered:0,collected:0,payments:0},split:{delivered:0,moving:0,postponed:0,ended:0}});
  Object.assign(mode.answers,none);await page.reload();await page.getByText('لا شيء يحتاج تدخلك الآن').waitFor();await settle();
  const [main,list]=await Promise.all(['.home-main','.action-home'].map(s=>page.locator(s).evaluate(e=>e.lastElementChild.getBoundingClientRect().bottom)));
  assert.ok(list-main<200,'the parts beside the empty list reach near its foot: '+Math.round(list-main));
 });
});
