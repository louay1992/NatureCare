// «ما بقي قبل نهاية اليوم» (console-evening.js, console-evening-page.js): one line on the home page, and the page of what still
// waits before the day ends at 04:00 in Damascus: payments without a confirmation and decisions without a reply, beside the cash
// that is with the captains now. A captain closes his round by himself, so no round waits here (owner's decision, 29 December
// 2026). The device stands in another time zone all along.
// node tests/console-evening-browser.cjs
const {test}=require('node:test'),assert=require('node:assert/strict');
const {open,weakText,DESK,PHONE,uuid}=require('./console-live-harness.cjs');
const ZONE={timezoneId:'America/Los_Angeles'},EVENING={time:new Date('2026-12-20T18:40:00Z')};// 21:40 in Damascus, 10:40 on the device
// Captains 1-7 hold cash; 8 owes nothing and 9 is owed. Wael (5), Fadi (6) and Anas (7) closed their rounds today.
const world=more=>{
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),say=(message,code='P0001')=>Promise.reject(Object.assign(Error(message),{code}));
 const names=more?.names||['','سامر الخطيب','نزار شاهين','ربيع العلي','عبد الرحمن محمد الحموي الدمشقي','وائل حمدان','فادي منصور','أنس قباني','سعيد','نور'];
 const cash=[0,1250000,620000,480000,390000,2100000,60000,215000,0,-5000];
 window.balances=cash.map((balance,n)=>({captain_id:id(n),name:names[n],balance,shipping_balance:0})).slice(1).reverse();
 // A server before 20261231105000_captain_closes_his_round.sql calls some of them «submitted»: here that changes nothing.
 const round=(n,captain,at)=>({id:id(5000+n),round_no:n,captain_id:id(captain),captain:names[captain],status:!more?.oldServer?'closed':n>6?'submitted':'acknowledged',created_at:at,period_from:'2026-12-20T07:00:00Z',period_to:at,admin_note:null,
  acknowledged_at:null,snapshot:{currency:'ل.س',delivered:[],postponed:[],returns:[],money:{opening:0,collections:cash[captain],payments:0,closing:cash[captain]}}});
 window.round=round;
 window.rounds=[round(8,5,'2026-12-20T18:05:00Z'),round(7,6,'2026-12-20T17:40:00Z'),round(6,7,'2026-12-20T16:00:00Z'),
  round(5,1,'2026-12-19T19:00:00Z'),round(4,2,'2026-12-19T18:00:00Z'),round(3,3,'2026-12-19T17:00:00Z'),round(2,4,'2026-12-18T17:00:00Z')];
 const ask=(n,captain,kind,method,amount,at)=>({id:id(5100+n),request_no:n,captain_id:id(captain),captain:names[captain],kind,method,label:'دفعة',amount,scope:'delivery',note:'',status:'pending',created_at:at});
 window.asked=[ask(1,1,'transfer','postal',300000,'2026-12-20T15:40:00Z'),ask(2,6,'expense',null,25000,'2026-12-20T17:52:00Z')];
 const decision=(n,captain,reason,at)=>({id:id(5200+n),order_id:id(1170+n),order_no:1170+n,captain_id:id(captain),captain:names[captain],reason,note:'',status:'open',created_at:at,customer:'زبون',total:50,order_status:'in_delivery'});
 window.decisions=[decision(2,3,'address','2026-12-20T18:26:00Z'),decision(1,2,'price','2026-12-20T17:48:00Z')];
 Object.assign(window,more);
 window.failing=window.failing||{};
 const owes=captain=>window.balances.find(b=>b.captain_id===captain),answer=(name,run)=>args=>window.failing[name]?say('Failed to fetch',''):run(args);
 const pages=(rows,args)=>rows.slice(args.p_offset||0,(args.p_offset||0)+50);
 window.replies={
  admin_rounds:args=>window.failing.rounds?say('Failed to fetch',''):({open:rounds.filter(r=>r.status==='submitted').length,
   rows:pages(rounds.filter(r=>(args.p_status==='all'||r.status===args.p_status)&&(!args.p_captain||r.captain_id===args.p_captain)),args).map(r=>({...r,custody_now:owes(r.captain_id)?.balance||0,paid_since:0}))}),
  receive_captain_payment:args=>{const b=owes(args.p_captain);b.balance-=Number(args.p_amount);return args.p_id;},
  admin_captain_payment_requests:answer('payments',args=>{const all=asked.filter(r=>r.status==='pending'),rows=all.filter(r=>!args.p_filter?.captain||r.captain_id===args.p_filter.captain),by={};
   for(const r of all){by[r.captain_id]??={count:0,total:0};by[r.captain_id].count++;by[r.captain_id].total+=r.amount;}
   return {rows:rows.slice(args.p_offset||0,(args.p_offset||0)+args.p_limit),counts:{pending:rows.length},pending_total:0,pending_by_captain:by,captains:[],can_decide:true};}),
  admin_captain_request_statuses:args=>Object.fromEntries(window.asked.filter(r=>args.p_ids.includes(r.id)).map(r=>[r.id,r.status])),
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
// Of a round that waits for the administration nothing is left. (The home page has reviews of its own: of an invoice, of a withdrawal.)
const REVIEW=/مراجعة|روجعت|لم تصل جول|تنتظر المراجعة|تُتابع جولات/,ROUND=/جول/;
const HOLD=['وائل حمدان','سامر الخطيب','نزار شاهين','ربيع العلي','عبد الرحمن محمد الحموي الدمشقي','أنس قباني','فادي منصور'];

for(const oldServer of [false,true])test(`the way in${oldServer?', on the server before':''}: one line that counts nothing, and the page is loaded only when it is opened`,async t=>{
 const asked=[],page=await go(t,'home',{size:PHONE,arg:{oldServer}}),{line,names,count,held,row,receive,ready,group}=parts(page);page.on('request',r=>asked.push(r.url()));
 await line.getByText('7 كباتن معهم نقد الآن').waitFor();assert.match(await plain(line),/^ما بقي قبل نهاية اليوم/);
 // The number is of the rows of the list: cash that is with the captains is nothing that waits for the administration.
 const rows=await page.locator('.attention-group>.attention-row').count();assert.equal(await plain(page.locator('[data-attention-count]')),rows+' بنود');
 for(const at of ['.nav-item[href$="#home"] b','.tab-item[data-tab=home] .tab-badge'])assert.equal(await page.locator(at).evaluate(el=>el.textContent.trim()),String(rows),at);
 assert.doesNotMatch(await plain(page.locator('#page')),ROUND);assert.equal((await calls(page,'admin_rounds')).length,0,'the home page reads no round');
 assert.equal(await line.evaluate(el=>el.closest('.attention-panel')!==null&&el.closest('[data-attention-list]')===null),true);
 assert.deepEqual(await page.evaluate(()=>performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/console-evening(-page\.js|\.css)/.test(n))),[],'nothing of the page before it is opened');
 await line.scrollIntoViewIfNeeded();const stood=await page.evaluate(()=>scrollY);
 await line.click();await ready();const steps=await page.evaluate(()=>history.length);assert.ok(asked.some(u=>u.endsWith('console-evening-page.js'))&&asked.some(u=>u.endsWith('console-evening.css')));
 assert.equal(await plain(page.locator('.evening-page h1')),'ما بقي قبل نهاية اليوم');assert.match(await plain(page.locator('.evening-head p')),/^الأحد، 20 كانون الأول · آخر تحديث 21:4\d$/);
 // What the captains owe by the account is on the page in every state; one who is owed takes nothing off it.
 assert.match(await plain(held),/مع الكباتن الآن 7 كباتن · لم يُستلم 5,115,000 ل\.س/);
 // What waits for her comes first and has its number. The cash comes after it, the largest first, and counts nothing.
 for(const [k,n] of [['payments','2'],['decisions','2']])assert.equal(await plain(count(k)),n,k);assert.equal(await count('cash').count(),0);assert.deepEqual(await names('cash'),HOLD);
 const tops=await Promise.all(['payments','decisions','cash'].map(async k=>(await group(k).boundingBox()).y));assert.deepEqual([...tops].sort((a,b)=>a-b),tops);
 // Beside each amount: whether he closed his round today, or when he last did, and what of his waits for a confirmation.
 assert.match(await plain(row('cash',5)),/^وائل حمدان أغلق جولته اليوم 21:05 2,100,000 ل\.س/);
 assert.match(await plain(row('cash',1)),/آخر جولة أمس · له دفعة قيد التأكيد 1,250,000 ل\.س/);assert.match(await plain(row('cash',4)),/آخر جولة منذ يومين/);
 assert.equal(await receive(5).isVisible(),true);assert.equal(await receive(1).count(),0,'the payment he declared is decided first');assert.match(await plain(row('cash',6)),/له طلب قيد التأكيد/);assert.equal(await receive(6).count(),0);
 const call=row('cash',1).locator('a');assert.equal(await call.getAttribute('href'),'tel:+963944000001');assert.equal(await call.getAttribute('aria-label'),'اتصال بالكابتن سامر الخطيب');
 assert.ok((await call.boundingBox()).width>=44&&(await call.boundingBox()).height>=44);
 assert.equal(await page.locator('.tab-item[data-tab=home]').getAttribute('aria-current'),'page');assert.equal(await page.locator('.page-failure').count(),0);assert.ok(await wide(page)<=0);
 const said=await plain(page.locator('.evening-page'));assert.doesNotMatch(said,/إقفال اليوم|إنهاء اليوم/);assert.doesNotMatch(said,REVIEW);
 await page.getByRole('button',{name:'الرئيسية',exact:true}).first().click();await line.waitFor();assert.equal(new URL(page.url()).hash,'#home');
 // It is the step she came by: no new one, and the home page stands where she left it.
 assert.equal(await page.evaluate(()=>history.length),steps);await page.waitForFunction(y=>Math.abs(scrollY-y)<2,stood);
});

