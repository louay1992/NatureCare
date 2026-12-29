// «مرور سريع على ما ينتظر» (console-pass.js, console-pass-page.js): one line on the home page, and the decisions of six lists one
// after the other, each in its own window, until nothing waits.
// node tests/console-pass-browser.cjs
const {test}=require('node:test'),assert=require('node:assert/strict');
const {open,weakText,DESK,PHONE,uuid}=require('./console-live-harness.cjs');
const NOON={time:new Date('2026-12-20T12:00:00Z')};// 15:00 in Damascus
// Seven decisions, the oldest first: a membership, a cash request, a price, an order without a captain, a payment, an expense and a
// question. Beside them what is none: a matched transfer, a cash request on its way, a price that was decided.
const world=more=>{
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),refuse=(message,code='P0001')=>Promise.reject(Object.assign(Error(message),{code})),at=h=>new Date(Date.parse('2026-12-20T12:00:00Z')-h*36e5).toISOString();
 Object.assign(window,{orderCount:0,at,id});
 window.members=[{id:id(3301),name:'سارة العلي',phone:'0934000010',team_id:id(3200),status:'pending',requested_at:at(50)}];
 const cash=(n,h,more)=>({id:id(3100+n),request_no:n,name:'رنا '+n,phone:'0933000001',recipient_name:'رنا '+n,recipient_phone:'0933000001',amount:1000*n,fee:50,net:1000*n-50,area:'المزة',province:'دمشق',status:'pending',captain:null,captain_id:null,stage:null,requested_at:at(h),events:[],...more});
 window.cash=[cash(2,60,{captain:'سامي',captain_id:id(1)}),cash(1,40)];
 window.priceRequests=[{id:id(3000),order_id:id(201),status:'pending',old_total:265,new_total:255,reason:'علبة مفتوحة',created_at:at(30)}];
 const ask=(n,h,more)=>({id:id(5100+n),request_no:n,captain_id:id(1),captain:'سامي',kind:'payment',method:'postal',label:'حوالة بريدية',amount:300000,scope:'delivery',note:'',status:'pending',created_at:at(h),...more});
 window.asked=[ask(1,70,{method:'shamcash',tsa_managed:true}),ask(2,10),ask(3,8,{kind:'expense',method:null,label:'مصروف',amount:25000,note:'وقود'})];
 window.decisions=[{id:id(5201),order_id:id(202),order_no:202,captain_id:id(1),captain:'سامي',reason:'price',note:'الزبون يطلب حسمًا',status:'open',created_at:at(3),customer:'زبون 202',total:265,order_status:'in_delivery'}];
 window.low=4;window.due=3;
 // The server is there once the fixture has run.
 let held;Object.defineProperty(window,'server',{configurable:true,get:()=>held,set(v){held=v;queueMicrotask(()=>{v.add(201,{status:'in_delivery'});v.add(202,{status:'in_delivery'});
  v.add(203,{status:'new',captain_id:null,captain:null,captain_phone:null,created_at:at(20)});more?.server?.(v);});}});
 // window.failing={function:message}: it answers that it failed, or 'lost': it does its work and the answer never comes. {once:true} below.
 window.failing={};
 const fail=(name,run)=>args=>{const said=window.failing[name];if(!said)return run(args)??null;if(said.code)return refuse(said.message,said.code);if(said==='lost'){delete window.failing[name];run(args);return refuse('Failed to fetch','');}return refuse(said);};
 const pending=rows=>rows.filter(r=>r.status==='pending'),oldest=(rows,key)=>rows.map(r=>r[key]).sort()[0]||null;
 const settle=(rows,args,status,why)=>{const x=rows.find(r=>r.id===args.p_id);if(x.status!=='pending')throw refuse(why);x.status=status;return x;};
 const run=f=>args=>{try{return f(args);}catch(e){return e;}};
 const T={id:id(3200),name:'الياسمين',code:'YAS',active:true,supervisor:'لمى',supervisor_phone:'0911000083',manager:'نادين'};
 window.replies={
  admin_attention:fail('admin_attention',()=>{const waiting=server.orders.filter(o=>o.status==='new'&&!o.captain_id),price=pending(priceRequests),money=pending(window.cash),join=pending(members);
   return {items:[waiting.length&&{id:'waiting',tone:'red',count:waiting.length,oldest:oldest(waiting,'created_at'),route:'orders',filter:{statuses:['waiting']}},price.length&&{id:'pricing',tone:'amber',count:price.length,amount:10,oldest:oldest(price,'created_at'),route:'orders',filter:{statuses:['pricing']}},
    money.length&&{id:'withdrawals',tone:'amber',count:money.length,amount:3000,oldest:oldest(money,'requested_at'),route:'pickups'},join.length&&{id:'memberships',tone:'blue',count:join.length,oldest:oldest(join,'requested_at'),route:'teams'},
    low&&{id:'low_stock',tone:'blue',count:low,names:'زيت، كريم',route:'stock'},due&&{id:'captain_due',tone:'blue',count:due,amount:90000,route:'finance'}].filter(Boolean)};}),
  commerce_admin_data:()=>({categories:[],provinces:[{id:id(900),name:'دمشق',active:true}],areas:[{id:id(901),name:'المزة',province_id:id(900),captain_id:id(1),delivery_fee:5,active:true}],audit:[],teams:[{id:T.id,name:T.name,join_code:T.code,active:true,default_margin:5}],memberships:members,media:[],settings:{}}),
  earnings_admin_overview:()=>({withdrawals:pending(window.cash),captains:[{id:id(1),name:'سامي'},{id:id(2),name:'نور'}],settings:{},balances:[]}),
  earnings_admin_pickups:fail('earnings_admin_pickups',args=>{const requests=args?.p_status?window.cash.filter(w=>w.status===args.p_status):window.cash;return {total:requests.length,requests,captains:[{id:id(1),name:'سامي'},{id:id(2),name:'نور'}],provinces:[],filters:{},counts:{all:window.cash.length,pending:pending(window.cash).length}};}),
  admin_order_directory:args=>{const st=args.p_filters.statuses||[],waits=o=>o.status==='new'&&!o.captain_id,all=server.orders.filter(o=>!st.includes('waiting')||waits(o)).sort((a,b)=>a.created_at<b.created_at?-1:1);
   return {total:all.length,amount:0,offset:args.p_offset,limit:args.p_limit,rows:all.slice(args.p_offset,args.p_offset+args.p_limit),facets:{all:server.orders.length,waiting:server.orders.filter(waits).length,pricing:pending(priceRequests).length,new:0,assigned:0,in_delivery:2,followup:0,delivered:0,cancelled:0,returned:0}};},
  admin_user_details:args=>({...members.find(x=>x.id===args.p_id),role:'marketer',user_id:'u1',province:'دمشق',team:T,orders:{}}),
  admin_order_details:args=>{const o=server.orders.find(x=>x.id===args.p_order);return {...o,source:o.order_source,items:[{id:'i1',product_id:id(11),name:'زيت',qty:3,unit_price:60,list_price:60,line_total:180}],
   breakdown:{items_total:260,delivery_fee:5,total:o.total,product_value:210,cost:80,supervisor:21,marketer:29,manager:4,deputy:0,company_net:125},events:[],ledger:[],can:{edit:true,cancel:true,reassign:true},price_requests:priceRequests.filter(r=>r.order_id===o.id).map(({id,order_id,...r})=>r)};},
  admin_decisions:fail('admin_decisions',args=>{const of=s=>decisions.filter(d=>d.status===s);return {rows:of(args.p_status).sort((a,b)=>b.created_at<a.created_at?-1:1).slice(args.p_offset,args.p_offset+50),counts:{open:of('open').length,answered:of('answered').length,closed:of('closed').length}};}),
  admin_answer_decision:fail('admin_answer_decision',args=>Object.assign(decisions.find(d=>d.id===args.p_id),{status:args.p_close?'closed':'answered',answer:args.p_answer,answered_by:'المدير',answered_at:at(0)})),
  admin_captain_payment_requests:fail('admin_captain_payment_requests',args=>{const all=pending(asked).sort((a,b)=>a.created_at<b.created_at?-1:1);return {rows:all.slice(args.p_offset,args.p_offset+args.p_limit),counts:{pending:all.length},pending_total:0,pending_by_captain:{},captains:[],can_decide:true};}),
  admin_captain_payment_request:args=>{const r=asked.find(x=>x.id===args.p_id);return {...r,others:pending(asked).filter(x=>x!==r),recent:[],captain_balance:2000000,can_decide:!r.tsa_managed};},
  admin_decide_captain_payment_request:fail('admin_decide_captain_payment_request',run(args=>Object.assign(settle(asked,args,args.p_approve?'approved':'rejected','قُرّر هذا الطلب من قبل (اعتُمد)'),{reason:args.p_reason||null,decided_at:at(0)}))),
  decide_price_request:fail('decide_price_request',run(args=>{settle(priceRequests,args,args.p_approve?'approved':'rejected','تم البتّ في هذا الطلب مسبقاً');})),
  earnings_admin_withdrawal:fail('earnings_admin_withdrawal',run(args=>{settle(window.cash,args,args.p_paid?'paid':'rejected','تمت معالجة طلب السحب سابقاً');})),
  earnings_admin_assign_withdrawal:fail('earnings_admin_assign_withdrawal',args=>{Object.assign(window.cash.find(w=>w.id===args.p_id),{captain_id:args.p_captain,captain:'نور',stage:null});}),
  admin_approve_marketer_membership:fail('admin_approve_marketer_membership',args=>{members.find(m=>m.id===args.p_member).status='approved';}),
  console_section_data:()=>({captains:[{id:id(1),name:'سامي'}],warehouses:[],priceRequests:pending(priceRequests)}),
 };
 const {server:_,...rest}=more||{};Object.assign(window,rest);
};
const go=(t,{size=PHONE,time=NOON,setup=world,...more}={})=>open(t,'home',{size,setup,clock:time,options:{timezoneId:'Asia/Damascus',...more.options},arg:more.arg});
const tidy=x=>x.replace(/[\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim(),plain=async at=>tidy(await at.innerText());
const calls=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).map(c=>c[1]),name);
const WRITES=/^(admin_answer|admin_decide|decide_|earnings_admin_(withdrawal|assign)|admin_approve|admin_orders_(assign|status|postpone))/;
const written=page=>page.evaluate(x=>window.calls.filter(c=>new RegExp(x).test(c[0])).map(c=>c[0]),WRITES.source);
const parts=page=>{const sheet=page.locator('#sheet');return {sheet,line:page.locator('[data-pass-line]'),start:page.locator('[data-action=pass-start]'),title:sheet.locator('#sheet-title'),strip:sheet.locator('[data-pass=strip]'),
 result:sheet.locator('.creq-done').first(),foot:sheet.locator('.sheet-footer'),
 press:name=>sheet.getByRole('button',{name,exact:true}).filter({visible:true}).first().click(),
 at:async(n,of)=>{await sheet.locator('[data-pass=strip] b').getByText(`${n} من ${of}`,{exact:true}).waitFor();},
 // «لاحقًا» until the item `n` is on the screen.
 async until(n,of){for(let i=1;i<n;i++){await this.at(i,of);await page.clock.runFor(500);await this.press('لاحقًا');}await this.at(n,of);await page.clock.runFor(500);}};};
