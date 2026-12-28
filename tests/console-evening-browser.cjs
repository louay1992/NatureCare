// «ما بقي قبل نهاية اليوم» (console-evening.js, console-evening-page.js): one line on the home page, and the page of what still
// waits before the day ends at 04:00 in Damascus. The device stands in another time zone all along.
// node tests/console-evening-browser.cjs
const {test}=require('node:test'),assert=require('node:assert/strict');
const {open,weakText,DESK,PHONE,uuid}=require('./console-live-harness.cjs');
const ZONE={timezoneId:'America/Los_Angeles'},EVENING={time:new Date('2026-12-20T18:40:00Z')};// 21:40 in Damascus, 10:40 on the device
// Captains 1-7 hold cash; 8 owes nothing and 9 is owed. Wael (5) and Fadi (6) wait for a review, Anas (7) was reviewed today.
const world=more=>{
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),say=(message,code='P0001')=>Promise.reject(Object.assign(Error(message),{code}));
 const names=more?.names||['','سامر الخطيب','نزار شاهين','ربيع العلي','عبد الرحمن محمد الحموي الدمشقي','وائل حمدان','فادي منصور','أنس قباني','سعيد','نور'];
 const cash=[0,1250000,620000,480000,390000,2100000,60000,215000,0,-5000];
 window.balances=cash.map((balance,n)=>({captain_id:id(n),name:names[n],balance,shipping_balance:0})).slice(1).reverse();
 const round=(n,captain,at,status='submitted')=>({id:id(5000+n),round_no:n,captain_id:id(captain),captain:names[captain],status,created_at:at,period_from:'2026-12-20T07:00:00Z',period_to:at,admin_note:null,
  acknowledged_at:status==='submitted'?null:'2026-12-20T18:00:00Z',snapshot:{currency:'ل.س',delivered:[],postponed:[],returns:[],money:{opening:0,collections:cash[captain],payments:0,closing:cash[captain]}}});
 window.round=round;
 window.rounds=[round(8,5,'2026-12-20T18:05:00Z'),round(7,6,'2026-12-20T17:40:00Z'),round(6,7,'2026-12-20T16:00:00Z','acknowledged'),
  round(5,1,'2026-12-19T19:00:00Z','acknowledged'),round(4,2,'2026-12-19T18:00:00Z','acknowledged'),round(3,3,'2026-12-19T17:00:00Z','acknowledged'),round(2,4,'2026-12-18T17:00:00Z','acknowledged')];
 const ask=(n,captain,kind,method,amount,at)=>({id:id(5100+n),request_no:n,captain_id:id(captain),captain:names[captain],kind,method,label:'دفعة',amount,scope:'delivery',note:'',status:'pending',created_at:at});
 window.asked=[ask(1,1,'transfer','postal',300000,'2026-12-20T15:40:00Z'),ask(2,6,'expense',null,25000,'2026-12-20T17:52:00Z')];
 const decision=(n,captain,reason,at)=>({id:id(5200+n),order_id:id(1170+n),order_no:1170+n,captain_id:id(captain),captain:names[captain],reason,note:'',status:'open',created_at:at,customer:'زبون',total:50,order_status:'in_delivery'});
 window.decisions=[decision(2,3,'address','2026-12-20T18:26:00Z'),decision(1,2,'price','2026-12-20T17:48:00Z')];
 Object.assign(window,more);
 window.failing=window.failing||{};
 const owes=captain=>window.balances.find(b=>b.captain_id===captain),answer=(name,run)=>args=>window.failing[name]?say('Failed to fetch',''):run(args);
 const pages=(rows,args)=>rows.slice(args.p_offset||0,(args.p_offset||0)+50);
 window.replies={
  admin_rounds:args=>window.failing['rounds:'+args.p_status]?say('Failed to fetch',''):({open:rounds.filter(r=>r.status==='submitted').length,
   rows:pages(rounds.filter(r=>(args.p_status==='all'||r.status===args.p_status)&&(!args.p_captain||r.captain_id===args.p_captain)),args).map(r=>({...r,custody_now:owes(r.captain_id)?.balance||0,paid_since:0}))}),
  admin_ack_round:args=>{const r=rounds.find(x=>x.id===args.p_id);Object.assign(r,{status:'acknowledged',admin_note:args.p_note,acknowledged_at:new Date().toISOString()});return {...r};},
  receive_captain_payment:args=>{const b=owes(args.p_captain);b.balance-=Number(args.p_amount);return args.p_id;},
  admin_captain_payment_requests:answer('payments',args=>{const all=asked.filter(r=>r.status==='pending'),rows=all.filter(r=>!args.p_filter?.captain||r.captain_id===args.p_filter.captain),by={};
   for(const r of all){by[r.captain_id]??={count:0,total:0};by[r.captain_id].count++;by[r.captain_id].total+=r.amount;}
   return {rows:rows.slice(args.p_offset||0,(args.p_offset||0)+args.p_limit),counts:{pending:rows.length},pending_total:0,pending_by_captain:by,captains:[],can_decide:true};}),
  admin_captain_payment_request:args=>{const r=asked.find(x=>x.id===args.p_id);return {...r,others:[],recent:[],captain_balance:owes(r.captain_id).balance,can_decide:true};},
  admin_decide_captain_payment_request:args=>{const r=asked.find(x=>x.id===args.p_id);Object.assign(r,{status:args.p_approve?'approved':'rejected',decided_at:new Date().toISOString()});if(args.p_approve)owes(r.captain_id).balance-=r.amount;return r;},
  admin_decisions:answer('decisions',args=>({rows:pages(decisions.filter(d=>d.status===args.p_status),args),counts:{open:decisions.filter(d=>d.status==='open').length}})),
  admin_answer_decision:args=>{const d=decisions.find(x=>x.id===args.p_id);Object.assign(d,{status:args.p_close?'closed':'answered',answer:args.p_answer});return d;},
  admin_attention:()=>({items:window.server.attention}),
 };
 const tables={captains:names.slice(1).map((name,i)=>({id:id(i+1),name,phone:'09440000'+String(i+1).padStart(2,'0'),active:true,warehouse_id:id(3)})),warehouses:[{id:id(3),name:'مستودع المزة'}],price_requests:[]};
 window.tables=new Proxy({},{get:(_,name)=>name==='captain_balances'?window.balances:tables[name]});
};
const go=(t,hash,{time=EVENING,options={},...more}={})=>open(t,hash,{setup:world,clock:time,options:{...ZONE,...options},...more});
const plain=async at=>(await at.innerText()).replace(/[\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim();
const texts=async at=>(await at.allTextContents()).map(x=>x.replace(/[\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim());
const calls=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).map(c=>c[1]),name);
const parts=page=>{
 const group=k=>page.locator(`[data-evening="${k}"]`),row=(k,n)=>group(k).locator(`[data-evening-row="${uuid(n)}"]`);
 return {line:page.locator('.evening-line'),group,row,open:(k,n)=>row(k,n).locator('.evening-open'),names:k=>texts(group(k).locator('.evening-row b')),count:k=>group(k).locator('.panel-head .badge'),
  sheet:page.locator('#sheet'),held:page.locator('.evening-held'),clear:page.locator('.evening-clear'),receive:n=>page.locator(`[data-action="evening-receive"][data-value="${uuid(n)}"]`),
  press:name=>page.locator('#sheet').getByRole('button',{name,exact:true}).filter({visible:true}).first().click(),ready:()=>page.locator('.evening-page:not([aria-busy=true]) .evening-held').waitFor()};
};
const wide=page=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);

test('the way in: one line that says what no other line counts, and the page is loaded only when it is opened',async t=>{
 const asked=[],page=await go(t,'home',{size:PHONE}),{line,names,count,held,row,ready}=parts(page);page.on('request',r=>asked.push(r.url()));
 await line.getByText('4 كباتن لم تصل جولتهم').waitFor();assert.match(await plain(line),/^ما بقي قبل نهاية اليوم/);
 // It is no line of the list: what is counted is what the list shows, and the rounds, payments and decisions are counted there.
 const rows=await page.locator('.attention-group>.attention-row').count();assert.equal(await plain(page.locator('[data-attention-count]')),rows+' بنود');
 assert.equal(await line.evaluate(el=>el.closest('.attention-panel')!==null&&el.closest('[data-attention-list]')===null),true);
 assert.deepEqual(await page.evaluate(()=>performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/console-evening(-page\.js|\.css)/.test(n))),[],'nothing of the page before it is opened');
 await line.scrollIntoViewIfNeeded();const stood=await page.evaluate(()=>scrollY);
 await line.click();await ready();const steps=await page.evaluate(()=>history.length);assert.ok(asked.some(u=>u.endsWith('console-evening-page.js'))&&asked.some(u=>u.endsWith('console-evening.css')));
 assert.equal(await plain(page.locator('.evening-page h1')),'ما بقي قبل نهاية اليوم');assert.match(await plain(page.locator('.evening-head p')),/^الأحد، 20 كانون الأول · آخر تحديث 21:4\d$/);
 // What the captains owe by the account is on the page in every state; one who is owed takes nothing off it.
 assert.match(await plain(held),/مع الكباتن الآن 7 كباتن · لم يُستلم 5,115,000 ل\.س/);
 assert.deepEqual(await names('missing'),['سامر الخطيب','نزار شاهين','ربيع العلي','عبد الرحمن محمد الحموي الدمشقي']);assert.deepEqual(await names('review'),['فادي منصور','وائل حمدان'],'the longest wait first');
 for(const [k,n] of [['missing','4'],['review','2'],['payments','2'],['decisions','2']])assert.equal(await plain(count(k)),n,k);
 assert.match(await plain(row('missing',1)),/آخر جولة أمس · له دفعة قيد التأكيد 1,250,000 ل\.س/);assert.match(await plain(row('missing',4)),/آخر جولة منذ يومين/);
 const call=row('missing',1).locator('a');assert.equal(await call.getAttribute('href'),'tel:+963944000001');assert.equal(await call.getAttribute('aria-label'),'اتصال بالكابتن سامر الخطيب');
 assert.ok((await call.boundingBox()).width>=44&&(await call.boundingBox()).height>=44);
 // Cash that stays after the review has its amount and no number of its own.
 assert.deepEqual(await names('cash'),['أنس قباني']);assert.match(await plain(row('cash',5006)),/215,000 ل\.س/);assert.equal(await count('cash').count(),0);
 assert.equal(await page.locator('.tab-item[data-tab=home]').getAttribute('aria-current'),'page');assert.equal(await page.locator('.page-failure').count(),0);assert.ok(await wide(page)<=0);
 assert.doesNotMatch(await plain(page.locator('.evening-page')),/إقفال اليوم|إنهاء اليوم/);
 await page.getByRole('button',{name:'الرئيسية',exact:true}).first().click();await line.waitFor();assert.equal(new URL(page.url()).hash,'#home');
 // It is the step she came by: no new one, and the home page stands where she left it.
 assert.equal(await page.evaluate(()=>history.length),steps);await page.waitForFunction(y=>Math.abs(scrollY-y)<2,stood);
});

