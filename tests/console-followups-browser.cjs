// The follow-ups of postponed orders as calls: the customer's number, what she said with one press, and the next one in the
// list: node tests/console-followups-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,uuid,DESK,PHONE}=require('./console-live-harness.cjs');
const NOON={time:'2026-12-27T09:00:00Z'}; // a Sunday, noon in Damascus
const SIZES=[['desk',DESK],['phone',PHONE]];
/**
 * A server with 20261231033000_followup_result.sql, as docs and tests/console-followup-result.test.cjs say it answers: the
 * list with the phone, and admin_followup_result with its version, its request id and its refusals. `older`: the functions
 * before it. `phones:false`: an account that may not read orders. `fail` is a list of the next failures ({code, message} or
 * 'lost': done, but no answer), `hold` keeps the answer until release().
 */
const calls=({older=false,phones=true,access=null}={})=>{
 if(access)window.access=access;
 window.orderCount=107;
 const at=(day,h)=>new Date(Date.UTC(2026,11,day,h-3)).toISOString(),id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const row=(n,more)=>({id:id(400+n),order_id:id(100+n),order_no:100+n,kind:'postpone',status:'open',order_status:'in_delivery',customer:'زبون '+n,captain:'سامي',area:'المزة',province:'دمشق',
  confirmed:false,outcome:null,reason:'customer_request',note:null,shared_note:null,postpone_count:1,version:1,updated_at:at(26,9),escalated:false,requested_by:'captain',requested_at:null,suits_from:null,suits_to:null,first_due_at:at(27,8),events:[],...more});
 const S=window.calling={fail:[],hold:false,sent:[],done:{},rows:[
  row(1,{deliver_from:at(28,14),deliver_to:at(28,17),due_at:at(27,11)}),
  row(2,{deliver_from:at(26,14),deliver_to:at(26,17),due_at:at(26,13),confirmed:true,reason:'not_available'}),
  row(3,{deliver_from:at(27,11),deliver_to:at(27,15),due_at:at(27,10),reason:'no_answer',postpone_count:2}),
  row(4,{deliver_from:at(28,18),deliver_to:at(28,21),due_at:at(28,17)}),
  row(5,{deliver_from:at(30,10),deliver_to:at(30,13),due_at:at(30,9),note:'خلف الصيدلية'}),
  row(6,{kind:'call',deliver_from:null,deliver_to:null,confirmed:null,reason:null,postpone_count:0,due_at:at(27,11)}),
  row(7,{kind:'call',deliver_from:null,deliver_to:null,confirmed:null,reason:null,postpone_count:0,due_at:at(27,10),requested_by:'customer',requested_at:at(27,9),suits_from:at(28,17),suits_to:at(28,19)})]};
 const now=()=>Date.now(),shown=f=>{const {customer_phone,...rest}={...f,customer_phone:phones?'09330000'+String(f.order_no-100).padStart(2,'0'):null,due:Date.parse(f.due_at)<=now(),delivery_due:!!f.deliver_from&&Date.parse(f.deliver_from)<=now()};return older?rest:{...rest,customer_phone};};
 const pick={postponed:f=>f.kind==='postpone',due:f=>f.due,overdue:f=>f.delivery_due,repeated:f=>f.postpone_count>=2,calls:f=>f.kind==='call'};
 const list=()=>S.rows.filter(f=>f.status==='open').map(shown);
 const refuse=(code,message)=>{throw {code,message};};
 const say=(f,kind,data)=>{f.events=[{kind,actor_kind:'admin',at:new Date(now()).toISOString(),data},...f.events];f.version++;return f;};
 const result=a=>{
  if(S.done[a.p_request])return shown(S.done[a.p_request]);
  const f=S.rows.find(x=>x.id===a.p_id);
  if(!f)refuse('PT404','المتابعة غير موجودة');
  if(f.status!=='open')refuse('PT409','أُغلقت هذه المتابعة؛ حدّث الصفحة');
  if(a.p_expected_version!==f.version)refuse('PT409','تغيّرت المتابعة على جهاز آخر؛ حدّث الصفحة');
  const note=a.p_note?{note:a.p_note,request:a.p_request}:{request:a.p_request},from=Date.parse(a.p_deliver_from),to=Date.parse(a.p_deliver_to),remind=a.p_remind_at?Date.parse(a.p_remind_at):null;
  let answer=f;
  if(a.p_result==='confirmed'){
   if(f.kind==='postpone'&&Date.parse(f.deliver_to)<=now())refuse('PT400','انتهت فترة التوصيل؛ حدد موعدًا جديدًا');
   Object.assign(f,{outcome:'agreed',confirmed:true},f.kind==='call'?{status:'done'}:{});say(f,'outcome',{outcome:'agreed',...note});
  }else if(a.p_result==='rescheduled'){
   if(!(from>now()))refuse('PT400','اختر موعد توصيل لاحقاً');
   if(!(to>=from))refuse('PT400','نهاية فترة التوصيل قبل بدايتها');
   const next={deliver_from:new Date(from).toISOString(),deliver_to:new Date(to).toISOString(),due_at:new Date(from-36e5).toISOString(),confirmed:true,outcome:'agreed',postpone_count:f.postpone_count+1};
   const data={deliver_from:next.deliver_from,deliver_to:next.deliver_to,remind_at:next.due_at,confirmed:true,reason:'customer_request',...note};
   if(f.kind==='call'){f.status='cancelled';answer={...f,...next,id:id(490),kind:'postpone',status:'open',reason:'customer_request',version:0,events:[]};S.rows.push(answer);say(answer,'created',data);}
   else say(Object.assign(f,next),'changed',data);
  }else{
   if(remind&&f.kind==='postpone'&&Date.parse(f.deliver_from)<=now())refuse('PT400','بدأت فترة التوصيل؛ سجّل النتيجة دون موعد اتصال، أو حدد موعدًا جديدًا');
   if(remind&&f.kind==='postpone'&&remind>Date.parse(f.deliver_from))refuse('PT400','موعد الاتصال يجب أن يسبق بداية فترة التوصيل');
   const open=f.kind==='postpone'&&Date.parse(f.deliver_from)<=now(),due=open?Date.parse(f.due_at):remind??Math.min(f.deliver_from?Date.parse(f.deliver_from):Infinity,Math.max(Date.parse(f.due_at),now()+36e5));
   Object.assign(f,{outcome:'no_answer',due_at:new Date(due).toISOString()});say(f,'outcome',{outcome:'no_answer',next_due:f.due_at,...note});
  }
  S.done[a.p_request]=answer;S.orders();
  return shown(answer);
 };
 S.change=(id,more)=>{Object.assign(S.rows.find(f=>f.id===id),more);S.orders();};
 // The same appointments as an order says them (20261231031000_console_order_appointment.sql), which came before the results.
 S.orders=()=>{for(const o of window.server.orders){const f=S.rows.find(x=>x.order_id===o.id&&x.kind==='postpone'&&x.status==='open');
  o.postponed=f?{id:f.id,version:f.version,deliver_from:f.deliver_from,deliver_to:f.deliver_to,remind_at:f.due_at,confirmed:f.confirmed,reason:f.reason,outcome:f.outcome,postpone_count:f.postpone_count}:null;}};
 const answers={
  admin_followups:a=>{const rows=list();return {counts:Object.fromEntries(Object.entries(pick).map(([k,f])=>[k,rows.filter(f).length])),rows:rows.filter(pick[a.p_filter])};},
  admin_followup_result:a=>{
   S.sent.push(structuredClone(a));
   if(older)refuse('PGRST202','Could not find the function public.admin_followup_result in the schema cache');
   const bad=S.fail.shift();if(bad==='lost'){result(a);throw new TypeError('Failed to fetch');}
   if(bad)refuse(bad.code,bad.message);
   return result(a);
  }};
 let real;Object.defineProperty(window,'supabase',{configurable:true,get:()=>real,set(value){
  S.orders();const make=value.createClient;
  real={...value,createClient(...options){
   const client=make(...options),rpc=client.rpc;
   // The account that signs in after the first one, in the same page.
   client.auth.signInWithPassword=async()=>{const {data}=await client.auth.getSession();data.session.user={id:'f0000000-0000-4000-8000-123456789013',email:'second@example.test'};return {data,error:null};};
   client.rpc=(name,args)=>{
    if(!answers[name])return rpc(name,args);
    window.calls.push([name,args]);
    const done=()=>{try{return {data:structuredClone(answers[name](args)),error:null};}catch(e){if(e instanceof TypeError)return {data:null,error:{message:'TypeError: Failed to fetch',details:'',hint:'',code:''}};return {data:null,error:e};}};
    if(name==='admin_followup_result'&&S.hold)return new Promise(ok=>{S.release=()=>{S.hold=false;ok(done());};});
    return Promise.resolve().then(done);
   };
   return client;
  }};}});
};
const READER={role:'staff',perms:['console:followups:read','console:orders:read']},CALLER={role:'staff',perms:['console:followups:write']},BOTH={role:'staff',perms:['console:followups:write','console:orders:read']};
const F=n=>uuid(400+n);
const visit=(t,{size=DESK,hash='followups',options={},...server}={})=>open(t,hash,{size,setup:calls,arg:server,clock:NOON,options});
const said=place=>place.evaluate(el=>el.textContent.replace(/\s+/g,' ').trim());
const row=(page,n)=>page.locator(`#page [data-ops-followup="${F(n)}"]`);
const opener=(page,n)=>page.locator(`#page [data-action="ops-followup"][data-value="${F(n)}"]`);
const sheet=page=>page.locator('#sheet');
const form=page=>sheet(page).getByRole('form',{name:'نتيجة الاتصال بالزبون'});
const press=(page,name)=>form(page).getByRole('button',{name,exact:true});
const show=async(page,n)=>{await opener(page,n).click();await page.waitForFunction(id=>document.querySelector('#sheet').open&&document.querySelector('#sheet [data-call-result]')?.dataset.callResult===id,F(n));};
const sent=page=>page.evaluate(()=>calling.sent);
const focused=(page,at)=>page.waitForFunction(at=>document.activeElement?.matches(at),at,{timeout:4000});
const order=page=>page.locator('#page [data-ops-followup]').evaluateAll(all=>all.map(x=>x.dataset.opsFollowup.slice(-1)).join(''));
const count=(page,name)=>page.getByRole('tab',{name:new RegExp('^'+name)}).locator('.ops-count').textContent();
const NOTE='.order-answer>.postponed-note';
const openOrder=async(page,n)=>{await page.locator(`#page [data-action="order"][data-value="${uuid(100+n)}"]`).locator('visible=true').first().click();await sheet(page).locator(NOTE).waitFor();};