for(const [said,time,date,closed] of [
 ['03:59, the evening before',new Date('2026-12-21T00:59:00Z'),/^الأحد، 20 كانون الأول/,/أغلق جولته اليوم 00:30/],
 ['04:00, a new day',new Date('2026-12-21T01:00:10Z'),/^الاثنين، 21 كانون الأول/,/آخر جولة أمس/],
])test(`the working day in Damascus at ${said}`,async t=>{
 // Nizar closed his round at 00:30: it belongs to the evening it closes.
 const page=await go(t,'evening',{time:{time},setup:`(${String(world)})(null);window.rounds.unshift(window.round(9,2,'2026-12-20T21:30:00Z'));`}),{row,ready}=parts(page);await ready();
 assert.match(await plain(page.locator('.evening-head p')),date);assert.match(await plain(row('cash',2)),closed);
});

test('04:00 comes while the page is open: the day turns by itself',async t=>{
 const page=await go(t,'evening',{time:{time:new Date('2026-12-21T00:59:20Z')}}),{row,ready}=parts(page);await ready();assert.match(await plain(row('cash',5)),/أغلق جولته اليوم/);
 await page.clock.fastForward(61000);await row('cash',5).getByText('آخر جولة أمس').waitFor();assert.match(await plain(page.locator('.evening-head p')),/^الاثنين، 21 كانون الأول/);
});

