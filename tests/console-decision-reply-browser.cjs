// A captain's question and the reply that also changes his order, with one button (console-decision-reply.js): the list that begins
// with the oldest, the four changes and the replies without one, every refusal, a lost answer, the next question, the other doors to
// the same window, and a server without the function. Synthetic data in the shapes of 20261231090000_decision_resolve.sql.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {open,live,reads,weakText,DESK,PHONE,uuid}=require('./console-live-harness.cjs');

const D=n=>uuid(5000+n);
/** arg: old, the server without the function; rows, how many questions more; access, a limited account; long, texts of the worst length. */
function server({old=false,more=0,access=null,long=false,none=false}={}){
 window.access=access;
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),ago=minutes=>new Date(Date.now()-minutes*6e4).toISOString();
 const no=status=>Object.assign(Error(status[1]),{code:status[0],details:status[2]});
 const orders=!access||access.perms.some(p=>p.startsWith('console:orders:')),write=!access||access.perms.includes('console:orders:write');
 const S=window.S={rows:[],did:[],requests:{},rules:{}};
 const add=(n,reason,order_no,captain,customer,total,note,minutes,order={})=>S.rows.push({id:id(5000+n),order_id:id(6000+n),order_no,reason,captain,customer,total,note,status:'open',answer:null,answered_by:null,answered_at:null,seen:false,created_at:ago(minutes),order_status:'in_delivery',
  o:{address:'دمشق، المزة، شارع المدرسة',map_url:null,door:null,can_change:true,why:null,appointment:null,...order,price:{total,profit:45000,lowest:total-45000,only_down:true,can_change:true,why:null,asked:null,...order.price}}});
 if(!none){
  add(1,'address',4127,'مازن الحموي','رنا عيسى',246000,'العنوان ناقص، والزبونة تقول إن البناء خلف المدرسة لا أمامها. ما العنوان الصحيح؟',184,{map_url:'https://maps.app.goo.gl/x'});
  add(2,'refused',4131,long?'عبد الرحمن محمد خير الدين الحموي الدمشقي':'سامي الخطيب',long?'مؤسسة الياسمين الدمشقي للعناية الطبيعية والمستحضرات العشبية':'هبة قاسم',318000,'الزبونة لا تريد الاستلام اليوم وتقول إنها ستكون في البيت بعد غد.'+(long?' '+'كلام طويل من الكابتن عن الطلب والعنوان والموعد. '.repeat(7):''),130);
  add(3,'price',4139,'سامر الأحمد','هبة قاسم',250000,'الزبونة تقول إن السعر المتفق عليه 170,000. هل أسلّم بهذا المبلغ؟',41,{price:{asked:170000}});
  add(4,'refused',4142,'ليث مراد','لينا مراد',97000,'الزبونة غيّرت رأيها ولا تريد الطلب.',18);
  add(5,'products',4150,'ليث مراد','سعاد علي',88000,'المنتج في الطرد غير المطلوب. هل أسلّمه؟',5);
 }
 for(let n=0;n<more;n++)add(100+n,'other',5000+n,'كابتن '+n,'زبون '+n,1000,'سؤال '+n,4-n/100);
 const row=({o,resolution,...r})=>({...r}),at=x=>Date.parse(x.created_at),find=x=>S.rows.find(r=>r.id===x);
 const counts=()=>S.rows.reduce((all,r)=>({...all,[r.status]:(all[r.status]||0)+1}),{});
 const detail=r=>({...row(r),can_draft:r.status==='open',...!old&&{order:!orders?null:{...r.o,...r.status!=='open'?{can_change:false,why:'سبق الرد على هذا الطلب'}:r.o.can_change&&!write?{can_change:false,why:'لا صلاحية لتعديل الطلبات. يمكن الرد فقط',price:{...r.o.price,can_change:false,why:'لا صلاحية لتعديل الطلبات. يمكن الرد فقط'}}:{}},resolution:r.resolution||null}});
 const amount=n=>n.toLocaleString('en-US')+' ل.س',LINES={reply:()=>[null,null],keep_price:r=>[`يبقى المبلغ ${amount(r.total)}.`,{total:r.total}],
  address:(r,a)=>[`العنوان الجديد: ${a.address}${r.o.map_url?a.map==='drop'?'\nحُذف رابط الموقع القديم.':'\nرابط الموقع القديم باقٍ.':''}`,{address_before:r.o.address,address:a.address,map:r.o.map_url?a.map:null,map_url:null,door:r.o.door}],
  price:(r,a)=>[`المبلغ الجديد ${amount(a.total)}.`,{total_before:r.total,total:a.total}],
  postpone:(r,a)=>[window.postponed||'أُجّل التوصيل.',{deliver_from:a.deliver_from,deliver_to:a.deliver_to,remind_at:a.deliver_from,confirmed:a.confirmed===true}],
  cancel:(r,a)=>['أُلغي الطلب. السبب: '+a.reason,{reason:a.reason}]};
 window.answered=(x,by='لمى',answer='المبلغ الجديد 205,000 ل.س.\nلا يمكن أقل من ذلك.')=>Object.assign(find(x),{status:'closed',answered_by:by,answered_at:ago(1),answer});
 window.replies={
  admin_decisions(a){
   if(window.listFails)throw Error('Failed to fetch');
   if('p_sort' in a){
    if(old)throw no(['PGRST202','Could not find the function public.admin_decisions(p_after, p_limit, p_sort, p_status) in the schema cache']);
    const all=S.rows.filter(r=>a.p_status==='all'||r.status===a.p_status||r.id===a.p_after).sort((x,y)=>at(x)-at(y)||x.id.localeCompare(y.id)),from=a.p_after?all.findIndex(r=>r.id===a.p_after)+1:0,list=all.slice(from).filter(r=>a.p_status==='all'||r.status===a.p_status);
    return {counts:counts(),more:list.length>a.p_limit,rows:list.slice(0,a.p_limit).map(row)};
   }
   const list=S.rows.filter(r=>r.status===a.p_status).sort((x,y)=>at(y)-at(x));
   return {counts:{open:0,answered:0,closed:0,...counts()},rows:list.slice(a.p_offset,a.p_offset+50).map(row)};
  },
  admin_decision_detail(a){if(window.detailFails)throw Error('Failed to fetch');const r=find(a.p_id);return r?detail(r):null;},
  async admin_decision_resolve(a){
   if(old)throw no(['PGRST202','Could not find the function']);
   if(window.hold)await new Promise(go=>{window.release=go;});
   const r=find(a.p_id),known=S.requests[a.p_request];if(known)return known;
   if(window.refuse){const said=window.refuse;window.refuse=null;throw no(said);}
   if(r.status!=='open')throw no(['PT409',`سبق الرد من ${r.answered_by}: ${r.answer.replace('\n',' · ')}`,JSON.stringify({status:r.status,answered_by:r.answered_by,answered_at:r.answered_at,answer:r.answer,action:null})]);
   if(a.p_data.total<r.o.price.lowest)throw no(['PT409','الخصم يتجاوز ربح المسوّقة في هذا الطلب؛ لا يمكن اعتماده']);
   const [line,change]=LINES[a.p_action](r,a.p_data);S.did.push(a.p_action);
   Object.assign(r,{status:'closed',answered_by:'لمى',answered_at:new Date().toISOString(),answer:[line,a.p_note].filter(Boolean).join('\n'),...a.p_action==='price'&&{total:a.p_data.total},...a.p_action==='cancel'&&{order_status:'cancelled'},resolution:{action:a.p_action,line,reply_note:a.p_note,change}});
   const answer=S.requests[a.p_request]={...row(r),action:a.p_action,line,reply_note:a.p_note,change};
   if(window.lost){window.lost=false;throw Error('Failed to fetch');}
   return answer;
  },
  // Nothing else waits: the pass holds these questions alone.
  admin_captain_payment_requests:()=>({rows:[],counts:{pending:0,approved:0,rejected:0,cancelled:0,all:0},pending_total:0,pending_by_captain:{},captains:[],can_decide:true}),
  earnings_admin_pickups:()=>({rows:[],counts:{},total:0}),
  admin_answer_decision(a){const r=find(a.p_id);window.between?.();window.between=null;
   if(r.status!=='open'&&r.answered_at!==a.p_seen)throw no(['PT409','سبق الرد على هذا الطلب من '+r.answered_by]);
   Object.assign(r,{status:a.p_close?'closed':'answered',answer:a.p_answer,answered_by:'لمى',answered_at:new Date().toISOString(),resolution:null});return row(r);},
 };
}
const start=(t,arg={},{hash='decisions',...options}={})=>open(t,hash,{setup:server,arg,...options});
const sheet=page=>page.locator('#sheet'),form=page=>page.locator('#decision-reply'),rows=page=>page.locator('#page [data-ops-decision]'),go=page=>form(page).locator('[type=submit]');
const sent=page=>page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_decision_resolve').map(c=>c[1]));
const said=async at=>(await at.innerText()).replace(/[\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim();
const pick=(page,name)=>form(page).locator(`.dr-choice label:has([value="${name}"])`).click();
const line=page=>form(page).locator('.dr-line'),done=page=>sheet(page).locator('.creq-done');
/** Opens a question from its row and waits for its reply. */
async function ask(page,n){await page.locator(`#page [data-action=ops-decision][data-value="${D(n)}"]`).click();await page.locator(`#decision-reply[data-id="${D(n)}"]`).waitFor();}
const wide=page=>page.evaluate(()=>{const s=document.querySelector('#sheet'),b=s.getBoundingClientRect();
 // What the window cuts at its edge scrolls nowhere, so each part of it is measured too.
 const cut=[...s.querySelectorAll('.dr *')].filter(e=>e.checkVisibility()&&!e.matches('input[type=radio],.sr-only')&&!e.closest('[data-action=order] span')).map(e=>e.getBoundingClientRect()).filter(r=>r.width>1);
 return Math.max(...cut.map(r=>Math.max(b.left-r.left,r.right-b.right)),document.scrollingElement.scrollWidth-document.scrollingElement.clientWidth,s.scrollWidth-s.clientWidth);});
const settled=page=>page.waitForFunction(()=>document.getAnimations().every(a=>a.playState!=='running'||a.effect.getTiming().iterations===Infinity));
/** A day in Damascus, and the appointment on it in the words of the server. */
const dayOf=n=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Damascus'}).format(new Date(Date.now()+n*864e5));
const inWords=day=>{const d=new Date(day+'T00:00Z');return `${['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'][d.getUTCDay()]} ${d.getUTCDate()} ${['كانون الثاني','شباط','آذار','نيسان','أيار','حزيران','تموز','آب','أيلول','تشرين الأول','تشرين الثاني','كانون الأول'][d.getUTCMonth()]}`;};

const journeys={
 async 'the list begins with the oldest and says how long each waits; the question opens beside it, and the next page follows the last row'(t){
  const page=await start(t,{more:60});await rows(page).first().waitFor();
  assert.deepEqual((await page.evaluate(()=>window.calls.find(c=>c[0]==='admin_decisions'&&'p_sort' in c[1])))[1],{p_status:'open',p_sort:'oldest',p_after:null,p_limit:50});
  assert.match(await said(rows(page).first()),/^طلب #4127 · العنوان ينتظر منذ 3 ساعات الكابتن مازن الحموي · الزبون رنا عيسى العنوان ناقص.* الرد$/);
  assert.match(await said(page.locator('#page')),/الأقدم أولًا\./);
  await ask(page,1);
  assert.equal(await sheet(page).evaluate(e=>e.classList.contains('docked')),true,'beside the list');assert.match(page.url(),new RegExp('#decisions/'+D(1)));
  assert.equal(await page.locator(`#page [data-ops-decision="${D(1)}"][data-current]`).count(),1);
  assert.equal(await said(page.locator('#sheet-title')),'طلب قرار · العنوان');assert.match(await said(sheet(page).locator('.sheet-head p')),/^الطلب #4127 · الكابتن مازن الحموي$/);
  // The arrows walk the list, and the record follows.
  await page.locator('#sheet-title').focus();await page.keyboard.press('j');await page.locator(`#decision-reply[data-id="${D(2)}"]`).waitFor();
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  const last=await rows(page).last().getAttribute('data-ops-decision');await page.locator('#page [data-action=ops-page][data-value=next]').click();
  await page.waitForFunction(id=>window.calls.some(c=>c[0]==='admin_decisions'&&c[1].p_after===id),last);await page.waitForFunction(()=>document.querySelectorAll('#page [data-ops-decision]').length===15);
  assert.equal(await page.locator('#page [data-action=ops-page][data-value=next]').isDisabled(),true);
  await page.locator('#page [data-action=ops-page][data-value=prev]').click();await page.locator(`#page [data-ops-decision="${D(1)}"]`).waitFor();
  assert.equal(await reads(page,'admin_decision_resolve'),0);
 },
 async 'an address is corrected with one press: what he reads before it, what was done after it, and the next question'(t){
  const page=await start(t);await rows(page).first().waitFor();await ask(page,1);
  assert.equal(await said(go(page)),'تصحيح العنوان وإرسال الرد');
  assert.equal(await form(page).locator('[name=map]:checked').inputValue(),'keep','the link is never dropped by itself');
  await go(page).click();await form(page).getByText('هذا هو العنوان المسجّل. يلزم تصحيحه، أو اختيار «رد فقط».').waitFor();assert.deepEqual(await sent(page),[],'an address that was not corrected is not sent');
  await form(page).locator('[name=address]').fill('دمشق، المزة، شارع المدرسة، البناء الثاني');await pick(page,'drop');
  const expected='العنوان الجديد: دمشق، المزة، شارع المدرسة، البناء الثاني\nحُذف رابط الموقع القديم.';assert.equal(await line(page).textContent(),expected);
  await form(page).locator('[name=note]').fill('المدخل من الشارع الخلفي.');
  await page.evaluate(()=>{window.hold=true;});await go(page).click();await page.waitForFunction(()=>!!window.release);
  assert.equal(await go(page).isDisabled(),true,'off until the answer');await go(page).click({force:true}).catch(()=>{});await page.evaluate(()=>{window.hold=false;window.release();});
  await done(page).getByText('صُحّح العنوان وأُرسل الرد إلى الكابتن').waitFor();
  const [press,...others]=await sent(page);assert.equal(others.length,0);const {p_request,...args}=press;assert.match(p_request,/^[0-9a-f-]{36}$/);
  assert.deepEqual(args,{p_id:D(1),p_action:'address',p_data:{address:'دمشق، المزة، شارع المدرسة، البناء الثاني',map:'drop'},p_note:'المدخل من الشارع الخلفي.'});
  assert.equal(await page.evaluate(()=>window.S.rows[0].resolution.line),expected,'the line before the press is the line of the server');
  assert.match(await said(sheet(page).locator('.dr-done-facts')),/^الزبون رنا عيسى رابط الموقع القديم حُذف العنوان الجديد دمشق، المزة، شارع المدرسة، البناء الثاني ملاحظة للكابتن المدخل من الشارع الخلفي\.$/);
  // The list lost it, its number followed, and the orders were read again.
  await page.locator(`#page [data-ops-decision="${D(1)}"]`).waitFor({state:'detached'});assert.match(await said(page.locator('#page [data-action=ops-tab][data-value=open]')),/4$/);
  const next=sheet(page).locator('[data-action=ops-next]');await next.getByText('التالي · بقي 4').waitFor();assert.match(await said(sheet(page).locator('.dr-next')),/^التالي رفض الزبون · الطلب #4131 سامي الخطيب · ينتظر منذ ساعتين$/);
  // Answered by somebody else meanwhile: the one after it.
  await page.evaluate(id=>window.answered(id),D(2));await next.click();await page.locator(`#decision-reply[data-id="${D(3)}"]`).waitFor();assert.equal(await page.evaluate(()=>document.activeElement.id),'sheet-title');
 },
 async 'an amount below the possible one is stopped before the press, with the lowest one in reach'(t){
  const page=await start(t);await rows(page).first().waitFor();await ask(page,3);
  // He asked for 170,000 in his order: the form begins with it.
  await form(page).getByText('أقل من الممكن. الخصم 80,000 ل.س وربح المسوّقة 45,000 ل.س.').waitFor();
  assert.equal(await go(page).isDisabled(),true);assert.equal(await form(page).locator('[name=total]').getAttribute('aria-invalid'),'true');assert.equal(await said(line(page)),'يظهر المبلغ الجديد هنا بعد تصحيحه.');
  await form(page).getByRole('button',{name:'استخدام 205,000'}).click();
  assert.equal(await said(form(page).locator('.dr-cost')),'يُخصم من ربح المسوّقة 45,000 ل.س، كامل ربحها أقل مبلغ ممكن 205,000 ل.س');assert.equal(await line(page).textContent(),'المبلغ الجديد 205,000 ل.س.');
  // While it is being typed nothing is wrong yet; when the typing rests it is said.
  await form(page).locator('[name=total]').fill('2');assert.equal(await form(page).locator('.dr-cap').count(),0);await form(page).locator('.dr-cap').waitFor();assert.equal(await go(page).isDisabled(),true);
  await form(page).locator('[name=total]').fill('٢٣٠٬٠٠٠');await form(page).locator('.dr-cost',{hasText:'20,000 ل.س'}).waitFor();assert.equal(await line(page).textContent(),'المبلغ الجديد 230,000 ل.س.');
  await go(page).click();await done(page).getByText('عُدّل المبلغ وأُرسل الرد إلى الكابتن').waitFor();assert.deepEqual((await sent(page)).map(x=>[x.p_action,x.p_data,x.p_note]),[['price',{total:230000},null]]);
  assert.match(await said(sheet(page).locator('.dr-done-facts')),/المبلغ قبل التعديل 250,000 ل.س المبلغ الجديد 230,000 ل.س/);
  assert.match(await said(sheet(page).locator('.sheet-head')),/#4139/);
 },
 async 'the amount stays with a line of its own'(t){
  const page=await start(t);await rows(page).first().waitFor();await ask(page,3);await pick(page,'keep_price');
  assert.equal(await said(go(page)),'إبقاء المبلغ وإرسال الرد');assert.equal(await line(page).textContent(),'يبقى المبلغ 250,000 ل.س.');assert.equal(await form(page).locator('[name=total]').isVisible(),false);assert.equal(await go(page).isDisabled(),false);
  await go(page).click();await done(page).getByText('بقي المبلغ كما هو وأُرسل الرد إلى الكابتن').waitFor();assert.deepEqual((await sent(page)).map(x=>[x.p_action,x.p_data]),[['keep_price',{}]]);
 },
 async 'an order is postponed: the day, the hours, and whether the customer agreed'(t){
  const page=await start(t);await rows(page).first().waitFor();await ask(page,2);
  assert.equal(await said(go(page)),'تأجيل الطلب وإرسال الرد');assert.equal(await line(page).textContent(),`أُجّل التوصيل إلى ${inWords(dayOf(1))} من 10:00 إلى 18:00.`);
  await form(page).getByRole('button',{name:'بعد غد'}).click();assert.equal(await form(page).getByRole('button',{name:'بعد غد'}).getAttribute('aria-pressed'),'true');
  assert.match(await said(form(page).locator('[data-dr-agreed]')),/موعدًا مقترحًا/);await pick(page,'yes');await form(page).getByText('يظهر الموعد أيضًا في متابعة الزبون لطلبه.').waitFor();
  assert.equal(await line(page).textContent(),`أُجّل التوصيل إلى ${inWords(dayOf(2))} من 10:00 إلى 18:00.\nوافق الزبون على الموعد.`);
  await form(page).getByRole('button',{name:'تغيير الساعات'}).click();await form(page).locator('[name=from]').fill('19:00');await go(page).click();await form(page).getByText('نهاية الفترة قبل بدايتها.').waitFor();
  await form(page).locator('[name=from]').fill('12:00');await form(page).getByRole('button',{name:'يوم آخر'}).click();await form(page).locator('[name=day]').fill(dayOf(5));
  assert.equal(await line(page).textContent(),`أُجّل التوصيل إلى ${inWords(dayOf(5))} من 12:00 إلى 18:00.\nوافق الزبون على الموعد.`);
  await go(page).click();await done(page).getByText('أُجّل الطلب وأُرسل الرد إلى الكابتن').waitFor();
  const [{p_data}]=await sent(page);assert.deepEqual(p_data,{deliver_from:new Date(dayOf(5)+'T12:00:00+03:00').toISOString(),deliver_to:new Date(dayOf(5)+'T18:00:00+03:00').toISOString(),reason:'customer_request',confirmed:true});
  assert.match(await said(sheet(page).locator('.dr-done-facts')),new RegExp(`موعد التوصيل ${inWords(dayOf(5))} من 12:00 إلى 18:00 موافقة الزبون وافق على الموعد`));
 },
 async 'a cancellation is asked about once more, and «رجوع» changes nothing'(t){
  const page=await start(t);await rows(page).first().waitFor();await ask(page,4);await pick(page,'cancel');
  assert.equal(await form(page).locator('[name=reason]').inputValue(),'الزبونة غيّرت رأيها ولا تريد الطلب.');assert.equal(await line(page).textContent(),'أُلغي الطلب. السبب: الزبونة غيّرت رأيها ولا تريد الطلب.');
  assert.equal(await go(page).evaluate(e=>e.classList.contains('danger')),true);await go(page).click();
  const box=page.locator('#confirm[open]');await box.waitFor();assert.match(await said(box),/^إلغاء الطلب #4142؟ السبب: الزبونة غيّرت رأيها ولا تريد الطلب\. يُلغى الطلب ويُحرَّر مخزونه المحجوز\. طلب المسوّقة الملغى لا يُسترجع من هنا\./);
  await box.getByRole('button',{name:'رجوع'}).click();await box.waitFor({state:'detached'}).catch(()=>{});assert.deepEqual(await sent(page),[]);
  await go(page).click();await box.getByRole('button',{name:'إلغاء الطلب وإرسال الرد'}).click();await done(page).getByText('أُلغي الطلب وأُرسل الرد إلى الكابتن').waitFor();
  assert.deepEqual((await sent(page)).map(x=>[x.p_action,x.p_data]),[['cancel',{reason:'الزبونة غيّرت رأيها ولا تريد الطلب.'}]]);
 },
 async 'a reply alone needs its words, and a question about the products has nothing else'(t){
  const page=await start(t);await rows(page).first().waitFor();await ask(page,5);
  assert.equal(await form(page).locator('.dr-choice').count(),0);assert.equal(await line(page).isVisible(),false);assert.equal(await said(go(page)),'إرسال الرد');
  await go(page).click();await form(page).getByText('المطلوب نص الرد.').waitFor();assert.deepEqual(await sent(page),[]);assert.equal(await page.evaluate(()=>document.activeElement.name),'note');
  await form(page).locator('[name=note]').fill('أسلّم البديل بالسعر نفسه.');await go(page).click();await done(page).getByText('أُرسل الرد إلى الكابتن').waitFor();
  assert.deepEqual((await sent(page)).map(x=>[x.p_action,x.p_data,x.p_note]),[['reply',{},'أسلّم البديل بالسعر نفسه.']]);
 },
 async 'a refusal keeps what was typed and offers the reply alone, as a new request'(t){
  const page=await start(t);await rows(page).first().waitFor();await ask(page,1);
  await form(page).locator('[name=address]').fill('العنوان المصحح');await pick(page,'keep');await form(page).locator('[name=note]').fill('المدخل الخلفي');
  await page.evaluate(()=>{window.refuse=['PT409','سُلّم الطلب، فلا يتغيّر. يمكن الرد فقط',null];});await go(page).click();
  const card=sheet(page).locator('.dr-refused');await card.waitFor();assert.match(await said(card),/^لم يتغيّر الطلب ولم يُرسل الرد سُلّم الطلب، فلا يتغيّر\. يمكن الرد فقط\. ما كُتب محفوظ هنا\. رد فقط$/);
  assert.equal(await form(page).locator('[name=address]').inputValue(),'العنوان المصحح');assert.equal(await go(page).isDisabled(),true,'the same press would be refused again');
  await form(page).locator('[name=address]').fill('عنوان آخر');assert.equal(await go(page).isDisabled(),false,'another one may be sent');
  await card.getByRole('button',{name:'رد فقط'}).click();assert.equal(await form(page).locator('[name=note]').inputValue(),'المدخل الخلفي');assert.equal(await said(go(page)),'إرسال الرد');
  await go(page).click();await done(page).waitFor();const presses=await sent(page);assert.deepEqual(presses.map(x=>x.p_action),['address','reply']);assert.notEqual(presses[0].p_request,presses[1].p_request);
 },
 async 'a price that is refused offers a reply that was not among its choices'(t){
  const page=await start(t);await rows(page).first().waitFor();await ask(page,3);await form(page).getByRole('button',{name:'استخدام 205,000'}).click();
  assert.equal(await form(page).locator('.dr-choice label:visible').count(),2);await page.evaluate(()=>{window.refuse=['PT409','سعر هذا الطلب أكّده الزبون؛ لا يُعدَّل بطلب تغيير سعر.',null];});
  await go(page).click();await sheet(page).locator('.dr-refused').getByRole('button',{name:'رد فقط'}).click();assert.equal(await form(page).locator('[name=act][value=reply]').isChecked(),true);assert.equal(await form(page).locator('.dr-choice label:visible').count(),3);
 },
 async 'a lost answer is asked for again with the same request, and the order changes once'(t){
  const page=await start(t);await rows(page).first().waitFor();await ask(page,3);await form(page).getByRole('button',{name:'استخدام 205,000'}).click();
  await page.evaluate(()=>{window.lost=true;});await go(page).click();await form(page).getByText('لم يصل جواب الخادم. الضغط على الزر نفسه من جديد لا ينفّذ مرتين.').waitFor();
  assert.equal(await go(page).isDisabled(),false);await go(page).click();await done(page).getByText('عُدّل المبلغ وأُرسل الرد إلى الكابتن').waitFor();
  const [one,two]=await sent(page);assert.deepEqual(one,two);assert.deepEqual(await page.evaluate(()=>window.S.did),['price']);
  // Held for a moment by somebody else: the same press too.
  await ask(page,1);await form(page).locator('[name=address]').fill('العنوان المصحح');await pick(page,'keep');await page.evaluate(()=>{window.refuse=['PT409','الطلب قيد التعديل الآن؛ إعادة المحاولة بعد لحظات',null];});
  await go(page).click();const card=sheet(page).locator('.dr-refused');await card.waitFor();assert.equal(await card.getByRole('button').count(),0);assert.equal(await go(page).isDisabled(),false);await go(page).click();await done(page).waitFor();
  const [,,three,four]=await sent(page);assert.deepEqual(three,four);
 },
 async 'an answer of somebody else is news, not a failure: it is shown, what was typed can be copied, and the next one is near'(t){
  const page=await start(t);await rows(page).first().waitFor();await ask(page,3);await form(page).getByRole('button',{name:'استخدام 205,000'}).click();await form(page).locator('[name=note]').fill('آخر سعر');
  await page.evaluate(id=>window.answered(id),D(3));await go(page).click();await done(page).getByText('سبق الرد من لمى').waitFor();
  assert.match(await said(sheet(page).locator('.dr-reached')),/^الرد الذي وصل إلى الكابتن المبلغ الجديد 205,000 ل.س\. لا يمكن أقل من ذلك\. لمى/);
  assert.equal(await sheet(page).locator('.ops-kept textarea').inputValue(),'آخر سعر');assert.equal(await sheet(page).getByRole('button',{name:'رد فقط'}).count(),0);
  await sheet(page).locator('[data-action=ops-next]').getByText('التالي · بقي 4').waitFor();assert.deepEqual(await page.evaluate(()=>window.S.did),[]);
 },
 async 'an order that cannot be changed says why, and is answered only'(t){
  const page=await start(t);await page.evaluate(id=>Object.assign(window.S.rows.find(r=>r.id===id).o,{can_change:false,why:'الطلب الآن مع الكابتن نور، فلا يتغيّر من هنا. يمكن الرد فقط'}),D(1));
  await rows(page).first().waitFor();await ask(page,1);await form(page).getByText('الطلب الآن مع الكابتن نور، فلا يتغيّر من هنا. يمكن الرد فقط').waitFor();
  assert.equal(await form(page).locator('[name=address]').count(),0);assert.equal(await said(go(page)),'إرسال الرد');
 },
 async 'a second reply is written over the first, and one that came meanwhile is read before it'(t){
  const page=await start(t);await page.evaluate(id=>window.answered(id),D(3));await rows(page).first().waitFor();await page.locator('#page [data-action=ops-tab][data-value=closed]').click();
  await page.locator(`#page [data-action=ops-decision][data-value="${D(3)}"]`).click();const f=page.locator('#decision-again');await f.waitFor();assert.equal(await f.locator('textarea').isVisible(),false);
  await f.getByRole('button',{name:'رد جديد'}).click();await f.locator('[name=answer]').fill('السعر 210,000');await page.evaluate(id=>window.answered(id,'نور','رد نور'),D(3));
  await f.getByRole('button',{name:'إرسال الرد الجديد'}).click();await f.getByText('وصل إلى الكابتن رد آخر قبل هذا').waitFor();assert.equal(await f.locator('[name=answer]').inputValue(),'السعر 210,000');assert.match(await said(f.locator('.dr-reached')),/رد نور/);assert.equal(await reads(page,'admin_answer_decision'),0);
  await f.getByRole('button',{name:'إرسال الرد الجديد'}).click();await done(page).getByText('أُرسل الرد الجديد إلى الكابتن').waitFor();
  const sent=await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_answer_decision').map(c=>c[1]));assert.equal(sent.length,1);assert.ok(sent[0].p_seen,'it names the reply it stands after');
  assert.deepEqual(sent[0],{p_id:D(3),p_answer:'السعر 210,000',p_close:true,p_seen:sent[0].p_seen});assert.match(await said(sheet(page).locator('.dr-reached')),/السعر 210,000/);
 },
 async 'a reply that comes between the reading and the sending is shown, and nothing is written over it'(t){
  const page=await start(t);await page.evaluate(id=>window.answered(id),D(3));await rows(page).first().waitFor();await page.locator('#page [data-action=ops-tab][data-value=closed]').click();
  await page.locator(`#page [data-action=ops-decision][data-value="${D(3)}"]`).click();const f=page.locator('#decision-again');await f.getByRole('button',{name:'رد جديد'}).click();await f.locator('[name=answer]').fill('السعر 210,000');
  await page.evaluate(id=>{window.between=()=>window.answered(id,'نور','رد نور');},D(3));await f.getByRole('button',{name:'إرسال الرد الجديد'}).click();
  await f.getByText('وصل إلى الكابتن رد آخر قبل هذا').waitFor();assert.match(await said(f.locator('.dr-reached')),/رد نور/);assert.equal(await f.locator('[name=answer]').inputValue(),'السعر 210,000');
  await f.getByRole('button',{name:'إرسال الرد الجديد'}).click();await done(page).getByText('أُرسل الرد الجديد إلى الكابتن').waitFor();assert.equal(await reads(page,'admin_answer_decision'),2);
 },
 async 'the open question follows the server: untouched it becomes what it is now, typed it stays'(t){
  const page=await start(t);await rows(page).first().waitFor();await live(page).waitFor();await ask(page,3);
  await page.evaluate(id=>{const r=window.S.rows.find(r=>r.id===id);r.o.price.asked=null;r.o.can_change=false;r.o.why='أُلغي الطلب، فلا يتغيّر. يمكن الرد فقط';signal('decisions','decision',id);},D(3));
  await form(page).getByText('أُلغي الطلب، فلا يتغيّر. يمكن الرد فقط').waitFor();
  await form(page).locator('[name=note]').fill('رد طويل كتبه الموظف');await page.evaluate(id=>{window.answered(id);signal('decisions','decision',id);},D(3));
  await sheet(page).locator('.live-notice').getByText('سبق الرد من لمى').waitFor();assert.equal(await go(page).isDisabled(),true);assert.equal(await form(page).locator('[name=note]').inputValue(),'رد طويل كتبه الموظف');
  await sheet(page).locator('[data-live-latest]').click();await page.locator('#confirm[open]').getByRole('button',{name:'مغادرة دون حفظ'}).click();await sheet(page).locator('.dr-reached').waitFor();
 },
 async 'leaving asks about what was typed, and Back from the order brings the question as it opened'(t){
  const page=await start(t);await rows(page).first().waitFor();await ask(page,2);await pick(page,'cancel');await sheet(page).locator('[data-action=order]').click();
  const box=page.locator('#confirm[open]');await box.getByText('لديك تعديلات لم تُحفظ').waitFor();await box.getByRole('button',{name:'مغادرة دون حفظ'}).click();
  await page.waitForFunction(()=>window.calls.some(c=>/order/.test(c[0])&&JSON.stringify(c[1]||'').includes('6002')));
  const steps=await page.evaluate(()=>!document.querySelector('#decision-reply'));if(steps)await page.goBack();
  await form(page).waitFor();assert.equal(await form(page).locator('[name=act][value=postpone]').isChecked(),true);assert.equal(await form(page).locator('.dr-days').isVisible(),true);assert.equal(await form(page).locator('[name=reason]').isVisible(),false);assert.equal(await said(go(page)),'تأجيل الطلب وإرسال الرد');
 },
 async 'the order behind a row that could not be read is asked for again, under the words of the captain'(t){
  const page=await start(t);await rows(page).first().waitFor();await page.evaluate(()=>{window.detailFails=true;});await page.locator(`#page [data-action=ops-decision][data-value="${D(1)}"]`).click();
  await sheet(page).locator('.read-error').waitFor();assert.match(await said(sheet(page)),/العنوان ناقص/);assert.equal(await form(page).count(),0);
  await page.evaluate(()=>{window.detailFails=false;});await sheet(page).locator('[data-action=ops-read]').click();await form(page).waitFor();
 },
 async 'after the last question there is a way back to the list'(t){
  const page=await start(t);await page.evaluate(()=>{window.S.rows.splice(0,4);});await page.locator('#page [data-action=ops-refresh]').click();await page.waitForFunction(()=>document.querySelectorAll('#page [data-ops-decision]').length===1);
  await ask(page,5);await form(page).locator('[name=note]').fill('نعم');await go(page).click();await sheet(page).getByText('لا طلبات أخرى بانتظار الرد').waitFor();
  await sheet(page).getByRole('button',{name:'العودة إلى القائمة'}).click();await page.waitForFunction(()=>!document.querySelector('#sheet').open);assert.equal(await rows(page).count(),0);
 },
 async 'an account without the orders keeps the amount or replies, and one that only reads sees no reply'(t){
  const limited=perms=>({role:'staff',perms});
  const page=await start(t,{access:limited(['console:decisions:write'])});await rows(page).first().waitFor();await ask(page,3);
  assert.deepEqual(await form(page).locator('[name=act]').evaluateAll(l=>l.map(e=>e.value)),['keep_price','reply']);assert.equal(await sheet(page).locator('[data-action=order]').count(),0,'no way to an order it cannot open');
  await go(page).click();await done(page).getByText('بقي المبلغ كما هو وأُرسل الرد إلى الكابتن').waitFor();
  const reader=await start(t,{access:limited(['console:decisions:read','console:orders:read'])});await rows(reader).first().waitFor();await reader.locator(`#page [data-action=ops-decision][data-value="${D(1)}"]`).click();
  await sheet(reader).getByText('يرد عليه من يملك صلاحية تعديل طلبات القرار.').waitFor();assert.equal(await form(reader).count(),0);
 },
 async 'an address opens the question by its own id, and one that is gone says so'(t){
  const page=await start(t,{},{hash:'decisions/'+D(4)});await page.locator(`#decision-reply[data-id="${D(4)}"]`).waitFor();assert.deepEqual(await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_decisions'&&c[1].p_status!=='open')),[],'no list is walked for it');
  const gone=await start(t,{},{hash:'decisions/'+D(999)});await gone.getByText('طلب القرار غير موجود').first().waitFor();await gone.waitForFunction(()=>!document.querySelector('#sheet').open);
 },
 async 'a server without the function keeps the list and the reply of before'(t){
  const page=await start(t,{old:true});await rows(page).first().waitFor();assert.equal(await rows(page).first().getAttribute('data-ops-decision'),D(5),'the newest first');
  assert.match(await said(page.locator('#page')),/يصل الرد إلى الكابتن إشعارًا\. «إرسال وإغلاق» ينهي الطلب\./);assert.doesNotMatch(await said(page.locator('#page')),/الأقدم أولًا/);
  await rows(page).first().getByRole('button',{name:'الرد على الطلب'}).click();const f=page.locator('#ops-decision-form');await f.waitFor();
  assert.deepEqual((await f.locator('[type=submit]').allInnerTexts()).map(x=>x.trim()),['إرسال الرد','إرسال وإغلاق']);await f.locator('textarea').fill('نعم');await f.getByRole('button',{name:'إرسال وإغلاق'}).click();
  await page.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_answer_decision'&&c[1].p_close===true));await page.waitForFunction(()=>!document.querySelector('#sheet').open);assert.equal(await reads(page,'admin_decision_resolve'),0);
  await page.locator('#page [data-action=ops-tab][data-value=closed]').click();await page.waitForFunction(()=>document.querySelectorAll('#page [data-ops-decision]').length===1);
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_decisions'&&'p_sort' in c[1]).length),1,'asked once in a session');assert.equal(await page.locator('#toast:not(:empty) .error').count(),0);
 },
};
for(const [name,run] of Object.entries(journeys))test(name,run);

const open390=(t,arg,size,options={})=>start(t,arg,{size,options});
for(const width of [320,390,1024,1440,1920])test(`${width}: every state stays inside the screen, with the worst texts`,async t=>{
 const page=await open390(t,{long:true},{width,height:width<760?760:900},width===390?{reducedMotion:'reduce'}:{});await rows(page).first().waitFor();
 const check=async state=>{await settled(page);assert.ok(await wide(page)<=1,`${state} at ${width}`);
  const small=await sheet(page).locator('button:visible,label:has(input[type=radio]):visible').evaluateAll(l=>l.filter(e=>e.getBoundingClientRect().height<43.5&&!e.closest('.sheet-head')).map(e=>e.innerText));if(width<760)assert.deepEqual(small,[],state);};
 await ask(page,2);await check('postpone');assert.equal(await sheet(page).evaluate(e=>e.classList.contains('docked')),width>=1100);
 // The button is in sight without a scroll, and in one row with the way to the order.
 const bar=await form(page).locator('.sheet-footer').boundingBox();assert.ok(bar.y+bar.height<=(width<760?760:900)+1&&bar.height<(width<760?100:110),'the bar: '+JSON.stringify(bar));
 await form(page).getByRole('button',{name:'تغيير الساعات'}).click();await form(page).getByRole('button',{name:'يوم آخر'}).click();await check('hours');
 await pick(page,'cancel');await check('cancel');await page.evaluate(()=>{window.refuse=['PT409','دفع الطلب للإدارة مثبت. راجع التسوية قبل تعديل الطلب',null];});await go(page).click();await page.locator('#confirm[open]').getByRole('button',{name:'إلغاء الطلب وإرسال الرد'}).click();await sheet(page).locator('.dr-refused').waitFor();await check('refused');
 await sheet(page).getByRole('button',{name:'رد فقط'}).click();await form(page).locator('[name=note]').fill('كلام طويل '.repeat(40));await check('reply');await go(page).click();await sheet(page).locator('.dr-next').waitFor();await check('done');
 await sheet(page).locator('[data-action=ops-next]').click();await page.locator(`#decision-reply[data-id="${D(3)}"]`).waitFor();await check('price');
});

test('the whole reply with the keyboard, and the words can be read in every style',async t=>{
 const page=await start(t);await rows(page).first().waitFor();await page.locator(`#page [data-action=ops-decision][data-value="${D(1)}"]`).focus();await page.keyboard.press('Enter');await form(page).waitFor();
 await form(page).locator('[name=act]').first().focus();await page.keyboard.press('ArrowLeft');await page.waitForFunction(()=>document.activeElement.value==='reply');assert.equal(await form(page).locator('[name=address]').isVisible(),false);
 await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.name),'note');await page.keyboard.type('نعم');
 assert.deepEqual(await weakText(page,'#sheet .sheet-body > *,#sheet .sheet-footer,#page .ops-decision'),[]);
 await go(page).focus();await page.keyboard.press('Enter');await done(page).waitFor();assert.equal(await page.evaluate(()=>document.activeElement.className.includes('creq-done')),true);
 assert.deepEqual(await weakText(page,'#sheet .sheet-body > *,#sheet .sheet-footer'),[]);
 const low=await start(t);await rows(low).first().waitFor();await ask(low,3);await form(low).locator('.dr-cap').waitFor();assert.deepEqual(await weakText(low,'#sheet .dr-cap,#sheet .dr-sends'),[]);
});

test('text at twice its size keeps the reply whole',async t=>{
 const page=await start(t,{long:true},{size:PHONE});await rows(page).first().waitFor();await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
 await ask(page,2);await settled(page);assert.ok(await wide(page)<=1);await go(page).scrollIntoViewIfNeeded();assert.equal(await go(page).isVisible(),true);
});

test('the phone: the question takes the whole screen, and Back returns to the same place of the same list',async t=>{
 const page=await start(t,{more:30},{size:PHONE});await rows(page).first().waitFor();const card=page.locator(`#page .record-card[data-value="${D(110)}"]`);await card.scrollIntoViewIfNeeded();const stood=await page.evaluate(()=>scrollY);assert.ok(stood>300);
 await card.click();await form(page).waitFor();await settled(page);const box=await sheet(page).boundingBox();assert.ok(box.width>=389&&box.height>=PHONE.height-1);
 await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').open);await page.waitForFunction(y=>Math.abs(scrollY-y)<3,stood);assert.equal(await page.locator('#page [data-action=ops-tab][aria-selected=true]').getAttribute('data-value'),'open');
});

test('the evening and the pass open the same reply',async t=>{
 const evening=await start(t,{},{hash:'evening'});await evening.locator(`#page [data-ops-decision="${D(1)}"]`).first().waitFor();await evening.locator(`#page [data-ops-decision="${D(1)}"]`).first().locator('button').first().or(evening.locator(`#page button[data-ops-decision="${D(1)}"]`)).first().click();
 await form(evening).waitFor();await form(evening).locator('[name=address]').fill('العنوان المصحح');await pick(evening,'keep');await go(evening).click();await done(evening).getByText('صُحّح العنوان').waitFor();
 // The pass takes no press in the half second after its window changed: that time is put behind it.
 const page=await start(t,{},{hash:'home',clock:true}),later=()=>page.clock.runFor(500);await page.locator('[data-action=pass-start]').click();await page.locator(`#decision-reply[data-id="${D(1)}"]`).waitFor();const foot=sheet(page).locator('.sheet-footer');
 assert.equal(await foot.getByRole('button',{name:'لاحقًا'}).isVisible(),true);assert.equal(await sheet(page).locator('.pass-strip').count(),1);
 // A refusal stands in the window with what was typed; a lost answer brings the button that asks again, for the same request.
 await form(page).locator('[name=address]').fill('العنوان المصحح');await pick(page,'keep');await page.evaluate(()=>{window.refuse=['PT403','لا صلاحية لتعديل الطلبات. يمكن الرد فقط',null];});
 await later();
 await go(page).click();await sheet(page).locator('.dr-refused').waitFor();assert.equal(await sheet(page).getByText('لم يعد من صلاحيات الحساب').count(),0,'the right to answer is still there');
 await form(page).locator('[name=address]').fill('العنوان الأصح');await page.evaluate(()=>{window.lost=true;});await go(page).click();await sheet(page).locator('[data-action=pass-again]').waitFor();
 await later();await page.locator('[data-action=pass-again]').click();await done(page).getByText('صُحّح العنوان وأُرسل الرد إلى الكابتن').waitFor();const presses=await sent(page);assert.deepEqual(presses[1],presses[2]);
 assert.deepEqual((await foot.locator('.button:visible').allInnerTexts()).map(x=>x.trim()),['إنهاء المرور','التالي']);assert.equal(await sheet(page).locator('.dr-next,[data-action=ops-next]').count(),0,'the pass has its own next one');
 await later();await foot.locator('[data-action=pass-next]').click();await page.locator(`#decision-reply[data-id="${D(2)}"]`).waitFor();
});
