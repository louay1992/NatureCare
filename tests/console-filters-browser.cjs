// One rule for the filters of every list (console-filters.js): they stay until they are cleared, for the account on this device,
// over leaving the section and over a reload; what narrows a list stands over it as chips, each with its own way out; what was
// typed in a search stays while the console is open and never reaches the device; signing out clears everything.
// FILTERS_ONLY=<name,name> tries some lists, FILTERS_SAY=1 prints what each did in place of stopping at the first that is wrong.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');
const {SECTIONS}=require('./console-phone-lists-browser.cjs');

const VIEWS=[{width:1440,height:900},{width:390,height:844}];
const TYPED='ريم 0933000011',WITH=(...names)=>Object.assign({},...names.map(n=>SECTIONS[n].answers));
const press=selector=>page=>page.locator(selector).first().evaluate(b=>{if(b.getAttribute('aria-selected')!=='true'&&!b.classList.contains('selected'))b.click();});
const tab=(box,name)=>page=>page.locator(box).getByRole('tab',{name}).first().evaluate(b=>{if(b.getAttribute('aria-selected')!=='true')b.click();});
const warehouse=name=>async(page,settle)=>{
 if(!await page.locator('[data-action="inventory-tab"]').count()){await page.locator('[data-action="inventory-warehouse"]').first().evaluate(b=>b.click());await settle();}
 await press(`[data-action="inventory-tab"][data-value="${name}"]`)(page);
};
// at: its address · open: the way to the list inside it · set: [control, value, its chip] · typed: its search · asks: the request
// that reads it, and what of the filter that request carries
const LISTS={
 orders:{answers:{admin_order_directory:{total:0,offset:0,rows:[],counts:{},amount:0}},set:[['[data-order-filter="date"]','today','التاريخ: اليوم'],['[data-order-filter="source"]',1,'المصدر']],typed:'[data-order-filter="search"]',asks:['admin_order_directory']},
 catalogue:{answers:WITH('catalogue'),set:[['[data-cat-filter="availability"]','out','التوفّر: نفد المخزون']],typed:'[data-cat-filter="search"]'},
 teams:{answers:WITH('teams'),set:[['[data-teams-filter="supervisor"]','s1','المشرفة: سلمى']],typed:'[data-teams-search]',asks:['admin_team_directory','s1']},
 staff:{answers:WITH('teams'),open:press('[data-action="users-role"][data-value="marketer"]'),set:[['[data-scope-filter="withoutTeam"]',null,'الفريق: بلا فريق']],typed:'[data-users-search]',asks:['admin_marketers_without_team']},
 activity:{answers:WITH('teams'),set:[['[data-audit-filter="kind"]','products','النوع'],['[data-audit-filter="from"]','2026-11-01','من: 1 تشرين الثاني 2026']],typed:'[data-audit-filter="search"]',asks:['admin_audit','products']},
 'warehouse-stock':{at:'stock',answers:WITH('invoices'),open:warehouse('inventory'),set:[['[data-stock-field="availability"]','low','التوفّر: منخفض']],typed:'[data-stock-search]',asks:['admin_inventory_page','low']},
 'warehouse-transfers':{at:'stock',answers:WITH('invoices'),open:warehouse('transfers'),set:[['[data-transfer-field="status"]','completed','الحالة: مكتملة']],asks:['stock_transfer_page','completed']},
 invoices:{answers:WITH('invoices'),set:[['[data-invoice-field="status"]','approved','الحالة: معتمدة']],typed:'[data-invoice-search]',asks:['inventory_invoice_page','approved']},
 transfers:{answers:WITH('invoices'),set:[['[data-transfer-field="status"]','in_transit','الحالة: في الطريق']],asks:['stock_transfer_page','in_transit']},
 finance:{answers:{},set:[['[data-scope-filter="due"]',null,'الأرصدة: المستحقة فقط']],typed:'[data-page-search]'},
 pickups:{answers:WITH('pickups'),set:[['[data-action="pickup-status"][data-value="pending"]',null,'الحالة'],['[data-filter="province"]','p1','المحافظة: دمشق']],typed:'[data-page-search]',asks:['earnings_admin_pickups','pending']},
 coverage:{answers:{},set:[['[data-filter="coverageType"]','shipping','نوع التنفيذ: شحن'],['[data-action="gaps-toggle"]',null,'المناطق: تحتاج إعدادًا']],typed:'[data-page-search]'},
 shipping:{answers:WITH('shipping'),set:[['[data-ship-filter="company"]','co-1','شركة الشحن'],['[data-ship-filter="stage"]','in_transit','المرحلة']],typed:'[data-ship-filter="search"]',asks:['admin_shipping_orders','co-1']},
 'peer-cash':{answers:WITH('peer-cash'),open:tab('#page','العمليات'),set:[['[data-peer-filter="status"]','pending','الحالة']],typed:'[data-peer-filter="search"]',asks:['peer_transfer_page','pending']},
 'peer-requests':{at:'peer-stock',answers:WITH('peer-stock'),open:tab('#page','طلبات التعاون'),set:[['[data-peer-filter="status"]','requested','الحالة']],asks:['peer_stock_request_page','requested']},
 followups:{answers:WITH('followups'),set:[['[data-action="ops-tab"][data-value="overdue"]',null,'المتابعات: المتأخرة']],asks:['admin_followups','overdue']},
 decisions:{answers:WITH('followups'),set:[['[data-action="ops-tab"][data-value="closed"]',null,'الحالة: مغلقة']],asks:['admin_decisions','closed']},
 rounds:{answers:WITH('followups'),set:[['[data-action="ops-tab"][data-value="acknowledged"]',null,'الحالة: روجعت'],['[data-ops-field="captain"]','c1','الكابتن: سامي الخطيب']],asks:['admin_rounds','acknowledged']},
 versions:{answers:WITH('followups'),set:[['[data-action="ops-tab"][data-value="silent"]',null,'الإصدار: لم يُبلّغ بعد']]},
 'captain-requests':{answers:WITH('followups'),set:[['[data-action="creq-tab"][data-value="approved"]',null,'الحالة'],['[data-creq-field="captain"]','c1','الكابتن: سامي الخطيب']],typed:'[data-creq-search]',asks:['admin_captain_payment_requests','approved']},
 incentives:{answers:WITH('followups'),set:[['[data-inc-field="status"]','open','الحالة']],typed:'[data-inc-search]',asks:['admin_incentive_board','open']},
 'incentive-settings':{answers:WITH('incentive-settings'),set:[['[data-action="incs-filter"][data-value="running"]',null,'الكباتن: دورة جارية']],typed:'[data-incs-search]'},
 'invest-deposits':{at:'investments',answers:WITH('invest-deposits'),open:tab('#page',/الإيداعات/),set:[['[data-inv-filter="deposits:channel"],[data-value="deposits:channel:shamcash"]','shamcash','القناة']],typed:'[data-inv-filter="deposits:q"]',asks:['invest_admin_deposits','shamcash']},
 'invest-sales':{at:'investments',answers:WITH('invest-deposits'),open:tab('#page',/المبيعات/),set:[['[data-inv-filter="sales:state"]',1,'الحالة']],typed:'[data-inv-filter="sales:q"]',asks:['invest_admin_sales']},
};