test('desktop: his account opens beside the list, and what is received of him is said in his row, where it stands',async t=>{
 const page=await go(t,'evening'),{group,row,open:way,sheet,held,receive,press,ready}=parts(page);await ready();
 const top=async loc=>Math.round((await loc.boundingBox()).y),column=async k=>Math.round((await group(k).boundingBox()).x);
 assert.ok(await column('payments')>await column('cash'),'what waits stands first, and the cash beside it');assert.equal(await page.locator('.nav-item[href$="#home"]').getAttribute('aria-current'),'page');
 await way('cash',5).click();await sheet.locator('[data-captain-account]').waitFor();assert.equal(await sheet.evaluate(el=>el.matches('.docked')),true);
 assert.notEqual(await row('cash',5).getAttribute('data-current'),null);assert.equal(await row('cash',2).getAttribute('data-current'),null);
 await way('cash',2).click();await sheet.locator('#sheet-title').getByText('نزار شاهين').waitFor();assert.notEqual(await row('cash',2).getAttribute('data-current'),null);assert.equal(await row('cash',5).getAttribute('data-current'),null);
 await press('إغلاق');await page.waitForFunction(()=>!document.querySelector('#sheet').open);
 // The keyboard is back on the row. The browser first gives it to the row that opened the window (5), and the page's answer to the closing puts it right a moment later.
 await page.waitForFunction(id=>document.activeElement.dataset.value===id,uuid(2));
 await page.waitForFunction(()=>!document.querySelector('.workspace.has-record'));const before=[await top(row('cash',1)),await top(row('cash',7))];
 await receive(5).click();await sheet.locator('#payment-amount').waitFor();assert.match(await plain(sheet.locator('#sheet-title')),/وائل حمدان/);
 await sheet.locator('#payment-amount').fill('2000000');await press('تأكيد استلام الدفعة');await row('cash',5).getByText('100,000 ل.س').waitFor();
 await receive(5).click();await sheet.getByRole('button',{name:'كامل المبلغ'}).click();await press('تأكيد استلام الدفعة');await row('cash',5).getByText('لا نقد معه الآن').waitFor();
 assert.equal(await receive(5).count(),0);assert.match(await plain(held),/6 كباتن · لم يُستلم 3,015,000 ل\.س/);await page.waitForFunction(()=>!document.querySelector('#sheet').open&&!document.querySelector('.workspace.has-record'));
 assert.deepEqual([await top(row('cash',1)),await top(row('cash',7))],before,'no row moved');
 // The next reading that she asks for leaves it out.
 await page.locator('.evening-head [data-action=evening-refresh]').click();await row('cash',5).waitFor({state:'detached'});
});

test('phone: a payment and a decision that ended say so in their place; when all is done the page says what was checked, not that the money came',async t=>{
 const page=await go(t,'evening',{size:PHONE}),{row,open:way,count,sheet,clear,held,press,ready,names,group,receive}=parts(page);await ready();
 assert.equal(await row('payments',5102).getByText('مصاريف عمل').count(),1);
 await way('payments',5101).click();await sheet.locator('.creq-sheet').waitFor();await press('اعتماد');await sheet.locator('[data-action="creq-approve"]').filter({visible:true}).first().click();
 await sheet.getByText('اعتُمد').first().waitFor();await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').open);await row('payments',5101).getByText('اعتُمدت',{exact:true}).waitFor();
 assert.deepEqual(await names('payments'),['سامر الخطيب','فادي منصور']);assert.equal(await plain(count('payments')),'1');
 assert.doesNotMatch(await plain(row('cash',1)),/قيد التأكيد/);assert.match(await plain(row('cash',1)),/950,000/);assert.equal(await receive(1).isVisible(),true);
 await way('decisions',5201).click();await sheet.locator('#ops-decision-form').waitFor();await sheet.locator('[name=answer]').fill('السعر ثابت');await sheet.locator('#ops-decision-form [type=submit]').filter({visible:true}).first().click();
 await page.waitForFunction(()=>!document.querySelector('#sheet').open);await row('decisions',5201).getByText('تم الرد').waitFor();
 // A refresh brings the page up to date where it stands: nothing of it is built again, or blinks.
 await page.evaluate(()=>{window.kept=[...document.querySelectorAll('.evening-held,.evening-row,.evening-page .icon')];});const read=(await calls(page,'admin_decisions')).length;await page.locator('.topbar [data-action=refresh]').click();
 await page.waitForFunction(n=>window.calls.filter(c=>c[0]==='admin_decisions').length>n,read);await page.waitForFunction(()=>!document.querySelector('[data-evening-row="00000000-0000-4000-8000-000000005201"]'));
 assert.deepEqual(await page.evaluate(()=>window.kept.filter(n=>!n.isConnected&&!n.closest('.done')).map(n=>n.className)),[]);
 // The rest ended elsewhere, and the captains still have their cash: nothing waits, and the cash is said beside it.
 await page.evaluate(()=>{for(const r of window.asked)r.status='approved';for(const d of window.decisions)d.status='answered';});
 await page.locator('.topbar [data-action=refresh]').click();await clear.waitFor();
 assert.deepEqual(await texts(clear.locator('h2,li')),['لا شيء ينتظر في هذه القائمة','لا دفعة تنتظر التأكيد','لا قرار بلا رد']);
 assert.match(await plain(held),/لم يُستلم/);assert.equal((await names('cash')).length,7);assert.equal(await receive(5).count(),1);
 assert.match(await plain(page.locator('.evening-note')),/^هذه القائمة لا تُقفل حسابًا، ولا تسجّل نقدًا إلا من «استلام الدفعة» بعد تأكيده\. المبالغ هي المستحق على الكباتن/);assert.ok(await wide(page)<=0);
 // One read that failed leaves something unsaid: it does not say that nothing waits.
 await page.evaluate(()=>{window.failing={payments:true};});await page.locator('.topbar [data-action=refresh]').click();await group('payments').getByRole('alert').waitFor();assert.equal(await clear.count(),0);
 // And when nobody holds cash, that is one of the things that were checked.
 await page.evaluate(()=>{window.failing={};window.balances=window.balances.map(b=>({...b,balance:0}));});await page.locator('.topbar [data-action=refresh]').click();await clear.getByText('لا كابتن معه نقد').waitFor();assert.equal(await group('cash').count(),0);
});