for(const [said,time,line,early] of [
 ['03:59, the evening before',new Date('2026-12-21T00:59:00Z'),/3 كباتن لم تصل جولتهم/,false],
 ['04:00, a new day',new Date('2026-12-21T01:00:10Z'),/تُتابع جولات الكباتن من 18:00/,true],
 ['17:59',new Date('2026-12-21T14:59:00Z'),/تُتابع جولات الكباتن من 18:00/,true],
 ['18:00',new Date('2026-12-21T15:00:10Z'),/7 كباتن لم تصل جولتهم/,false],
])test(`the working day in Damascus at ${said}`,async t=>{
 // Nizar sent his round at 00:30: it belongs to the evening it closes.
 const page=await go(t,'home',{time:{time},setup:world}),{line:way,group,names}=parts(page);
 await page.evaluate(()=>{window.rounds.unshift(window.round(9,2,'2026-12-20T21:30:00Z'));});await page.locator('.topbar [data-action=refresh]').click();
 await way.getByText(line).waitFor();await way.click();await group('missing').waitFor();
 assert.equal(await group('missing').evaluate(el=>el.matches('details:not([open])')),early);
 if(early){assert.match(await plain(group('missing').locator('summary')),/جولات المساء لم تبدأ بعد 7 كباتن معهم نقد · تُتابع من 18:00/);
  await group('missing').locator('summary').click();assert.equal((await names('missing')).length,7);return;}
 assert.equal((await names('missing')).includes('نزار شاهين'),said==='18:00');
 assert.equal(await page.locator('.evening-early').count(),0);
});

