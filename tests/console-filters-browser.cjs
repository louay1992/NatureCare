// One rule for the filters of every list (console-filters.js): they stay until they are cleared, for the account on this device,
// over leaving the section and over a reload; what narrows a list stands over it as chips, each with its own way out; what was
// typed in a search stays while the console is open and never reaches the device; signing out clears everything.
// FILTERS_PART=1 or 2 tries half of the lists (two short jobs in the checks), FILTERS_ONLY=<name,name> some of them, FILTERS_SAY=1 prints what each did in place of stopping at the first that is wrong.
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
// that reads it, and what of the filter that request carries · form: its fields take effect together, once they are sent; a string is
// the button that opens them in a window on a phone · box: where it is drawn, when that is not the page
const AT='2026-12-20T10:00:00Z';
// Each step moves the clock about eight seconds: started late on the last evening of a month, the journey reached the next month, and «الربحية» its new period.
const START='2026-12-20T09:00:00Z';
const ADS={ads_admin_workspace:{enabled:true,can_operate:true,can_settings:true,can_finance:true,campaigns:[],pages:[],settings:{currency:'ل.س',min_budget:1,max_budget:10000}},ads_admin_accounts:{accounts:[],primary_account_id:null,history:[]},
 ads_partner_settlement_workspace:{partners:[],campaigns:[],statements:[],balances:[],eligible:[]}};
