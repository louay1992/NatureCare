// Close sections share one entry of the menu and stand as tabs above the page (finding 72). Nothing is lost by it: every
// old address, pin, search entry and grant still opens the very section it opened before. Run after npm run build.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');

const GROUPS={followups:['decisions','rounds','versions'],transfers:['peer-stock','peer-cash'],teams:['leadership'],staff:['training'],incentives:['incentive-settings'],
 finance:['captain-requests','custody-reconciliation'],rewards:['pickups'],goals:['my-goals'],downloads:['intros','diagnostics']};
const strip=page=>page.locator('#section-tabs').evaluate(nav=>nav.hidden?[]:[...nav.querySelectorAll('a')].map(a=>[a.hash.slice(1),a.getAttribute('aria-current')==='page']));
const entry=page=>page.locator('.sidebar .nav-item[aria-current="page"]').evaluateAll(all=>all.map(a=>[a.hash.slice(1),a.dataset.routes]));

test('every old address opens its own section, with its tab and its entry of the menu marked',async()=>{
 await withConsole(async open=>{
  const {page,faults,settle}=await open(),all=await page.evaluate(()=>[...document.querySelectorAll('.sidebar .nav-item')].flatMap(a=>a.dataset.routes.split(' ')));
  assert.equal(all.length,41,'nothing the owner had is gone');
  const names=await page.evaluate(async()=>Object.fromEntries((await import('/console-model.js')).ROUTES.map(r=>[r[0],r[1]])));
  for(const route of all){
   await page.evaluate(to=>{location.hash=to;},route);await page.waitForFunction(to=>document.getElementById('main').dataset.route===to,route);
   const first=Object.keys(GROUPS).find(k=>k===route||GROUPS[k].includes(route)),group=first?[first,...GROUPS[first]]:[];
   assert.deepEqual(await strip(page),group.map(id=>[id,id===route]),route+': its tabs');
   assert.deepEqual(await entry(page),[[route,group.join(' ')||route]],route+': its entry');
   if(names[route])assert.equal(await page.locator('.breadcrumbs b').textContent(),names[route],route+': its own name');
  }
  await settle();
  // A tab is a link: it opens its section without a new load, the back button returns to the one before.
  await page.locator('.sidebar .nav-item[data-routes^="followups"]').click();
  await page.locator('#section-tabs').getByRole('link',{name:'إقفال الجولات',exact:true}).click();
  await page.waitForFunction(()=>location.hash==='#rounds'&&document.getElementById('main').dataset.route==='rounds');
  assert.equal(await page.getByRole('heading',{level:1}).textContent(),'إقفال الجولات');
  await page.goBack();await page.waitForFunction(()=>document.getElementById('main').dataset.route==='followups');
  assert.deepEqual((await strip(page))[0],['followups',true]);
  assert.deepEqual(faults,[]);
 });
});

test('the captains\' transfers are chosen in the same tabs, and leave the menu with a server that has none',async()=>{
 await withConsole(async open=>{
  const {page,mode,settle}=await open();
  Object.assign(mode.answers,{peer_transfer_page:{rows:[],total:0,offset:0,stats:{}},peer_transfer_attention:{pending:1,overdue:0,disputed:0}});
  await page.reload();await settle();
  const tabs=page.locator('#section-tabs');
  // From the home page the list holds both kinds: its own switch says so, and one kind alone is one press away.
  await page.locator('[data-action="peer-home-open"]').first().click();await settle();
  assert.equal(await page.getByRole('tab',{name:'كل العمليات',exact:true}).getAttribute('aria-selected'),'true');
  await tabs.getByRole('link',{name:'بضاعة بين الكباتن',exact:true}).click();await settle();
  assert.equal(await page.locator('.peer-switch').count(),0,'one row of tabs, not two');
  assert.equal(await page.getByRole('heading',{level:1}).textContent(),'المناقلات بين الكباتن');
  await tabs.getByRole('link',{name:'أموال بين الكباتن',exact:true}).click();await settle();
  assert.equal(await page.getByRole('heading',{level:1}).textContent(),'التحويلات المالية بين الكباتن');
  assert.deepEqual(await strip(page),[['transfers',false],['peer-stock',false],['peer-cash',true]]);
  // A server without these functions: the entry becomes the one section that is left, under its own name.
  const without=await open(),missing=route=>/peer_transfer/.test(route.request().url())?route.fulfill({status:404,contentType:'application/json',body:JSON.stringify({code:'PGRST202',message:'Could not find the function'})}):route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(without.mode.reply(route))});
  without.mode.fail=missing;await without.page.reload();await without.settle();
  const left=without.page.locator('.sidebar .nav-item[data-routes^="transfers"]');
  assert.equal(await left.getAttribute('data-routes'),'transfers');
  assert.equal(await left.locator('span').textContent(),'مناقلات المستودعات');
  await left.click();assert.deepEqual(await strip(without.page),[]);
 });
});