test('18:00 comes while the page and the home are open: the group enters the count by itself',async t=>{
 const at={time:new Date('2026-12-20T14:59:20Z')},page=await go(t,'evening',{time:at}),{group,count,ready}=parts(page);
 await ready();await page.locator('.evening-early').waitFor();await page.clock.fastForward(55000);await count('missing').getByText('4').waitFor();
 const home=await go(t,'home',{time:at}),{line}=parts(home);await home.locator('.attention-group>.attention-row').first().waitFor();
 // He got his cash after the home was read: the number is of the balances of this moment.
 await home.evaluate(()=>{window.balances=window.balances.map(b=>b.name==='سعيد'?{...b,balance:70000}:b);});await home.clock.fastForward(55000);await line.getByText('5 كباتن لم تصل جولتهم').waitFor();
 assert.equal(await group('missing').evaluate(el=>el.tagName),'SECTION');
 // A device that slept over the hour ran no timer: it is told when it wakes.
 const slept=await go(t,'home',{time:at}),late=parts(slept).line;await late.getByText('تُتابع جولات الكباتن من 18:00').waitFor();
 await slept.clock.setSystemTime(new Date('2026-12-20T17:00:00Z'));await slept.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await late.getByText('4 كباتن لم تصل جولتهم').waitFor();
});