const GOALS={admin_goal_settings:{personal_goals_enabled:true,team_challenges_enabled:true,challenge_funding_enabled:true},admin_team_challenges:{settings:{personal_goals_enabled:true,team_challenges_enabled:true,challenge_funding_enabled:true},held_total:0,
 challenges:[{id:'g1',title:'سباق نهاية الشهر',team:'فريق حلب',team_id:'t2',sponsor:'منى',metric:'orders',min_qty:1,currency:'SYP',product:null,target:50,prize:0,total:50,percent:100,state:'settled',phase:'done',starts_at:AT,ends_at:AT,published_at:AT,closed_at:AT,hold:{held:0,released:0,paid:0},members:[],rows:[],signals:[],events:[],stock:{state:'not_needed'},
  terms:{close_policy:'at_target',value_basis:'company_price',settle_hours:48,sharing:'by_contribution',counts:{source:'customer_orders',new_orders_only:true,returned:'not_counted'}}}]}};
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
 rounds:{answers:WITH('followups'),set:[['[data-ops-field="captain"]','c1','الكابتن: سامي الخطيب']],asks:['admin_rounds','c1']},
 versions:{answers:WITH('followups'),set:[['[data-action="ops-tab"][data-value="silent"]',null,'الإصدار: لم يُبلّغ بعد']]},
 'captain-requests':{answers:WITH('followups'),set:[['[data-action="creq-tab"][data-value="approved"]',null,'الحالة'],['[data-creq-field="captain"]','c1','الكابتن: سامي الخطيب']],typed:'[data-creq-search]',asks:['admin_captain_payment_requests','approved']},
 incentives:{answers:WITH('followups'),set:[['[data-inc-field="status"]','open','الحالة']],typed:'[data-inc-search]',asks:['admin_incentive_board','open']},
 'incentive-settings':{answers:WITH('incentive-settings'),set:[['[data-action="incs-filter"][data-value="running"]',null,'الكباتن: دورة جارية']],typed:'[data-incs-search]'},
 'invest-deposits':{at:'investments',answers:WITH('invest-deposits'),open:tab('#page',/الإيداعات/),set:[['[data-inv-filter="deposits:channel"],[data-value="deposits:channel:shamcash"]','shamcash','القناة']],typed:'[data-inv-filter="deposits:q"]',asks:['invest_admin_deposits','shamcash']},
 'invest-sales':{at:'investments',answers:WITH('invest-deposits'),open:tab('#page',/المبيعات/),set:[['[data-inv-filter="sales:state"]',1,'الحالة']],typed:'[data-inv-filter="sales:q"]',asks:['invest_admin_sales']},
 offers:{at:'catalogue',answers:{...WITH('catalogue'),admin_offers:{offers:[{id:'f1',title:'عرض الشتاء',description:'',kind:'discount',scope:'products',status:'active',position:1,percent:10,products:[],categories:[],channels:['customer'],created_at:AT,usage:{orders:0,units:0,discount_total:0}}]}},
  open:press('[data-action="cat-tab"][data-value="offers"]'),set:[['[data-cat-filter="offerStatus"][value="active"]',null,'حالة العرض']],typed:'[data-cat-filter="offerSearch"]'},
 diagnostics:{answers:{diagnostics_permission:true,diagnostics_directory:{total:0,rows:[],summary:{new:0,critical:0,issues:0,events:0},can_write:true}},
  set:[['[data-diagnostic-filter="app"]','captain','التطبيق: الكابتن'],['[data-diagnostic-filter="days"]','7','الفترة: آخر أسبوع']],typed:'[data-diagnostic-search]',asks:['diagnostics_directory','captain']},
 'custody-reconciliation':{answers:WITH('custody-reconciliation'),form:true,set:[['[data-ca-form="accounts"] [name="state"]','difference','حالة الحساب']],typed:'[data-ca-form="accounts"] [name="search"]',asks:['admin_custody_audit_report','difference']},
 profitability:{answers:WITH('profitability'),form:true,set:[['[data-profit-filters] [name="product"]','p1','المنتج: كريم الترطيب'],['[data-profit-filters] [name="from"]','2026-10-01','من: 1 تشرين الأول 2026']],
  typed:'[data-profit-filters] [name="search"]',asks:['admin_profitability_report','2026-10-01']},
 leadership:{answers:WITH('leadership'),open:tab('.ld-tabs',/طلبات/),set:[['[data-ld="app-filter"][data-id="approved"]',null,'الحالة']],asks:['admin_supervisor_applications','approved']},
 'leadership-escalations':{at:'leadership',answers:WITH('leadership'),open:tab('.ld-tabs',/تصعيدات/),set:[['[data-ld="esc-filter"]:not([data-id="open"],[data-id="all"])',null,'الحالة']],asks:['admin_supervisor_escalations']},
 telecom:{answers:WITH('telecom'),form:'[data-tc="filters"]',set:[['.tc-filters [name="service"]','mtn','الخدمة: رصيد MTN'],['.tc-filters [name="from"]','2026-11-01','من: 1 تشرين الثاني 2026']],typed:'.tc-filters [name="q"]',asks:['telecom_panel','mtn']},
 'telecom-entries':{at:'telecom',answers:WITH('telecom'),open:press('[data-tc="tab"][data-i="entries"]'),form:'[data-tc="filters"]',set:[['.tc-filters [name="kind"]','payment','الحركة: دفعة']],asks:['telecom_panel','payment']},
 tsa:{answers:{owner_has_strong_session:true,owner_tsa:{items:[],paid:0,review:1,pending:0,ready:true,enabled:true,links:[],unmatched:[],last_ok:AT,auto_limit:0}},form:true,
  set:[['.tr-search [name="kind"]','captain','المسار'],['.tr-search [name="status"]','review','الحالة']],typed:'.tr-search [name="search"]',asks:['owner_tsa','captain']},
 'ad-funding':{answers:ADS,open:press('[data-ads-tab="campaigns"]'),form:true,set:[['[data-ads-filter] [name="filter"]','funded','الحالة']],typed:'[data-ads-filter] [name="query"]'},
 'ad-statements':{at:'ad-funding',answers:ADS,async open(page,settle){for(const to of ['[data-ads-tab="settlement"]','[data-ads-action="settlement-view"][data-ads-id="partner"]','[data-ap-view="statements"]']){await press(to)(page);await settle();}},
  form:true,set:[['.ap-filters [name="kind"]','estimate','النوع: التقديرات']],typed:'.ap-filters [name="q"]',asks:['ads_partner_settlement_workspace','estimate']},
 'club-store':{at:'points',answers:WITH('club-members'),open:press('[data-club-section="store"]'),set:[['[data-club-filter="store"][data-value="draft"]',null,'الحالة: مسودات']],typed:'[data-club-search="store"]'},
 'club-claims':{at:'points',answers:WITH('club-members'),open:press('[data-club-section="claims"]'),set:[['[data-club-filter="claims"][data-value="fulfilled"]',null,'المرحلة: تم الاستلام']],typed:'[data-club-search="claims"]'},
 'club-vouchers':{at:'points',answers:WITH('club-vouchers'),open:press('[data-club-section="vouchers"]'),set:[['[data-club-filter="vouchers"][data-value="used"]',null,'الحالة'],['[data-club-select="vouchers-source"]','manual','المصدر: يدوية']],typed:'[data-club-search="vouchers"]',asks:['admin_club_vouchers','used']},
 'club-members':{at:'points',answers:WITH('club-members'),open:press('[data-club-section="members"]'),set:[['[data-club-select="members-team"]','t1','الفريق: فريق الشام']],typed:'[data-club-search="members"]',asks:['admin_club_members','t1']},
 'club-monthly':{at:'points',answers:WITH('club-members'),open:press('[data-club-section="monthly-activities"]'),set:[['[data-club-act="monthly-filter"][data-id="closed"]',null,'الحالة: المغلقة']]},
 'club-devices':{at:'points',answers:WITH('club-members'),open:press('[data-club-section="devices"]'),set:[['[data-club-select="devices"]','web','الأجهزة: نسخة الويب']]},
 'my-goals':{answers:GOALS,set:[['[data-ga-filter="done"]',null,'الحالة: منتهية']],typed:'[data-ga-search]'},
 exchanges:{at:'orders',box:'#exchange-desk',answers:{admin_order_directory:{total:0,offset:0,rows:[],counts:{},amount:0},...WITH('exchanges')},async open(page){await page.locator('[data-action="exchanges"],[data-action="exchanges-menu"]').first().evaluate(b=>b.click());await page.locator('#exchange-desk .ex-filters').waitFor();},
  set:[['.ex-filters [name="status"]','ready','حالة الملف'],['.ex-filters [name="transport"]','shipping','طريقة التنفيذ: شحن']],typed:'.ex-filters [name="search"]'},
};