test('one read that fails stays in its group, and no payment is offered while the pending ones are not known',async t=>{
 const page=await go(t,'evening',{arg:{failing:{payments:true}}}),{group,names,receive,ready,row}=parts(page);await ready();
 await group('payments').getByRole('alert').waitFor();assert.equal((await names('cash')).length,7);assert.equal(await receive(7).count(),0);
 assert.equal(await page.locator('.evening-page [role=alert]').count(),1);
 const before=(await calls(page,'admin_decisions')).length;await page.evaluate(()=>{window.failing={};});await group('payments').getByRole('button',{name:'إعادة المحاولة'}).click();await receive(7).waitFor();
 assert.equal((await calls(page,'admin_decisions')).length,before,'only what failed is read again');assert.equal((await names('payments')).length,2);
 // The balances alone: who holds cash is not known, and the page does not say that nobody does.
 for(const [key,failed,kept] of [['accounts','cash','payments'],['decisions','decisions','cash']]){
  await page.evaluate(k=>{window.failing={[k]:true};window.brokenTables=k==='accounts'?['captain_balances']:[];},key);await page.locator('.evening-head [data-action=evening-refresh]').click();
  await group(failed).getByRole('alert').waitFor();assert.ok((await names(kept)).length>0,key);assert.equal(await page.locator('.evening-clear').count(),0);
  await page.evaluate(()=>{window.failing={};window.brokenTables=[];});await group(failed).getByRole('button',{name:'إعادة المحاولة'}).click();await page.waitForFunction(()=>!document.querySelector('.evening-page [role=alert]'));
 }
 // The rounds alone: the cash stands without the word of when he closed, and that is said once over it.
 await page.evaluate(()=>{window.failing={rounds:true};});await page.locator('.evening-head [data-action=evening-refresh]').click();await group('cash').getByText('تعذّرت قراءة جولاتهم.').waitFor();
 assert.equal((await names('cash')).length,7);assert.doesNotMatch(await plain(row('cash',5)),/جولة/);assert.equal(await receive(5).count(),1);
 await page.evaluate(()=>{window.failing={};});await group('cash').getByRole('button',{name:'إعادة المحاولة'}).click();await row('cash',5).getByText(/أغلق جولته اليوم/).waitFor();
 // A payment that waits for its confirmation stands in the place of the button.
 await page.evaluate(()=>{window.asked.push({...window.asked[0],id:'00000000-0000-4000-8000-000000005109',captain_id:'00000000-0000-4000-8000-000000000007',captain:'أنس قباني'});});
 await page.locator('.evening-head [data-action=evening-refresh]').click();await row('cash',7).getByText('له دفعة قيد التأكيد').waitFor();assert.equal(await receive(7).count(),0);
});

test('the numbers are the server’s, the longest wait leads, and eight rows stand before the rest',async t=>{
 const many=()=>{const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
  // A server gives the open requests fifty at a time, the newest first: the longest waits are on the last page.
  window.decisions=Array.from({length:120},(_,n)=>({...window.decisions[0],id:id(5500-n),order_no:9000-n,created_at:new Date(Date.parse('2026-12-20T18:30:00Z')-n*60000).toISOString()}));
  for(let n=20;n<32;n++)window.balances.push({captain_id:id(n),name:'كابتن '+n,balance:n*1000,shipping_balance:0});};
 const page=await go(t,'evening',{setup:`(${String(world)})(null);(${String(many)})();`}),{count,row,group,names,ready}=parts(page);await ready();
 assert.equal(await plain(count('decisions')),'120');assert.equal(await group('decisions').locator('.evening-row').count(),8);assert.equal(await group('decisions').locator('.evening-row').first().getAttribute('data-evening-row'),uuid(5381));
 assert.equal(await group('cash').locator('.evening-row').count(),8);
 await group('cash').getByRole('button',{name:'عرض الكل · 19'}).click();assert.equal((await names('cash')).length,19);assert.equal(await page.evaluate(()=>document.activeElement.closest('.evening-row')?.dataset.eveningRow!=null),true,'the first of the rest takes the keyboard');
 await group('decisions').getByRole('button',{name:'عرض الكل · 120'}).click();await page.locator('#page [data-ops-decision]').first().waitFor();assert.equal(new URL(page.url()).hash,'#decisions');
 assert.equal(await row('decisions',5381).count(),0);
});

test('a late answer never draws into another section, over a newer one, or after the sign-out',async t=>{
 const page=await go(t,'evening'),{names,ready,row}=parts(page);await ready();
 const hold=()=>page.evaluate(()=>{const real=window.replies.admin_decisions;let free;const gate=new Promise(r=>{free=r;});window.release=free;window.replies.admin_decisions=args=>{window.replies.admin_decisions=real;return gate.then(()=>({rows:[{...window.decisions[0],id:'00000000-0000-4000-8000-000000005299',captain:'قديم'}],counts:{open:1}}));};});
 await hold();await page.locator('.evening-head [data-action=evening-refresh]').click();
 await page.locator('.nav-item[href$="#finance"]').first().click();await page.locator('#page [data-finance-row]').first().waitFor();
 // The section fills in from several reads: what is compared is the page once it stands still.
 await page.waitForFunction(()=>{const n=document.querySelector('#page').innerHTML.length;if(n!==window.stoodAt)Object.assign(window,{stoodAt:n,stoodSince:performance.now()});return performance.now()-window.stoodSince>400;},null,{polling:50});
 const drawn=await page.locator('#page').innerHTML();await page.evaluate(()=>window.release());await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert.equal(await page.locator('.evening-page').count(),0);assert.equal((await page.locator('#page').innerHTML()).length,drawn.length);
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
 await way('decisions',5201).click();await sheet.locator('#ops-decision-form').waitFor();assert.equal(new URL(page.url()).hash,'#decisions/'+uuid(5201));
 await page.reload();await sheet.locator('#ops-decision-form').waitFor();assert.match(await plain(sheet),/نزار شاهين/);
 await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').open);await ready();assert.equal(new URL(page.url()).hash,'#evening');assert.equal(await row('decisions',5201).isVisible(),true);
});