const sheetIsShut=page=>page.waitForFunction(()=>!document.querySelector('#sheet').open);
const focused=page=>page.evaluate(()=>{const e=document.activeElement;return e.dataset.action||e.id||(e.hasAttribute('data-pass-line')?'line':e.nodeName);});
// After the window closes the browser gives the focus back by itself, and the page's answer to the closing puts it right a moment later.
const backAt=(page,at)=>page.waitForFunction(at=>document.activeElement.matches(at),at);
const more=async(page,p,name)=>{const b=p.foot.getByRole('button',{name,exact:true});if(await b.isVisible())return b.click();await p.press('إجراءات أخرى');await page.locator('#order-more').getByRole('button',{name,exact:true}).click();};
const signal=(page,section,kind,id)=>page.evaluate(x=>window.signal(...x),[section,kind,id]);
// How each kind is decided in its own window, and what is sent.
const DECIDE=[
 ['membership',async(page,p)=>{await p.press('تفعيل العضوية');await page.locator('#queue-form').waitFor();await p.press('تفعيل العضوية');},'فُعّلت عضوية «سارة العلي».','admin_approve_marketer_membership',{p_member:uuid(3301),p_expected_team:uuid(3200)}],
 ['pickup',async(page,p)=>{await p.press('إسناد لكابتن');await page.locator('[name=captain_id]').selectOption({label:'نور'});await p.press('إسناد');},'أُسند الطلب إلى نور.','earnings_admin_assign_withdrawal',{p_id:uuid(3101),p_captain:uuid(2)}],
 ['price',async(page,p)=>{await p.press('موافقة على التعديل');await page.locator('#queue-form').waitFor();await p.press('موافقة');},'اعتُمد تعديل السعر.','decide_price_request',{p_id:uuid(3000),p_approve:true,p_note:null}],
 ['order',async(page,p)=>p.press('إسناد إلى سامي'),'أُسند الطلب إلى الكابتن سامي','admin_orders_assign',{p_items:[{order_id:uuid(203)}],p_reason:null}],
 ['payment',async(page,p)=>{await p.press('اعتماد');await p.press('تأكيد خصم 300,000 ل.س');},'اعتُمد الطلب وخُصم من الرصيد','admin_decide_captain_payment_request',{p_id:uuid(5102),p_approve:true,p_reason:null}],
 ['expense',async(page,p)=>{await p.press('رفض');await p.sheet.locator('textarea').fill('الإيصال غير واضح');await p.press('إرسال الرفض');},'رُفض الطلب','admin_decide_captain_payment_request',{p_id:uuid(5103),p_approve:false,p_reason:'الإيصال غير واضح'}],
 ['question',async(page,p)=>{await p.sheet.locator('textarea').fill('الحسم مقبول');await p.press('إرسال وإغلاق');},'أُرسل الرد وأُغلق الطلب','admin_answer_decision',{p_id:uuid(5201),p_answer:'الحسم مقبول',p_close:true}],
];