test('desktop: a round reviewed beside the list keeps its row, with what the captain still holds and the way to receive it',async t=>{
 const page=await go(t,'evening'),{group,row,open:way,count,sheet,held,receive,press,ready}=parts(page);await ready();
 const top=async loc=>Math.round((await loc.boundingBox()).y),column=async k=>Math.round((await group(k).boundingBox()).x);
 assert.ok(await column('missing')>await column('payments'),'two columns');assert.equal(await page.locator('.nav-item[href$="#home"]').getAttribute('aria-current'),'page');
 await way('review',5008).click();await sheet.locator('.round-money').waitFor();assert.equal(await sheet.evaluate(el=>el.matches('.docked')),true);
 assert.notEqual(await row('review',5008).getAttribute('data-current'),null);assert.equal(await row('review',5007).getAttribute('data-current'),null);
 const before=[await top(row('review',5007)),await top(row('review',5008))];
 await press('تأكيد المراجعة');await row('review',5008).getByText('رُوجعت').waitFor();
 assert.match(await plain(row('review',5008)),/ما زال معه 2,100,000 ل\.س/);assert.equal(await plain(count('review')),'1');assert.deepEqual([await top(row('review',5007)),await top(row('review',5008))],before,'no row moved');
 assert.equal(await group('cash').locator(`[data-evening-row="${uuid(5008)}"]`).count(),0,'said once');
 await press('إغلاق');await page.waitForFunction(()=>!document.querySelector('#sheet').open);assert.equal(await page.evaluate(()=>document.activeElement.dataset.value),uuid(5008),'the keyboard is back on the row');
 await receive(5).click();await sheet.locator('#payment-amount').waitFor();assert.match(await plain(sheet.locator('#sheet-title')),/وائل حمدان/);
 await sheet.getByRole('button',{name:'كامل المبلغ'}).click();await press('تأكيد استلام الدفعة');await row('review',5008).getByText('لا نقد معه الآن').waitFor();
 assert.equal(await receive(5).count(),0);assert.match(await plain(held),/6 كباتن · لم يُستلم 3,015,000 ل\.س/);
 // The rest of the rounds follow in the same place, and the mark goes with them.
 await page.evaluate(()=>{const r=window.round(20,8,'2026-12-20T18:39:00Z');window.rounds.unshift(r);});await page.locator('.evening-head [data-action=evening-refresh]').click();await way('review',5020).waitFor();
 await way('review',5007).click();await sheet.locator('.round-money').waitFor();await press('الجولة التالية');await sheet.locator('#sheet-title').getByText('سعيد').waitFor();
 assert.notEqual(await row('review',5020).getAttribute('data-current'),null);assert.equal(await row('review',5007).getAttribute('data-current'),null);await press('إغلاق');await page.waitForFunction(()=>!document.querySelector('#sheet').open);
 // A captain's own account opens beside the list as well.
 await way('missing',2).click();await sheet.locator('[data-captain-account]').waitFor();assert.notEqual(await row('missing',2).getAttribute('data-current'),null);
});