test('slow answers: the title stands at once, and what comes takes the places kept for it',async t=>{
 const page=await go(t,'home',{size:PHONE}),{line,ready}=parts(page);await line.getByText('معهم نقد الآن').waitFor();
 await page.evaluate(()=>{window.freed=new Promise(r=>{window.release=r;});const real=window.replies.admin_rounds;window.replies.admin_rounds=args=>window.freed.then(()=>real(args));});
 await line.click();await page.locator('.evening-page[aria-busy=true] h1').waitFor();assert.ok(await page.locator('.evening-wait').count()>0);assert.equal(await page.locator('.evening-clear,.evening-ended').count(),0);
 // Read in one step: the page takes the place of its frame in between, and a heading that left has no place.
 const at=()=>page.evaluate(()=>document.querySelector('.evening-page h1').getBoundingClientRect().top);
 const top=await at();assert.ok(top>0);await page.evaluate(()=>window.release());await ready();assert.equal(await at(),top);
});

test('every word can be read in every style, and nothing is wider than a narrow phone',async t=>{
 const page=await go(t,'evening',{size:{width:320,height:640},options:{reducedMotion:'reduce'},arg:{names:['','سامر الخطيب','عبد الرحمن محمد نور الدين الحموي الدمشقي','ربيع العلي','عبدالرحمنالحمويالدمشقيالطويلجدًا','وائل حمدان','فادي منصور','محمد عبد القادر شمس الدين قباني','سعيد','نور']}}),{ready,receive,names}=parts(page);await ready();
 assert.ok((await names('cash')).includes('عبدالرحمنالحمويالدمشقيالطويلجدًا'));assert.ok(await wide(page)<=0);assert.ok((await receive(7).boundingBox()).height>=44);
 assert.deepEqual(await page.locator('.evening-page :is(button,a,summary)').evaluateAll(all=>all.filter(n=>n.getClientRects().length&&n.getBoundingClientRect().height<43.5).map(n=>n.textContent.trim())),[]);
 assert.deepEqual(await weakText(page,'.evening-page'),[]);
 const home=await go(t,'home',{size:{width:320,height:640}}),{line}=parts(home);await line.getByText('معهم نقد الآن').waitFor();assert.ok(await wide(home)<=0);assert.deepEqual(await weakText(home,'.evening-line'),[]);
});

test('the page file that did not come is asked for again, and the rest of the console works',async t=>{
 const page=await go(t,'home'),{line,ready}=parts(page);await line.waitFor();await page.route('**/console-evening-page.js',r=>r.abort());
 await line.click();await page.locator('.evening-page').getByRole('button',{name:'إعادة المحاولة'}).waitFor();assert.equal(await page.locator('.evening-page h1').count(),1);
 await page.unroute('**/console-evening-page.js');await page.locator('.evening-page').getByRole('button',{name:'إعادة المحاولة'}).click();await ready();
});

test('«يحتاج تدخلك» says that nothing needs her while captains hold cash: it is no work of hers that waits',async t=>{
 const page=await go(t,'home'),{line}=parts(page);await line.getByText('7 كباتن معهم نقد الآن').waitFor();
 // Everything else is done: the list has no line left.
 await page.evaluate(()=>{window.server.attention.length=0;for(const i of window.server.invoices)i.status='approved';for(const r of window.asked)r.status='approved';for(const d of window.decisions)d.status='answered';});
 await page.locator('.topbar [data-action=refresh]').click();await page.locator('.attention-empty').waitFor();assert.equal(await page.locator('.attention-panel .attention-row').count(),0);assert.match(await plain(line),/7 كباتن معهم نقد الآن/);
 for(const [left,said] of [[2,'كابتنان معهما نقد الآن'],[1,'كابتن واحد معه نقد الآن'],[0,'لا كابتن معه نقد الآن']]){
  await page.evaluate(n=>{let left=n;window.balances=window.balances.map(b=>({...b,balance:left-->0?70000:0}));},left);await page.locator('.topbar [data-action=refresh]').click();await line.getByText(said).waitFor();
 }
});

/* ---------- the page follows the day ---------- */
const settle=page=>page.evaluate(()=>new Promise(r=>setTimeout(r,350)));
const rounds=async page=>(await calls(page,'admin_rounds')).length;
const minute=async page=>{await page.clock.fastForward(61000);await settle(page);};
const change=(page,list,n,values)=>page.evaluate(([list,n,values])=>{window[list]=window[list].map(x=>x.id.endsWith(String(n))?{...x,...values}:x);},[list,n,values]);
const where=page=>page.evaluate(()=>{const e=document.activeElement;return [e.dataset.action||e.tagName,(e.closest('[data-evening-row]')?.dataset.eveningRow||'').slice(-4)].join(' ').trim();});