test('a pin, the start page and a search entry of a gathered section still lead to that section',async()=>{
 await withConsole(async open=>{
  const {page,settle}=await open();
  // Kept in this browser before the sections were gathered.
  await page.evaluate(()=>{for(const key of Object.keys(localStorage))if(key.endsWith(':workspace')||key.endsWith(':pins'))localStorage.removeItem(key);});
  await page.locator('.sidebar .nav-item[data-routes^="followups"]').click();
  await page.locator('#section-tabs').getByRole('link',{name:'إصدارات التطبيق',exact:true}).click();
  await page.locator('[data-nc-pin]').click();
  const pin=page.locator('.nc-faves [data-action="route"][data-value="versions"]');
  assert.equal(await pin.textContent(),'إصدارات تطبيق الكابتن');
  await page.locator('[data-wk-edit]').click();
  await page.locator('[data-wk-start]').selectOption('rounds');await page.locator('[data-wk-save]').click();
  await page.evaluate(()=>{history.replaceState(null,'','/console');});await page.reload();await page.waitForFunction(()=>document.getElementById('main')?.dataset.route==='rounds');
  assert.deepEqual((await strip(page)).filter(([,here])=>here),[['rounds',true]]);
  await pin.click();await page.waitForFunction(()=>document.getElementById('main').dataset.route==='versions');
  assert.equal(await pin.getAttribute('aria-current'),'page');
  await settle();
  await page.keyboard.press('Control+k');await page.locator('#global-search').fill('إقفال الجولات');
  const found=page.locator('#search-results [data-value="route:rounds"]');await found.waitFor();
  assert.match(await found.textContent(),/ضمن «متابعة الكباتن»/);
  await found.click();await page.waitForFunction(()=>location.hash==='#rounds');
 });
});

test('a person who may open one of the gathered sections sees that one, with no tabs',async()=>{
 await withConsole(async open=>{
  const {page,mode,settle}=await open();
  const as=async perms=>{mode.answers.my_access={role:'staff',perms};await page.evaluate(()=>{history.replaceState(null,'','/console');});await page.reload();await settle();
   return page.locator('.sidebar .nav-item').evaluateAll(all=>all.map(a=>[a.hash.slice(1),a.querySelector('span').textContent]));};
  assert.deepEqual(await as(['console:orders:read','console:rounds:read']),[['orders','الطلبات'],['rounds','إقفال الجولات']]);
  await page.locator('.sidebar .nav-item[href$="#rounds"]').click();
  assert.deepEqual(await strip(page),[]);
  // A section that is not granted stays closed, whatever the address says.
  await page.evaluate(()=>{location.hash='#versions';});await page.waitForFunction(()=>document.getElementById('main').dataset.route==='orders');
  assert.deepEqual(await as(['console:decisions:read','console:rounds:read','console:peer-cash:read']),[['decisions','متابعة الكباتن'],['peer-cash','التحويلات المالية بين الكباتن']]);
  assert.deepEqual(await strip(page),[['decisions',true],['rounds',false]]);
 });
});

test('the phone follows the same entries: «المزيد», the tabs above the page and the mark of the bottom bar',async()=>{
 await withConsole(async open=>{
  for(const viewport of [{width:390,height:844},{width:320,height:640}]){
   const {page,settle,context}=await open({viewport}),at=viewport.width;
   await page.getByRole('button',{name:'المزيد',exact:true}).click();
   await page.locator('.sidebar .nav-item[data-routes^="followups"]').click();await settle();
   assert.equal(await page.locator('.workspace.menu-open').count(),0);
   const tabs=page.locator('#section-tabs .section-tab'),boxes=await tabs.evaluateAll(all=>all.map(a=>a.getBoundingClientRect().height));
   assert.ok(boxes.length===4&&boxes.every(h=>h>=44),at+': four tabs a thumb can press ('+boxes+')');
   await tabs.last().click();await settle();
   const last=await tabs.last().evaluate(a=>{const r=a.getBoundingClientRect();return [Math.round(r.left),Math.round(r.right),innerWidth,document.documentElement.scrollWidth];});
   assert.ok(last[0]>=0&&last[1]<=last[2]&&last[3]<=last[2],at+': the chosen tab is in sight and the page does not scroll sideways '+last);
   // «المؤجلة» of the bar is the first of these tabs, so the bar goes on marking it.
   assert.deepEqual(await page.locator('.tabbar :is([aria-current],.current)').evaluateAll(all=>all.map(a=>[a.dataset.tab,a.getAttribute('aria-current'),getComputedStyle(a.querySelector('.tab-icon')).backgroundColor!=='rgba(0, 0, 0, 0)'])),[['followups','true',true]]);
   await context.close();
  }
 });
});

test('the tabs show the section an address opens, and stay where they were scrolled while its page is drawn again',async()=>{
 await withConsole(async open=>{
  const {page,settle}=await open({viewport:{width:320,height:640}}),tabs=page.locator('#section-tabs');
  await page.evaluate(()=>{location.hash='#custody-reconciliation';});await page.reload();await settle();
  const seen=()=>tabs.locator('[aria-current]').evaluate(a=>{const r=a.getBoundingClientRect();return a.hash+' '+(r.left>=0&&r.right<=innerWidth);});
  assert.equal(await seen(),'#custody-reconciliation true');
  await tabs.evaluate(nav=>{nav.scrollLeft=0;});
  await page.getByRole('button',{name:'تحديث البيانات',exact:true}).click();await settle();
  assert.equal(Math.round(await tabs.evaluate(nav=>nav.scrollLeft)),0,'a new drawing of the page does not move them');
 });
});
