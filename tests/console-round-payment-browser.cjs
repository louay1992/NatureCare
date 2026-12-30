// The captains' statements («كشوف الجولات», console-captain-ops.js). A captain closes his round by himself, and its statement stands
// here to be looked at: nothing in it waits for the administration (owner's decision, 29 December 2026). What he still owes may be
// received from inside it, and the statement stands again with the new balance after that.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {open,weakText,DESK,PHONE,uuid}=require('./console-live-harness.cjs');
const world=more=>{
 Object.assign(window,more);
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),refuse=(message,code='P0001')=>Promise.reject(Object.assign(Error(message),{code}));
 const [A,B]=[id(1),id(2)];
 window.balances=[{captain_id:A,name:'سامي',balance:110000,shipping_balance:0},{captain_id:B,name:'نور',balance:50000,shipping_balance:30000}];
 const owes=captain=>window.balances.find(b=>b.captain_id===captain);
 // A server before 20261231105000_captain_closes_his_round.sql: a round waited for a review there, and its statement has no wages.
 const old=!!window.oldServer,round=(n,captain,name,at,status,snapshot)=>({id:id(5000+n),round_no:n,captain_id:captain,captain:name,status:old?status:'closed',created_at:at,period_from:'2026-12-19T06:00:00Z',period_to:at,
  admin_note:old&&status==='acknowledged'?'روجعت مع المستودع':null,acknowledged_at:old&&status==='acknowledged'?at:null,
  snapshot:{currency:'ل.س',delivered:[],postponed:[],returns:[],money:{opening:0,collections:50000,payments:0,closing:50000},...old?{}:{wages:{orders:9000,pickups:0,gifts:0,exchanges:0,incentives:0,total:9000,sham:0}},...snapshot}});
 const order=(no,customer,amount,method,fee)=>({order_id:id(100+no),order_no:no,customer,amount,at:'2026-12-20T08:05:00Z',...old?{}:{method,fee}});
 window.rounds=[
  round(13,B,'نور','2026-12-20T17:00:00Z','submitted'),
  round(12,A,'سامي','2026-12-20T09:00:00Z','submitted',{delivered:[order(498,'زبون نقدي',62000,'cash',9000),order(499,'زبون شام كاش',20000,'sham',6000),order(500,'زبون دفع للإدارة',-7000,'admin',7000)],
   postponed:[{order_id:id(601),order_no:501,customer:'زبون مؤجل',deliver_from:'2026-12-21T07:00:00Z',deliver_to:'2026-12-21T10:00:00Z',confirmed:false}],
   returns:[{order_id:id(597),order_no:497,customer:'زبون رافض',status:'returned',pieces:2,at:'2026-12-20T07:00:00Z'}],
   money:{opening:50000,collections:75000,pickups:10000,payments:0,wallet_fees:7000,peer_in:4000,peer_out:3000,adjustments:1000,closing:110000},...old?{}:{wages:{orders:22000,pickups:3000,gifts:0,exchanges:0,incentives:0,total:25000,sham:6000}}}),
  round(11,B,'نور','2026-12-19T18:00:00Z','acknowledged')];
 window.paid=[];window.asked=window.asked||[];
 // 'lost' did it and its answer never came; 'cut' never reached the server.
 const once=(name,run)=>args=>{const said=window.once?.[name];if(!said)return run(args);delete window.once[name];if(said==='lost')run(args);return refuse('Failed to fetch','');};
 window.replies={
  admin_rounds:args=>{const oldest=old&&args.p_status==='submitted',at=r=>Date.parse(r.created_at),rows=rounds.filter(r=>(args.p_status==='all'||r.status===args.p_status)&&(!args.p_captain||r.captain_id===args.p_captain)).sort((x,y)=>oldest?at(x)-at(y):at(y)-at(x));
   return {open:rounds.filter(r=>r.status==='submitted').length,oldest_first:oldest,rows:rows.slice(args.p_offset,args.p_offset+50).map(r=>({...r,custody_now:owes(r.captain_id).balance,paid_since:paid.filter(p=>p.p_captain===r.captain_id).reduce((a,p)=>a+Number(p.p_amount),0)}))};},
  admin_ack_round:()=>refuse('إغلاق الجولة إجراء يخص الكابتن ولا يحتاج مراجعة. حدّث الصفحة'),
  receive_captain_payment:once('receive_captain_payment',args=>{if(paid.some(p=>p.p_id===args.p_id))return args.p_id;paid.push(args);const b=owes(args.p_captain);b.balance-=Number(args.p_amount);if(args.p_scope==='shipping')b.shipping_balance-=Number(args.p_amount);return args.p_id;}),
  admin_captain_payment_requests:args=>{const rows=asked.filter(r=>r.status==='pending'&&(!args.p_filter?.captain||r.captain_id===args.p_filter.captain));return {rows,counts:{pending:rows.length},pending_total:0,pending_by_captain:{},captains:[],can_decide:true};},
  admin_captain_payment_request:args=>({...asked.find(r=>r.id===args.p_id),others:[],recent:[],captain_balance:owes(B).balance,can_decide:true}),
  admin_decide_captain_payment_request:args=>{const r=asked.find(x=>x.id===args.p_id);r.status=args.p_approve?'approved':'rejected';r.decided_at='2026-12-20T10:00:00Z';return r;},
  console_section_data:args=>({captains:[{id:A,name:'سامي'},{id:B,name:'نور'}],balances:window.balances,payments:[],warehouses:[]}),
 };
};
const sent=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).map(c=>c[1]),name);
const bare=text=>text.replace(/[\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim(),plain=async at=>bare(await at.textContent());
const parts=page=>{const sheet=page.locator('#sheet');return {sheet,title:sheet.locator('#sheet-title'),body:sheet.locator('.sheet-body'),amount:sheet.locator('#payment-amount'),left:sheet.locator('#payment-left'),
 all:sheet.getByRole('button',{name:'كامل المبلغ'}),press:name=>sheet.getByRole('button',{name,exact:true}).filter({visible:true}).first().click()};};
const row=(page,n)=>page.locator(`#page [data-ops-round="${uuid(5000+n)}"]`),rows=page=>page.locator('#page [data-ops-round]').evaluateAll(list=>list.map(x=>Number(x.dataset.opsRound.slice(-4))-5000));
const openRound=async(page,n)=>{await page.locator(`#page [data-action="ops-round"][data-value="${uuid(5000+n)}"]`).first().click();await page.locator('#sheet .round-money').waitFor();};
const shut=page=>page.waitForFunction(()=>!document.querySelector('#sheet').open);
// What the bar shows, from its beginning on the right.
const bar=sheet=>sheet.locator('.sheet-footer').evaluate(foot=>[...foot.querySelectorAll('button')].filter(b=>b.offsetParent).sort((a,b)=>b.getBoundingClientRect().right-a.getBoundingClientRect().right).map(b=>b.textContent.trim()));
// Of a round that waits for the administration nothing is left: neither its words nor its controls.
const REVIEW=/مراجعة|روجعت|بانتظار|اعتماد الجولة|إقفال|مقفل/;

test('a narrow desk and a tablet: the custody at the closing is in sight without scrolling sideways',async t=>{
 for(const size of [{width:1024,height:768},{width:768,height:1024}]){
  const page=await open(t,'rounds',{size,setup:world,arg:{}});await row(page,12).waitFor();
  const sides=await page.evaluate(()=>{const box=document.querySelector('#page .table-scroll').getBoundingClientRect(),sum=document.querySelector('#page [data-ops-round] .amount').getBoundingClientRect();return [sum.left-box.left,box.right-sum.right].map(Math.round);});
  assert.ok(sides.every(x=>x>=0),size.width+': '+sides);
  // The longest of names and a sum of seven figures: both wrap before the sum leaves the desk.
  const far=await page.evaluate(()=>{const row=document.querySelector('#page [data-ops-round]');row.querySelector('b').textContent='عبد الرحمن محمد الحموي الدمشقي';row.querySelector('.amount').textContent='1,250,000 ل.س';
   const box=document.querySelector('#page .table-scroll').getBoundingClientRect(),sum=row.querySelector('.amount').getBoundingClientRect();return [sum.left-box.left,box.right-sum.right].map(Math.round);});
  assert.ok(far.every(x=>x>=0),size.width+', a long name: '+far);
 }
});
test('larger text of the browser: what he did not deliver stays clear of his wages',async t=>{
 const page=await open(t,'rounds',{size:DESK,setup:world,arg:{}});await row(page,12).waitFor();
 const over=await page.evaluate(()=>{document.documentElement.style.fontSize='150%';
  return [...document.querySelectorAll('#page .rounds-table td')].filter(td=>[...td.querySelectorAll('small')].some(x=>x.scrollWidth>x.clientWidth+1)).map(td=>td.innerText);});
 assert.deepEqual(over,[]);
});
for(const oldServer of [false,true])for(const [name,size] of [['desktop',DESK],['phone',PHONE]])test(`${name}, ${oldServer?'the server before':'the server now'}: the statements stand newest first, for looking only`,async t=>{
 const page=await open(t,'rounds',{size,setup:world,arg:{oldServer}}),{sheet,title,press}=parts(page),list=page.locator('#page');
 await row(page,12).waitFor();assert.deepEqual(await rows(page),[13,12,11]);
 assert.deepEqual([...new Set((await sent(page,'admin_rounds')).map(a=>a.p_status))],['all'],'every round, whatever an older server calls it');
 assert.equal(await list.getByRole('tab').count(),0);assert.doesNotMatch(await plain(list),REVIEW);
 assert.equal(await list.locator('[data-result]').getAttribute('data-result'),'3 كشوف');
 // Who closed it, when, what he delivered and what he had to have with him.
 const one=await plain(row(page,12)),rest=['طلب مؤجل واحد','طرد واحد للإرجاع'];for(const said of ['سامي','#12','20 كانون الأول، 12:00','110,000 ل.س',...size===DESK?rest:[]])assert.ok(one.includes(said),said+' in '+one);
 if(size===PHONE)assert.ok(!rest.some(said=>one.includes(said)),'the card stays short: what he did not deliver is in the statement');
 assert.match(one,/3 طلبات/);assert.equal(/25,000 ل\.س/.test(one),!oldServer,'his wages, from a server that says them');
 assert.doesNotMatch(await plain(row(page,13)),/مؤجل|للإرجاع/,'what there was none of is not named');
 // The statement: beside the list on a desk, over the whole screen on a phone.
 await openRound(page,12);assert.equal(await plain(title),'كشف الجولة #12 · سامي');assert.ok(page.url().includes(uuid(5012)));
 assert.equal(await sheet.evaluate(at=>at.classList.contains('docked')),name==='desktop');
 const all=await plain(sheet);assert.doesNotMatch(all,REVIEW);assert.equal(await sheet.locator('textarea,input,select,button[type=submit]').count(),0);
 for(const said of ['#498 · زبون نقدي','#501 · زبون مؤجل','#497 · زبون رافض','قطعتان'])assert.ok(all.includes(said),said);
 for(const said of ['نقدًا','بشام كاش','دُفع للإدارة','25,000 ل.س'])assert.equal(all.includes(said),!oldServer,said);
 // The movement of his custody: the lines that hold nothing are left out, and the others add up to what he had to have.
 const money=sheet.locator('.ops-money'),lines=(await money.locator('.line-item:not(.total)').allTextContents()).map(bare);
 assert.deepEqual(lines,['رصيد بداية الجولة50,000 ل.س','تحصيل الطلبات+75,000 ل.س','استلم من كباتن+4,000 ل.س','طلبات قبض دفعها-10,000 ل.س','سلّم لكباتن-3,000 ل.س','أجور طلبات مدفوعة من الرصيد-7,000 ل.س','تسويات ومرتجعات+1,000 ل.س']);
 assert.equal(lines.reduce((sum,line)=>sum+Number(line.match(/-?[\d,]+(?= ل\.س)/)[0].replaceAll(',','')),0),110000);
 assert.equal(await plain(money.locator('.line-item.total')),'العهدة عند الإغلاق110,000 ل.س');
 assert.deepEqual(await bar(sheet),['استلام الدفعة','إغلاق']);
 assert.deepEqual(await page.evaluate(()=>[document.documentElement.scrollWidth<=innerWidth+1,document.querySelector('#sheet').scrollWidth<=document.querySelector('#sheet').clientWidth+1]),[true,true]);
 if(name==='desktop'){
  // The keys go through the statements, and the list marks the one that is open.
  assert.equal(await row(page,12).getAttribute('data-current'),'');
  await page.keyboard.press('j');await title.getByText('#11').waitFor();assert.equal(await row(page,11).getAttribute('data-current'),'');
  await row(page,13).locator('td').nth(2).click();await title.getByText('#13').waitFor();
 }
 await press('إغلاق');await shut(page);assert.deepEqual(await rows(page),[13,12,11]);
 assert.equal((await sent(page,'admin_ack_round')).length,0,'nothing is ever approved');
});

test('one captain at a time, and an address that brings a statement back',async t=>{
 const page=await open(t,'rounds',{setup:world}),{title}=parts(page),pick=page.locator('#page').getByLabel('الكابتن',{exact:true});
 await row(page,12).waitFor();await pick.selectOption(uuid(1));await row(page,13).waitFor({state:'detached'});assert.deepEqual(await rows(page),[12]);
 assert.deepEqual((await sent(page,'admin_rounds')).at(-1),{p_captain:uuid(1),p_status:'all',p_offset:0});
 // His statements stay chosen while one of another captain is opened by its address: then the list turns to all of them.
 await page.evaluate(to=>{location.hash=to;},'#rounds/'+uuid(5011));await title.getByText('#11').waitFor();assert.deepEqual(await rows(page),[13,12,11]);
});

test('no statement yet, and none of one captain',async t=>{
 const page=await open(t,'rounds',{setup:`(${String(world)})(null);window.rounds.length=0;`}),list=page.locator('#page');
 await list.getByText('لا كشوف بعد').waitFor();assert.doesNotMatch(await plain(list),REVIEW);
 await list.getByLabel('الكابتن',{exact:true}).selectOption(uuid(2));await list.getByText('لا نتائج مطابقة').waitFor();await list.getByRole('button',{name:/مسح/}).first().click();await list.getByText('لا كشوف بعد').waitFor();
});

for(const [name,size] of [['desktop',DESK],['phone',PHONE]])test(`${name}: received in the statement, which shows the new balance`,async t=>{
 const page=await open(t,'rounds',{size,setup:world}),{sheet,title,body,amount,left,all,press}=parts(page);
 await openRound(page,12);assert.match(await plain(sheet.locator('.round-money')),/110,000 ل\.س/);
 await press('استلام الدفعة');await amount.waitFor();assert.match(await plain(title),/استلام دفعة من سامي/);assert.equal(new URL(page.url()).hash.split('/')[0].split('?')[0],'#rounds');
 assert.equal(await page.evaluate(()=>document.activeElement.id),'sheet-title','the form says its name first');
 // The step stands where the step of the statement stood, and the way back after it.
 assert.deepEqual(await bar(sheet),['تأكيد استلام الدفعة','رجوع']);
 // Back is the same statement, and nothing was sent.
 await sheet.locator('.sheet-footer').getByRole('button',{name:'رجوع',exact:true}).click();await sheet.locator('.round-money').waitFor();
 assert.equal(await sheet.locator('[data-action="ops-round-pay"]').isEnabled(),true);assert.equal((await sent(page,'receive_captain_payment')).length,0);
 await press('استلام الدفعة');await amount.waitFor();
 // The whole amount in one press; the rest follows what is typed.
 await all.click();assert.equal(await amount.inputValue(),'110000');assert.match(await plain(left),/لا يبقى/);
 await amount.fill('100000');assert.match(await plain(left),/يبقى 10,000 ل\.س/);
 await amount.fill('120000');assert.equal(await plain(left),'','more than he owes leaves nothing to say but the limit');
 await amount.fill('100000');await press('تأكيد استلام الدفعة');
 await sheet.locator('.round-money').waitFor();await body.getByText('سُجّل استلام').waitFor();assert.match(await plain(title),/الجولة #12/);
 const now=await plain(sheet.locator('.round-money'));assert.match(now,/سُجّل استلام 100,000 ل\.س من الكابتن سامي/);assert.match(now,/عهدة الكابتن الآن ?10,000 ل\.س/);
 assert.match(await plain(body),/دفعات استُلمت بعد الإغلاق ?100,000 ل\.س/);
 // The rest of it, in the same place.
 await press('استلام الدفعة');await all.click();assert.equal(await amount.inputValue(),'10000');await press('تأكيد استلام الدفعة');
 await body.getByText('سُجّل استلام 10,000').waitFor();assert.deepEqual(await bar(sheet),['إغلاق'],'nothing is left to receive');
 assert.equal((await sent(page,'receive_captain_payment')).length,2);
 await press('إغلاق');await shut(page);assert.equal(await rows(page).then(x=>x.length),3,'a statement stays in the list');
});

test('two balances, and a declared payment that waits: said before the form, with the way to it and back to the statement',async t=>{
 const page=await open(t,'rounds',{setup:world,arg:{asked:[{id:uuid(5100),request_no:7,captain_id:uuid(2),captain:'نور',kind:'transfer',method:'cash',label:'دفعة نقدية',amount:5000,scope:'delivery',note:'',status:'pending',created_at:'2026-12-20T08:00:00Z'}]}}),{sheet,title,body,amount,left,all,press}=parts(page);
 await openRound(page,11);await press('استلام الدفعة');await title.getByText('قبل استلام دفعة من نور').waitFor();
 await sheet.locator('.creq-gate-list [data-action="creq-open"]').click();await press('رفض');await sheet.locator('#creq-reject-form textarea').fill('مكررة');await press('إرسال الرفض');
 await sheet.getByRole('button',{name:'متابعة استلام الدفعة'}).first().click();await amount.waitFor();
 await all.click();assert.equal(await amount.inputValue(),'20000');assert.match(await plain(left),/30,000 ل\.س/);
 await sheet.locator('[name=scope][value=shipping]').check();await all.click();assert.equal(await amount.inputValue(),'30000');assert.match(await plain(left),/20,000 ل\.س/);
 await press('تأكيد استلام الدفعة');await sheet.locator('.round-money').waitFor();await body.getByText('سُجّل استلام').waitFor();
 assert.match(await plain(sheet.locator('.round-money')),/20,000 ل\.س/);assert.equal((await sent(page,'receive_captain_payment'))[0].p_scope,'shipping');
 // The statement is at the top again: one Back leaves it, and its address brings it back.
 const address=new URL(page.url()).hash;await page.goBack();await shut(page);
 await page.evaluate(to=>{location.hash=to;},address);await sheet.locator('.round-money').waitFor();assert.match(await plain(title),/#11/);
});

test('an answer that was lost: the same request again, received once',async t=>{
 const page=await open(t,'rounds',{setup:world}),{sheet,body,amount,all,press}=parts(page);await openRound(page,12);
 await press('استلام الدفعة');await all.click();await page.evaluate(()=>{window.once={receive_captain_payment:'lost'};});
 await press('تأكيد استلام الدفعة');await sheet.locator('#form-error').getByText('لم يصل جواب الخادم').waitFor();assert.equal(await amount.inputValue(),'110000');
 await press('تأكيد استلام الدفعة');await body.getByText('سُجّل استلام').waitFor();
 const receipts=await sent(page,'receive_captain_payment');assert.equal(receipts.length,2);assert.deepEqual(receipts[0],receipts[1]);assert.equal(await page.evaluate(()=>window.paid.length),1);
});

test('who may receive money receives it here, whatever the right to the statements; who may only read sees no button',async t=>{
 const rights=perms=>({access:{role:'staff',perms}});
 const reader=await open(t,'rounds',{setup:world,arg:rights(['console:rounds:write','console:finance:read'])});await openRound(reader,12);
 assert.deepEqual(await bar(reader.locator('#sheet')),['إغلاق']);
 const page=await open(t,'rounds',{setup:world,arg:rights(['console:rounds:read','console:finance:write'])}),{sheet,body,amount,all,press}=parts(page);await openRound(page,12);
 // From the balances of its own section.
 await press('استلام الدفعة');await all.click();assert.equal(await amount.inputValue(),'110000');await press('تأكيد استلام الدفعة');await body.getByText('سُجّل استلام').waitFor();
 assert.match(await plain(sheet.locator('.round-money')),/عهدة الكابتن الآن ?0 ل\.س/);
});

test('every word of the list, the statement and its payment can be read, in every style',async t=>{
 const page=await open(t,'rounds',{setup:world}),{amount,press}=parts(page);await row(page,12).waitFor();
 assert.deepEqual(await weakText(page,'#page .ops-panel'),[]);await openRound(page,12);
 assert.deepEqual(await weakText(page,'#sheet :is(.sheet-head,.sheet-body,.sheet-footer)'),[]);
 await press('استلام الدفعة');await amount.waitFor();assert.deepEqual(await weakText(page,'#sheet :is(.sheet-head,.sheet-body,.sheet-footer)'),[]);
});

test('a balance that cannot be read is said, and the statement stays',async t=>{
 const page=await open(t,'rounds',{setup:world}),{sheet,press}=parts(page);await openRound(page,12);
 await page.evaluate(()=>{window.replies.admin_captain_payment_requests=()=>Promise.reject(Object.assign(Error('Failed to fetch'),{code:''}));});
 await press('استلام الدفعة');await page.locator('#toast').getByText(/تعذّر|لم يصل|الاتصال/).first().waitFor();
 assert.equal(await sheet.locator('.round-money').isVisible(),true);assert.equal(await sheet.locator('[data-action="ops-round-pay"]').isEnabled(),true);
});

test('received, and the new balance does not come: said in the statement, with the way to read it again',async t=>{
 const page=await open(t,'rounds',{setup:world}),{sheet,body,all,press}=parts(page);await openRound(page,12);
 await press('استلام الدفعة');await all.click();await page.evaluate(()=>{window.kept=window.replies.admin_rounds;window.replies.admin_rounds=()=>Promise.reject(Object.assign(Error('Failed to fetch'),{code:''}));});
 await press('تأكيد استلام الدفعة');await body.getByText('سُجّل استلام').waitFor();await body.getByText('تعذّر تحديث رصيد الكابتن.').waitFor();
 assert.deepEqual(await bar(sheet),['إغلاق'],'no second payment on a balance nobody knows');
 await page.evaluate(()=>{window.replies.admin_rounds=window.kept;});await sheet.locator('[data-action="ops-round-read"]').click();await body.getByText('عهدة الكابتن الآن').waitFor();
 assert.match(await plain(sheet.locator('.round-money')),/عهدة الكابتن الآن ?0 ل\.س/);
});

test('the same form in «التحصيل»: the whole amount in one press, and what is left',async t=>{
 const page=await open(t,'finance',{setup:world}),{sheet,amount,left,all,press}=parts(page);
 await page.locator(`#page [data-action="edit"][data-value="payment:${uuid(1)}"]`).first().click();await all.click();assert.equal(await amount.inputValue(),'110000');assert.match(await plain(left),/لا يبقى/);
 await press('تأكيد استلام الدفعة');await shut(page);assert.equal((await sent(page,'receive_captain_payment')).length,1);
});

test('a server without declared payments yet: the form opens at once, and the receipt has no balance to choose',async t=>{
 const page=await open(t,'rounds',{setup:world}),{sheet,amount,body,all,press}=parts(page);
 await page.evaluate(()=>{window.replies.admin_captain_payment_requests=()=>Promise.reject(Object.assign(Error('Could not find the function public.admin_captain_payment_requests'),{code:'PGRST202'}));});
 await openRound(page,12);await press('استلام الدفعة');await amount.waitFor();await all.click();await press('تأكيد استلام الدفعة');await body.getByText('سُجّل استلام').waitFor();
 assert.equal('p_scope' in (await sent(page,'receive_captain_payment'))[0],false);assert.equal(await sheet.locator('.round-money').isVisible(),true);
});