test('the way in: one line that says how many and since when, and the pass is loaded by «ابدأ»',async t=>{
 const asked=[],page=await go(t),p=parts(page);page.on('request',r=>asked.push(r.url()));
 await p.line.getByText('7 قرارات بانتظارك').waitFor();assert.equal(await plain(p.line),'7 قرارات بانتظارك أقدمها منذ يومين ابدأ');
 // It is no line of the list: the badge keeps its number, and the line comes first, the way of the evening under it.
 const rows=await page.locator('.attention-group>.attention-row').count();assert.equal(await plain(page.locator('[data-attention-count]')),rows+' بنود');
 assert.equal(await p.line.evaluate(e=>e.previousElementSibling.matches('.panel-head')&&e.nextElementSibling.matches('.evening-line')&&!e.closest('[data-attention-list]')),true);
 assert.deepEqual(await page.evaluate(()=>performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/console-pass(-page\.js|\.css)/.test(n))),[],'nothing of the pass before it is started');
 // Nothing is read for the line alone: each list was asked for once, and none past its first page.
 for(const [name,n] of [['admin_decisions',1],['admin_captain_payment_requests',1],['earnings_admin_pickups',0]])assert.equal((await calls(page,name)).length,n,name);
 const stood=await page.evaluate(()=>{document.querySelector('[data-pass-line]').scrollIntoView({block:'center'});return scrollY;}),steps=await page.evaluate(()=>history.length);
 await p.start.click();await p.at(1,7);assert.equal(await plain(p.title),'سارة العلي');assert.ok(asked.some(u=>u.endsWith('console-pass-page.js'))&&asked.some(u=>u.endsWith('console-pass.css')));
 assert.equal(await p.sheet.locator('[data-pass=strip] li').count(),7);assert.equal(await focused(page),'sheet-title');
 // The phone's Back leaves the pass: one step, the same place, the keyboard on the line.
 assert.equal(await page.evaluate(()=>history.length),steps+1);await page.goBack();await sheetIsShut(page);
 await page.waitForFunction(y=>Math.abs(scrollY-y)<2,stood);assert.equal(await focused(page),'pass-start');assert.equal(await plain(p.line),'7 قرارات بانتظارك أقدمها منذ يومين ابدأ');assert.equal(new URL(page.url()).hash,'#home');
 assert.deepEqual(await written(page),[],'nothing was pressed and nothing was sent');
});

for(const [name,size] of [['phone',PHONE],['desktop',DESK]])test(`${name}: each of the six kinds is decided in its own window, and «التالي» is pressed each time`,async t=>{
 const page=await go(t,{size}),p=parts(page);await p.start.click();
 for(const [i,[kind,decide,said,rpc,args]] of DECIDE.entries()){
  await p.at(i+1,7);await page.clock.runFor(500);assert.equal(await p.foot.getByRole('button',{name:'لاحقًا'}).count(),1,kind);assert.equal(await p.sheet.locator('[data-action=pass-next]').count(),0);
  await decide(page,p);await p.result.getByText(said,{exact:true}).waitFor();
  const {p_request,...sent}=(await calls(page,rpc)).at(-1);assert.deepEqual(sent,args,kind);
  // The result stands until she goes on: «التالي» leads, no decision is left, and the home page has the same number.
  assert.deepEqual(await p.foot.locator('.button').filter({visible:true}).allTextContents(),['إنهاء المرور','التالي'],kind);assert.equal(await focused(page),'pass-next');
  const left=6-i;await p.line.locator('b').getByText(['لا قرارات تنتظر الآن','قرار واحد بانتظارك','قراران بانتظارك'][left]||left+' قرارات بانتظارك').waitFor();
  assert.equal(await p.result.evaluate(e=>{const b=e.getBoundingClientRect(),h=e.closest('#sheet').querySelector('.sheet-head').getBoundingClientRect();return b.top>=h.bottom-1&&b.bottom<innerHeight;}),true,'the result is in sight');
  await page.clock.runFor(1500);await p.at(i+1,7);await page.clock.runFor(500);await p.press('التالي');
 }
 const end=p.sheet.locator('.pass-end');await end.waitFor();assert.equal(await plain(p.title),'انتهى المرور');assert.match(await plain(p.sheet.locator('.sheet-head p')),/^7 قرارات في هذا المرور$/);
 assert.match(await plain(end),/لا قرار ينتظر الآن .* ما أُنجز رد على كابتن 1 دفعة أو مصروف اعتُمد 1 دفعة أو مصروف رُفض 1 تعديل سعر اعتُمد 1 طلب قبض أُسند إلى كابتن 1 طلب أُسند إلى كابتن 1 عضوية فُعّلت 1 يحتاج متابعة لا قرارًا منتجات منخفضة المخزون 4 كباتن عليهم مستحقات 3$/);
 // The flower opens once: none of its parts repeats.
 assert.equal(await end.locator('.nc-bloom').evaluate(e=>[...e.children].every(i=>getComputedStyle(i).animationIterationCount==='1')&&!e.matches('.nc-wait')),true);
 assert.equal((await written(page)).length,7);await p.press('العودة إلى الرئيسية');await sheetIsShut(page);await p.line.getByText('المرور مفتوح').waitFor({state:'detached'});assert.equal(await plain(p.line),'لا قرارات تنتظر الآن');await backAt(page,'[data-pass-line]');assert.equal(await p.start.count(),0);
});

