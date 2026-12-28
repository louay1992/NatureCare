// The console answers a press at once (findings 53, 56 and 59): a section lights up before its page is built, the last of two
// presses wins, a list reads its own size only once the browser has laid it out, and a window that leaves does not hold a press.
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,DESK,PHONE}=require('./console-live-harness.cjs');

/** Every frame from now on: the section that is lit, and the one whose page is on screen. */
const watch=(page,bar)=>page.evaluate(bar=>{
 window.frames=[];const seen=()=>({lit:[...document.querySelectorAll(bar+' :is(.nav-item.selected,.tab-item.current,.tab-item[aria-current=page])')].map(a=>a.hash?.slice(1)||'more').join(),page:document.getElementById('main').dataset.route});
 const look=()=>{const c=new MessageChannel;c.port1.onmessage=()=>window.frames.push(seen());c.port2.postMessage(0);window.looking=requestAnimationFrame(look);};look();},bar);
const frames=async page=>{await page.waitForTimeout(400);return page.evaluate(()=>{cancelAnimationFrame(window.looking);return window.frames.filter((f,i,all)=>!i||f.lit!==all[i-1].lit||f.page!==all[i-1].page).map(f=>f.lit+' over '+f.page);});};

describe('the console answers a press at once',{concurrency:2},()=>{
for(const [name,size,bar] of [['phone',PHONE,'.tabbar'],['desk',DESK,'.sidebar']]){
 test('a section lights up while the page before it is still there: '+name,async t=>{
  const page=await open(t,'home',{size});await page.locator('#page .today-kpi').first().waitFor();
  await watch(page,bar);await page.locator(`${bar} a[href$="#orders"]`).click();
  assert.deepEqual(await frames(page),['home over home','orders over home','orders over orders']);
 });
 test('the second of two quick presses wins, and the first is never built: '+name,async t=>{
  const page=await open(t,'home',{size});await page.locator('#page .today-kpi').first().waitFor();
  await page.evaluate(()=>{window.calls.length=0;});await watch(page,bar);
  await page.evaluate(bar=>{for(const to of ['orders','finance'])document.querySelector(`${bar} a[href$="#${to}"]`).click();},bar);
  assert.deepEqual(await frames(page),['home over home','finance over home','finance over finance']);
  assert.equal(await page.evaluate(()=>window.calls.some(c=>c[0]==='admin_order_directory')),false,'the orders were not read');
  assert.equal(await page.evaluate(()=>location.hash),'#finance');
  await page.goBack();await page.waitForFunction(()=>document.getElementById('main').dataset.route==='home');
 });
 test('a second press on the section she is in keeps it: '+name,async t=>{
  const page=await open(t,'home',{size});await page.locator('#page .today-kpi').first().waitFor();
  await page.evaluate(bar=>{for(const to of ['orders','home'])document.querySelector(`${bar} a[href$="#${to}"]`).click();},bar);
  await page.waitForTimeout(400);
  assert.deepEqual(await page.evaluate(()=>[location.hash,document.getElementById('main').dataset.route,document.querySelectorAll('.nav-item.selected').length,document.querySelector('.nav-item.selected').hash]),['#home','home',1,'#home']);
 });
}

 // The rows are there already when a section is opened again: the answer says the same, and nothing is built a second time.
 for(const [route,row,call] of [['orders','.order-card','admin_order_directory'],['catalogue','.cat-line','admin_catalogue']])test('a section opened again draws its list once, and what is late changes only what it says: '+route,async t=>{
  const page=await open(t,route,{size:PHONE,setup:products});await page.locator('#page '+row).nth(20).waitFor();await page.waitForTimeout(500);
  await page.locator('.tabbar a[href$="#home"]').click();await page.locator('#page .today-kpi').first().waitFor();await page.waitForTimeout(400);
  const seen=await page.evaluate(async([route,row,call])=>{
   let built=0,shelf=0;const watch=new MutationObserver(list=>{built+=list.filter(m=>m.target.id==='page'&&[...m.addedNodes].some(n=>n.matches?.('section,div'))).length;});watch.observe(document.getElementById('page'),{childList:true});
   const height=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'offsetHeight');
   Object.defineProperty(HTMLElement.prototype,'offsetHeight',{configurable:true,get(){if(this.matches('.orders-bar-end'))shelf++;return height.get.call(this);}});
   window.calls.length=0;location.hash=route;
   while(!document.querySelector('#page '+row))await new Promise(requestAnimationFrame);
   const first=document.querySelector('#page '+row);
   await new Promise(done=>setTimeout(done,700));
   return {built,same:first.isConnected,asked:window.calls.some(c=>c[0]===call),shelf:shelf<=1};
  },[route,row,call]);
  assert.deepEqual(seen,{built:1,same:true,asked:true,shelf:true});
 });

 // On a desk the rows are of a table whose columns she may have moved: the ones that come later stand in the same columns.
 test('a table brought up to date in place keeps the columns where she put them',async t=>{
  const page=await open(t,'orders',{size:DESK});await page.locator('.order-row').nth(20).waitFor();await page.waitForTimeout(300);
  await page.locator('#page details:has([data-work-columns])>summary').click();await page.locator('#page [data-work-columns]').click();
  await page.locator('.wt-dialog [data-shift="1"]').first().click();await page.locator('.wt-dialog [data-save]').click();
  const cells=()=>page.locator('.orders-table tr').evaluateAll(l=>[...new Set(l.map(r=>[...r.cells].map(c=>c.dataset.wtCol??'?').join()))]);
  const moved=await cells();assert.equal(moved.length,1);assert.notEqual(moved[0],moved[0].split(',').sort((a,b)=>a-b).join());
  await page.evaluate(()=>{location.hash='home';});await page.locator('#page .today-kpi').first().waitFor();
  await page.evaluate(()=>{window.held={admin_order_directory:new Promise(go=>{window.go=go;})};location.hash='orders';});
  await page.locator('.order-row').nth(20).waitFor();
  await page.evaluate(()=>{window.server.add(999);window.go();});await page.locator('.order-row',{hasText:'#999'}).waitFor();await page.waitForTimeout(200);
  assert.deepEqual(await cells(),moved);
 });
 // What is under the screen comes after what is on it, a few rows at a time, and then a screen reader has every row.
 for(const [route,row] of [['orders','.order-card'],['catalogue','.cat-line']])test('a long list lays out what is on screen first and the rest after it: '+route,async t=>{
  const page=await open(t,'home',{size:PHONE,setup:products});await page.locator('#page .today-kpi').first().waitFor();await page.waitForTimeout(500);
  const seen=await page.evaluate(async([route,row])=>{
   const laid=()=>[...document.querySelectorAll('#page '+row)].map(e=>e.firstElementChild.checkVisibility({contentVisibilityAuto:true})),all=[];
   document.querySelector(`.tabbar a[href$="#${route}"]`)?.click()??(location.hash=route);
   for(const end=performance.now()+4000;performance.now()<end;){await new Promise(requestAnimationFrame);const now=laid();if(now.length)all.push(now);if(now.length&&now.every(Boolean))break;}
   return {rows:all.at(-1).length,first:all[2][0],far:all[0].at(-1),steps:Math.max(...all.slice(5).map((now,i)=>now.filter(Boolean).length-all[i+4].filter(Boolean).length)),end:all.at(-1).every(Boolean)};
  },[route,row]);
  assert.equal(seen.rows,50);assert.equal(seen.first,true);assert.equal(seen.far,false,'the last rows wait');assert.equal(seen.end,true,'and they come');assert.ok(seen.steps<=16,'never many at once: '+seen.steps);
  const far=page.locator('#page '+row).nth(30),text=await far.evaluate(e=>(e.querySelector('bdi')||e.querySelector('strong,b')||e).textContent.trim());
  const cdp=await page.context().newCDPSession(page),{nodes}=await cdp.send('Accessibility.getFullAXTree');
  assert.ok(text&&nodes.some(n=>!n.ignored&&n.role?.value==='button'&&n.name?.value?.includes(text)),'a screen reader has «'+text+'»');
  // Down the list, away, and back: the same row at the same height.
  await far.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await page.waitForTimeout(300);
  const top=()=>far.evaluate(e=>Math.round(e.getBoundingClientRect().top)),was=await top();
  await page.locator('.tabbar a[href$="#home"]').click();await page.locator('#page .today-kpi').first().waitFor();await page.waitForTimeout(300);
  await page.goBack();await far.waitFor({state:'attached'});await page.waitForTimeout(700);
  assert.ok(Math.abs(await top()-was)<=2,`${await top()} for ${was}`);
 });
});

const products=()=>{const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const list=Array.from({length:60},(_,n)=>({id:uuid(3000+n),name:'منتج '+(n+1),status:'published',active:true,app_published:true,category_id:null,category:'عناية',sales_unit:'قطعة',price:50000+n,cost:30000,qty:20,available:20,tags:[],collections:[],issues:[],media:[]}));
 window.replies={admin_catalogue:()=>({products:list,collections:[],tags:[],rankings:{new_count:20,new_days:30,popular_count:20,popular_days:30}}),admin_availability_overview:()=>({schema:1,products:[],provinces:[]})};};
