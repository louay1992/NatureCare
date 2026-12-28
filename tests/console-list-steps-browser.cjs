// Working on several teams and on several follow-ups from their lists, with the bar of console-list-work.js:
// node tests/console-list-steps-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,reads,DESK,PHONE,uuid}=require('./console-live-harness.cjs');
const tidy=text=>text.replace(/\s+/g,' ').trim(),HOUR=36e5;
async function section(t,name,{change=()=>{},arg,after=()=>{},size=DESK,setup,options}={}){
 const page=await open(t,'home',{size,options,...(setup?{setup}:{})});await page.locator('.nav-item,.tab-item').first().waitFor({state:'attached'});
 await page.evaluate(change,arg);await page.evaluate(after);await page.evaluate(name=>{location.hash=name;},name);
 await page.locator(size.width>760?'#page tbody tr':'#page .pl-card').first().waitFor();
 return page;
}
// Follow-ups as the server lists them once it knows the result of a call: four hours ahead, the last one of them over.
const calls=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).map(c=>c[1]),name);
const callable=now=>{
 const at=h=>new Date(now+h*36e5).toISOString();
 for(let n=4;n<=6;n++)server.followups.push({...server.followups[0],id:uuid(400+n),order_id:uuid(100+n),order_no:100+n,customer:'زبون '+n});
 server.followups.forEach((f,i)=>Object.assign(f,{version:1,status:'open',customer_phone:'093300000'+i,confirmed:false,due_at:at(3),deliver_from:at(4),deliver_to:at(7)}));
 Object.assign(server.followups[2],{deliver_from:at(-5),deliver_to:at(-2),due_at:at(-6)});
};
const box=(page,id)=>page.locator(`#page [data-pick="${uuid(id)}"]`),bar=page=>page.locator('.nc-pickbar[data-state=shown]'),said=(page,text)=>page.locator('.nc-message',{hasText:text});
const count=async page=>tidy(await page.locator('.nc-pickbar-count b').innerText()),picked=page=>page.locator('#page [data-picked]').count();
const press=(page,name)=>bar(page).getByRole('button',{name}).click(),asked=page=>page.locator('dialog.nc-step[open],#confirm[open]');
const team=(page,n)=>page.locator(`#page [data-team-row="${uuid(1000+n)}"]`),call=(page,n)=>page.locator(`#page [data-ops-followup="${uuid(400+n)}"]`);