test('phone: a payment and a decision that ended say so in their place; when all is done the page says what was checked, not that the money came',async t=>{
 const page=await go(t,'evening',{size:PHONE}),{row,open:way,count,sheet,clear,held,press,ready,names,group,receive}=parts(page);await ready();
 assert.equal(await row('payments',5102).getByText('مصاريف عمل').count(),1);
 await way('payments',5101).click();await sheet.locator('.creq-sheet').waitFor();await press('اعتماد');await sheet.locator('[data-action="creq-approve"]').filter({visible:true}).first().click();
 await sheet.getByText('اعتُمد').first().waitFor();await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').open);await row('payments',5101).getByText('تم',{exact:true}).waitFor();
 assert.deepEqual(await names('payments'),['سامر الخطيب','فادي منصور']);assert.equal(await plain(count('payments')),'1');
 assert.doesNotMatch(await plain(row('missing',1)),/قيد التأكيد/);assert.match(await plain(row('missing',1)),/950,000/);
 await way('decisions',5201).click();await sheet.locator('#ops-decision-form').waitFor();await sheet.locator('[name=answer]').fill('السعر ثابت');await sheet.locator('#ops-decision-form [type=submit]').filter({visible:true}).first().click();
 await page.waitForFunction(()=>!document.querySelector('#sheet').open);await row('decisions',5201).getByText('تم الرد').waitFor();
 // A refresh brings the page up to date where it stands: nothing of it is built again, or blinks.
 await page.evaluate(()=>{window.kept=[...document.querySelectorAll('.evening-held,.evening-row,.evening-page .icon')];});const read=(await calls(page,'admin_decisions')).length;await page.locator('.topbar [data-action=refresh]').click();
 await page.waitForFunction(n=>window.calls.filter(c=>c[0]==='admin_decisions').length>n,read);await page.waitForFunction(()=>!document.querySelector('[data-evening-row="00000000-0000-4000-8000-000000005201"]'));
 assert.deepEqual(await page.evaluate(()=>window.kept.filter(n=>!n.isConnected&&!n.closest('.done')).map(n=>n.className)),[]);
 // The rest ended elsewhere; the captains sent their rounds and keep their cash.
 await page.evaluate(()=>{for(const r of window.asked)r.status='approved';for(const d of window.decisions)d.status='answered';for(const n of [1,2,3,4])window.rounds.unshift(window.round(10+n,n,'2026-12-20T18:39:00Z'));for(const r of window.rounds)r.status='acknowledged';});
 await page.locator('.topbar [data-action=refresh]').click();await clear.waitFor();
 for(const said of ['لا شيء ينتظر في هذه القائمة','7 جولات وصلت اليوم ورُوجعت','كل من معه نقد أرسل جولته','لا دفعة تنتظر التأكيد','لا قرار بلا رد'])assert.equal(await clear.getByText(said).count(),1,said);
 assert.match(await plain(held),/لم يُستلم/);assert.equal((await names('cash')).length,7);assert.equal(await group('review').count(),0);assert.equal(await receive(5).count(),1);
 assert.match(await plain(page.locator('.evening-note')),/لا تُقفل حسابًا ولا تنقل مالًا/);assert.ok(await wide(page)<=0);
 // One read that failed leaves something unsaid: it does not say that nothing waits.
 await page.evaluate(()=>{window.failing={payments:true};});await page.locator('.topbar [data-action=refresh]').click();await group('payments').getByRole('alert').waitFor();assert.equal(await clear.count(),0);
});

