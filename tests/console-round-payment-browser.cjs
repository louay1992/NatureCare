// Closing a captain's day (console-captain-ops.js): the payment is received inside his round, which stands again with the new
// balance after it, and the next round is one press away. Reviewing the round and receiving the money stay two actions.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {open,weakText,DESK,PHONE,uuid}=require('./console-live-harness.cjs');
const world=more=>{
 Object.assign(window,more);
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),refuse=(message,code='P0001')=>Promise.reject(Object.assign(Error(message),{code}));
 const [A,B]=[id(1),id(2)];
 window.balances=[{captain_id:A,name:'سامي',balance:110000,shipping_balance:0},{captain_id:B,name:'نور',balance:50000,shipping_balance:30000}];
 const owes=captain=>window.balances.find(b=>b.captain_id===captain);
 const round=(n,captain,name,at)=>({id:id(5000+n),round_no:n,captain_id:captain,captain:name,status:'submitted',created_at:at,period_from:'2026-12-19T06:00:00Z',period_to:at,admin_note:null,acknowledged_at:null,
  snapshot:{currency:'ل.س',delivered:[],postponed:[],returns:[],money:{opening:0,collections:110000,payments:0,closing:110000}}});
 window.rounds=[round(12,A,'سامي','2026-12-20T09:00:00Z'),round(11,B,'نور','2026-12-19T18:00:00Z')];window.paid=[];
 window.asked=window.asked||[];
 // 'lost' did it and its answer never came; 'cut' never reached the server.
 const once=(name,run)=>args=>{const said=window.once?.[name];if(!said)return run(args);delete window.once[name];if(said==='lost')run(args);return refuse('Failed to fetch','');};
 window.replies={
  admin_rounds:args=>({open:rounds.filter(r=>r.status==='submitted').length,rows:rounds.filter(r=>(args.p_status==='all'||r.status===args.p_status)&&(!args.p_captain||r.captain_id===args.p_captain))
   .map(r=>({...r,custody_now:owes(r.captain_id).balance,paid_since:paid.filter(p=>p.p_captain===r.captain_id).reduce((a,p)=>a+Number(p.p_amount),0)}))}),
  admin_ack_round:once('admin_ack_round',args=>{const r=rounds.find(x=>x.id===args.p_id);r.acks=(r.acks||0)+1;Object.assign(r,{status:'acknowledged',admin_note:args.p_note,acknowledged_at:'2026-12-20T10:00:00Z'});return {...r};}),
  receive_captain_payment:once('receive_captain_payment',args=>{if(paid.some(p=>p.p_id===args.p_id))return args.p_id;paid.push(args);const b=owes(args.p_captain);b.balance-=Number(args.p_amount);if(args.p_scope==='shipping')b.shipping_balance-=Number(args.p_amount);return args.p_id;}),
  admin_captain_payment_requests:args=>{const rows=asked.filter(r=>r.status==='pending'&&(!args.p_filter?.captain||r.captain_id===args.p_filter.captain));return {rows,counts:{pending:rows.length},pending_total:0,pending_by_captain:{},captains:[],can_decide:true};},
  admin_captain_payment_request:args=>({...asked.find(r=>r.id===args.p_id),others:[],recent:[],captain_balance:owes(B).balance,can_decide:true}),
  admin_decide_captain_payment_request:args=>{const r=asked.find(x=>x.id===args.p_id);r.status=args.p_approve?'approved':'rejected';r.decided_at='2026-12-20T10:00:00Z';return r;},
  console_section_data:args=>({captains:[{id:A,name:'سامي'},{id:B,name:'نور'}],balances:window.balances,payments:[],warehouses:[]}),
 };
};
const sent=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).map(c=>c[1]),name);
const plain=async at=>(await at.textContent()).replace(/[\u2066-\u2069]/g,'');
const parts=page=>{const sheet=page.locator('#sheet');return {sheet,title:sheet.locator('#sheet-title'),body:sheet.locator('.sheet-body'),amount:sheet.locator('#payment-amount'),left:sheet.locator('#payment-left'),
 all:sheet.getByRole('button',{name:'كامل المبلغ'}),press:name=>sheet.getByRole('button',{name,exact:true}).filter({visible:true}).first().click()};};
const openRound=async(page,n)=>{await page.locator(`#page [data-action="ops-round"][data-value="${uuid(5000+n)}"]`).first().click();await page.locator('#sheet .round-money').waitFor();};