describe('several teams, several follow-ups',{concurrency:2},()=>{
test('the teams: several are stopped at once and come back with «تراجع», each as it was',async t=>{
 const page=await section(t,'teams',{change:()=>{server.teams.find(t=>t.team_no===3).active=false;server.teams.find(t=>t.team_no===4).locked=true;}});
 const before=await page.evaluate(()=>structuredClone(server.teams.slice(0,5)));
 for(const n of [1,2,3,4])await box(page,1000+n).check();
 await bar(page).waitFor();assert.equal(await count(page),'4 فرق محددة');
 // What it does to the people of the team is said first, and nothing is sent before the answer.
 await press(page,'إيقاف');await asked(page).waitFor();const text=tidy(await asked(page).innerText());
 assert.match(text,/إيقاف 3 فرق/);assert.match(text,/متابعات المشرفات المفتوحة/);assert.equal((await calls(page,'save_sales_team')).length,0);
 const top=await page.evaluate(()=>document.querySelector('#page tbody tr').getBoundingClientRect().top);
 await asked(page).getByRole('button',{name:/^إيقاف/}).click();
 await said(page,'أُوقف فريقان، وفريق واحد بلا تغيير، ورُفض فريق واحد.').waitFor();
 const sent=await calls(page,'save_sales_team');assert.deepEqual(sent.map(a=>a.p_id).sort(),[1001,1002,1004].map(uuid));
 // The rest of the team goes as it is on the server, and its margin is not sent at all.
 assert.deepEqual(sent[0].p_data,{name:before[0].name,join_code:before[0].code,supervisor_id:before[0].supervisor_id,manager_id:before[0].manager_id,deputy_id:null,active:false});
 // Only the refused one stays ticked, with the server's reason.
 assert.equal(await picked(page),1);assert.match(tidy(await bar(page).innerText()),/اختر مشرفة فعالة/);
 await team(page,1).filter({hasText:'موقوف'}).waitFor();assert.equal(await page.evaluate(()=>document.querySelector('#page tbody tr').getBoundingClientRect().top),top,'the list stays where it is');
 await page.locator('.nc-message').getByRole('button',{name:/تراجع/}).click();await said(page,'شمل التراجع فريقين').waitFor();
 assert.deepEqual(await page.evaluate(()=>server.teams.slice(0,5).map(({locked,...t})=>t)),before.map(({locked,...t})=>t));
 await team(page,1).filter({hasNotText:'موقوف'}).waitFor();
 // A stopped one starts at once: it takes nothing from anyone.
 await bar(page).getByRole('button',{name:'إلغاء التحديد'}).click();await box(page,1003).check();await press(page,'تفعيل');await said(page,/^فُعّل فريق/).waitFor();
 assert.equal(await page.evaluate(()=>server.teams[2].active),true);
});

test('the teams: the ticks stay through sorting and paging, go with a filter, and are not there for a reader or in the other tabs',async t=>{
 let page=await section(t,'teams');
 await box(page,1001).check();await box(page,1002).check();
 await page.locator('#page [data-sort-by="teams:name"]').click();await page.waitForFunction(()=>!document.querySelector('#page .is-loading'));
 assert.equal(await count(page),'فريقان محددان');
 await page.locator('[data-action=teams-page][data-value=next]').click();await page.waitForFunction(()=>document.querySelectorAll('#page tbody tr').length===10);
 assert.equal(await count(page),'فريقان محددان');
 await page.locator('[data-action=team-tab][data-value=memberships]').click();assert.equal(await page.locator('#page [data-pick],#page [data-pick-all]').count(),0);assert.equal(await bar(page).count(),0);
 await page.locator('[data-action=team-tab][data-value=live]').click();await page.locator('#page [data-pick]').first().waitFor();
 await page.locator('[data-teams-search]').fill('الورد');await page.waitForFunction(()=>[...document.querySelectorAll('#page tbody tr .record-link')].every(b=>b.textContent.includes('الورد')));
 // A search in the list finds others to tick beside them; another filter is another list, and it says what went.
 await page.waitForFunction(()=>!document.querySelector('#page .is-loading'));assert.equal(await count(page),'فريقان محددان');
 await page.locator('[data-teams-filter="status"]').selectOption({index:1});await said(page,'أُلغي تحديد فريقين: القائمة تغيّرت بالفلتر.').waitFor();
 await page.locator('.nc-pickbar').waitFor({state:'hidden'});assert.equal(await picked(page),0);
 page=await section(t,'teams',{setup:()=>{window.access={role:'staff',perms:['console:teams:read','console:home:read']};}});
 await page.waitForTimeout(200);assert.equal(await page.locator('#page tbody tr').count(),50);assert.equal(await page.locator('#page [data-pick],#page [data-pick-all],#page .nc-tick-cell').count(),0);
 // Sorting changes nothing, so a reader has it.
 await page.locator('#page [data-sort-by="teams:name"]').click();await page.waitForFunction(()=>document.querySelector('#page th[aria-sort]'));
});

test('the follow-ups: one result for several, each on the version that was read, with the reason of the one that is over',async t=>{
 const page=await section(t,'followups',{change:callable,arg:Date.now()});
 const label=page.locator('#page tbody tr').first().locator('label.nc-tick');await label.click();
 assert.equal(await page.locator('#sheet[open]').count(),0,'a press on the box opens no record');
 await box(page,402).check();await box(page,403).check();assert.equal(await count(page),'3 طلبات محددة');
 await press(page,'تأكد الموعد');await asked(page).waitFor();
 const text=tidy(await asked(page).innerText());assert.match(text,/تأكيد مواعيد 3 طلبات/);assert.match(text,/انتهت فترة التوصيل/);assert.match(text,/زبون 2/);
 assert.equal((await calls(page,'admin_followup_result')).length,0);
 await asked(page).getByLabel(/ملاحظة للكابتن/).fill('الباب الثاني');
 await asked(page).getByRole('button',{name:/^تأكيد/}).click();await said(page,/^سُجّل تأكيد/).waitFor();
 const sent=await calls(page,'admin_followup_result');assert.equal(sent.length,3);assert.equal(new Set(sent.map(a=>a.p_request)).size,3);
 assert.ok(sent.every(a=>a.p_expected_version===1&&a.p_note==='الباب الثاني'&&a.p_result==='confirmed'));
 await call(page,1).filter({hasText:'مؤكد'}).waitFor();
 // A result has no way back: the captain was told.
 assert.equal(await page.locator('.nc-message').getByRole('button',{name:/تراجع/}).count(),0);
 assert.equal(await picked(page),1);assert.match(tidy(await bar(page).innerText()),/#103.*انتهت فترة التوصيل/);
 // That one takes a new appointment, as an order does, and «تراجع» gives it back.
 await press(page,'تأجيل');await asked(page).waitFor();await asked(page).getByText('نعم، وافق').click();await asked(page).getByRole('button',{name:'تأجيل الطلب'}).click();
 await said(page,/^أُجّل الطلب #103/).waitFor();const [step]=await calls(page,'admin_orders_postpone');assert.deepEqual(step.p_orders,[uuid(103)]);assert.equal(await picked(page),0);
 await page.locator('.nc-message').getByRole('button',{name:/تراجع/}).click();await said(page,'عاد الطلب #103 كما كان').waitFor();
 assert.deepEqual((await calls(page,'admin_orders_undo')).map(a=>a.p_request),[step.p_request]);
});

test('no answer from several: the next call, and a lost answer that is asked for again with the same request',async t=>{
 const page=await section(t,'followups',{change:callable,arg:Date.now()});
 for(const n of [401,402])await box(page,n).check();
 await page.evaluate(()=>{const list=window.lost=[];window.replies={admin_followup_result(args){list.push(args);return Promise.reject(Object.assign(Error('Failed to fetch'),{code:''}));}};});
 await press(page,'لم يرد');await asked(page).waitFor();
 await asked(page).getByLabel(/الاتصال التالي/).selectOption('120');
 await asked(page).getByRole('button',{name:/^تسجيل/}).click();
 const retry=page.locator('.nc-message').getByRole('button',{name:'إعادة المحاولة'});await retry.waitFor();assert.equal(await picked(page),2);
 await page.evaluate(()=>{window.replies={};});await retry.click();await said(page,'سُجّل «لم يرد» على طلبين.').waitFor();
 const all=await calls(page,'admin_followup_result'),byId=id=>all.filter(a=>a.p_id===uuid(id));
 for(const id of [401,402]){const mine=byId(id);assert.equal(mine.length,2);assert.equal(new Set(mine.map(a=>a.p_request)).size,1,'the same request');assert.ok(Math.abs(Date.parse(mine[0].p_remind_at)-Date.now()-2*HOUR)<60000);}
 await call(page,1).filter({hasText:'لم يرد'}).waitFor();assert.equal(await picked(page),0);
 // Somebody else was first: that one is refused by its own reason, and the list is read again.
 await box(page,404).check();await page.evaluate(()=>{server.followups.find(f=>f.order_no===104).version=7;});
 await press(page,'لم يرد');await asked(page).getByRole('button',{name:/^تسجيل/}).click();await said(page,/تغيّرت المتابعة على جهاز آخر/).waitFor();
});

test('a step on teams is still theirs from another section: «إعادة المحاولة» and «تراجع» there read the teams again, not that section',async t=>{
 const page=await section(t,'teams',{change:callable,arg:Date.now()});
 await box(page,1001).check();await page.evaluate(()=>{window.replies={save_sales_team:()=>Promise.reject(Object.assign(Error('Failed to fetch'),{code:''}))};});
 await press(page,'إيقاف');await asked(page).getByRole('button',{name:/^إيقاف/}).click();const retry=page.locator('.nc-message').getByRole('button',{name:'إعادة المحاولة'});await retry.waitFor();
 await page.evaluate(()=>{window.replies={};location.hash='followups';});await box(page,401).waitFor();await page.evaluate(()=>{window.calls.length=0;});
 await retry.click();await said(page,'أُوقف فريق الورد 1.').waitFor();await page.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_team_directory'));assert.equal((await calls(page,'admin_followups')).length,0);
 await page.keyboard.press('z');await said(page,'عاد فريق الورد 1 كما كان.').waitFor();assert.equal(await page.evaluate(()=>server.teams[0].active),true);
 await page.evaluate(()=>{location.hash='teams';});await team(page,1).filter({hasNotText:'موقوف'}).waitFor();
});

test('an appointment that is confirmed already is not told again, unless there is a note to tell',async t=>{
 const page=await section(t,'followups',{change:callable,arg:Date.now(),after:()=>{server.followups[0].confirmed=server.followups[1].confirmed=true;}});
 for(const n of [401,402])await box(page,n).check();
 await press(page,'تأكد الموعد');await asked(page).getByRole('button',{name:/^تأكيد/}).click();await said(page,/بلا تغيير/).waitFor();
 assert.equal((await calls(page,'admin_followup_result')).length,0);
 if(await picked(page)===0)for(const n of [401,402])await box(page,n).check();
 await press(page,'تأكد الموعد');await asked(page).getByLabel(/ملاحظة للكابتن/).fill('الباب الثاني');await asked(page).getByRole('button',{name:/^تأكيد/}).click();
 await said(page,/^سُجّل تأكيد طلبين/).waitFor();assert.deepEqual((await calls(page,'admin_followup_result')).map(a=>a.p_note),['الباب الثاني','الباب الثاني']);
});

test('an answer lost for one of several: that one stays ticked with its reason, and the same press sends the same request once more',async t=>{
 const page=await section(t,'followups',{change:callable,arg:Date.now()});
 for(const n of [401,402,404,405,406])await box(page,n).check();
 // Four at a time, and the answer of one of them does not come.
 await page.evaluate(id=>{window.most=0;let now=0;window.replies={async admin_followup_result(args){window.most=Math.max(window.most,++now);await new Promise(r=>setTimeout(r,30));now--;if(args.p_id===id)throw Object.assign(Error('Failed to fetch'),{code:''});return {};}};},uuid(402));
 await press(page,'لم يرد');await asked(page).getByRole('button',{name:/^تسجيل/}).click();await said(page,/^سُجّل «لم يرد» على 4 طلبات/).waitFor();
 assert.equal(await page.evaluate(()=>window.most),4);assert.equal(await picked(page),1);assert.match(tidy(await bar(page).innerText()),/#102.*لم يصل جواب الخادم/);
 const [first]=(await calls(page,'admin_followup_result')).filter(a=>a.p_id===uuid(402));
 await page.evaluate(()=>{window.replies={};});await press(page,'لم يرد');await asked(page).getByRole('button',{name:/^تسجيل/}).click();await said(page,/^سُجّل «لم يرد» على الطلب #102/).waitFor();
 const again=(await calls(page,'admin_followup_result')).filter(a=>a.p_id===uuid(402));assert.deepEqual(again.map(a=>a.p_request),[first.p_request,first.p_request]);assert.equal(await picked(page),0);
});

test('a server without them: the follow-ups keep only what it has, and a list without anything to do has no boxes',async t=>{
 let page=await section(t,'followups',{setup:()=>{window.missing=['admin_order_captains','admin_orders_postpone','admin_orders_undo'];}});
 await page.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_order_captains'));await page.waitForTimeout(150);
 assert.equal(await page.locator('#page [data-pick],#page [data-pick-all],#page .nc-tick-cell').count(),0);
 page=await section(t,'followups',{change:callable,arg:Date.now(),setup:()=>{window.missing=['admin_order_captains','admin_orders_postpone','admin_orders_undo'];}});
 await box(page,401).check();await bar(page).waitFor();assert.equal(await bar(page).getByRole('button',{name:'تأجيل'}).count(),0);assert.equal(await bar(page).getByRole('button',{name:'تأكد الموعد'}).count(),1);
 // Without the results of a call the orders' own step is left.
 page=await section(t,'followups');await box(page,401).check();await bar(page).waitFor();
 assert.equal(await bar(page).getByRole('button',{name:'تأكد الموعد'}).count(),0);assert.equal(await bar(page).getByRole('button',{name:'تأجيل'}).count(),1);
});

test('an account for the follow-ups alone records results, and one that only reads them has no boxes',async t=>{
 const only=perms=>`window.access=${JSON.stringify({role:'staff',perms:['console:home:read',...perms]})}`;
 let page=await section(t,'followups',{change:callable,arg:Date.now(),setup:only(['console:followups:read','console:followups:write'])});
 await box(page,401).check();await bar(page).waitFor();
 assert.equal(await bar(page).getByRole('button',{name:'تأكد الموعد'}).count(),1);assert.equal(await bar(page).getByRole('button',{name:'تأجيل'}).count(),0);
 page=await section(t,'followups',{change:callable,arg:Date.now(),setup:only(['console:followups:read'])});
 await call(page,1).waitFor();await page.waitForTimeout(150);assert.equal(await page.locator('#page [data-pick],#page [data-pick-all],#page .nc-tick-cell').count(),0);
});

test('the keyboard walks, ticks and acts in both lists, on an Arabic layout too, and «?» names their keys',async t=>{
 const page=await section(t,'teams'),at=()=>page.evaluate(()=>document.activeElement.closest('#page tr')?.dataset.teamRow||'');
 await page.keyboard.press('j');assert.equal(await at(),uuid(1001));await page.keyboard.press('j');assert.equal(await at(),uuid(1002));
 await page.keyboard.press('x');assert.equal(await box(page,1002).isChecked(),true);
 await page.evaluate(()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'س',code:'KeyS',bubbles:true,cancelable:true})));await asked(page).waitFor();await page.keyboard.press('Escape');await asked(page).waitFor({state:'detached'}).catch(()=>{});
 await page.keyboard.press('?');const keys=tidy(await page.locator('.nc-keys').innerText());assert.match(keys,/الفريق التالي والسابق/);assert.match(keys,/S ?إيقاف/);assert.match(keys,/E ?تفعيل/);await page.keyboard.press('Escape');
 await page.keyboard.press('e');await said(page,'فريق الغوطة 2').or(said(page,/بلا تغيير/)).first().waitFor();
 await page.evaluate(callable,Date.now());await page.evaluate(()=>{location.hash='followups';});await call(page,1).waitFor();await box(page,401).waitFor();
 await page.keyboard.press('j');await page.keyboard.press('x');assert.equal(await box(page,401).isChecked(),true);
 await page.keyboard.press('n');await asked(page).waitFor();assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('dialog.nc-step[open]')).transitionDuration.split(',').every(d=>parseFloat(d)===0)),true,'no motion for a key');
});