// What the console reads as it opens, for every list.
const ALL={'':SECTIONS.followups.answers[''],admin_team_filters:SECTIONS.teams.answers.admin_team_filters,
 commerce_admin_data:{categories:[],provinces:[{id:'p1',name:'دمشق',active:true}],areas:[],audit:[],teams:[{id:'t1',name:'فريق الشام',active:true}],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}}};
const inside=(list,selector='')=>selector.split(',').map(part=>(list.box||'#page')+' '+part).join(',');
const chips=(page,list={})=>page.locator(inside(list,'.filter-chips .filter-chip>span')).allInnerTexts();
// On a phone some fields stand in a window that is not there until it is opened: there only the chips say the filters.
const windowed=(page,list)=>typeof list.form==='string'&&page.viewportSize().width<=760;
// Its value now, read from the control itself: the state of a button, the choice of a list.
const now=async(page,list)=>{
 if(windowed(page,list)){const said=await chips(page,list);return list.set.map(([,,chip])=>said.find(t=>t.startsWith(chip))||'');}
 return page.evaluate(set=>set.map(selector=>{
  const e=document.querySelector(selector);
  return !e?'no control':e.matches('select,input:not([type=radio]):not([type=checkbox])')?e.value:e.matches('input')?String(e.checked):String(e.getAttribute('aria-pressed')==='true'||e.getAttribute('aria-selected')==='true'||e.classList.contains('selected'));
 }),list.set.map(([selector])=>inside(list,selector)));};
const typed=async(page,list)=>!list.typed?'':windowed(page,list)?(await chips(page,list)).find(t=>t.startsWith('بحث: '))?.slice(5)||'':page.locator(inside(list,list.typed)).first().inputValue();
const kept=page=>page.evaluate(()=>JSON.stringify(Object.entries(localStorage).filter(([key])=>/filters/.test(key))));