test('what others do reaches the open page within a minute, at a signal and when it is seen again; no line moves and a typed reply stays',async t=>{
 const page=await go(t,'evening'),{row,open:way,sheet,count,names,ready}=parts(page),top=(k,n)=>row(k,n).evaluate(e=>Math.round(e.getBoundingClientRect().top+scrollY)),seen=async(k,n)=>Math.round((await row(k,n).boundingBox()).y);await ready();
 // «مباشر» is said by the same mark as on the home page, once its channels are open.
 await page.locator('.topbar .live-state[data-state=live]').waitFor();assert.match(await page.locator('.topbar .live-state').getAttribute('title'),/المبالغ/);
 assert.deepEqual((await page.evaluate(()=>[...new Set(window.joins)])).filter(x=>!['console:orders','console:followups','console:decisions','console:captain-requests','console:invoices','console:stock','console:home'].includes(x)),[],'no new channel');
 await way('decisions',5202).click();await sheet.locator('[name=answer]').fill('العنوان بجانب المدرسة');await settle(page);
 await way('decisions',5202).hover();const apart=async()=>await top('cash',7)-await top('cash',5),stood=await apart(),pointed=await seen('decisions',5202),whole=await rounds(page);
 // Nothing changed: a minute later the day's rounds, a heavy answer, are not read again.
 const light=(await calls(page,'admin_decisions')).length;await minute(page);assert.ok((await calls(page,'admin_decisions')).length>light);assert.equal(await rounds(page),whole);
 await change(page,'decisions',5201,{status:'answered'});await page.evaluate(()=>{window.asked.push({...window.asked[0],id:'00000000-0000-4000-8000-000000005109',captain_id:'00000000-0000-4000-8000-000000000003',captain:'ربيع العلي'});window.balances=window.balances.map(b=>b.name==='سعيد'?{...b,balance:9000000}:b);});
 await minute(page);await row('decisions',5201).getByText('تم الرد').waitFor();await row('payments',5109).waitFor();await row('cash',8).waitFor();
 assert.deepEqual(await names('cash'),[...HOLD,'سعيد'],'what came stands last');assert.equal(await apart(),stood,'no row of the captains grew or shrank');
 assert.ok(Math.abs(await seen('decisions',5202)-pointed)<2,'what is under the pointer stays there while the list above it grows');
 assert.equal(await sheet.locator('[name=answer]').inputValue(),'العنوان بجانب المدرسة');
 // A signal, without a minute: a captain who closed his round, a payment and a decision.
 await page.evaluate(()=>{window.rounds.unshift(window.round(9,2,'2026-12-20T18:42:00Z'));window.signal('home','rounds');});await row('cash',2).getByText('أغلق جولته اليوم 21:42').waitFor();assert.equal(await rounds(page),whole+1);
 await page.evaluate(()=>{window.asked=window.asked.filter(x=>!x.id.endsWith('5102'));window.signal('captain-requests','request');});await row('payments',5102).locator('.evening-ok').waitFor();assert.equal(await plain(count('payments')),'2');
 await change(page,'decisions',5202,{status:'answered'});await page.evaluate(()=>window.signal('decisions','decision','00000000-0000-4000-8000-000000005202'));await row('decisions',5202).getByText('تم الرد').waitFor();assert.equal(await rounds(page),whole+1,'the rounds are read for a round alone');
 // The tab was away: it is read when it is seen again.
 await page.clock.fastForward(20000);await settle(page);await page.evaluate(()=>{window.balances=window.balances.map(b=>b.name==='أنس قباني'?{...b,balance:0}:b);document.dispatchEvent(new Event('visibilitychange'));});await row('cash',7).getByText('لا نقد معه الآن').waitFor();
 // The line is down: the mark says how often instead, and the page still follows.
 await page.evaluate(()=>window.dropLive());await page.locator('.topbar .live-state[data-state=fallback]').waitFor();assert.match(await plain(page.locator('.topbar .live-state')),/يُحدَّث كل دقيقة/);
 await page.evaluate(()=>{window.asked.push({...window.asked[0],id:'00000000-0000-4000-8000-000000005110'});});await minute(page);await row('payments',5110).waitFor();
});

test('a quiet reading that fails leaves what stands, and says so only when it fails again',async t=>{
 const page=await go(t,'evening'),{row,group,ready}=parts(page);await ready();await page.evaluate(()=>{window.failing={decisions:true};});
 const said=await plain(page.locator('.evening-head p'));await minute(page);assert.equal(await row('decisions',5201).isVisible(),true);assert.equal(await page.locator('.evening-page [role=alert]').count(),0);assert.equal(await plain(page.locator('.evening-head p')),said,'the hour is of the last whole reading');
 await minute(page);await group('decisions').getByRole('alert').waitFor();assert.equal(await row('cash',5).isVisible(),true);
});

for(const [place,open] of [['the page',async(page,p)=>{await p.ready();await p.open('decisions',5201).click();}],['its own section',async page=>{await page.locator(`#page [data-action="ops-decision"][data-value="${uuid(5201)}"]`).first().click();}]])
 test(`what a colleague ended is not sent again from ${place}: it is shown, with what was typed`,async t=>{
  for(const size of place==='the page'?[DESK,PHONE]:[PHONE]){
   const page=await go(t,place==='the page'?'evening':'decisions',{size}),p=parts(page),{sheet,press}=p;await open(page,p);await sheet.locator('[name=answer]').fill('السعر ثابت');
   await change(page,'decisions',5201,{status:'answered',answer:'رد الزميل',answered_by:'سوسن',answered_at:'2026-12-20T18:41:00Z'});await sheet.locator('#ops-decision-form [type=submit]').filter({visible:true}).first().click();
   await sheet.locator('.ops-ended').waitFor();assert.equal((await calls(page,'admin_answer_decision')).length,0);const said=await plain(sheet);assert.match(said,/رد الزميل/);assert.match(said,/سوسن/);
   assert.equal(await sheet.locator('.ops-kept textarea').inputValue(),'السعر ثابت');assert.equal(await sheet.locator('.ops-kept textarea').evaluate(e=>e.readOnly),true);assert.equal(await page.evaluate(()=>document.activeElement.matches('.ops-ended')),true);
   await page.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async x=>{window.copied=x;}}});});await press('نسخ');await page.waitForFunction(()=>window.copied==='السعر ثابت');assert.ok(await wide(page)<=0);
   if(place==='the page')await p.row('decisions',5201).getByText('تم الرد').waitFor({state:'attached'});
  }
 });

test('a request that cannot be read again is not answered, and the reply stays',async t=>{
 const page=await go(t,'evening'),{open:way,sheet,ready}=parts(page);await ready();await way('decisions',5201).click();await sheet.locator('[name=answer]').fill('السعر ثابت');
 const send=()=>sheet.locator('#ops-decision-form [type=submit]').filter({visible:true}).first().click();
 await page.evaluate(()=>{window.failing={decisions:true};});await send();await page.waitForFunction(()=>document.querySelector('#ops-form-error').textContent);assert.equal((await calls(page,'admin_answer_decision')).length,0);assert.equal(await sheet.locator('[name=answer]').inputValue(),'السعر ثابت');
 await page.evaluate(()=>{window.failing={};});await send();await page.waitForFunction(()=>!document.querySelector('#sheet').open);assert.equal((await calls(page,'admin_answer_decision')).length,1);
});