test('a press that comes twice decides nothing more',async t=>{
 const page=await go(t),p=parts(page);await p.start.click();await p.until(5,7);
 const spot=async at=>{const b=await at.boundingBox();return [b.x+b.width/2,b.y+b.height/2];},two=async(x,y)=>{await page.mouse.click(x,y);await page.mouse.down({clickCount:2});await page.mouse.up({clickCount:2});};
 await p.press('اعتماد');const sure=await spot(p.sheet.getByRole('button',{name:'تأكيد خصم 300,000 ل.س'}));
 await page.mouse.click(...sure);await p.result.waitFor();
 // The second press of the same double press lands on «التالي», and a third one a moment later.
 const next=await spot(p.sheet.locator('[data-action=pass-next]'));await page.mouse.down({clickCount:2});await page.mouse.up({clickCount:2});await page.mouse.click(...next);await page.clock.runFor(300);
 await p.at(5,7);assert.equal(await plain(p.result).then(x=>x.startsWith('اعتُمد الطلب')),true);assert.equal((await calls(page,'admin_decide_captain_payment_request')).length,1);
 // «التالي» pressed twice opens the next one, and none of its buttons.
 await page.clock.runFor(500);await two(...next);await p.at(6,7);await page.mouse.click(...next);await page.clock.runFor(100);await p.at(6,7);
 assert.equal(await p.sheet.getByRole('button',{name:/تأكيد خصم/}).count(),0,'its decision was not opened');assert.equal((await written(page)).length,1);
 // Enter held down is one press.
 await page.clock.runFor(500);await p.sheet.getByRole('button',{name:'لاحقًا'}).focus();await page.keyboard.down('Enter');for(let i=0;i<4;i++)await page.keyboard.down('Enter');await page.keyboard.up('Enter');await p.at(7,7);await page.clock.runFor(600);await p.at(7,7);assert.equal((await written(page)).length,1);
});

test('Enter held down decides one item, and its result stays however long the key is held',async t=>{
 const page=await go(t),p=parts(page);await p.start.click();await p.until(5,7);await p.press('اعتماد');await page.clock.runFor(500);
 await p.sheet.getByRole('button',{name:'تأكيد خصم 300,000 ل.س'}).focus();await page.keyboard.down('Enter');await p.result.waitFor();assert.equal(await focused(page),'pass-next');
 for(let i=0;i<4;i++){await page.clock.runFor(400);await page.keyboard.down('Enter');}
 await page.waitForTimeout(200);await p.at(5,7);assert.equal(await p.result.isVisible(),true);await page.keyboard.up('Enter');
 await page.keyboard.press('Enter');await p.at(6,7);assert.equal((await written(page)).length,1);
});

test('«لاحقًا» leaves an item to the end of this pass, and the way back has them alone',async t=>{
 const page=await go(t),p=parts(page);await p.start.click();await p.at(1,7);
 await p.until(3,7);
 assert.deepEqual(await p.sheet.locator('[data-pass=strip] li').evaluateAll(x=>x.map(e=>e.className)),['later','later','now','','','','']);assert.equal(await plain(p.line),'7 قرارات بانتظارك المرور مفتوح · بقي 7، منها 2 لاحقًا');
 for(let i=3;i<=7;i++){await p.at(i,7);await page.clock.runFor(500);await DECIDE[i-1][1](page,p);await p.result.getByText(DECIDE[i-1][2],{exact:true}).waitFor();await page.clock.runFor(500);await p.press('التالي');}
 const end=p.sheet.locator('.pass-end');await end.getByText('بقي عملان لوقت لاحق').waitFor();assert.equal(await end.locator('.nc-bloom').count(),0,'no flower while something waits');
 assert.deepEqual(await p.foot.locator('.button').allTextContents(),['العودة إلى الرئيسية','العودة إليهما']);await page.clock.runFor(500);await p.press('العودة إليهما');
 await p.at(1,7);assert.equal(await plain(p.title),'سارة العلي');await page.clock.runFor(500);await DECIDE[0][1](page,p);await p.result.waitFor();await page.clock.runFor(500);await p.press('التالي');await p.at(2,7);
 await page.clock.runFor(500);await p.press('لاحقًا');await end.getByText('بقي عمل واحد لوقت لاحق').waitFor();await p.foot.getByRole('button',{name:'العودة إليه',exact:true}).waitFor();
 await page.clock.runFor(500);await p.press('العودة إلى الرئيسية');await sheetIsShut(page);
 // It is stored nowhere: the next pass has it again.
 assert.equal(await plain(p.line),'قرار واحد بانتظارك منذ يوم ابدأ');await p.start.click();await p.at(1,1);assert.equal(await plain(p.title),'رنا 1');assert.equal((await written(page)).length,6);
});