for(const [name,size] of [['desktop',DESK],['phone',PHONE]])test(`${name}: received in the round, which shows the new balance, then reviewed, then the next one`,async t=>{
 const page=await open(t,'rounds',{size,setup:world}),{sheet,title,body,amount,left,all,press}=parts(page);
 await openRound(page,12);assert.match(await plain(sheet.locator('.round-money')),/110,000 ل\.س/);
 // What he owes and the way to receive it stand on the first screen.
 assert.ok(await page.evaluate(()=>document.querySelector('#sheet [data-action="ops-round-pay"]').getBoundingClientRect().bottom<document.querySelector('#sheet .sheet-footer').getBoundingClientRect().top));
 await sheet.locator('[name=note]').fill('روجعت مع المستودع');
 await press('استلام الدفعة');await amount.waitFor();assert.match(await plain(title),/استلام دفعة من سامي/);assert.equal(new URL(page.url()).hash.split('/')[0].split('?')[0],'#rounds');
 assert.equal(await page.evaluate(()=>document.activeElement.id),'sheet-title','the form says its name first');
 // The step stands where the step of the round stood, and the way back after it.
 assert.deepEqual(await sheet.locator('.sheet-footer').evaluate(bar=>[...bar.querySelectorAll('button')].filter(b=>b.offsetParent).sort((a,b)=>b.getBoundingClientRect().right-a.getBoundingClientRect().right).map(b=>b.textContent.trim())),['تأكيد استلام الدفعة','رجوع']);
 // Back is the same round with what was typed, and nothing was sent.
 await sheet.locator('.sheet-footer').getByRole('button',{name:'رجوع',exact:true}).click();await sheet.locator('.round-money').waitFor();assert.equal(await sheet.locator('[name=note]').inputValue(),'روجعت مع المستودع');
 assert.equal(await sheet.locator('[data-action="ops-round-pay"]').isEnabled(),true);
 await press('استلام الدفعة');await amount.waitFor();
 // The whole amount in one press; the rest follows what is typed.
 await all.click();assert.equal(await amount.inputValue(),'110000');assert.match(await plain(left),/لا يبقى/);
 await amount.fill('100000');assert.match(await plain(left),/يبقى 10,000 ل\.س/);
 await amount.fill('120000');assert.equal(await plain(left),'','more than he owes leaves nothing to say but the limit');
 await amount.fill('100000');await press('تأكيد استلام الدفعة');
 await sheet.locator('.round-money').waitFor();await body.getByText('سُجّل استلام').waitFor();assert.match(await plain(title),/الجولة #12/);
 assert.match(await plain(sheet.locator('.round-money')),/10,000 ل\.س/);assert.equal(await sheet.locator('[name=note]').inputValue(),'روجعت مع المستودع');
 assert.ok(await sheet.getByRole('button',{name:'الجولة التالية'}).filter({visible:true}).count(),'the next round is in sight');
 assert.equal((await sent(page,'admin_ack_round')).length,0,'receiving the money reviews nothing');
 // The review is its own action, and the round stays with what is left to do.
 await press('تأكيد المراجعة');await body.getByText('سُجّلت مراجعة الجولة').waitFor();
 assert.deepEqual(await sent(page,'admin_ack_round'),[{p_id:uuid(5012),p_note:'روجعت مع المستودع'}]);assert.equal((await sent(page,'receive_captain_payment')).length,1);
 await press('استلام الدفعة');await all.click();assert.equal(await amount.inputValue(),'10000');await press('تأكيد استلام الدفعة');
 await body.getByText('سُجّل استلام').waitFor();assert.equal(await sheet.getByRole('button',{name:'استلام الدفعة',exact:true}).count(),0,'nothing is left to receive');
 await press('الجولة التالية');await title.getByText('11').waitFor();assert.ok(page.url().includes(uuid(5011)),'the address follows');
 await press('إغلاق');await page.waitForFunction(()=>!document.querySelector('#sheet').open);assert.equal(await page.locator('#page [data-action="ops-round"]').count(),1,'the list has only what waits');
});

test('two balances, and a declared payment that waits: said before the form, with the way to it and back to the round',async t=>{
 const page=await open(t,'rounds',{setup:world,arg:{asked:[{id:uuid(5100),request_no:7,captain_id:uuid(2),captain:'نور',kind:'transfer',method:'cash',label:'دفعة نقدية',amount:5000,scope:'delivery',note:'',status:'pending',created_at:'2026-12-20T08:00:00Z'}]}}),{sheet,title,body,amount,left,all,press}=parts(page);
 await openRound(page,11);await press('استلام الدفعة');await title.getByText('قبل استلام دفعة من نور').waitFor();
 await sheet.locator('.creq-gate-list [data-action="creq-open"]').click();await press('رفض');await sheet.locator('#creq-reject-form textarea').fill('مكررة');await press('إرسال الرفض');
 await sheet.getByRole('button',{name:'متابعة استلام الدفعة'}).first().click();await amount.waitFor();
 await all.click();assert.equal(await amount.inputValue(),'20000');assert.match(await plain(left),/30,000 ل\.س/);
 await sheet.locator('[name=scope][value=shipping]').check();await all.click();assert.equal(await amount.inputValue(),'30000');assert.match(await plain(left),/20,000 ل\.س/);
 await press('تأكيد استلام الدفعة');await sheet.locator('.round-money').waitFor();await body.getByText('سُجّل استلام').waitFor();
 assert.match(await plain(sheet.locator('.round-money')),/20,000 ل\.س/);assert.equal((await sent(page,'receive_captain_payment'))[0].p_scope,'shipping');
 // The round is at the top again: one Back leaves it, and its address brings it back with the way to the next.
 const address=new URL(page.url()).hash;await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').open);
 await page.evaluate(to=>{location.hash=to;},address);await sheet.locator('.round-money').waitFor();await sheet.getByRole('button',{name:'الجولة التالية'}).filter({visible:true}).waitFor();
});

test('an answer that was lost: the same request again, and a review that was recorded is not sent twice',async t=>{
 const page=await open(t,'rounds',{setup:world}),{sheet,body,amount,all,press}=parts(page);await openRound(page,12);
 await press('استلام الدفعة');await all.click();await page.evaluate(()=>{window.once={receive_captain_payment:'lost',admin_ack_round:'lost'};});
 await press('تأكيد استلام الدفعة');await sheet.locator('#form-error').getByText('لم يصل جواب الخادم').waitFor();assert.equal(await amount.inputValue(),'110000');
 await press('تأكيد استلام الدفعة');await body.getByText('سُجّل استلام').waitFor();
 const receipts=await sent(page,'receive_captain_payment');assert.equal(receipts.length,2);assert.deepEqual(receipts[0],receipts[1]);assert.equal(await page.evaluate(()=>window.paid.length),1);
 await press('تأكيد المراجعة');await sheet.locator('#ops-form-error').getByText('لم يصل جواب الخادم').waitFor();
 await press('تأكيد المراجعة');await body.getByText('سُجّلت مراجعة الجولة').waitFor();assert.equal((await sent(page,'admin_ack_round')).length,1,'the round was read again first');
 // One that never arrived is sent again.
 await press('الجولة التالية');await sheet.locator('#sheet-title').getByText('11').waitFor();await page.evaluate(()=>{window.once={admin_ack_round:'cut'};});
 await press('تأكيد المراجعة');await sheet.locator('#ops-form-error').getByText('لم يصل جواب الخادم').waitFor();await press('تأكيد المراجعة');await body.getByText('سُجّلت مراجعة الجولة').waitFor();
 assert.equal(await page.evaluate(()=>window.rounds[1].acks),1);assert.equal(await sheet.getByRole('button',{name:'الجولة التالية'}).count(),0,'nothing else waits');
});

test('a review that comes between the reading and the sending is shown as somebody else\'s, with what was typed kept',async t=>{
 const page=await open(t,'rounds',{setup:world}),{sheet,press}=parts(page);await openRound(page,12);
 await sheet.getByLabel('ملاحظة للكابتن (اختيارية)').fill('ملاحظتي');
 await page.evaluate(()=>{window.replies.admin_ack_round=args=>{Object.assign(window.rounds.find(x=>x.id===args.p_id),{status:'acknowledged',admin_note:'سبقك زميل',acknowledged_by:'99',acknowledged_at:'2026-12-20T10:00:00Z'});
  return Promise.reject(Object.assign(Error('سبقت مراجعة هذه الجولة'),{code:'PT409'}));};});
 await press('تأكيد المراجعة');await sheet.getByText('من حساب آخر').first().waitFor();await sheet.getByText('ملاحظتي').first().waitFor();
 assert.equal(await sheet.getByRole('button',{name:'تأكيد المراجعة'}).count(),0);
});

test('only an account with both rights receives the money, from the balances of its own section',async t=>{
 const rights=perms=>({access:{role:'staff',perms}});
 const reviewer=await open(t,'rounds',{setup:world,arg:rights(['console:rounds:write','console:finance:read'])});await openRound(reviewer,12);
 assert.equal(await reviewer.locator('#sheet [data-action="ops-round-pay"]').count(),0);assert.equal(await reviewer.locator('#sheet').getByRole('button',{name:'تأكيد المراجعة'}).isEnabled(),true);
 const both=await open(t,'rounds',{setup:world,arg:rights(['console:rounds:write','console:finance:write'])}),{sheet,body,amount,all,press}=parts(both);await openRound(both,12);
 await press('استلام الدفعة');await all.click();assert.equal(await amount.inputValue(),'110000');await press('تأكيد استلام الدفعة');await body.getByText('سُجّل استلام').waitFor();
 assert.match(await plain(sheet.locator('.round-money')),/ 0 ل\.س|^0|:? ?0 ل\.س/);
});

test('every word of the round and of its payment can be read, in every style',async t=>{
 const page=await open(t,'rounds',{setup:world}),{amount,press}=parts(page);await openRound(page,12);
 assert.deepEqual(await weakText(page,'#sheet :is(.sheet-head,.sheet-body,.sheet-footer)'),[]);
 await press('استلام الدفعة');await amount.waitFor();assert.deepEqual(await weakText(page,'#sheet :is(.sheet-head,.sheet-body,.sheet-footer)'),[]);
});

test('a balance that cannot be read is said, and the round stays',async t=>{
 const page=await open(t,'rounds',{setup:world}),{sheet,press}=parts(page);await openRound(page,12);
 await page.evaluate(()=>{window.replies.admin_captain_payment_requests=()=>Promise.reject(Object.assign(Error('Failed to fetch'),{code:''}));});
 await press('استلام الدفعة');await page.locator('#toast').getByText(/تعذّر|لم يصل|الاتصال/).first().waitFor();
 assert.equal(await sheet.locator('.round-money').isVisible(),true);assert.equal(await sheet.locator('[data-action="ops-round-pay"]').isEnabled(),true);
});

test('the same form in «التحصيل»: the whole amount in one press, and what is left',async t=>{
 const page=await open(t,'finance',{setup:world}),{sheet,amount,left,all,press}=parts(page);
 await page.locator(`#page [data-action="edit"][data-value="payment:${uuid(1)}"]`).first().click();await all.click();assert.equal(await amount.inputValue(),'110000');assert.match(await plain(left),/لا يبقى/);
 await press('تأكيد استلام الدفعة');await page.waitForFunction(()=>!document.querySelector('#sheet').open);assert.equal((await sent(page,'receive_captain_payment')).length,1);
});

test('a server without declared payments yet: the form opens at once, and the receipt has no balance to choose',async t=>{
 const page=await open(t,'rounds',{setup:world}),{sheet,amount,body,all,press}=parts(page);
 await page.evaluate(()=>{window.replies.admin_captain_payment_requests=()=>Promise.reject(Object.assign(Error('Could not find the function public.admin_captain_payment_requests'),{code:'PGRST202'}));});
 await openRound(page,12);await press('استلام الدفعة');await amount.waitFor();await all.click();await press('تأكيد استلام الدفعة');await body.getByText('سُجّل استلام').waitFor();
 assert.equal('p_scope' in (await sent(page,'receive_captain_payment'))[0],false);assert.equal(await sheet.locator('.round-money').isVisible(),true);
});

test('the rounds that wait stand oldest first and are gone through in that order, and the caption says so only when the server does',async t=>{
 // The server of 20261231090500_rounds_oldest_first.sql: what waits from the oldest, what was reviewed from the newest.
 const setup=`(${String(world)})(null);{window.rounds.push({...window.rounds[1],id:window.rounds[1].id.replace('5011','5013'),round_no:13,created_at:'2026-12-20T17:00:00Z'});const read=window.replies.admin_rounds;
  window.replies.admin_rounds=a=>{const said=read(a),oldest=a.p_status==='submitted',at=r=>Date.parse(r.created_at);return {...said,oldest_first:oldest,rows:said.rows.sort((x,y)=>oldest?at(x)-at(y):at(y)-at(x))};};}`;
 const page=await open(t,'rounds',{setup}),{sheet,title,press}=parts(page),numbers=()=>page.locator('#page [data-action="ops-round"]').evaluateAll(l=>l.map(b=>b.dataset.value.slice(-2)));
 await page.locator('#page [data-action="ops-round"]').first().waitFor();assert.deepEqual(await numbers(),['11','12','13']);
 const ordered=async at=>/الأقدم أولًا\./.test(await plain(at.locator('#page')));assert.equal(await ordered(page),true);
 await openRound(page,11);for(const next of ['12','13','11']){await press('الجولة التالية');await title.getByText(next).waitFor();}
 await press('إغلاق');await page.waitForFunction(()=>!document.querySelector('#sheet').open);
 await page.locator('#page [data-action="ops-tab"][data-value="all"]').click();await page.waitForFunction(()=>document.querySelector('#page [data-action="ops-round"]')?.dataset.value.endsWith('13'));
 assert.deepEqual(await numbers(),['13','12','11']);assert.equal(await ordered(page),false,'a history is not a queue');
 const before=await open(t,'rounds',{setup:world});await before.locator('#page [data-action="ops-round"]').first().waitFor();assert.equal(await ordered(before),false,'an older server says no order');
});