test('a late answer never takes the place of what was opened after it, and the pressed row says at once that it loads',async t=>{
 for(const size of [DESK,PHONE]){
  const page=await go(t,'evening',{size}),{open:way,sheet,receive,ready}=parts(page);await ready();
  if(size===DESK){
   // The question that comes before the payment form.
   await page.evaluate(()=>{const real=window.replies.admin_captain_payment_requests;const gate=new Promise(r=>{window.release=r;});window.replies.admin_captain_payment_requests=args=>args.p_filter?.captain?(window.asking=true,gate.then(()=>real(args))):real(args);window.restore=()=>{window.replies.admin_captain_payment_requests=real;};window.asked.push({...window.asked[0],id:'00000000-0000-4000-8000-000000005109',captain_id:'00000000-0000-4000-8000-000000000007'});});
   await receive(7).click();await page.waitForFunction(()=>window.asking);await way('cash',2).click();await sheet.locator('[data-captain-account]').waitFor();await page.evaluate(()=>window.release());await settle(page);
   assert.match(await plain(sheet.locator('#sheet-title')),/نزار شاهين/);assert.equal(await sheet.locator('.creq-gate-list').count(),0);await page.evaluate(()=>{window.asked.pop();window.restore();});
  }
  // A payment's record comes from the server too.
  const row=way('payments',5101),high=(await row.boundingBox()).height;await page.evaluate(()=>{const real=window.replies.admin_captain_payment_request;let free;const gate=new Promise(r=>{free=r;});window.release=free;window.replies.admin_captain_payment_request=args=>gate.then(()=>real(args));window.restore=()=>{window.replies.admin_captain_payment_request=real;};});
  await row.click();assert.equal(await row.getAttribute('aria-busy'),'true');assert.equal(await row.evaluate(e=>getComputedStyle(e.querySelector('.evening-copy'),'::after').content),'"جارٍ التحميل…"');assert.equal((await row.boundingBox()).height,high);
  if(size===DESK){await way('decisions',5201).click();await sheet.locator('[name=answer]').fill('السعر ثابت');}else{await receive(7).click();await sheet.locator('#payment-amount').fill('100000');}
  await page.evaluate(()=>window.release());await settle(page);
  if(size===DESK)assert.equal(await sheet.locator('[name=answer]').inputValue(),'السعر ثابت');else assert.equal(await sheet.locator('#payment-amount').inputValue(),'100000');
  assert.equal(await row.getAttribute('aria-busy'),null);await page.evaluate(()=>window.restore());
 }
});

test('a payment that ended says how, and its amount stays',async t=>{
 const page=await go(t,'evening',{size:PHONE}),{row,ready}=parts(page);await ready();
 await page.evaluate(()=>{const base=window.asked[0];window.asked=[...window.asked,...[5103,5104].map(n=>({...base,id:'00000000-0000-4000-8000-00000000'+n}))];});await page.locator('.topbar [data-action=refresh]').click();await row('payments',5104).waitFor();
 for(const [n,status] of [[5101,'approved'],[5102,'rejected'],[5103,'cancelled'],[5104,'approved']])await change(page,'asked',n,{status});
 await page.evaluate(()=>{const real=window.replies.admin_captain_request_statuses;window.replies.admin_captain_request_statuses=a=>real({p_ids:a.p_ids.filter(id=>!id.endsWith('5104'))});});
 await minute(page);const green=await page.evaluate(()=>{const p=document.createElement('i');p.style.color='var(--nc-positive)';document.querySelector('.evening-page').append(p);const c=getComputedStyle(p).color;p.remove();return c;});
 for(const [n,said,good] of [[5101,'اعتُمدت',true],[5102,'رُفضت',false],[5103,'ألغاها الكابتن',false],[5104,'لم تعد تنتظر',false]]){
  const mark=row('payments',n).locator('.evening-ok');await mark.waitFor();assert.equal(await plain(mark),said);assert.equal(await mark.evaluate(e=>getComputedStyle(e).color)===green,good,said);assert.match(await plain(row('payments',n)),/ل\.س/,said);
 }
 const reads=await page.evaluate(()=>window.calls.filter(([name])=>name==='admin_captain_request_statuses'||name==='admin_captain_payment_request'));
 assert.equal(reads.length,1);assert.equal(reads[0][1].p_ids.length,4);
 assert.equal(await wide(page)<=0,true);assert.deepEqual(await weakText(page,'.evening-page'),[]);
});

test('his line shows what is with him now',async t=>{
 const page=await go(t,'evening'),{row,ready}=parts(page);await ready();assert.match(await plain(row('cash',5)),/2,100,000/);
 await page.evaluate(()=>{window.balances=window.balances.map(b=>b.name==='وائل حمدان'?{...b,balance:300000}:b);});await minute(page);await row('cash',5).getByText(/300,000/).waitFor();assert.doesNotMatch(await plain(row('cash',5)),/2,100,000/);
});

test('the home line and its counts agree with the page she just left',async t=>{
 const page=await go(t,'home',{size:PHONE}),{line,names,ready}=parts(page);await line.getByText('7 كباتن معهم نقد الآن').waitFor();
 await page.evaluate(()=>{window.balances=window.balances.map(b=>['سامر الخطيب','نزار شاهين'].includes(b.name)?{...b,balance:0}:b);});await change(page,'decisions',5201,{status:'answered'});
 await line.click();await ready();assert.equal((await names('cash')).length,5);
 // No answer reaches the home after the page: what it says is what the page read.
 await page.evaluate(()=>{for(const name of ['admin_rounds','admin_decisions'])window.replies[name]=()=>new Promise(()=>{});});await page.getByRole('button',{name:'الرئيسية',exact:true}).first().click();await line.waitFor();
 assert.match(await plain(line),/5 كباتن معهم نقد الآن/);assert.match(await plain(page.locator('.attention-panel')),/طلب قرار واحد|قرار واحد/);
});