test('one read that fails stays in its group, and no payment is offered while the pending ones are not known',async t=>{
 const page=await go(t,'evening',{arg:{failing:{payments:true}}}),{group,names,receive,ready,row}=parts(page);await ready();
 await group('payments').getByRole('alert').waitFor();assert.equal((await names('missing')).length,4);assert.equal((await names('cash')).length,1);assert.equal(await receive(7).count(),0);
 assert.equal(await page.locator('.evening-page [role=alert]').count(),1);
 const before=(await calls(page,'admin_decisions')).length;await page.evaluate(()=>{window.failing={};});await group('payments').getByRole('button',{name:'إعادة المحاولة'}).click();await receive(7).waitFor();
 assert.equal((await calls(page,'admin_decisions')).length,before,'only what failed is read again');assert.equal((await names('payments')).length,2);
 // The balances alone: who holds cash is not known, and the page does not say that nobody does.
 for(const [key,failed,kept] of [['accounts',['missing'],'review'],['rounds:submitted',['review'],'missing'],['decisions',['decisions'],'review']]){
  await page.evaluate(k=>{window.failing={[k]:true};window.brokenTables=k==='accounts'?['captain_balances']:[];},key);await page.locator('.evening-head [data-action=evening-refresh]').click();
  for(const k of failed)await group(k).getByRole('alert').waitFor();assert.ok((await names(kept)).length>0,key);assert.equal(await page.locator('.evening-clear').count(),0);
  await page.evaluate(()=>{window.failing={};window.brokenTables=[];});await group(failed[0]).getByRole('button',{name:'إعادة المحاولة'}).click();await page.waitForFunction(()=>!document.querySelector('.evening-page [role=alert]'));
 }
 // A payment that waits for its confirmation stands in the place of the button.
 await page.evaluate(()=>{window.asked.push({...window.asked[0],id:'00000000-0000-4000-8000-000000005109',captain_id:'00000000-0000-4000-8000-000000000007',captain:'أنس قباني'});});
 await page.locator('.evening-head [data-action=evening-refresh]').click();await row('cash',5006).getByText('له دفعة قيد التأكيد').waitFor();assert.equal(await receive(7).count(),0);
});