for(const [n,kind,change,said] of [
[2,'pickup',()=>{Object.assign(window.cash[1],{captain_id:id(2),captain:'نور'});},'مع الكابتن نور'],[3,'price',()=>{priceRequests[0].status='rejected';},'رُفض تعديل السعر'],
 [4,'order',()=>{Object.assign(server.order(203),{status:'assigned',captain_id:id(2),captain:'نور'});},'أُسند إلى الكابتن نور'],[5,'payment',()=>{Object.assign(asked[1],{status:'approved',decided_by_name:'هدى'});},'اعتُمد · هدى'],
 [7,'question',()=>{Object.assign(decisions[0],{status:'answered',answer:'نعم',answered_by:'هدى',answered_at:at(0)});},'رُدّ على الكابتن · هدى'],
])test(`a colleague decided it first: ${kind}`,async t=>{
 const page=await go(t),p=parts(page);await p.start.click();await p.at(1,7);
 await p.until(n-1,7);await page.evaluate(change);await p.press('لاحقًا');
 await p.at(n,7);const card=p.sheet.locator('[data-pass=result]');await card.getByText('لم يعد يحتاج قرارًا').waitFor();assert.equal(await plain(card),'لم يعد يحتاج قرارًا '+said);
 assert.deepEqual(await p.foot.locator('.button').filter({visible:true}).allTextContents(),['إنهاء المرور','التالي']);await page.clock.runFor(200);assert.match(await p.sheet.locator('.live-said').textContent(),/لم يعد يحتاج قرارًا/);
 await page.clock.runFor(500);await p.press('التالي');if(n<7)await p.at(n+1,7);else await p.sheet.locator('.pass-end').getByText('بُتّ فيه من حساب آخر').waitFor();assert.deepEqual(await written(page),[]);
});

test('a membership a colleague activated between the reading and the press',async t=>{
 const page=await go(t),p=parts(page);await p.start.click();await p.at(1,7);await page.clock.runFor(500);
 await page.evaluate(()=>{members[0].status='approved';failing.admin_approve_marketer_membership='تم البتّ في هذا الطلب مسبقاً';});await DECIDE[0][1](page,p);
 const card=p.sheet.locator('[data-pass=result]');await card.getByText('لم يعد يحتاج قرارًا').waitFor();assert.equal(await plain(card),'لم يعد يحتاج قرارًا فُعّلت العضوية');assert.equal((await calls(page,'admin_approve_marketer_membership')).length,1);
 await page.clock.runFor(500);await p.press('التالي');await p.at(2,7);
});

test('her own assignment is told as hers, whichever answer comes first: the list without it, or the order',async t=>{
 const page=await go(t,{setup:world,arg:{access:{role:'staff',perms:['console:orders:write','console:home:read']}}}),p=parts(page);await p.start.click();await p.until(2,2);
 await p.press('إسناد لكابتن');const list=page.locator('dialog.nc-captains');await list.getByText('سامي').click();
 // The order itself answers only after the list has said that it waits no more.
 const lists=(await calls(page,'admin_order_directory')).length;await page.evaluate(()=>{window.held={admin_order_details:new Promise(r=>{window.letGo=r;})};});
 await list.getByRole('button',{name:/^إسناد/}).click();await page.waitForFunction(n=>calls.filter(([name])=>name==='admin_order_directory').length>n,lists);await page.waitForTimeout(300);await page.evaluate(()=>window.letGo());
 await p.sheet.locator('[data-action=pass-next]').waitFor();await page.waitForTimeout(300);
 assert.equal(await p.sheet.getByText('لم يعد يحتاج قرارًا').count(),0);assert.match(await plain(p.sheet),/أُسند الطلب إلى الكابتن سامي/);
});

test('an assignment that is taken back waits again, at the end of this pass',async t=>{
 const page=await go(t),p=parts(page);await p.start.click();await p.until(4,7);await p.press('إسناد إلى سامي');await p.result.waitFor();await p.line.locator('b').getByText('6 قرارات بانتظارك').waitFor();
 await page.locator('#toast').getByRole('button',{name:'تراجع'}).click();await p.line.locator('b').getByText('7 قرارات بانتظارك').waitFor();
 await page.clock.runFor(500);if(await p.sheet.locator('[data-action=pass-next]').count())await p.press('التالي');else await p.press('لاحقًا');await p.at(5,7);
 for(let i=5;i<7;i++){await page.clock.runFor(500);await p.press('لاحقًا');await p.at(i+1,7);}assert.equal((await calls(page,'admin_orders_assign')).length,1);
});

test('more waits than one pass takes: it says so on the screen, and the oldest are in it',async t=>{
 const page=await go(t,{setup:new Function('more',`(${world})(more);for(let i=0;i<420;i++)decisions.push({...decisions[0],id:id(9000+i),created_at:at(100+i)});`),arg:{}}),p=parts(page);
 await p.start.waitFor();await p.start.click();await p.strip.waitFor();const of=Number((await p.strip.locator('b').first().textContent()).split(' من ')[1]);assert.ok(of<=306&&of>250,String(of));
 assert.match(await plain(p.sheet.locator('[data-pass=note]')),/أقدم 300 من: طلبات القرار/);assert.equal(await p.strip.locator('li').count(),2,'no line of three hundred marks');
 assert.deepEqual(await page.evaluate(()=>[document.documentElement.scrollWidth>innerWidth,document.querySelector('#sheet').scrollWidth>document.querySelector('#sheet').clientWidth]),[false,false]);
});

test('a colleague between the reading and the press: nothing is decided twice, and what was typed stays',async t=>{
 const page=await go(t),p=parts(page);await p.start.click();await p.until(5,7);
 await p.press('اعتماد');await page.evaluate(()=>{Object.assign(asked[1],{status:'approved',decided_by_name:'هدى'});});await p.press('تأكيد خصم 300,000 ل.س');
 await p.sheet.locator('[data-pass=result]').getByText('اعتُمد · هدى').waitFor();await page.clock.runFor(500);await p.press('التالي');await p.at(6,7);await page.clock.runFor(500);await p.press('لاحقًا');await p.at(7,7);await page.clock.runFor(500);
 await p.sheet.locator('textarea').fill('الحسم مقبول');await page.evaluate(()=>Object.assign(decisions[0],{status:'answered',answer:'لا حسم',answered_by:'هدى',answered_at:at(0)}));await signal(page,'decisions','decision',uuid(5201));await page.clock.runFor(31000);
 assert.equal(await p.sheet.locator('textarea').inputValue(),'الحسم مقبول','what she typed is not taken from her');await p.press('إرسال وإغلاق');
 await p.sheet.locator('[data-pass=result]').getByText('رُدّ على الكابتن · هدى').waitFor();assert.equal(await p.sheet.locator('.ops-kept textarea').inputValue(),'الحسم مقبول');assert.match(await plain(p.sheet.locator('.sheet-body')),/لا حسم/);assert.deepEqual(await calls(page,'admin_answer_decision'),[]);
});