test('the keyboard comes back to the row, or to the head of its group',async t=>{
 const page=await go(t,'evening'),{open:way,row,sheet,receive,ready,group}=parts(page);await ready();
 await receive(7).focus();await page.keyboard.press('Enter');await sheet.locator('#payment-amount').waitFor();await settle(page);await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#sheet').open);await settle(page);assert.equal(await where(page),'evening-receive 0007');
 await page.keyboard.press('Enter');await sheet.locator('#payment-amount').fill('215000');await page.keyboard.press('Enter');await row('cash',7).getByText('لا نقد معه الآن').waitFor();await settle(page);assert.equal(await where(page),'finance-captain 0007');
 // Someone else received it while the keyboard was on the button.
 const other=await go(t,'evening'),q=parts(other);await q.ready();await q.receive(7).focus();await other.evaluate(()=>{window.balances=window.balances.map(b=>b.name==='أنس قباني'?{...b,balance:0}:b);});await minute(other);await q.receive(7).waitFor({state:'detached'});assert.equal(await where(other),'finance-captain 0007');
 // A retry whose button went with its answer.
 await page.evaluate(()=>{window.failing={decisions:true};});await page.locator('.evening-head [data-action=evening-refresh]').click();const again=group('decisions').getByRole('button',{name:'إعادة المحاولة'});await again.waitFor();
 await page.evaluate(()=>{window.failing={};});await again.focus();await page.keyboard.press('Enter');await way('decisions',5201).waitFor();await settle(page);assert.equal(await page.evaluate(()=>document.activeElement.matches('[data-evening=decisions] h2')),true);
});

test('the strip opens the captains it counted',async t=>{
 const page=await go(t,'evening'),{held,ready}=parts(page);await ready();assert.match(await plain(held),/7 كباتن/);await held.click();await page.locator('#page tr[data-finance-row]').first().waitFor();
 assert.equal(new URL(page.url()).hash.split('?')[0],'#finance');assert.equal(await page.locator('#page tr[data-finance-row]').count(),7);await page.goBack();await ready();
});

test('the home page stays light: it reads no round at any hour, and the cash follows a payment that was decided',async t=>{
 for(const time of ['2026-12-20T14:30:00Z','2026-12-20T18:40:00Z']){
  const page=await go(t,'home',{time:{time:new Date(time)}}),{line}=parts(page);await line.getByText('7 كباتن معهم نقد الآن').waitFor();for(let n=0;n<3;n++)await minute(page);
  await page.evaluate(()=>{window.balances=window.balances.map(b=>b.name==='أنس قباني'?{...b,balance:0}:b);window.signal('captain-requests','request');window.signal('home','rounds');});await page.clock.fastForward(35000);
  await line.getByText('6 كباتن معهم نقد الآن').waitFor();assert.equal(await rounds(page),0,time);
 }
});

test('balances that cannot be read leave the other counts of the home alone, and the line says no number',async t=>{
 const page=await go(t,'home',{size:PHONE}),{line}=parts(page);await line.getByText('7 كباتن معهم نقد الآن').waitFor();const list=page.locator('.attention-panel');assert.match(await plain(list),/قرار/);
 await page.evaluate(()=>{window.brokenTables=['captain_balances'];window.decisions=[];window.signal('decisions','decision');});await page.clock.fastForward(35000);await settle(page);await minute(page);await minute(page);
 assert.equal(await page.locator('.attention-panel .attention-row:not(.live-gone):not(.is-done)').filter({hasText:'من الكباتن بانتظار الرد'}).filter({hasNot:page.locator('.live-gone-mark')}).count(),0);await line.getByText('الدفعات والقرارات ونقد الكباتن').waitFor();
 await page.evaluate(()=>{window.brokenTables=[];window.signal('captain-requests','request');});await minute(page);await line.getByText('7 كباتن معهم نقد الآن').waitFor();
});

test('days by the calendar, its name in the bar, and the card of a clear day across a desk',async t=>{
 const page=await go(t,'evening',{time:{time:new Date('2026-12-20T15:05:00Z')}}),{row,ready,clear}=parts(page);await ready();
 // Closed on the 18th at 20:00, and it is 18:05 on the 20th: 46 hours, and two days on the calendar.
 assert.match(await plain(row('cash',4)),/آخر جولة منذ يومين/);assert.equal(await plain(page.locator('.breadcrumbs b')),'ما بقي قبل نهاية اليوم');
 // One who has closed no round yet is said so once every round is known.
 await page.evaluate(()=>{window.rounds=window.rounds.filter(r=>r.captain!=='ربيع العلي');});await page.locator('.evening-head [data-action=evening-refresh]').click();await row('cash',3).getByText('لم يغلق جولة بعد').waitFor();
 await page.evaluate(()=>{window.balances=window.balances.map(b=>({...b,balance:0}));window.asked=[];window.decisions=[];});await page.locator('.evening-head [data-action=evening-refresh]').click();await clear.waitFor();
 assert.ok(Math.abs((await clear.boundingBox()).width-(await page.locator('.evening-held').boundingBox()).width)<2);
});

test('large text on a narrow phone: the amounts go under their names and nothing scrolls sideways',async t=>{
 for(const [width,size] of [[320,'200%'],[390,'150%']]){
  const page=await go(t,'evening',{size:{width,height:700}}),{ready,open:way}=parts(page);await ready();await page.evaluate(f=>{document.documentElement.style.fontSize=f;},size);await settle(page);
  assert.ok(await wide(page)<=0,size);assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.evening-page :is(b,small,strong,span,p,h1,h2,button)')].filter(e=>e.getClientRects().length&&!e.closest('.sr-only')&&(e.getBoundingClientRect().left<-1||e.getBoundingClientRect().right>innerWidth+1||e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).display!=='inline')).map(e=>e.className+':'+e.textContent.trim().slice(0,30))),[],size);
  const at=await way('cash',1).evaluate(e=>[e.querySelector('b').getBoundingClientRect().bottom,e.querySelector('.amount').getBoundingClientRect().top]);assert.ok(at[1]>=at[0],'under the name at '+size);
 }
 // The same phone with its own text: the amount stands beside the name.
 const page=await go(t,'evening',{size:PHONE}),{ready,open:way}=parts(page);await ready();const at=await way('cash',2).evaluate(e=>[e.querySelector('.evening-copy').getBoundingClientRect().bottom,e.querySelector('.amount').getBoundingClientRect().top]);assert.ok(at[1]<at[0]);
});