describe('calling the customers of postponed orders',{concurrency:2},()=>{
for(const [name,size] of SIZES)test(`on the ${name} a follow-up shows the customer’s number with its ways, and the three results`,async t=>{
 const page=await visit(t,{size});await row(page,1).waitFor();
 // In the list the number opens a call, WhatsApp and a copy, and not the record.
 await row(page,1).getByRole('button',{name:'0933000001، التواصل مع الزبون زبون 1'}).click();
 const menu=page.locator('#contact-menu');await menu.waitFor();
 assert.equal(await menu.getByRole('link',{name:'اتصال بالزبون زبون 1'}).getAttribute('href'),'tel:+963933000001');
 assert.equal(await sheet(page).evaluate(s=>s.open),false);
 await page.keyboard.press('Escape');await menu.waitFor({state:'hidden'});
 await show(page,1);
 assert.equal(await sheet(page).getByRole('link',{name:'اتصال بالزبون زبون 1'}).getAttribute('href'),'tel:+963933000001');
 assert.equal(await sheet(page).getByRole('link',{name:'مراسلة الزبون زبون 1 على واتساب'}).getAttribute('href'),'https://wa.me/963933000001');
 // The appointment she is called about stands there too.
 assert.match(await said(sheet(page).locator('.postponed-note')),/مؤجل إلى الغد، من 2 إلى 5 · مقترح/);
 for(const label of ['تأكد الموعد','موعد جديد','لم يرد']){
  const box=await press(page,label).boundingBox();assert.ok(box.height>=44,label+' '+box.height);
  assert.ok(box.y+box.height<=size.height,label+' is seen without a scroll');
 }
 await form(page).getByLabel('ملاحظة للكابتن').waitFor();assert.match(await said(form(page)),/يقرؤها الكابتن مع النتيجة/);
 assert.equal(await sheet(page).evaluate(s=>s.scrollWidth-s.clientWidth),0,'nothing sticks out');
});

for(const [name,size] of SIZES)test(`on the ${name} one press confirms: the row says it in its place, the counts follow, and the next one waits`,async t=>{
 const page=await visit(t,{size});await row(page,1).waitFor();
 const before=await order(page),top=()=>page.evaluate(()=>scrollY);
 assert.match(await said(row(page,1)),/مقترح/);
 await show(page,1);await form(page).getByLabel('ملاحظة للكابتن').fill('  تفضّل العصر ');
 const y=await top();
 await press(page,'تأكد الموعد').click();
 await focused(page,`[data-action="ops-followup"][data-value="${F(2)}"]`);
 const [one,...more]=await sent(page);assert.equal(more.length,0,'one press, one request');
 assert.deepEqual({...one,p_request:0},{p_id:F(1),p_result:'confirmed',p_expected_version:1,p_request:0,p_note:'تفضّل العصر'});assert.match(one.p_request,/^[0-9a-f-]{36}$/);
 assert.match(await said(row(page,1)),/مؤكد/);assert.doesNotMatch(await said(row(page,1)),/مقترح/);
 assert.equal(await order(page),before,'no row moved');assert.equal(await top(),y,'the list did not jump');
 await page.getByText('تأكد موعد الطلب #101: الغد من 2 إلى 5.').waitFor();
 if(size===DESK){
  // The record beside the list stays, with what was just written in it, and can still be corrected.
  assert.match(await said(sheet(page).locator('.ops-events')),/نتيجة اتصال ?الإدارة .*اتفق مع الزبون · تفضّل العصر/);
  assert.equal(await form(page).getAttribute('data-version'),'2');assert.equal(await form(page).getByLabel('ملاحظة للكابتن').inputValue(),'');
 }else assert.equal(await sheet(page).evaluate(s=>s.open),false,'back to the list');
 // The keyboard goes on from there.
 await page.keyboard.press('Enter');await page.waitForFunction(id=>document.querySelector('#sheet [data-call-result]')?.dataset.callResult===id,F(2));
});

test('the counts of the tabs follow a result, and a row that left says so where it stands',async t=>{
 const page=await visit(t);await row(page,1).waitFor();
 await page.getByRole('tab',{name:/^المتأخرة/}).click();await page.waitForFunction(()=>document.querySelectorAll('#page [data-ops-followup]').length===2);
 assert.deepEqual([await count(page,'المتأخرة'),await count(page,'المستحقة'),await count(page,'متكررة التأجيل')],['2','5','1']);
 await show(page,2);await press(page,'موعد جديد').click();await press(page,'حفظ الموعد الجديد').click();
 await page.waitForFunction(()=>document.querySelector('[role=tab][data-value=overdue] .ops-count').textContent==='1');
 assert.deepEqual([await count(page,'المستحقة'),await count(page,'متكررة التأجيل')],['4','2']);
 assert.equal(await order(page),'23');assert.equal(await row(page,2).evaluate(x=>x.classList.contains('live-gone')),true);
 assert.match(await said(row(page,2)),/28 كانون الأول، من 10 إلى 1/);
 await focused(page,`[data-value="${F(3)}"]`);
 // The last one of the list has no next: the focus stays with it.
 await show(page,3);await press(page,'لم يرد').click();await page.getByText('سُجّل «لم يرد» للطلب #103.').waitFor();
 await focused(page,`[data-value="${F(3)}"]`);assert.match(await said(row(page,3)),/لم يرد/);
});

test('a new appointment opens on tomorrow, takes a ready choice or the hours themselves, and says what is wrong under its field',async t=>{
 const page=await visit(t);await row(page,1).waitFor();await show(page,1);
 const toggle=press(page,'موعد جديد'),day=form(page).getByLabel('يوم التوصيل',{exact:true}),from=form(page).getByLabel('من الساعة'),to=form(page).getByLabel('إلى الساعة');
 assert.equal(await toggle.getAttribute('aria-expanded'),'false');assert.equal(await day.isVisible(),false);
 await toggle.click();assert.equal(await toggle.getAttribute('aria-expanded'),'true');
 const values=async()=>[await day.inputValue(),await from.inputValue(),await to.inputValue()],chosen=()=>form(page).locator('[aria-pressed=true]').allTextContents();
 assert.deepEqual(await values(),['2026-12-28','10:00','13:00']);assert.deepEqual(await chosen(),['غدًا من 10 إلى 1']);
 assert.match(await said(form(page)),/التوصيل الاثنين، 28 كانون الأول، من 10 إلى 1/);
 await press(page,'اليوم من 4 إلى 7').click();assert.deepEqual(await values(),['2026-12-27','16:00','19:00']);assert.deepEqual(await chosen(),['اليوم من 4 إلى 7']);
 // Hours of her own: no ready choice is lit, and the sentence follows.
 await day.fill('2026-12-29');await from.fill('17:00');await to.fill('16:30');assert.deepEqual(await chosen(),[]);
 await press(page,'حفظ الموعد الجديد').click();
 await form(page).getByText('نهاية الفترة قبل بدايتها.').waitFor();assert.equal((await sent(page)).length,0);
 assert.equal(await to.evaluate(x=>x===document.activeElement&&x.getAttribute('aria-invalid')==='true'),true);
 await to.fill('18:30');assert.equal(await form(page).getByText('نهاية الفترة قبل بدايتها.').count(),0);
 assert.match(await said(form(page)),/التوصيل الثلاثاء، 29 كانون الأول، من 5 إلى 6:30/);
 await page.keyboard.press('Enter');await focused(page,`[data-value="${F(2)}"]`);
 const [one]=await sent(page);
 assert.deepEqual({...one,p_request:0},{p_id:F(1),p_result:'rescheduled',p_expected_version:1,p_request:0,p_note:null,p_deliver_from:'2026-12-29T14:00:00.000Z',p_deliver_to:'2026-12-29T15:30:00.000Z'});
 await page.getByText('موعد الطلب #101 الجديد: الثلاثاء من 5 إلى 6:30.').waitFor();assert.match(await said(row(page,1)),/29 كانون الأول، من 5 إلى 6:30.*مؤكد/);
});

test('no answer is one press; the next call is chosen only where the server takes one',async t=>{
 const page=await visit(t);await row(page,1).waitFor();await show(page,1);
 const next=()=>form(page).getByLabel('الاتصال التالي إن لم يرد');
 assert.deepEqual(await next().locator('option').allTextContents(),['بعد ساعة','بعد ساعتين','بعد 3 ساعات','غدًا الساعة 10','وقت آخر']);
 await press(page,'لم يرد').click();await page.getByText('سُجّل «لم يرد» للطلب #101. الاتصال التالي: اليوم الساعة 1.').waitFor();
 assert.equal('p_remind_at' in (await sent(page))[0],false,'the server’s own hour');assert.match(await said(row(page,1)),/لم يرد/);
 // The reminder the captain chose is still ahead: it stays, and an hour of her own is asked for only when chosen.
 await show(page,4);assert.equal(await next().locator('option').first().textContent(),'كما هو: الغد الساعة 5');
 const at=form(page).getByLabel('وقت الاتصال التالي');assert.equal(await at.isVisible(),false);
 await next().selectOption({label:'وقت آخر'});await at.waitFor();await at.fill('2026-12-29T10:00');
 await press(page,'لم يرد').click();await form(page).getByText('يلزم أن يسبق بداية فترة التوصيل.').waitFor();assert.equal((await sent(page)).length,1);
 // The place of the next call gives way to a new appointment, and comes back when it is what is wrong.
 await press(page,'موعد جديد').click();assert.equal(await at.isVisible(),false);await press(page,'لم يرد').click();await at.waitFor();
 await at.fill('2026-12-28T12:15');await press(page,'لم يرد').click();await focused(page,`[data-value="${F(5)}"]`);
 assert.equal((await sent(page))[1].p_remind_at,'2026-12-28T09:15:00.000Z');
 // Once the window is open the follow-up stays due: there is no time to choose.
 await show(page,3);assert.equal(await next().count(),0);
 await press(page,'لم يرد').click();await page.getByText('سُجّل «لم يرد» للطلب #103.').waitFor();assert.equal('p_remind_at' in (await sent(page))[2],false);
});

test('an appointment that has passed is not confirmed: a new one leads, also when it passes while the record is open',async t=>{
 const page=await visit(t);await row(page,2).waitFor();await show(page,2);
 assert.equal(await press(page,'تأكد الموعد').count(),0);assert.equal(await press(page,'موعد جديد').evaluate(b=>b.classList.contains('primary')),true);
 // Today from 11 to 3: still hers to confirm at noon, and refused at four.
 await show(page,3);await form(page).getByLabel('ملاحظة للكابتن').fill('تنتظره عند الباب');await press(page,'تأكد الموعد').waitFor();
 await page.clock.fastForward('04:00:00');await press(page,'تأكد الموعد').click();
 await form(page).getByText('انتهت فترة التوصيل: يلزم موعد جديد.').waitFor();
 assert.equal(await press(page,'تأكد الموعد').count(),0);assert.equal(await form(page).getByLabel('يوم التوصيل',{exact:true}).isVisible(),true);
 assert.equal(await form(page).getByLabel('ملاحظة للكابتن').inputValue(),'تنتظره عند الباب');
 await press(page,'حفظ الموعد الجديد').click();await focused(page,`[data-value="${F(4)}"]`);
 const last=(await sent(page)).at(-1);assert.deepEqual([last.p_result,last.p_note],['rescheduled','تنتظره عند الباب']);
});

test('a follow-up changed on another device is read again, what was typed stays, and the next press uses the new version',async t=>{
 for(const [,size] of SIZES){
  const page=await visit(t,{size});await row(page,1).waitFor();await show(page,1);
  await form(page).getByLabel('ملاحظة للكابتن').fill('تفضّل العصر');
  await page.evaluate(id=>calling.change(id,{version:5,deliver_from:'2026-12-29T07:00:00Z',deliver_to:'2026-12-29T10:00:00Z'}),F(1));
  await press(page,'تأكد الموعد').click();
  await form(page).getByText('تغيّرت المتابعة على جهاز آخر. هذه آخر نسخة، وما كُتب باقٍ: يلزم اختيار النتيجة من جديد.').waitFor();
  assert.match(await said(sheet(page).locator('.postponed-note')),/الثلاثاء، من 10 إلى 1/);
  assert.equal(await form(page).getByLabel('ملاحظة للكابتن').inputValue(),'تفضّل العصر');
  assert.match(await said(row(page,1)),/29 كانون الأول/,'the row follows too');
  assert.equal(await form(page).evaluate(f=>f.contains(document.activeElement)&&document.activeElement.matches('button')),true,'the keyboard goes on from the form');
  await press(page,'تأكد الموعد').click();await focused(page,`[data-value="${F(2)}"]`);
  const [a,b]=await sent(page);assert.deepEqual([a.p_expected_version,b.p_expected_version,b.p_note],[1,5,'تفضّل العصر']);assert.notEqual(a.p_request,b.p_request);
 }
});

test('a lost answer is asked again as the same request, so nothing is written twice; the next result has its own',async t=>{
 const page=await visit(t);await row(page,1).waitFor();await show(page,1);
 await form(page).getByLabel('ملاحظة للكابتن').fill('تفضّل العصر');
 await page.evaluate(()=>{calling.fail=['lost'];});
 await press(page,'تأكد الموعد').click();
 await form(page).getByText('لم يصل جواب الخادم. الضغط على النتيجة نفسها من جديد لا يسجّلها مرتين.').waitFor();
 assert.equal(await form(page).getByLabel('ملاحظة للكابتن').inputValue(),'تفضّل العصر');
 await press(page,'تأكد الموعد').click();await focused(page,`[data-value="${F(2)}"]`);
 const [a,b]=await sent(page);assert.deepEqual(a,b,'the same request');
 assert.equal(await page.evaluate(id=>calling.rows.find(f=>f.id===id).events.length,F(1)),1);
 await press(page,'لم يرد').click();await page.getByText(/سُجّل «لم يرد» للطلب #101/).waitFor();
 assert.notEqual((await sent(page))[2].p_request,a.p_request);
});

test('what cannot be recorded any more says why and keeps the text; a refusal of the server is said beside the buttons',async t=>{
 const page=await visit(t);await row(page,1).waitFor();await show(page,1);
 const note=form(page).getByLabel('ملاحظة للكابتن');await note.fill('تفضّل العصر');
 await page.evaluate(()=>{calling.fail=[{code:'PT403',message:'غير مسموح'}];});
 await press(page,'لم يرد').click();await form(page).getByText('غير مسموح').waitFor();assert.equal(await note.inputValue(),'تفضّل العصر');assert.equal(await press(page,'لم يرد').isEnabled(),true);
 for(const said of ['أُغلقت هذه المتابعة؛ حدّث الصفحة','حالة الطلب لا تسمح بهذا الإجراء']){
  await page.reload();await row(page,1).waitFor();await show(page,1);await note.fill('تفضّل العصر');
  await page.evaluate(([id,message])=>{calling.change(id,{status:'done'});calling.fail=[{code:'PT409',message}];},[F(1),said]);
  await press(page,'تأكد الموعد').click();await form(page).getByText(said.split('؛')[0]).waitFor();
  assert.equal(await note.inputValue(),'تفضّل العصر','it can still be read and copied');
  assert.equal(await form(page).getByRole('button').count(),0,'no button that leads nowhere');
  assert.equal(await form(page).evaluate(f=>f.contains(document.activeElement)&&!document.activeElement.matches('textarea')),true,'the focus stays, and opens no keyboard');
  await page.waitForFunction(id=>document.querySelector(`#page [data-ops-followup="${id}"]`).classList.contains('live-gone'),F(1));
 }
});

test('a server that lost the function takes the results away without an error, and the record stays',async t=>{
 const page=await visit(t);await row(page,1).waitFor();await show(page,1);
 await page.evaluate(()=>{calling.fail=[{code:'PGRST202',message:'Could not find the function public.admin_followup_result in the schema cache'}];});
 await press(page,'تأكد الموعد').click();await form(page).waitFor({state:'detached'});
 await sheet(page).getByRole('link',{name:'اتصال بالزبون زبون 1'}).waitFor();assert.equal(await sheet(page).getByRole('button',{name:'عرض الطلب'}).isEnabled(),true);
 assert.equal(await page.locator('#toast [data-kind=error],.nc-message[data-kind=error]').count(),0);
});

test('a call reminder: a confirmed one closes where it stands, a new appointment takes its place, and what the customer asked for comes first',async t=>{
 const page=await visit(t);await row(page,1).waitFor();await page.getByRole('tab',{name:/^مواعيد الاتصال/}).click();await row(page,6).waitFor();
 await show(page,6);await press(page,'تأكد الموعد').click();
 await page.getByText('تأكد الموعد وأُغلق تذكير الاتصال للطلب #106.').waitFor();
 await page.waitForFunction(id=>document.querySelector(`#page [data-ops-followup="${id}"]`).classList.contains('live-gone'),F(6));
 await focused(page,`[data-value="${F(7)}"]`);assert.equal(await form(page).count(),0,'nothing is left to record');
 await show(page,7);assert.match(await said(sheet(page).locator('.postponed-note')),/طلب الزبون الاتصال.*يناسبه الغد من 5 إلى 7/);
 await press(page,'موعد جديد').click();assert.deepEqual(await form(page).locator('[aria-pressed=true]').allTextContents(),['كما طلب الزبون: غدًا من 5 إلى 7']);
 await press(page,'حفظ الموعد الجديد').click();await page.getByText('موعد الطلب #107 الجديد: الغد من 5 إلى 7.').waitFor();
 await page.waitForFunction(()=>document.querySelector('[role=tab][data-value=calls] .ops-count').textContent==='0');
 assert.equal(await count(page,'المؤجلة'),'6');
 // The record shows the postponement it became, and that one can be corrected.
 assert.equal(await form(page).getAttribute('data-call-result'),uuid(490));
 await press(page,'لم يرد').click();await page.getByText(/سُجّل «لم يرد» للطلب #107/).waitFor();
 const last=(await sent(page)).at(-1);assert.deepEqual([last.p_id,last.p_result,last.p_expected_version],[uuid(490),'no_answer',1]);
});

test('long names, a long note and a narrow phone keep everything inside, and the fields never zoom a phone',async t=>{
 for(const size of [{width:320,height:640},PHONE,DESK,{width:2048,height:1152}]){
  const page=await visit(t,{size,hash:'home'});await page.waitForFunction(()=>window.calling);
  await page.evaluate(id=>calling.change(id,{customer:'مؤسسة الياسمين الدمشقي للعناية الطبيعية ومستلزماتها',captain:'عبد الرحمن محمد خير الشهابي',area:'مساكن برزة مسبقة الصنع، الجادة الرابعة'}),F(1));
  await page.evaluate(()=>{location.hash='followups';});await row(page,1).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
  await show(page,1);await press(page,'موعد جديد').click();await form(page).getByLabel('ملاحظة للكابتن').fill('المدخل من الشارع الخلفي خلف الصيدلية المركزية، والطابق الثالث دون مصعد. '.repeat(6));
  assert.equal(await sheet(page).evaluate(s=>s.scrollWidth-s.clientWidth),0,'nothing sticks out at '+size.width);
  if(size.width<760)for(const field of await form(page).locator('input:visible,textarea,select:visible').all()){
   const [font,height]=await field.evaluate(x=>[parseFloat(getComputedStyle(x).fontSize),x.offsetHeight]);assert.ok(font>=16&&height>=44,`${font}px, ${height}px`);
  }
  // «02:00 PM» with the sign of its clock is some 125 pixels wide: a phone that writes it so shows all of it.
  for(const name of ['من الساعة','إلى الساعة']){const width=await form(page).getByLabel(name).evaluate(x=>x.clientWidth-parseFloat(getComputedStyle(x).paddingInlineStart)-parseFloat(getComputedStyle(x).paddingInlineEnd));assert.ok(width>=125,`${name}: ${width}px at ${size.width}`);}
 }
});

test('on the desk a result is said in the part of the table that stays in view beside the record, and no row moves',async t=>{
 const page=await visit(t,{hash:'home'});await page.waitForFunction(()=>window.calling);
 await page.evaluate(()=>{for(const r of calling.rows)calling.change(r.id,{customer:'نور الخطيب',captain:'سامي الأحمد',order_no:r.order_no-100,...(r.order_no===104?{deliver_to:'2026-12-30T14:00:00Z'}:{})});location.hash='followups';});await row(page,1).waitFor();
 await show(page,1);const top=()=>row(page,2).evaluate(x=>Math.round(x.getBoundingClientRect().top)),before=await top();
 await press(page,'لم يرد').click();await page.getByText(/سُجّل «لم يرد» للطلب #1\./).waitFor();
 assert.equal(await row(page,1).evaluate(x=>{const b=[...x.querySelectorAll('.badge')].find(e=>e.textContent.includes('لم يرد')).getBoundingClientRect(),box=x.closest('.table-scroll').getBoundingClientRect();
  return b.left>=box.left&&b.right<=box.right;}),true,'the badge is in view');
 assert.equal(await top(),before);
});

test('beside the record the whole appointment and its state are in view, whatever the name and the hours',async t=>{
 for(const size of [{width:1280,height:800},DESK]){
  const page=await visit(t,{size,hash:'home'});await page.waitForFunction(()=>window.calling);
  await page.evaluate(()=>{const [a,b,c]=calling.rows;calling.change(a.id,{customer:'مؤسسة الياسمين الدمشقي للعناية الطبيعية ومستلزماتها',outcome:'no_answer'});calling.change(b.id,{delivery_due:true,outcome:'no_answer'});calling.change(c.id,{deliver_to:'2026-12-30T14:00:00Z',outcome:'no_answer'});location.hash='followups';});
  await row(page,1).waitFor();await show(page,1);
  const cut=await page.evaluate(()=>{const box=document.querySelector('#page .table-scroll'),b=box.getBoundingClientRect();return [box.scrollWidth-box.clientWidth,...[...box.querySelectorAll('.ops-when,.ops-confirm .badge')].filter(x=>{const r=x.getBoundingClientRect();return r.left<b.left||r.right>b.right;}).map(x=>x.textContent)];});
  assert.deepEqual(cut,[0],size.width+' px');
  assert.ok(await row(page,1).locator('td b').first().evaluate(x=>x.getBoundingClientRect().height<=2.1*parseFloat(getComputedStyle(x).lineHeight)),'the name takes two lines at most');
 }
});

test('while it is sent the button says so, nothing is sent twice, and the record waits',async t=>{
 const page=await visit(t);await row(page,1).waitFor();await show(page,1);
 await page.evaluate(()=>{calling.hold=true;});
 await press(page,'لم يرد').click();await form(page).getByRole('button',{name:'جارٍ الحفظ…'}).waitFor();
 for(const b of await form(page).getByRole('button').all())assert.equal(await b.isDisabled(),true);
 assert.equal(await form(page).getByLabel('ملاحظة للكابتن').isDisabled(),true);
 await page.waitForFunction(()=>calling.release);await page.evaluate(()=>calling.release());
 await focused(page,`[data-value="${F(2)}"]`);assert.equal((await sent(page)).length,1);
});

test('a note that was typed is not lost to another follow-up without a question',async t=>{
 const page=await visit(t);await row(page,1).waitFor();await show(page,1);await form(page).getByLabel('ملاحظة للكابتن').fill('تفضّل العصر');
 await opener(page,2).click();const ask=page.locator('#confirm');await ask.getByRole('button',{name:'متابعة التعديل'}).click();
 assert.equal(await form(page).getByLabel('ملاحظة للكابتن').inputValue(),'تفضّل العصر');
 await opener(page,2).click();await ask.getByRole('button',{name:'مغادرة دون حفظ'}).click();
 await page.waitForFunction(id=>document.querySelector('#sheet [data-call-result]')?.dataset.callResult===id,F(2));
});

test('nor by a press on the row of another one, by «التالي» and «السابق», or by the letters that move through the list',async t=>{
 const typed='تفضّل العصر',note=page=>form(page).getByLabel('ملاحظة للكابتن'),stay=page=>page.locator('#confirm').getByRole('button',{name:'متابعة التعديل'}).click(),leave=page=>page.locator('#confirm').getByRole('button',{name:'مغادرة دون حفظ'}).click();
 const page=await visit(t);await row(page,1).waitFor();await show(page,1);await note(page).fill(typed);
 const cell=row(page,2).locator('td').nth(1);await cell.click({position:{x:4,y:4}});await stay(page);
 assert.equal(await note(page).inputValue(),typed);assert.equal(await form(page).getAttribute('data-call-result'),F(1));
 await cell.click({position:{x:4,y:4}});await leave(page);await page.waitForFunction(id=>document.querySelector('#sheet [data-call-result]')?.dataset.callResult===id,F(2));
 // The orders have the two buttons in the record itself, and j and k do the same on the desk.
 for(const [name,size] of SIZES){
  const page=await visit(t,{size,hash:'orders'});await page.locator('#page .postponed').first().waitFor();await openOrder(page,3);await form(page).waitFor();
  const title=()=>said(sheet(page).locator('#sheet-title')),bar=sheet(page).locator('.nc-sequence button'),at=()=>page.waitForFunction(()=>!document.querySelector('#confirm').open);
  await note(page).fill(typed);
  for(const [step,next] of [[()=>bar.last().click(),'الطلب #102'],[()=>bar.first().click(),'الطلب #103'],...name==='desk'?[[()=>page.keyboard.press('j'),'الطلب #102'],[()=>page.keyboard.press('k'),'الطلب #103']]:[]]){
   if(await note(page).count()===0||await note(page).inputValue()!==typed){await form(page).waitFor();await note(page).fill(typed);}
   if(name==='desk')await sheet(page).locator('#sheet-title').focus();
   const here=await title();await step();await stay(page);await at();
   assert.equal(await title(),here,name);assert.equal(await note(page).inputValue(),typed);
   if(name==='desk')await sheet(page).locator('#sheet-title').focus();
   await step();await leave(page);await page.waitForFunction(next=>document.querySelector('#sheet-title').textContent.trim()===next,next);
  }
  assert.deepEqual(await sent(page),[]);
 }
});

test('who may only read sees the number and no result; who may not read orders records without the number',async t=>{
 for(const [,size] of SIZES){
  const reader=await visit(t,{size,access:READER});await row(reader,1).waitFor();await opener(reader,1).click();
  await sheet(reader).getByRole('link',{name:'اتصال بالزبون زبون 1'}).waitFor();
  assert.equal(await form(reader).count(),0);assert.equal(await reader.getByRole('button',{name:/تأكد الموعد|موعد جديد|لم يرد/}).count(),0);
  const caller=await visit(t,{size,access:CALLER,phones:false});await row(caller,1).waitFor();assert.equal(await caller.locator('#page [data-contact]').count(),0);
  await show(caller,1);assert.equal(await sheet(caller).locator('.contact').count(),0);
  await press(caller,'تأكد الموعد').click();await focused(caller,`[data-value="${F(2)}"]`);assert.equal((await sent(caller)).length,1);
 }
});

test('with the functions before it the section is as it was: no number, no result, no empty place for them',async t=>{
 for(const [,size] of SIZES){
  const page=await visit(t,{size,older:true});await row(page,1).waitFor();assert.equal(await page.locator('#page [data-contact]').count(),0);
  await opener(page,1).click();await sheet(page).getByRole('button',{name:'عرض الطلب'}).waitFor();
  assert.equal(await form(page).count(),0);assert.equal(await sheet(page).locator('.contact,.postponed-note,.call-number').count(),0);
  assert.match(await said(sheet(page).locator('.transfer-facts')),/السبب ?طلب الزبون ?فترة التوصيل ?28 كانون الأول، من 2 إلى 5 ?مرات التأجيل ?1/);
 }
});

for(const [name,size] of SIZES)test(`on the ${name} the order’s page takes the same results beside its appointment`,async t=>{
 const page=await visit(t,{size,hash:'orders'});await page.locator('#page .postponed').first().waitFor();await openOrder(page,1);await form(page).waitFor();
 assert.equal(await form(page).evaluate(f=>f.previousElementSibling.matches('.order-first')),true,'under the customer, the products, the captain and the amount');
 assert.equal(await sheet(page).evaluate(s=>s.scrollWidth-s.clientWidth),0,'nothing sticks out');
 await sheet(page).locator('.order-manage').waitFor();assert.equal(await form(page).count(),1,'once, with the details too');
 await press(page,'تأكد الموعد').click();
 await page.getByText('تأكد موعد الطلب #101: الغد من 2 إلى 5.').waitFor();await focused(page,NOTE);
 assert.match(await said(sheet(page).locator(NOTE)),/مؤكد مع الزبون/);assert.equal(await form(page).getAttribute('data-version'),'2');
 const [one]=await sent(page);assert.deepEqual({...one,p_request:0},{p_id:F(1),p_result:'confirmed',p_expected_version:1,p_request:0,p_note:null});
 // The list behind it says it too.
 await page.waitForFunction(id=>![...document.querySelectorAll('#page .postponed')].some(x=>x.closest(`[data-row-order="${id}"],[data-value="${id}"]`)?.textContent.includes('مقترح')),uuid(101));
 // An order that is not postponed has none.
 assert.equal(await page.evaluate(()=>server.order(106).postponed),null);
});

test('an order that waits for its appointment has one leading button, and delivering it now says the appointment first',async t=>{
 for(const [name,size] of SIZES){
  const page=await visit(t,{size,hash:'home'});await page.waitForFunction(()=>window.calling);
  await page.evaluate(()=>{for(const n of [101,102,103,107])server.order(n).status='in_delivery';location.hash='orders';});await page.locator('#page .postponed').first().waitFor();
  const lead=()=>sheet(page).locator('.button.primary').locator('visible=true').allInnerTexts(),deliver=sheet(page).locator('.order-manage').getByRole('button',{name:'تأكيد التسليم'});
  await openOrder(page,1);await form(page).waitFor();assert.deepEqual((await lead()).map(x=>x.trim()),['تأكد الموعد'],name);
  await deliver.click();const ask=page.locator('#confirm');await ask.getByText('الطلب مؤجل إلى الغد، من 2 إلى 5 · مقترح.').waitFor();await ask.getByRole('button',{name:'رجوع'}).click();
  const back=async()=>{if(name==='phone'){await sheet(page).getByRole('button',{name:'رجوع'}).first().click();await sheet(page).waitFor({state:'hidden'});}};
  // It was missed: the new appointment leads.
  await back();await openOrder(page,2);await form(page).waitFor();assert.deepEqual((await lead()).map(x=>x.trim()),['موعد جديد'],name);
  // Its hours have come: that is the next step again.
  await back();await openOrder(page,3);await form(page).waitFor();assert.ok(await deliver.evaluate(b=>b.classList.contains('primary')),name);
  // One that is not postponed has nothing to say about it.
  await back();await page.locator(`#page [data-action="order"][data-value="${uuid(107)}"]`).locator('visible=true').first().click();await page.waitForFunction(()=>/#107/.test(document.querySelector('#sheet-title').textContent));
  await sheet(page).locator('.order-answer').waitFor();assert.ok(await deliver.evaluate(b=>b.classList.contains('primary')),name);
  await deliver.click();await ask.getByRole('button',{name:'رجوع'}).waitFor();assert.doesNotMatch(await said(ask),/مؤجل|موعد/);await ask.getByRole('button',{name:'رجوع'}).click();
 }
});

test('the large text reaches what the page of an order answers with, and nothing leaves its place',async t=>{
 for(const size of [{width:320,height:640},PHONE,DESK]){
  const page=await visit(t,{size,hash:'orders'});await page.locator('#page .postponed').first().waitFor();await openOrder(page,1);await form(page).waitFor();
  const sizes=()=>page.evaluate(()=>Object.fromEntries(['.order-answer>p','.order-answer strong','.order-answer small','.contact-person b','.contact-number','.order-address','.order-goods>li','.order-part>:is(h3,h4,dt,small,.muted):first-child','.call-result h3','.call-result .field>span','.order-due b','.order-manage .button','.detail-block h3'].map(at=>['#sheet '+at,document.querySelector('#sheet '+at)]).concat([['the badge of the list',[...document.querySelectorAll('#page .flag.postponed')].find(x=>x.getClientRects().length)]]).filter(([,el])=>el).map(([at,el])=>[at,parseFloat(getComputedStyle(el).fontSize)])));
  const before=await sizes();await page.evaluate(()=>{document.documentElement.dataset.type='large';});const after=await sizes();
  assert.ok(Object.keys(before).length>=11,Object.keys(before).join());
  assert.deepEqual(Object.keys(before).filter(at=>!(after[at]>=before[at]+1)).map(at=>at+' '+before[at]+' → '+after[at]),[],size.width+' px');
  assert.equal(await sheet(page).evaluate(s=>s.scrollWidth-s.clientWidth),0,size.width+' px');
  assert.deepEqual(await sheet(page).locator('.button:visible,.contact-number:visible').evaluateAll(all=>all.filter(b=>b.scrollWidth>b.clientWidth+1&&b.clientWidth).map(b=>b.textContent)),[],'no word is cut at '+size.width);
 }
});

test('the call’s «لم يرد» and the one that changes the status are told apart in the question',async t=>{
 const page=await visit(t,{hash:'orders'});await page.locator('#page .postponed').first().waitFor();await openOrder(page,1);await form(page).waitFor();
 const other=sheet(page).getByRole('button',{name:'سجّل: لم يرد'}),ask=page.locator('#confirm');
 await other.click();await ask.getByText('نتيجة الاتصال بالزبون لها أزرارها بجانب الموعد',{exact:false}).waitFor();await ask.getByRole('button',{name:'رجوع'}).click();
});

test('on the order’s page too what was typed goes on over a change made elsewhere, and over the order read again',async t=>{
 const page=await visit(t,{hash:'orders'});await page.locator('#page .postponed').first().waitFor();await openOrder(page,1);
 const note=form(page).getByLabel('ملاحظة للكابتن');await note.fill('تفضّل العصر');await press(page,'موعد جديد').click();await form(page).getByLabel('من الساعة').fill('17:00');
 await page.evaluate(id=>calling.change(id,{version:5,deliver_from:'2026-12-29T07:00:00Z',deliver_to:'2026-12-29T10:00:00Z'}),F(1));
 await press(page,'تأكد الموعد').click();
 await form(page).getByText('تغيّرت المتابعة على جهاز آخر. هذه آخر نسخة، وما كُتب باقٍ: يلزم اختيار النتيجة من جديد.').waitFor();
 assert.match(await said(sheet(page).locator(NOTE)),/الثلاثاء، من 10 إلى 1/);
 assert.deepEqual([await note.inputValue(),await form(page).getByLabel('من الساعة').inputValue(),await form(page).getByLabel('من الساعة').isVisible()],['تفضّل العصر','17:00',true]);
 await press(page,'تأكد الموعد').click();await focused(page,NOTE);
 assert.deepEqual((await sent(page)).map(x=>[x.p_expected_version,x.p_note]),[[1,'تفضّل العصر'],[5,'تفضّل العصر']]);
 // Another order starts empty.
 await openOrder(page,4);await page.waitForFunction(id=>document.querySelector('#sheet [data-call-result]')?.dataset.callResult===id,F(4));assert.equal(await note.inputValue(),'');
});

test('the order opened from a follow-up takes the result, and back in the follow-up it is there',async t=>{
 const page=await visit(t);await row(page,1).waitFor();await show(page,1);
 await sheet(page).getByRole('button',{name:'عرض الطلب'}).click();await sheet(page).locator(NOTE).waitFor();await form(page).waitFor();
 await press(page,'لم يرد').click();await page.getByText('سُجّل «لم يرد» للطلب #101. الاتصال التالي: اليوم الساعة 1.').waitFor();
 await page.waitForFunction(id=>/لم يرد/.test(document.querySelector(`#page [data-ops-followup="${id}"]`).textContent),F(1));
 await sheet(page).getByRole('button',{name:'رجوع'}).click();await sheet(page).locator('.ops-events').waitFor();
 await page.waitForFunction(()=>document.querySelector('#sheet [data-call-result]')?.dataset.version==='2');
 assert.match(await said(sheet(page).locator('.ops-events')),/لم يرد/);
});

test('the order’s page shows the results by the account and the server: who may write the follow-ups, once the server has them',async t=>{
 const both=await visit(t,{hash:'orders',access:BOTH});await both.locator('#page .postponed').first().waitFor();await openOrder(both,1);
 // The order itself is only read by this account, and the call is still recorded.
 await press(both,'تأكد الموعد').waitFor();assert.equal(await press(both,'تأكد الموعد').isVisible(),true);assert.equal(await sheet(both).getByRole('button',{name:'تعديل الطلب'}).isVisible(),false);
 await press(both,'تأكد الموعد').click();await focused(both,NOTE);assert.equal((await sent(both)).length,1);
 for(const server of [{access:READER},{older:true}]){
  const page=await visit(t,{hash:'orders',...server});await page.locator('#page .postponed').first().waitFor();await openOrder(page,1);await sheet(page).locator('.ops-timeline,.order-lines,.detail-block').first().waitFor();
  await openOrder(page,4);await openOrder(page,1);
  assert.equal(await form(page).count(),0);
  assert.ok((await page.evaluate(()=>calls.filter(c=>c[0]==='admin_followups'&&c[1].p_filter==='postponed').length))<=1,'asked once at most');
 }
});

// ---- An answer that comes while something else is open ----
const heading=page=>said(sheet(page).locator('#sheet-title'));
const hold=page=>page.evaluate(()=>{calling.release=null;calling.hold=true;});
const release=async page=>{await page.waitForFunction(()=>calling.release);await page.evaluate(()=>calling.release());};

test('an answer that comes late writes nothing into the record opened meanwhile: another follow-up, or an order',async t=>{
 const page=await visit(t);await row(page,1).waitFor();await show(page,1);
 await hold(page);await press(page,'لم يرد').click();await page.waitForFunction(()=>calling.release);
 await show(page,4);await form(page).getByLabel('ملاحظة للكابتن').fill('تخصّ الطلب الرابع');
 await release(page);await page.getByText('سُجّل «لم يرد» للطلب #101. الاتصال التالي: اليوم الساعة 1.').waitFor();
 await page.waitForFunction(id=>/لم يرد/.test(document.querySelector(`#page [data-ops-followup="${id}"]`).textContent),F(1));
 assert.equal(await heading(page),'متابعة الطلب #104');assert.match(await said(sheet(page).locator('.call-number')),/زبون 4/);
 assert.equal(await form(page).getAttribute('data-call-result'),F(4));assert.equal(await form(page).getByLabel('ملاحظة للكابتن').inputValue(),'تخصّ الطلب الرابع');
 // And the results of the one that is open are its own.
 await press(page,'تأكد الموعد').click();await page.getByText('تأكد موعد الطلب #104',{exact:false}).waitFor();
 assert.deepEqual((await sent(page)).map(x=>[x.p_id,x.p_note]),[[F(1),null],[F(4),'تخصّ الطلب الرابع']]);
 // An order opened from its own section, while the follow-up is still being saved.
 await show(page,5);await hold(page);await press(page,'لم يرد').click();await page.waitForFunction(()=>calling.release);
 await page.evaluate(()=>{location.hash='orders';});await openOrder(page,3);await form(page).waitFor();
 await release(page);await page.getByText('سُجّل «لم يرد» للطلب #105',{exact:false}).waitFor();
 assert.equal(await heading(page),'الطلب #103');assert.match(await said(sheet(page).locator(NOTE)),/اليوم، من 11 إلى 3/);
 assert.equal(await form(page).getAttribute('data-call-result'),F(3));
});

test('on the orders’ list too an answer that comes late leaves the order opened meanwhile, and its results work',async t=>{
 const page=await visit(t,{hash:'orders'});await page.locator('#page .postponed').first().waitFor();await openOrder(page,1);await form(page).waitFor();
 await hold(page);await press(page,'لم يرد').click();await page.waitForFunction(()=>calling.release);
 await openOrder(page,4);await page.waitForFunction(id=>document.querySelector('#sheet [data-call-result]')?.dataset.callResult===id,F(4));
 await sheet(page).locator('.order-manage').waitFor();
 const reads=await page.evaluate(()=>calls.filter(c=>c[0]==='admin_order_directory').length);
 await release(page);await page.getByText('سُجّل «لم يرد» للطلب #101',{exact:false}).waitFor();
 await page.waitForFunction(n=>calls.filter(c=>c[0]==='admin_order_directory').length>n,reads);
 assert.equal(await heading(page),'الطلب #104');assert.match(await said(sheet(page).locator(NOTE)),/من 6 إلى 9/);
 await press(page,'تأكد الموعد').click();await page.getByText('تأكد موعد الطلب #104',{exact:false}).waitFor();await focused(page,NOTE);
 assert.deepEqual((await sent(page)).map(x=>[x.p_id,x.p_result]),[[F(1),'no_answer'],[F(4),'confirmed']]);
});

test('a result that failed after another record was opened says which order it was, and nothing in the open one',async t=>{
 const page=await visit(t);await row(page,1).waitFor();await show(page,1);
 await page.evaluate(()=>{calling.fail=[{code:'PT403',message:'غير مسموح'}];});
 await hold(page);await press(page,'لم يرد').click();await page.waitForFunction(()=>calling.release);await show(page,4);await release(page);
 await page.getByText('نتيجة الطلب #101: غير مسموح').waitFor();
 assert.equal(await heading(page),'متابعة الطلب #104');assert.equal(await form(page).locator('.form-error').textContent(),'');
});

test('the results of an open follow-up work on after the list beside it changed',async t=>{
 for(const [name,after] of [['تأكد الموعد','confirmed'],['لم يرد','no_answer'],['موعد جديد','rescheduled']]){
  const page=await visit(t);await row(page,5).waitFor();await show(page,5);
  await page.getByRole('tab',{name:/^المتأخرة/}).click();await page.waitForFunction(()=>document.querySelectorAll('#page [data-ops-followup]').length===2);
  await press(page,name).click();if(after==='rescheduled')await press(page,'حفظ الموعد الجديد').click();
  await page.waitForFunction(()=>calling.sent.length===1);
  const [one]=await sent(page);assert.deepEqual([one.p_id,one.p_result,one.p_expected_version],[F(5),after,1]);
  await page.waitForFunction(()=>document.querySelector('#sheet [data-call-result]')?.dataset.version==='2');assert.equal(await heading(page),'متابعة الطلب #105');
  // It is no row of this list, so there is no next one: the keyboard stays with the record.
  await focused(page,'#sheet-title');
 }
});

test('a press whose answer was lost is behind the record once that shows a newer one: the next press is written',async t=>{
 const page=await visit(t);await row(page,1).waitFor();await show(page,1);
 await page.evaluate(()=>{calling.fail=['lost'];});await press(page,'لم يرد').click();
 const lost=form(page).getByText('لم يصل جواب الخادم.',{exact:false});await lost.waitFor();
 // The follow-ups are read again by themselves, and the open record follows its row.
 await page.locator('.live-state[data-state=live]').first().waitFor();
 await page.evaluate(id=>signal('followups','followup',id),F(1));await page.waitForFunction(()=>document.querySelector('#sheet [data-call-result]')?.dataset.version==='2');
 await lost.waitFor({state:'hidden'});
 await press(page,'لم يرد').click();await page.waitForFunction(()=>document.querySelector('#sheet [data-call-result]')?.dataset.version==='3');
 const [a,b]=await sent(page);assert.notEqual(a.p_request,b.p_request);assert.deepEqual([a.p_expected_version,b.p_expected_version],[1,2]);
});

test('a result pressed while another save is on its way says that it waits',async t=>{
 const page=await visit(t,{hash:'orders'});await page.waitForFunction(()=>window.calling);
 await page.evaluate(()=>{window.replies={admin_order_export:()=>new Promise(ok=>{window.exported=()=>ok({total:0,rows:[]});})};});
 await page.locator('#page .postponed').first().waitFor();await openOrder(page,1);await form(page).waitFor();
 await page.evaluate(()=>document.querySelector('[data-action="orders-export"]').click());await page.waitForFunction(()=>window.exported);
 await press(page,'لم يرد').click();await page.getByText('تجري عملية أخرى الآن. يمكن إعادة المحاولة بعد اكتمالها.').waitFor();
 assert.equal((await sent(page)).length,0);
});

test('what was typed about a customer, and her number, are not left for the next account',async t=>{
 const page=await visit(t,{hash:'orders'});await page.locator('#page .postponed').first().waitFor();
 await openOrder(page,1);await form(page).getByLabel('ملاحظة للكابتن').fill('خاصة بالحساب الأول');
 await page.locator('#page [data-contact]').first().click();const menu=page.locator('#contact-menu');await menu.waitFor();
 // The session ends by itself while the number is open.
 await page.evaluate(()=>{window.replies={subscription_access:()=>({schema:1,allowed:false})};window.dispatchEvent(new Event('focus'));});
 await page.locator('#login-form').waitFor();
 await page.waitForFunction(()=>!document.querySelector('#contact-menu').open);await page.waitForFunction(()=>document.querySelector('#contact-menu').textContent==='');
 await page.evaluate(()=>{window.replies={};});
 await page.locator('#login-form [name=email]').fill('second@example.test');await page.locator('#login-form [name=password]').fill('preview-fixture');await page.locator('#login-form button[type=submit]').click();
 await page.locator('#page .postponed').first().waitFor();await openOrder(page,1);await form(page).waitFor();
 assert.equal(await form(page).getByLabel('ملاحظة للكابتن').inputValue(),'');
 // With no record open there is nothing else that would take the menu away with it.
 await sheet(page).getByRole('button',{name:'إغلاق'}).click();await page.waitForFunction(()=>!document.querySelector('#sheet').open);
 await page.locator('#page [data-contact]').first().click();await menu.waitFor();
 await page.evaluate(()=>{window.replies={subscription_access:()=>({schema:1,allowed:false})};window.dispatchEvent(new Event('focus'));});
 await page.locator('#login-form').waitFor();await page.waitForFunction(()=>{const m=document.querySelector('#contact-menu');return !m.open&&m.textContent==='';});
});
});