test('the numbers are the server’s, the longest wait leads, and eight rows stand before the rest',async t=>{
 const many=()=>{const at=n=>new Date(Date.parse('2026-12-20T18:30:00Z')-n*60000).toISOString();
  window.rounds=[...Array.from({length:120},(_,n)=>window.round(300-n,n%2?5:6,at(n))),...window.rounds.filter(r=>r.status!=='submitted')];
  for(let n=20;n<32;n++)window.balances.push({captain_id:'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),name:'كابتن '+n,balance:n*1000,shipping_balance:0});};
 const page=await go(t,'home'),{line,count,row,group,names,ready}=parts(page);await line.waitFor();await page.evaluate(many);
 // More rounds than one page were sent today: the home reads on until it knows.
 await page.evaluate(()=>{window.rounds.splice(118,0,window.round(400,1,'2026-12-20T16:31:30Z'));window.rounds[118].status='acknowledged';});await page.locator('.topbar [data-action=refresh]').click();
 await line.getByText('15 كابتنًا لم تصل جولتهم').waitFor();await line.click();await ready();
 assert.equal(await plain(count('review')),'120');assert.equal(await group('review').locator('.evening-row').count(),8);assert.equal(await group('review').locator('.evening-row').first().getAttribute('data-evening-row'),uuid(5181));
 assert.equal(await plain(count('missing')),'15');assert.equal(await group('missing').locator('.evening-row').count(),8);
 await group('missing').getByRole('button',{name:'عرض الكل · 15'}).click();assert.equal((await names('missing')).length,15);assert.equal(await page.evaluate(()=>document.activeElement.closest('.evening-row')?.dataset.eveningRow!=null),true,'the first of the rest takes the keyboard');
 await group('review').getByRole('button',{name:'عرض الكل · 120'}).click();await page.locator('#page .ops-round, #page [data-ops-round]').first().waitFor();assert.equal(new URL(page.url()).hash,'#rounds');
 assert.equal(await row('review',5181).count(),0);
});

test('a late answer never draws into another section, over a newer one, or after the sign-out',async t=>{
 const page=await go(t,'evening'),{names,ready,row}=parts(page);await ready();
 const hold=()=>page.evaluate(()=>{const real=window.replies.admin_decisions;let free;const gate=new Promise(r=>{free=r;});window.release=free;window.replies.admin_decisions=args=>{window.replies.admin_decisions=real;return gate.then(()=>({rows:[{...window.decisions[0],id:'00000000-0000-4000-8000-000000005299',captain:'قديم'}],counts:{open:1}}));};});
 await hold();await page.locator('.evening-head [data-action=evening-refresh]').click();
 await page.locator('.nav-item[href$="#finance"]').first().click();await page.locator('#page [data-finance-row]').first().waitFor();const drawn=await page.locator('#page').innerHTML();
 await page.evaluate(()=>window.release());await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert.equal(await page.locator('.evening-page').count(),0);assert.equal((await page.locator('#page').innerHTML()).length,drawn.length);
 await page.goBack();await ready();
 // A newer read answers first: the older one is dropped.
 await hold();await page.locator('.evening-head [data-action=evening-refresh]').click();await page.evaluate(()=>{window.decisions[0].captain='أحدث اسم';});
 await page.locator('.topbar [data-action=refresh]').click();await row('decisions',5202).getByText('أحدث اسم').waitFor();
 await page.evaluate(()=>window.release());await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert.equal((await names('decisions')).includes('قديم'),false);
 await hold();await page.locator('.evening-head [data-action=evening-refresh]').click();await page.evaluate(()=>window.authChange('SIGNED_OUT',null));await page.locator('#login-form').waitFor();
 await page.evaluate(()=>window.release());await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert.equal(await page.locator('.evening-page').count(),0);assert.doesNotMatch(await plain(page.locator('body')),/سامر الخطيب|ل\.س/);
});

test('an account with some of the sections sees neither the line nor the page, whatever address is typed',async t=>{
 const rights={access:{role:'staff',perms:['console:home:read','console:rounds:write','console:finance:write','console:decisions:write','console:captain-requests:write']}};
 const page=await go(t,'evening',{arg:rights});await page.locator('.nav-item[aria-current=page]').first().waitFor();await page.locator('#page>*').first().waitFor();
 assert.notEqual(new URL(page.url()).hash,'#evening');assert.equal(await page.locator('.evening-page,.evening-line').count(),0);
 await page.evaluate(()=>{location.hash='#evening';});await page.waitForFunction(()=>location.hash!=='#evening');assert.equal(await page.locator('.evening-page,.evening-line').count(),0);
 assert.equal((await page.evaluate(()=>performance.getEntriesByType('resource').map(r=>r.name))).some(n=>n.includes('console-evening-page')),false);
});

test('its address, a reload over an open record, and Back',async t=>{
 const page=await go(t,'evening',{size:PHONE}),{open:way,sheet,ready,row}=parts(page);await ready();assert.match(await page.title(),/^ما بقي قبل نهاية اليوم/);
 await way('review',5007).click();await sheet.locator('.round-money').waitFor();assert.equal(new URL(page.url()).hash,'#rounds/'+uuid(5007));
 await page.reload();await sheet.locator('.round-money').waitFor();assert.match(await plain(sheet.locator('#sheet-title')),/فادي منصور/);
 await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').open);await ready();assert.equal(new URL(page.url()).hash,'#evening');assert.equal(await row('review',5007).isVisible(),true);
});

test('slow answers: the title stands at once, and what comes takes the places kept for it',async t=>{
 const page=await go(t,'home',{size:PHONE}),{line,ready}=parts(page);await line.getByText('لم تصل').waitFor();
 await page.evaluate(()=>{window.freed=new Promise(r=>{window.release=r;});const real=window.replies.admin_rounds;window.replies.admin_rounds=args=>window.freed.then(()=>real(args));});
 await line.click();await page.locator('.evening-page[aria-busy=true] h1').waitFor();assert.ok(await page.locator('.evening-wait').count()>0);assert.equal(await page.locator('.evening-clear,.evening-ended').count(),0);
 const top=await page.locator('.evening-page h1').evaluate(el=>el.getBoundingClientRect().top);await page.evaluate(()=>window.release());await ready();assert.equal(await page.locator('.evening-page h1').evaluate(el=>el.getBoundingClientRect().top),top);
});

test('every word can be read in every style, and nothing is wider than a narrow phone',async t=>{
 const page=await go(t,'evening',{size:{width:320,height:640},options:{reducedMotion:'reduce'},arg:{names:['','سامر الخطيب','عبد الرحمن محمد نور الدين الحموي الدمشقي','ربيع العلي','عبدالرحمنالحمويالدمشقيالطويلجدًا','وائل حمدان','فادي منصور','محمد عبد القادر شمس الدين قباني','سعيد','نور']}}),{ready,receive,names}=parts(page);await ready();
 assert.ok((await names('missing')).includes('عبدالرحمنالحمويالدمشقيالطويلجدًا'));assert.ok(await wide(page)<=0);assert.ok((await receive(7).boundingBox()).height>=44);
 assert.deepEqual(await page.locator('.evening-page :is(button,a,summary)').evaluateAll(all=>all.filter(n=>n.getClientRects().length&&n.getBoundingClientRect().height<43.5).map(n=>n.textContent.trim())),[]);
 assert.deepEqual(await weakText(page,'.evening-page'),[]);
 const home=await go(t,'home',{size:{width:320,height:640}}),{line}=parts(home);await line.getByText('لم تصل').waitFor();assert.ok(await wide(home)<=0);assert.deepEqual(await weakText(home,'.evening-line'),[]);
});

test('the page file that did not come is asked for again, and the rest of the console works',async t=>{
 const page=await go(t,'home'),{line,ready}=parts(page);await line.waitFor();await page.route('**/console-evening-page.js',r=>r.abort());
 await line.click();await page.locator('.evening-page').getByRole('button',{name:'إعادة المحاولة'}).waitFor();assert.equal(await page.locator('.evening-page h1').count(),1);
 await page.unroute('**/console-evening-page.js');await page.locator('.evening-page').getByRole('button',{name:'إعادة المحاولة'}).click();await ready();
});

test('«يحتاج تدخلك» never says that nothing needs her while captains did not send their round',async t=>{
 const page=await go(t,'home'),{line}=parts(page);await line.getByText('لم تصل').waitFor();
 // Everything else is done: the list has no line left.
 await page.evaluate(()=>{window.server.attention.length=0;for(const i of window.server.invoices)i.status='approved';for(const r of window.asked)r.status='approved';for(const d of window.decisions)d.status='answered';for(const r of window.rounds)r.status='acknowledged';});
 await page.locator('.topbar [data-action=refresh]').click();await page.waitForFunction(()=>!document.querySelector('.attention-panel .attention-row'));
 assert.equal(await page.locator('.attention-empty').isVisible(),false);
 await page.evaluate(()=>{for(const b of window.balances)b.balance=0;});await page.locator('.topbar [data-action=refresh]').click();await line.getByText('لا كابتن معه نقد').waitFor();await page.locator('.attention-empty').waitFor();
});