withConsole(async open=>{
 const only=process.env.FILTERS_ONLY?.split(','),say=process.env.FILTERS_SAY,wrong=[],part=+process.env.FILTERS_PART||0;
 const all=Object.keys(LISTS),half=all.indexOf('offers'),names=all.filter((n,i)=>(!only||only.includes(n))&&(!part||i<half===(part===1)));
 assert.ok(names.length,'no list was tried');
 for(const viewport of VIEWS){
  const seen={},step=async(name,what,run)=>{try{await run();if(say)(seen[name]??=[]).push(what+' yes');}
   catch(error){(seen[name]??=[]).push(what+' NO, '+error.message.split('\n')[0].slice(0,90));error.message=`${name} at ${viewport.width}, ${what}: ${error.message}`;wrong.push(error);}};
  const {context,page,mode,faults,settle}=await open({viewport,time:START});page.setDefaultTimeout(4000);
  mode.answers={...ALL};await page.reload();await page.waitForSelector('#page>*');await settle();
  const sent=[];page.on('request',r=>{const rpc=r.url().split('/rpc/')[1];if(rpc)sent.push([rpc,r.postData()||'']);});
  const visit=async name=>{const list=LISTS[name],to=list.at||name;
   mode.answers={...ALL,...list.answers};await page.evaluate(to=>{location.hash=to;},to);await settle();
   if(list.open){await list.open(page,settle);await settle();}};
  const same=async(name,then)=>{const list=LISTS[name];
   assert.equal((await now(page,list)).join(),then.join(),'the filter is lost');
   const said=await chips(page,list);assert.doesNotMatch(said.join(),/[[\]]/,'a chip speaks to people');for(const [,,chip] of list.set)assert.ok(said.some(t=>t.startsWith(chip)&&t.length>chip.length+(chip.includes(':')?-1:2)),`a chip says «${chip}»: ${said.join(' | ')||'no chips'}`);};
  const on={};
  for(const name of names)await step(name,'a filter has its chip',async()=>{
   const list=LISTS[name];await visit(name);
   const put=(selector,value,send)=>page.locator(inside(list,selector)).first().evaluate((e,{value,send})=>{
    if(!e.matches('select,input:not([type=radio]):not([type=checkbox])')){e.click();return;}
    e.value=typeof value==='number'?e.options[value].value:value;if(send)for(const type of e.matches('select,[type=date]')?['input','change']:['input'])e.dispatchEvent(new Event(type,{bubbles:true}));},{value,send});
   if(windowed(page,list)){await page.locator('#page '+list.form).click();await settle();}
   for(const [selector,value] of list.set){await put(selector,value,!list.form);if(!list.form)await settle();}
   if(list.typed){await put(list.typed,TYPED,!list.form);await page.clock.fastForward(1500);await settle();}
   if(list.form){await page.locator(inside(list,list.set[0][0])).first().evaluate(e=>e.form.requestSubmit());await settle();}
   on[name]=await now(page,list);
   assert.ok(on[name].every(v=>v&&v!=='false'&&v!=='no control'),'the filter was set: '+on[name]);
   await same(name,on[name]);
   if(list.typed)assert.ok((await chips(page,list)).includes('بحث: '+TYPED),'the search has its chip');
   assert.equal(await page.locator(inside(list,'.filter-chips')).count(),1);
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
   assert.ok(!(await chips(page,list)).some(t=>t.startsWith('بحث')));
   if(list.asks){const asked=sent.filter(([rpc])=>rpc===list.asks[0]);assert.ok(asked.length,'it was read');if(list.asks[1])assert.ok(asked.at(-1)[1].includes(list.asks[1]),'the list is read with its filter: '+asked.at(-1)[1]);}
  });
  for(const name of last)await step(name,'a chip takes its filter off',async()=>{
   const list=LISTS[name];await visit(name);
   const off=page.locator(inside(list,'.filter-chips [aria-label^="إزالة فلتر"]')),before=await off.count();
   if(viewport.width<=760){const b=await off.first().boundingBox();assert.ok(b.height>=43.5&&b.width>=43.5,'it fits a thumb: '+b.width+'x'+b.height);}
   await off.first().click();await settle();
   assert.equal(await off.count(),before-1);
   assert.notEqual(await page.evaluate(()=>document.activeElement.tagName),'BODY','the focus is not lost');
   if(before>1){assert.ok(await off.first().evaluate(b=>b===document.activeElement||!!b.closest('.filter-chips').contains(document.activeElement)),'the focus goes to the next chip');
    await page.locator(inside(list,'.filter-chips')).getByRole('button',{name:'مسح الفلاتر'}).click();await settle();}
   assert.equal(await page.locator(inside(list,'.filter-chips')).count(),0,'nothing narrows the list');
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
 if(!only&&part<2){
  const {context,page,mode,faults,settle}=await open(),go=async to=>{await page.evaluate(to=>{location.hash=to;},to);await settle();};
  const choose=async(selector,value)=>{await page.locator('#page '+selector).selectOption(value);await settle();};
  mode.answers={...WITH('teams','pickups'),admin_attention:{at:'2026-12-20T10:00:00Z',items:[{id:'withdrawals',tone:'amber',count:2,amount:30000,oldest:'2026-12-19T10:00:00Z',route:'rewards'}]}};
  // All of them are with captains: nothing waits for the administration, and the figure opens the list (console-decisions.js).
  const cash=mode.answers.earnings_admin_pickups;mode.answers.earnings_admin_pickups={...cash,requests:cash.requests.map(r=>({...r,captain_id:'c1',captain:'سامي',stage:null}))};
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
