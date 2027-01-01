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
 test('an address that is opened right after a press is the last word: '+name,async t=>{
  const page=await open(t,'home',{size});await page.locator('#page .today-kpi').first().waitFor();
  // With no answer yet, and with the page just told of the press; the section she stands in, and another one.
  for(const [to,where] of [['home?','home'],['finance','finance']])for(const frames of [0,1]){
   await page.evaluate(()=>{location.hash='home';});await page.waitForFunction(()=>document.getElementById('main').dataset.route==='home');await page.waitForTimeout(150);
   await page.evaluate(async([bar,to,frames])=>{document.querySelector(`${bar} a[href$="#orders"]`).click();for(let i=0;i<frames;i++)await new Promise(requestAnimationFrame);location.hash=to;},[bar,to,frames]);
   await page.waitForTimeout(400);
   assert.deepEqual(await page.evaluate(()=>[document.getElementById('main').dataset.route,document.querySelector('.nav-item.selected').hash]),[where,'#'+where],to+' after '+frames);
  }
 });
 test('a second press on the section she is in keeps it: '+name,async t=>{
  const page=await open(t,'home',{size});await page.locator('#page .today-kpi').first().waitFor();
  await page.evaluate(bar=>{for(const to of ['orders','home'])document.querySelector(`${bar} a[href$="#${to}"]`).click();},bar);
  await page.waitForTimeout(400);
  assert.deepEqual(await page.evaluate(()=>[location.hash,document.getElementById('main').dataset.route,document.querySelectorAll('.nav-item.selected').length,document.querySelector('.nav-item.selected').hash]),['#home','home',1,'#home']);
 });
}

 // A quick answer is there before the page is: opened for the first time, it is built once, with its rows.
 for(const [route,row] of [['orders','.order-card'],['catalogue','.cat-line']])test('a section pressed for the first time is built once when its answer is quick: '+route,async t=>{
  const page=await open(t,'home',{size:PHONE,setup:products});await page.locator('#page .today-kpi').first().waitFor();
  await page.evaluate(()=>import('/console-parts.js').then(m=>m.bringAll()));await page.waitForTimeout(500);
  const seen=await page.evaluate(async([route,row])=>{
   let built=0,grey=false;new MutationObserver(list=>{grey||=!!document.querySelector('#page .wait-rows');built+=list.filter(m=>m.target.id==='page'&&[...m.addedNodes].some(n=>n.matches?.('section,div'))).length;}).observe(document.getElementById('page'),{childList:true});
   window.calls.length=0;document.querySelector('.tabbar a[href$="#orders"]').hash=route;document.querySelector('.tabbar a[href$="#'+route+'"]').click();
   while(!document.querySelector('#page '+row))await new Promise(requestAnimationFrame);const first=document.querySelector('#page '+row);
   await new Promise(done=>setTimeout(done,700));
   return {built,grey,same:first.isConnected,asked:window.calls.filter(c=>/^admin_(order_directory|catalogue)$/.test(c[0])).length,route:document.getElementById('main').dataset.route};
  },[route,row]);
  assert.deepEqual(seen,{built:1,grey:false,same:true,asked:1,route});
 });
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

 // A few frames after `press`, the window is on its way out: what a finger would touch where its middle was.
 const under=(page,press,el)=>page.evaluate(async([press,el])=>{
  const at=document.querySelector('dialog[open]').getBoundingClientRect(),x=at.x+at.width/2,y=at.y+at.height/2,there=()=>document.elementFromPoint(x,y)?.closest(el);
  const before=!!there();if(press)document.querySelector(press).click();for(let i=0;i<8&&(i<2||document.querySelector('dialog[open]'));i++)await new Promise(requestAnimationFrame);
  const leaving=[...document.querySelectorAll('dialog')].filter(d=>d.getClientRects().length&&d.id!=='command');
  return {before,after:!!there(),seen:leaving.length>0,silent:leaving.every(d=>d.inert||!d.contains(document.activeElement))};
 },[press,el]);
 test('a record that leaves the phone lets the next press through, and the next one takes its place',async t=>{
  const page=await open(t,'orders',{size:PHONE}),sheet=page.locator('#sheet');await page.locator('.order-card').nth(3).waitFor();
  const name=n=>page.locator('.order-card').nth(n).evaluate(e=>/#\d+/.exec(e.textContent)[0]),[first,second]=[await name(0),await name(1)];
  await page.locator('.order-card').first().click();await sheet.locator('.sheet-head',{hasText:first}).waitFor();await page.waitForTimeout(500);
  const depth=await page.evaluate(()=>history.length);
  assert.deepEqual(await under(page,'#sheet .record-back','.order-card'),{before:false,after:true,seen:true,silent:true});
  // Pressed while the first is still on its way.
  await page.evaluate(()=>{window.open2=0;document.querySelector('#sheet').addEventListener('close',()=>window.open2++);});
  await page.locator('.order-card').nth(1).click({force:true});
  await sheet.locator('.sheet-head',{hasText:second}).waitFor();await page.waitForTimeout(500);
  assert.equal(await sheet.evaluate(d=>d.open&&d.classList.contains('record')&&!d.dataset.motion&&!d.inert),true);
  await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').getClientRects().length);await page.waitForTimeout(200);
  assert.deepEqual(await page.evaluate(()=>[location.hash,document.querySelector('#sheet').className.trim(),document.activeElement.closest('.order-card')===document.querySelectorAll('.order-card')[1]]),['#orders','',true]);
  assert.ok(await page.evaluate(()=>history.length)<=depth+1,'one step for one record');
 });
 test('the record beside the list goes at once, and a press meanwhile opens the next beside it',async t=>{
  const page=await open(t,'orders',{size:DESK}),sheet=page.locator('#sheet');await page.locator('.order-row').nth(3).waitFor();
  const press=n=>page.locator('.order-row').nth(n).locator('.record-link').click({force:true});
  await press(0);await page.locator('#sheet.docked[open]').waitFor();await page.waitForTimeout(500);
  await page.evaluate(()=>{window.wide=0;new MutationObserver(()=>{if(!document.querySelector('.workspace').classList.contains('has-record'))window.wide++;}).observe(document.querySelector('.workspace'),{attributes:true,attributeFilter:['class']});});
  const now=await page.evaluate(async()=>{document.querySelector('#sheet [data-action=close]').click();await new Promise(requestAnimationFrame);const d=document.querySelector('#sheet');return [d.open,d.getClientRects().length>0,d.inert];});
  assert.deepEqual(now,[false,true,true],'closed already, and still seen to go');
  await press(1);await page.locator('#sheet.docked[open]').waitFor();await page.waitForTimeout(500);
  assert.equal(await sheet.evaluate(d=>d.inert||!!d.dataset.motion),false);assert.equal(await page.evaluate(()=>window.wide),0,'the list stays as it is');
  // The browser hides the record first and tells the page after it (the close event), and the address goes back after that.
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#sheet').getClientRects().length&&!document.querySelector('.workspace').classList.contains('has-record')&&location.hash==='#orders');
  assert.deepEqual(await page.evaluate(()=>[document.querySelector('.workspace').classList.contains('has-record'),document.querySelector('#sheet').className.trim(),location.hash]),[false,'','#orders']);
 });
 for(const [name,size] of [['phone',PHONE],['desk',DESK]])test('a menu of a number and the window of a step let the next press through: '+name,async t=>{
  const page=await open(t,'orders',{size});await page.locator('.order-card,.order-row').nth(3).waitFor();
  await page.evaluate(async()=>{await (await import('/console-parts.js')).bring('steps');
   document.body.insertAdjacentHTML('beforeend','<div id="behind" style="position:fixed;inset:0;z-index:2147483647"><button data-contact="0944000001" data-contact-who="سامي">رقم</button></div>');});
  await page.locator('#behind button').click();await page.locator('#contact-menu[open]').waitFor();await page.waitForTimeout(400);
  const menu=await under(page,'#contact-menu [data-contact-close]','#behind');assert.deepEqual([menu.before,menu.after],[false,true]);
  await page.waitForTimeout(300);
  await page.evaluate(()=>{void import('/console-step-window.js').then(m=>m.stepWindow({title:'موعد',body:'<p>نص</p>',label:'حفظ',check:()=>({wait:true})}));});
  await page.locator('.nc-step[open]').waitFor();await page.waitForTimeout(400);
  assert.deepEqual(await under(page,'.nc-step [data-step-close]','#behind'),{before:false,after:true,seen:true,silent:true});
 });
 test('a sheet that was pulled down lets the next press through as soon as the finger leaves it',async t=>{
  const page=await open(t,'orders',{size:{...PHONE}});await page.locator('.order-card').nth(3).waitFor();
  await page.evaluate(()=>document.querySelector('[data-action=appearance]').click());await page.locator('#sheet[open] #appearance-form').waitFor();await page.waitForTimeout(500);
  const head=await page.locator('#sheet .sheet-head').boundingBox(),x=head.x+head.width/2,y=head.y+12;
  await page.mouse.move(x,y);await page.mouse.down();for(let i=1;i<=6;i++)await page.mouse.move(x,y+i*50);
  await page.mouse.up();
  const seen=await page.evaluate(async()=>{await new Promise(requestAnimationFrame);const d=document.querySelector('#sheet');return {open:d.open,seen:d.getClientRects().length>0,card:!!document.elementFromPoint(195,innerHeight/2)?.closest('#page')};});
  assert.deepEqual(seen,{open:false,seen:true,card:true});
  await page.waitForFunction(()=>!document.querySelector('#sheet').getClientRects().length);
  assert.equal(await page.evaluate(()=>document.querySelector('#sheet').getAttribute('style')||''),'');
 });
});

const products=()=>{const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const list=Array.from({length:60},(_,n)=>({id:uuid(3000+n),name:'منتج '+(n+1),status:'published',active:true,app_published:true,category_id:null,category:'عناية',sales_unit:'قطعة',price:50000+n,cost:30000,qty:20,available:20,tags:[],collections:[],issues:[],media:[]}));
 window.replies={admin_catalogue:()=>({products:list,collections:[],tags:[],rankings:{new_count:20,new_days:30,popular_count:20,popular_days:30}}),admin_availability_overview:()=>({schema:1,products:[],provinces:[]})};};