test('a colleague ends the open item: it says so by itself, and the pass waits for her',async t=>{
 const page=await go(t),p=parts(page);await p.start.click();await p.until(5,7);
 await page.evaluate(()=>{Object.assign(asked[1],{status:'rejected',decided_by_name:'هدى',reason:'مكرر'});});await signal(page,'captain-requests','request',uuid(5102));await page.clock.runFor(16000);
 await p.sheet.locator('[data-pass=result]').getByText('رُفض · هدى').waitFor();await p.at(5,7);assert.equal(await p.foot.getByRole('button',{name:'اعتماد'}).filter({visible:true}).count(),0);
});

for(const [n,kind,rpc] of [[2,'pickup','earnings_admin_assign_withdrawal'],[3,'price','decide_price_request'],[4,'order','admin_orders_assign'],[5,'payment','admin_decide_captain_payment_request'],[7,'question','admin_answer_decision']])test(`a decision that failed keeps its item, with the reason and «إعادة المحاولة»: ${kind}`,async t=>{
 const page=await go(t),p=parts(page);await p.start.click();await p.until(n,7);
 await page.evaluate(name=>{const run=window.replies[name];window.replies[name]=args=>{window.replies[name]=run;if(!run)delete window.replies[name];return Promise.reject(Object.assign(Error('رفض الخادم هذه المحاولة'),{code:'P0001'}));};},rpc);
 await DECIDE[n-1][1](page,p);await page.getByText('رفض الخادم هذه المحاولة').first().waitFor();await p.at(n,7);assert.equal((await calls(page,rpc)).length,1);assert.equal(await p.sheet.locator('[data-action=pass-next]').count(),0,'the pass does not go on');
 await page.clock.runFor(500);
 // An order says it where its section does: its own button is the way to try again.
 if(kind==='order')await p.press('إسناد إلى سامي');else await p.press('إعادة المحاولة');
 await p.result.getByText(DECIDE[n-1][2],{exact:true}).waitFor();assert.equal((await calls(page,rpc)).length,2);await p.at(n,7);
 const {p_request,...sent}=(await calls(page,rpc)).at(-1);assert.deepEqual(sent,DECIDE[n-1][4],'the same decision, with what was written in it');
});

test('an answer that was lost: the decision that went through is not sent as another',async t=>{
 const page=await go(t),p=parts(page);await p.start.click();await p.until(3,7);await page.evaluate(()=>{failing.decide_price_request='lost';});
 await DECIDE[2][1](page,p);await p.sheet.getByRole('button',{name:'إعادة المحاولة'}).first().waitFor();assert.equal(await p.sheet.getByRole('button',{name:'إعادة المحاولة'}).filter({visible:true}).count(),1);await page.clock.runFor(500);await p.press('إعادة المحاولة');
 await p.sheet.locator('[data-action=pass-next]').waitFor();await p.at(3,7);assert.equal(await page.evaluate(()=>priceRequests[0].status),'approved');
});

test('a list that did not load: the pass has the rest, says which is missing, and brings it when asked',async t=>{
 const page=await go(t),p=parts(page);await p.start.waitFor();await page.evaluate(()=>{failing.earnings_admin_pickups='Failed to fetch';});
 await p.start.click();await p.at(1,6);const note=p.sheet.locator('[data-pass=note]');assert.match(await plain(note),/^لم تُحمَّل: طلبات القبض\. إعادة المحاولة$/);await page.clock.runFor(500);
 await note.getByRole('button').click();await page.clock.runFor(300);await note.getByText('طلبات القبض').waitFor();await p.at(1,6);
 await page.evaluate(()=>{delete failing.earnings_admin_pickups;});await note.getByRole('button').click();await p.at(1,7);await note.waitFor({state:'detached'});assert.equal(await plain(p.title),'سارة العلي','the open item stays');
 // What came late stands last.
 await p.until(7,7);assert.equal(await plain(p.title),'رنا 1');
});

test('a list that is still missing at the end keeps the flower away',async t=>{
 const page=await go(t),p=parts(page);await p.start.waitFor();await page.evaluate(()=>{failing.earnings_admin_pickups='Failed to fetch';members.length=0;priceRequests.length=0;asked.length=0;decisions.length=0;});
 await p.start.click();await p.at(1,1);await page.clock.runFor(500);await p.press('إسناد إلى سامي');await p.result.waitFor();await page.clock.runFor(500);await p.press('التالي');
 const end=p.sheet.locator('.pass-end');await end.getByText('انتهى ما حُمّل من القرارات').waitFor();assert.equal(await end.locator('.nc-bloom').count(),0);assert.match(await plain(end),/لم تُحمَّل: طلبات القبض/);
});

test('without the server the pass does not start, and says so',async t=>{
 const page=await go(t),p=parts(page);await p.start.waitFor();
 // Its own files first.
 await page.route('**/console-pass-page.js',r=>r.abort());await p.start.click();await page.locator('#toast').getByText('تعذّر تحميل القرارات').waitFor();assert.equal(await p.sheet.evaluate(e=>e.open),false);
 await page.unroute('**/console-pass-page.js');await page.evaluate(()=>{for(const name of ['admin_decisions','admin_captain_payment_requests','decide'])failing[name]='Failed to fetch';for(const name of ['commerce_admin_data','admin_order_directory','earnings_admin_pickups'])replies[name]=()=>Promise.reject(Object.assign(Error('Failed to fetch'),{code:''}));window.brokenTables=['price_requests'];});
 await p.start.click();await page.clock.runFor(500);await page.waitForFunction(()=>!document.querySelector('[data-action=pass-start][aria-busy=true]'));assert.equal(await p.sheet.evaluate(e=>e.open),false);await page.locator('#toast').getByText('تعذّر تحميل القرارات').waitFor();assert.equal(await plain(p.line),'7 قرارات بانتظارك أقدمها منذ يومين ابدأ');
});