test('a phone: a long press on a follow-up or a team starts choosing with it and opens nothing',async t=>{
 const page=await section(t,'followups',{size:PHONE,change:callable,arg:Date.now()}),cdp=await page.context().newCDPSession(page);
 const long=async card=>{const b=await card.boundingBox(),point={x:Math.round(b.x+30),y:Math.round(b.y+b.height-14)};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});await bar(page).waitFor();await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForTimeout(400);
  assert.equal(await page.locator('#sheet[open]').count(),0);};
 await page.locator('#page [data-pick-mode]').waitFor();await long(call(page,1));assert.equal(await box(page,401).isChecked(),true);assert.equal(await count(page),'طلب محدد واحد');
 await page.evaluate(()=>{location.hash='teams';});await page.locator('.nc-pickbar').waitFor({state:'hidden'});await page.locator('#page [data-pick-mode]').waitFor();
 await long(page.locator('#page .pl-card').first());assert.equal(await box(page,1001).isChecked(),true);
});

test('a phone: «تحديد» shows the boxes beside the cards of both lists, and the bar stands over the bottom',async t=>{
 const page=await section(t,'followups',{size:PHONE,change:callable,arg:Date.now()});
 await page.locator('#page [data-pick-mode]').click();await box(page,402).waitFor();
 const line=await page.locator('#page [data-pick-row]').first().boundingBox(),tick=await page.locator('#page .nc-tick').first().boundingBox();
 assert.ok(tick.width>=44&&tick.height>=44);assert.ok(line.x>=0&&line.x+line.width<=PHONE.width);
 await box(page,402).check();await box(page,404).check();await bar(page).waitFor();assert.equal(await count(page),'طلبان محددان');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
 // The number of the customer and the record itself still open from the card.
 await press(page,'تأكد الموعد');await asked(page).waitFor();const window=await asked(page).boundingBox();assert.ok(window.width<=PHONE.width);
 await asked(page).getByRole('button',{name:/^تأكيد/}).click();await said(page,'سُجّل تأكيد طلبين.').waitFor();
 await page.locator('#page [data-pick-mode]').click();assert.equal(await page.locator('#page [data-pick]').count(),0);
 await page.evaluate(()=>{location.hash='teams';});await page.locator('#page [data-pick-mode]').click();await box(page,1001).check();await box(page,1002).check();
 await press(page,'إيقاف');await asked(page).getByRole('button',{name:/^إيقاف/}).click();await said(page,'أُوقف فريقان.').waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
});
});