// What the console reads as it opens, for every list.
const ALL={'':SECTIONS.followups.answers[''],admin_team_filters:SECTIONS.teams.answers.admin_team_filters};
// Its value now, read from the control itself: the state of a button, the choice of a list.
const now=(page,list)=>page.evaluate(set=>set.map(([selector,value])=>{
 const e=[...document.querySelectorAll('#page '+selector.split(',').join(',#page '))].at(0);
 return !e?'no control':e.matches('select,input:not([type=radio]):not([type=checkbox])')?e.value:e.matches('input')?String(e.checked):String(e.getAttribute('aria-pressed')==='true'||e.getAttribute('aria-selected')==='true'||e.classList.contains('selected'));
}),list.set);
const chips=page=>page.locator('#page .filter-chips .filter-chip>span').allInnerTexts();
const typed=(page,list)=>list.typed?page.locator('#page '+list.typed).first().inputValue():'';
const kept=page=>page.evaluate(()=>JSON.stringify(Object.entries(localStorage).filter(([key])=>/filters/.test(key))));

withConsole(async open=>{
 const only=process.env.FILTERS_ONLY?.split(','),say=process.env.FILTERS_SAY,wrong=[],names=Object.keys(LISTS).filter(n=>!only||only.includes(n));
 assert.ok(names.length,'no list was tried');
 for(const viewport of VIEWS){
  const seen={},step=async(name,what,run)=>{try{await run();if(say)(seen[name]??=[]).push(what+' yes');}
   catch(error){(seen[name]??=[]).push(what+' NO, '+error.message.split('\n')[0].slice(0,90));error.message=`${name} at ${viewport.width}, ${what}: ${error.message}`;wrong.push(error);}};
  const {context,page,mode,faults,settle}=await open({viewport});page.setDefaultTimeout(4000);
  mode.answers={...ALL};await page.reload();await page.waitForSelector('#page>*');await settle();
  const sent=[];page.on('request',r=>{const rpc=r.url().split('/rpc/')[1];if(rpc)sent.push([rpc,r.postData()||'']);});
  const visit=async name=>{const list=LISTS[name],to=list.at||name;
   mode.answers={...ALL,...list.answers};await page.evaluate(to=>{location.hash=to;},to);await settle();
   if(list.open){await list.open(page,settle);await settle();}};
  const same=async(name,then)=>{const list=LISTS[name];
   assert.equal((await now(page,list)).join(),then.join(),'the filter is lost');
   const said=await chips(page);for(const [,,chip] of list.set)assert.ok(said.some(t=>t.startsWith(chip)&&t.length>chip.length+(chip.includes(':')?-1:2)),`a chip says «${chip}»: ${said.join(' | ')||'no chips'}`);};
  const on={};
  for(const name of names)await step(name,'a filter has its chip',async()=>{
   const list=LISTS[name];await visit(name);
   for(const [selector,value] of list.set){
    await page.locator(selector.split(',').map(s=>'#page '+s).join(',')).first().evaluate((e,value)=>{
     if(!e.matches('select,input[type=date]')){e.click();return;}
     e.value=typeof value==='number'?e.options[value].value:value;e.dispatchEvent(new Event('change',{bubbles:true}));},value);
    await settle();
   }
   if(list.typed){await page.locator('#page '+list.typed).first().evaluate((e,text)=>{e.value=text;e.dispatchEvent(new Event('input',{bubbles:true}));},TYPED);await page.clock.fastForward(1500);await settle();}
   on[name]=await now(page,list);
   assert.ok(on[name].every(v=>v&&v!=='false'&&v!=='no control'),'the filter was set: '+on[name]);
   await same(name,on[name]);
   if(list.typed)assert.ok((await chips(page)).includes('بحث: '+TYPED),'the search has its chip');
   assert.equal(await page.locator('#page .filter-chips').count(),1);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,'the page does not scroll sideways');
  });
  // The lists that share a page or an entry are left as their neighbour set them.
  const last=names.filter(n=>n!=='warehouse-transfers'||!names.includes('transfers'));
  await page.evaluate(()=>{location.hash='home';});await settle();
  for(const name of last)await step(name,'it stays after leaving the section',async()=>{
   await visit(name);await same(name,on[name]);
   if(LISTS[name].typed)assert.equal(await typed(page,LISTS[name]),TYPED,'what was typed stays while the console is open');
  });
  await step('all','nothing typed is on the device',async()=>assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(localStorage)),/0933000011/));
  await page.evaluate(()=>{location.hash='home';});await settle();
  await page.reload();await page.waitForSelector('#page>*');await settle();
  for(const name of last)await step(name,'it stays after a reload',async()=>{
   const list=LISTS[name];sent.length=0;await visit(name);await same(name,on[name]);
   if(list.typed)assert.equal(await typed(page,list),'','what was typed is gone');
   assert.ok(!(await chips(page)).some(t=>t.startsWith('بحث')));
   if(list.asks){const asked=sent.filter(([rpc])=>rpc===list.asks[0]);assert.ok(asked.length,'it was read');if(list.asks[1])assert.ok(asked.at(-1)[1].includes(list.asks[1]),'the list is read with its filter: '+asked.at(-1)[1]);}
  });
  for(const name of last)await step(name,'a chip takes its filter off',async()=>{
   const list=LISTS[name];await visit(name);
   const off=page.locator('#page .filter-chips [aria-label^="إزالة فلتر"]'),before=await off.count();
   if(viewport.width<=760){const b=await off.first().boundingBox();assert.ok(b.height>=43.5&&b.width>=43.5,'it fits a thumb: '+b.width+'x'+b.height);}
   await off.first().click();await settle();
   assert.equal(await off.count(),before-1);
   assert.notEqual(await page.evaluate(()=>document.activeElement.tagName),'BODY','the focus is not lost');
   if(before>1){assert.ok(await off.first().evaluate(b=>b===document.activeElement||!!b.closest('.filter-chips').contains(document.activeElement)),'the focus goes to the next chip');
    await page.locator('#page .filter-chips').getByRole('button',{name:'مسح الفلاتر'}).click();await settle();}
   assert.equal(await page.locator('#page .filter-chips').count(),0,'nothing narrows the list');
   assert.notEqual(await page.evaluate(()=>document.activeElement.tagName),'BODY','the focus is not lost after the last');
   const blank=await now(page,list);assert.ok(blank.every((v,i)=>v!==on[name][i]),'the filter is off: '+blank);
   await page.evaluate(()=>{location.hash='home';});await settle();await visit(name);
   assert.deepEqual(await now(page,list),blank,'it stays off');
  });
  await step('all','no filter is left on the device',async()=>assert.doesNotMatch(await kept(page),/naturecare-console-filters/));
  assert.deepEqual(faults,[]);
  if(say)for(const [name,list] of Object.entries(seen))console.log(viewport.width,name+':',list.join(' · '));
  await context.close();
 }
 // Where the way in brings a filter of its own, that one wins and the chips say it; signing out leaves nothing behind.
 if(!only){
  const {context,page,mode,faults,settle}=await open(),go=async to=>{await page.evaluate(to=>{location.hash=to;},to);await settle();};
  const choose=async(selector,value)=>{await page.locator('#page '+selector).selectOption(value);await settle();};
  mode.answers={...WITH('teams','pickups'),admin_attention:{at:'2026-12-20T10:00:00Z',items:[{id:'withdrawals',tone:'amber',count:2,amount:30000,oldest:'2026-12-19T10:00:00Z',route:'rewards'}]}};
  await go('pickups');await choose('[data-filter="province"]','p1');assert.deepEqual(await chips(page),['المحافظة: دمشق']);
  await go('home');await page.locator('.topbar [data-action="refresh"]').click();await settle();await page.locator('[data-action="attention-open"][data-value="withdrawals"]').first().click();await settle();
  assert.deepEqual(await chips(page),['الحالة: قيد المتابعة'],'the figure of the home page opens its own list');
  await page.reload();await page.waitForSelector('#page>*');await settle();assert.deepEqual(await chips(page),['الحالة: قيد المتابعة'],'that is the filter which stays');
  const views=await page.evaluate(()=>{const key=Object.keys(localStorage).find(k=>k.startsWith('naturecare-console-filters:')).replace('naturecare-console-filters:','')+':views:1:teams';
   localStorage.setItem(key,JSON.stringify([{name:'قاربت الاكتمال',filters:{search:'',supervisor:'',manager:'',deputy:'',status:'near'}}]));return key;});
  await go('teams');await page.locator('.topbar [data-action="refresh"]').click();await settle();await choose('[data-teams-filter="supervisor"]','s1');assert.deepEqual(await chips(page),['المشرفة: سلمى']);
  await page.locator('.nc-view-chip button').first().click();await settle();assert.equal((await chips(page)).length,1);assert.match((await chips(page))[0],/^الحالة: /,'a saved view wins');
  await page.locator('[data-action="profile"]').filter({visible:true}).first().click();await page.locator('[data-action="logout"]').filter({visible:true}).first().click();
  await page.locator('#confirm').getByRole('button',{name:'تسجيل الخروج'}).click();await settle();
  assert.equal(await kept(page),'[]','signing out clears the filters');assert.ok(await page.evaluate(key=>localStorage.getItem(key),views),'a saved view stays');
  assert.deepEqual(faults,[]);await context.close();
 }
 for(const error of wrong)console.error(error.message.split('\n').slice(0,2).join(' '));
 if(wrong.length)throw wrong[0];
 console.log('console filters browser: '+names.length+' lists at 1440 and 390');
}).catch(error=>{console.error(error);process.exit(1);});