test('a new item during the pass stands last, and the open one does not change',async t=>{
 const page=await go(t),p=parts(page);await p.start.click();await p.until(7,7);await p.sheet.locator('textarea').fill('مسودة');
 await page.evaluate(()=>{asked.push({...asked[1],id:id(5104),request_no:4,created_at:at(0)});});await signal(page,'captain-requests','request',uuid(5104));await page.clock.runFor(16000);
 await p.at(7,8);assert.equal(await p.sheet.locator('textarea').inputValue(),'مسودة');assert.match(await plain(p.title),/202/);assert.match(await p.sheet.locator('.live-said').textContent(),/قرار جديد واحد في آخر المرور/);
 // It came earlier than one that was left: it is still the last of this pass.
 await p.press('إرسال وإغلاق');await p.result.waitFor();await page.clock.runFor(500);await p.press('التالي');await p.at(8,8);assert.match(await plain(p.title),/#4/);
});

test('what is typed is not lost: leaving, «لاحقًا» and Back ask first',async t=>{
 const page=await go(t),p=parts(page);await p.start.click();await p.until(7,7);const field=p.sheet.locator('textarea'),ask=page.locator('#confirm');await field.fill('مسودة رد');
 for(const way of [()=>p.press('لاحقًا'),()=>page.goBack(),()=>p.sheet.locator('.record-back').click()]){await way();await ask.waitFor();await ask.locator('button').filter({hasText:/متابعة|رجوع|البقاء|العودة/}).first().click();await ask.waitFor({state:'hidden'});await p.at(7,7);assert.equal(await field.inputValue(),'مسودة رد');}
 assert.deepEqual(await written(page),[]);
});

test('beside the home page on a desk: the same number in both, and full screen where the console docks nothing',async t=>{
 const page=await go(t,{size:DESK}),p=parts(page);await p.start.click();await p.at(1,7);assert.equal(await p.sheet.evaluate(e=>e.matches('.docked')&&!e.matches(':modal')),true);
 await page.clock.runFor(500);await p.press('لاحقًا');await p.at(2,7);await page.clock.runFor(500);await DECIDE[1][1](page,p);await p.result.waitFor();
 assert.equal(await plain(p.sheet.locator('.pass-left')),'بقي 6، منها 1 لاحقًا');assert.equal(await plain(p.line),'6 قرارات بانتظارك المرور مفتوح بجانب الصفحة · بقي 6، منها 1 لاحقًا');assert.equal(await p.start.count(),0);
 await page.waitForFunction(()=>{const [a,b]=['#sheet','[data-pass-line]'].map(x=>document.querySelector(x).getBoundingClientRect());return b.width&&a.right<=b.left+1;});
 // Another record from the home page takes its place: the pass is over, and the line is as it was.
 await page.locator('[data-home-order] [data-action=order],[data-action=order][data-value]').first().click();await p.sheet.locator('.order-sheet').waitFor();await p.start.waitFor();assert.equal(await p.strip.count(),0);
 await page.keyboard.press('Escape');await sheetIsShut(page);
 await page.setViewportSize({width:1024,height:768});await p.start.click();await p.at(1,6);assert.equal(await p.sheet.evaluate(e=>e.matches('.docked')),false);
});

test('from the keyboard: no movement, the title and the result are read, and the way back ends on the line',async t=>{
 const page=await go(t,{size:DESK}),p=parts(page);await p.start.waitFor();
 await page.evaluate(()=>{window.moves=[];document.querySelector('#sheet').addEventListener('animationstart',e=>window.moves.push(e.animationName),true);});
 await p.start.focus();await page.keyboard.press('Enter');await p.at(1,7);assert.equal(await focused(page),'sheet-title');await page.clock.runFor(500);
 const moves=()=>page.evaluate(()=>window.moves.splice(0).filter(n=>/^(pass|record|sheet)-/.test(n)));assert.deepEqual(await moves(),[]);
 await p.sheet.getByRole('button',{name:'لاحقًا'}).press('Enter');await p.at(2,7);assert.equal(await focused(page),'sheet-title');assert.match(await p.sheet.locator('.live-said').or(page.locator('.live-said')).first().textContent(),/2 من 7/);await page.clock.runFor(500);assert.deepEqual(await moves(),[]);
 // The same step with the pointer has its movement, once.
 await p.press('لاحقًا');await p.at(3,7);await page.waitForTimeout(60);assert.ok((await moves()).includes('pass-in'));
 await page.keyboard.press('Escape');await sheetIsShut(page);await backAt(page,'[data-action=pass-start]');
 await moves();await page.emulateMedia({reducedMotion:'reduce'});await p.start.click();await p.at(1,7);await page.clock.runFor(500);await p.press('لاحقًا');await p.at(2,7);await page.waitForTimeout(60);assert.deepEqual(await moves(),[]);
});

const LIMITED=[
 ['decisions',1,'قرار واحد بانتظارك منذ 3 ساعات ابدأ',['202']],['captain-requests',2,'قراران بانتظارك أقدمهما منذ 10 ساعات ابدأ',['#2','#3']],['finance',2,'قراران بانتظارك أقدمهما منذ 10 ساعات ابدأ',['#2','#3']],
 ['orders',2,'قراران بانتظارك أقدمهما منذ 20 ساعة ابدأ',['201','203']],['pickups',1,'قرار واحد بانتظارك منذ يوم ابدأ',['رنا 1']],
];
for(const [section,n,said,titles] of LIMITED)test(`an account that writes «${section}» alone has its own decisions and no others`,async t=>{
 const page=await go(t,{setup:world,arg:{access:{role:'staff',perms:['console:'+section+':write','console:home:read']}}}),p=parts(page);
 await p.start.waitFor();assert.equal(await plain(p.line),said);await p.start.click();
 for(const [i,title] of titles.entries()){await p.at(i+1,n);assert.ok((await plain(p.title)).includes(title),title);await page.clock.runFor(500);
  const x=DECIDE.find(d=>({decisions:'question',pickups:'pickup',orders:i?'order':'price'}[section]||(i?'expense':'payment'))===d[0]);
  // Its home page has not read the areas, so no captain is named before she chooses: she takes one from the list, as in her section.
  if(x[0]==='order'){await p.press('إسناد لكابتن');const list=page.locator('dialog.nc-captains');await list.getByText('سامي').click();await list.getByRole('button',{name:/^إسناد/}).click();}
  else await x[1](page,p);
  await p.result.getByText(x[2]).waitFor();const {p_request,...sent}=(await calls(page,x[3])).at(-1);assert.deepEqual(sent,x[0]==='order'?{p_items:[{order_id:uuid(203),captain_id:uuid(1)}],p_reason:null}:x[4]);await page.clock.runFor(500);await p.press('التالي');}
 await p.sheet.locator('.pass-end').waitFor();assert.equal((await written(page)).length,n);await p.press('العودة إلى الرئيسية');await sheetIsShut(page);await p.line.getByText('لا قرارات تنتظر الآن').waitFor();
});

test('an account that decides none of it has no line, and reads nothing for one',async t=>{
 const page=await go(t,{setup:world,arg:{access:{role:'staff',perms:['console:home:read','console:orders:read','console:decisions:read','console:teams:write','console:pickups:read','console:captain-requests:read']}}});
 await page.getByText('قوائم العمل المتاحة').waitFor();await page.clock.runFor(1000);assert.equal(await page.locator('[data-pass-line]').count(),0);
 for(const name of ['admin_decisions','admin_captain_payment_requests','earnings_admin_pickups','admin_order_directory'])assert.deepEqual(await calls(page,name),[],name);
});

test('the right to a decision is lost during the pass: its kind leaves, and the rest goes on',async t=>{
 const page=await go(t),p=parts(page);await p.start.click();await p.until(5,7);await page.evaluate(()=>{failing.admin_decide_captain_payment_request={code:'PT403',message:'تأكيد الدفعات والمصاريف خارج صلاحيات الحساب'};});
 await p.press('اعتماد');await p.press('تأكيد خصم 300,000 ل.س');await p.sheet.locator('[data-pass=result]').getByText('هذا القرار لم يعد من صلاحيات الحساب').waitFor();
 await p.at(5,6);await page.clock.runFor(500);await p.press('التالي');await p.at(6,6);assert.match(await plain(p.title),/202/);assert.equal(await page.evaluate(()=>asked[1].status),'pending');
});

test('nothing waits; and what is followed up from the end opens its list',async t=>{
 const none=()=>{members.length=0;priceRequests.length=0;asked.length=1;decisions.length=0;window.cash.length=1;},setup=new Function('more',`(${world})(more);(${none})();`);
 const page=await go(t,{setup,arg:{}}),p=parts(page);await p.start.waitFor();await p.start.click();await p.at(1,1);await page.clock.runFor(500);await p.press('إسناد إلى سامي');await p.result.waitFor();await page.clock.runFor(500);await p.press('التالي');
 const end=p.sheet.locator('.pass-end');await end.waitFor();assert.equal(await plain(p.line),'لا قرارات تنتظر الآن المرور مفتوح');await page.clock.runFor(500);
 await end.getByRole('button',{name:/كباتن عليهم مستحقات/}).click();await page.waitForFunction(()=>location.hash==='#finance');assert.equal(await p.sheet.evaluate(e=>e.open),false);
});

test('the evening: the pass first, the way to the rest of the day under it',async t=>{
 const setup=new Function('more',`(${world})(more);window.balances=[{captain_id:id(1),name:'سامي',balance:50000,shipping_balance:0}];`),page=await go(t,{setup,time:{time:new Date('2026-12-20T15:30:00Z')},arg:{}}),p=parts(page);
 await p.start.waitFor();await page.locator('.evening-line').getByText('كابتن واحد معه نقد الآن').waitFor();const [a,b]=[await p.line.boundingBox(),await page.locator('.evening-line').boundingBox()];assert.ok(a.y+a.height<=b.y+1);
 assert.deepEqual(await weakText(page,'.pass-line,.evening-line'),[]);
});

test('from 320 px and at 200% text nothing is cut, covered or too small to press',async t=>{
 for(const [width,root] of [[320,''],[390,''],[390,'200%']]){
  const page=await go(t,{size:{width,height:700}}),p=parts(page);await p.start.waitFor();if(root)await page.addStyleTag({content:`html{font-size:${root}!important}`});
  const fits=async where=>{await page.evaluate(()=>Promise.all(document.querySelector('#sheet').getAnimations({subtree:true}).filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))));assert.deepEqual(await page.evaluate(()=>{const s=document.querySelector('#sheet'),foot=s.querySelector('.sheet-footer')?.getBoundingClientRect(),low=[...s.querySelectorAll('.sheet-footer button,[data-pass] button')].filter(b=>b.getClientRects().length&&(b.getBoundingClientRect().height<44||b.getBoundingClientRect().left<0||b.getBoundingClientRect().right>innerWidth||b.scrollWidth>b.clientWidth+1||b.closest('.sheet-footer')&&b.getBoundingClientRect().height>1.9*Math.max(48,24+parseFloat(getComputedStyle(b).fontSize)*1.6))).map(b=>b.textContent);
   return [document.documentElement.scrollWidth-innerWidth>0,s.scrollWidth-s.clientWidth>0,foot?foot.bottom>innerHeight+1:false,low];}),[false,false,false,[]],where);};
  assert.equal(await p.line.evaluate(e=>e.scrollWidth>e.clientWidth||e.querySelector('button').getBoundingClientRect().height<44),false);
  await p.start.click();for(let i=1;i<=7;i++){await p.at(i,7);await page.clock.runFor(500);await fits(width+' '+root+' '+i);await p.press('لاحقًا');}
  await p.sheet.locator('.pass-end').waitFor();await fits(width+' end');
 }
});

test('the strip, the results and the end are readable in every style',async t=>{
 const page=await go(t),p=parts(page);await p.start.waitFor();assert.deepEqual(await weakText(page,'.pass-line'),[]);await p.start.click();await p.at(1,7);await page.clock.runFor(500);
 await page.evaluate(()=>{priceRequests[0].status='approved';});for(let i=1;i<=2;i++){await p.at(i,7);await page.clock.runFor(500);await p.press('لاحقًا');}
 await p.sheet.locator('[data-pass=result]').waitFor();assert.deepEqual(await weakText(page,'.pass-strip,.pass-result,#sheet .sheet-footer'),[]);
 for(let i=3;i<=7;i++){await p.at(i,7);await page.clock.runFor(500);await p.press(i===3?'التالي':'لاحقًا');}
 await p.sheet.locator('.pass-end').waitFor();assert.deepEqual(await weakText(page,'.pass-end,#sheet .sheet-footer'),[]);
});
