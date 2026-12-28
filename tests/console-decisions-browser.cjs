// Decisions one after another (console-decisions.js): price requests, cash requests, memberships and additional teams. The line of
// the home page opens the first that waits, the oldest first; the facts and the decision stand on one screen, «التالي» after it.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {open,weakText,DESK,PHONE,uuid}=require('./console-live-harness.cjs');
// The records of a synthetic server, in the shapes of its functions.
const world=access=>{
 if(access)Object.assign(window,{access});
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),refuse=(message,code)=>Promise.reject(Object.assign(Error(message),{code}));
 window.priceRequests=[{n:101,was:265,now:255,why:'<i>علبة مفتوحة</i>',at:'2026-12-19T08:00:00Z'},{n:102,was:265,now:290,why:'قطعة زيادة',at:'2026-12-20T08:00:00Z'},{n:103,was:265,now:165,why:'وعد بحسم',at:'2026-12-21T08:00:00Z'}]
  .map((r,i)=>({id:id(3000+i),order_id:id(r.n),status:'pending',old_total:r.was,new_total:r.now,reason:r.why,created_at:r.at})).reverse();
 const cash=(n,at,more)=>({id:id(3100+n),request_no:n,name:'صاحبة '+n,phone:'093300000'+n,recipient_name:'صاحبة '+n,recipient_phone:'093300000'+n,amount:1000*n,fee:50,net:1000*n-50,area:'المزة',province:'دمشق',status:'pending',captain:null,captain_id:null,stage:null,requested_at:at,events:[],...more});
 window.cash=[cash(4,'2026-12-20T10:00:00Z',{captain:'سامي',captain_id:id(1),stage:'no_answer',stage_note:'لم تجب مرتين'}),cash(3,'2026-12-20T09:00:00Z'),cash(2,'2026-12-20T08:00:00Z',{captain:'سامي',captain_id:id(1)}),cash(1,'2026-12-19T08:00:00Z')];
 const T1=id(3200),T2=id(3201);
 window.members=[{id:id(3302),name:'هبة',phone:'0934000011',team_id:T2,status:'pending',requested_at:'2026-12-20T08:00:00Z'},{id:id(3301),name:'سارة',phone:'0934000010',team_id:T1,status:'pending',requested_at:'2026-12-18T08:00:00Z'}];
 window.asked=[{id:id(3401),name:'النخبة',join_code:'864200',margin:5,supervisor:'لمى',base_team:'الياسمين',teams:2,pinned:{manager_name:'رنا'},status:'pending',created_at:'2026-12-18T08:00:00Z'},{id:id(3402),name:'الربيع',join_code:'864201',margin:7,supervisor:'نور',base_team:'الورد',teams:1,pinned:{manager_name:'رنا'},status:'pending',created_at:'2026-12-19T08:00:00Z'}];
 const teams=[{id:T1,name:'الياسمين',join_code:'YAS',active:true,default_margin:5},{id:T2,name:'الورد',join_code:'WRD',active:false,default_margin:5}];
 const ready=setInterval(()=>{if(!window.server)return;clearInterval(ready);server.leadership={team_requests:2,applications:0,escalations:0,full_teams:0,near_teams:0};
  server.attention=[{id:'pricing',tone:'amber',count:3,amount:85,oldest:'2026-12-19T08:00:00Z',route:'orders',filter:{statuses:['pricing']}},{id:'withdrawals',tone:'amber',count:4,amount:10000,oldest:'2026-12-19T08:00:00Z',route:'rewards'},{id:'memberships',tone:'blue',count:2,oldest:'2026-12-18T08:00:00Z',route:'teams'}];},0);
 const order=args=>{const o=server.orders.find(x=>x.id===args.p_order),r=priceRequests.find(x=>x.order_id===o.id);return {...o,source:o.order_source,items:[{id:'i1',product_id:id(11),name:'زيت',qty:3,unit_price:60,list_price:60,line_total:180}],
  breakdown:{items_total:260,delivery_fee:5,total:o.total,product_value:210,cost:80,supervisor:21,marketer:29,manager:4,deputy:0,company_net:125},events:[],ledger:[],can:{},price_requests:r?[{status:r.status,old_total:r.old_total,new_total:r.new_total,reason:r.reason,at:r.created_at}]:[]};};
 // window.once={function:message}: what the next call of it answers instead; 'lost' takes the answer away and keeps what it did.
 const once=(name,run)=>args=>{const said=window.once?.[name];if(said){delete window.once[name];if(said!=='lost')return refuse(said);run(args);return Promise.reject(Object.assign(Error('Failed to fetch'),{code:''}));}return run(args)??null;};
 const settle=(list,args,status,why)=>{const x=list.find(r=>r.id===args.p_id);if(x.status!=='pending')throw Object.assign(Error(why),{code:'P0001'});x.status=status;};
 const guard=run=>args=>{try{return run(args);}catch(e){return refuse(e.message,e.code);}};
 window.replies={admin_order_details:order,console_section_data:()=>({captains:[],warehouses:[]}),
  commerce_admin_data:()=>({categories:[],provinces:[{id:id(900),name:'دمشق',active:true}],areas:[],audit:[],teams,memberships:window.members,media:[],settings:{}}),
  earnings_admin_pickups:()=>{const requests=window.cash.filter(w=>w.status==='pending');return {total:requests.length,requests,captains:[{id:id(1),name:'سامي'},{id:id(2),name:'نور'}],provinces:[],filters:{status:'pending'},counts:{all:4,pending:requests.length,unassigned:requests.filter(w=>!w.captain_id).length,pending_amount:0,pending_net:0,paid:0,rejected:0,cancelled:0}};},
  admin_user_details:args=>{const m=members.find(x=>x.id===args.p_id),t=teams.find(x=>x.id===m.team_id);return {...m,role:'marketer',user_id:'u'+m.id,province:'دمشق',team:{id:t.id,name:t.name,code:t.join_code,active:t.active,supervisor:'لمى',supervisor_phone:'0911000083'},orders:{}};},
  admin_team_requests:()=>window.asked.filter(q=>q.status==='pending'),
  decide_price_request:once('decide_price_request',guard(args=>settle(priceRequests,args,args.p_approve?'approved':'rejected','تم البتّ في هذا الطلب مسبقاً'))),
  earnings_admin_withdrawal:once('earnings_admin_withdrawal',guard(args=>settle(window.cash,args,args.p_paid?'paid':'rejected','تمت معالجة طلب السحب سابقاً'))),
  earnings_admin_assign_withdrawal:once('earnings_admin_assign_withdrawal',args=>{Object.assign(window.cash.find(w=>w.id===args.p_id),{captain_id:args.p_captain,captain:'نور',stage:null});}),
  admin_approve_marketer_membership:once('admin_approve_marketer_membership',args=>{members.find(m=>m.id===args.p_member).status='approved';}),
  admin_team_request_decide:once('admin_team_request_decide',guard(args=>{const q=asked.find(x=>x.id===args.p_id);if(q.status!=='pending'){if(q.key===args.p_key)return {status:q.status};throw Object.assign(Error('سبق اتخاذ قرار في هذا الطلب'),{code:'P0001'});}Object.assign(q,{status:args.p_approve?'approved':'rejected',key:args.p_key});return {status:q.status};}))};
};
const sent=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).map(c=>c[1]),name);
const parts=page=>{const sheet=page.locator('#sheet');return {sheet,title:sheet.locator('#sheet-title'),at:sheet.locator('.queue-at'),body:sheet.locator('.sheet-body'),bar:name=>sheet.locator('.sheet-footer').getByRole('button',{name,exact:true}),
 async more(name){const here=this.bar(name);if(await here.isVisible())return here.click();await this.bar('إجراءات أخرى').click();await page.locator('#order-more').getByRole('button',{name,exact:true}).click();}};};
const plain=async at=>(await at.textContent()).replace(/[\u2066-\u2069]/g,'').replace(/\s+/g,' ');
// The words of a decision that waits: none of them stands once it is taken.
const PENDING=/المطلوب|بعد الموافقة|عند التسليم|الخادم|يمكن (?:رفض|تفعيله)|ما لا يُفعَّل|قبل القبول|عند القرار/;
// A part of the body that no footer covers.
const stands=(sheet,part)=>sheet.locator(part).evaluate(e=>{const b=e.getBoundingClientRect(),f=document.querySelector('#sheet .sheet-footer').getBoundingClientRect(),h=document.querySelector('#sheet .sheet-head').getBoundingClientRect();if(b.bottom>f.top+1||b.top<Math.min(h.bottom,f.top-b.height)-1)throw Error(`${b.top}–${b.bottom} between ${h.bottom} and ${f.top}`);});
const line=(page,id)=>page.locator(`[data-action^="attention"][data-value="${id}"]`).first();

for(const [name,size] of [['desktop',DESK],['phone',PHONE]])test(`${name}: the line of the home page opens the oldest price request, and the order stays one press away`,async t=>{
 const page=await open(t,'home',{size,setup:world}),{sheet,title,at,body,bar,...q}=parts(page);q.bar=bar;
 await line(page,'pricing').click();await title.getByText('101').waitFor();
 assert.equal(await at.textContent(),'1 من 3');assert.equal(new URL(page.url()).hash,'#home','it stands over the home page');
 // Everything the decision needs is on the first screen, the buttons with it.
 for(const words of ['265','255','علبة مفتوحة','زبون 101','سامي','ميرا','ربح المسوّقة'])assert.ok((await body.textContent()).includes(words),words);
 assert.equal(await body.locator('i:not(:empty)').count(),0,'the reason is text');
 assert.deepEqual(await page.evaluate(()=>{const box=document.querySelector('#sheet .decision-facts').getBoundingClientRect(),foot=document.querySelector('#sheet .sheet-footer').getBoundingClientRect();return [box.top<innerHeight/2,foot.bottom<=innerHeight+1,document.querySelector('#sheet').scrollWidth-document.querySelector('#sheet').clientWidth];}),[true,true,0]);
 // The whole order, and Back to the same decision.
 await body.getByRole('button',{name:'فتح الطلب'}).click();await sheet.locator('.order-sheet').waitFor();
 await page.goBack();await at.getByText('1 من 3').waitFor();
 await bar('موافقة على التعديل').click();await sheet.locator('#queue-form').getByText('10').first().waitFor();
 // A note that may be left out takes no focus, so no keyboard covers a phone: the step is in sight and its button is next.
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.action),'queue-sure');await stands(sheet,'#queue-form');
 await bar('موافقة').click();
 await body.getByText('اعتُمد تعديل السعر').waitFor();
 // What is shown is the result, and nothing of what waited.
 assert.match(await plain(body),/الإجمالي الآن.*255/);assert.match(await plain(body),/ربح المسوّقة من الطلب ?19 /);assert.doesNotMatch(await plain(body),PENDING);
 assert.deepEqual(await sent(page,'decide_price_request'),[{p_id:uuid(3000),p_approve:true,p_note:null}]);
 // A higher total on an order of a marketer can only be refused: the queue says why and offers that alone.
 await bar('التالي').click();await at.getByText('2 من 3').waitFor();await body.getByText('زيادة السعر على طلب مسوّقة غير معتمدة').waitFor();
 assert.equal(await sheet.getByRole('button',{name:'موافقة على التعديل'}).count(),0);
 await bar('رفض التعديل').click();await sheet.locator('[name=note]').fill('غير معتمدة');await bar('رفض التعديل').click();await body.getByText('رُفض تعديل السعر').waitFor();
 assert.match(await plain(body),/الإجمالي ?265.*لم يتغير/);assert.match(await plain(body),/سبب الرفض ?غير معتمدة/);assert.doesNotMatch(await plain(body),PENDING);
 assert.deepEqual((await sent(page,'decide_price_request')).at(-1),{p_id:uuid(3001),p_approve:false,p_note:'غير معتمدة'});
 // More than her profit: the server would refuse it, and it is said before the press.
 await bar('التالي').click();await at.getByText('3 من 3').waitFor();await body.getByText('أكبر من ربح المسوّقة').waitFor();assert.equal(await sheet.getByRole('button',{name:'موافقة على التعديل'}).count(),0);
 await page.evaluate(()=>{window.once={decide_price_request:'lost'};});
 await bar('رفض التعديل').click();await bar('رفض التعديل').click();await body.getByText('لم يصل جواب الخادم').waitFor();
 await bar('إعادة المحاولة').click();await body.getByText('انتهت').or(body.getByText('بُتّ في 3 طلبات')).first().waitFor();
 assert.match(await body.textContent(),/القرار مسجّل على الخادم/);assert.match(await body.textContent(),/بُتّ في 3 طلبات/);
});

test('cash requests: only those that wait for the administration, the oldest first, given to a captain, paid or refused',async t=>{
 const page=await open(t,'home',{setup:world}),{sheet,title,at,body,bar}=parts(page);
 await line(page,'withdrawals').click();await title.getByText('صاحبة 1').waitFor();
 assert.equal(await at.textContent(),'1 من 3');await body.getByText('مع الكباتن الآن').waitFor();
 await bar('إسناد لكابتن').click();await bar('إسناد').click();await sheet.getByText('يلزم اختيار الكابتن أولًا.').waitFor();
 assert.deepEqual(await sent(page,'earnings_admin_assign_withdrawal'),[]);
 await sheet.locator('[name=captain_id]').selectOption({label:'نور'});await bar('إسناد').click();await body.getByText('أُسند الطلب').waitFor();
 assert.match(await plain(body),/الإسناد ?الكابتن نور/);
 assert.deepEqual(await sent(page,'earnings_admin_assign_withdrawal'),[{p_id:uuid(3101),p_captain:uuid(2)}]);
 await bar('التالي').click();await title.getByText('صاحبة 3').waitFor();
 await bar('صرف من المكتب').click();await sheet.locator('#queue-form').getByText('مخصوم من الرصيد').waitFor();await bar('تأكيد الصرف').click();await body.getByText('سُجّل صرف المبلغ').waitFor();assert.match(await plain(body),/صافي الاستلام/);assert.doesNotMatch(await plain(body),PENDING);
 // Hers came back from the captain: his note stands with it, and a refusal wants its reason.
 await bar('التالي').click();await title.getByText('صاحبة 4').waitFor();await body.getByText('لم تجب مرتين').waitFor();await bar('إعادة الإسناد').waitFor();
 await bar('رفض الطلب').click();await bar('رفض الطلب').click();await sheet.getByText('يلزم كتابة السبب أولًا.').waitFor();
 await sheet.locator('[name=note]').fill('طلبت الإلغاء');await bar('رفض الطلب').click();await body.getByText('بُتّ في 3 طلبات').waitFor();
 assert.deepEqual(await sent(page,'earnings_admin_withdrawal'),[{p_id:uuid(3103),p_paid:true,p_note:null},{p_id:uuid(3104),p_paid:false,p_note:'طلبت الإلغاء'}]);
});

for(const height of [640,700])test(`a cash request on a phone of 320 by ${height}: the amount, the fee and the net are on the first screen`,async t=>{
 const page=await open(t,'home',{size:{width:320,height},setup:world}),{sheet,title,body}=parts(page);
 await line(page,'withdrawals').click();await title.getByText('صاحبة 1').waitFor();
 assert.deepEqual((await body.locator('.transfer-facts dt').allTextContents()).slice(0,3),['كامل المبلغ','أجرة القبض المحفوظة','الصافي عند التسليم']);
 await stands(sheet,'.transfer-facts>div:nth-child(3)');
});

test('every word and mark of a decision can be read, in every style: before it, in its step, taken and refused',async t=>{
 const page=await open(t,'home',{setup:world}),{title,at,body,bar}=parts(page),read=async words=>assert.deepEqual(await weakText(page,'#sheet :is(.sheet-head,.queue-body,.sheet-footer)'),[],words);
 await line(page,'pricing').click();await title.getByText('101').waitFor();await read('the facts');
 await bar('موافقة على التعديل').click();await page.locator('#queue-form').waitFor();await read('the step');
 await bar('موافقة').click();await body.getByText('اعتُمد تعديل السعر').waitFor();await read('taken');
 await bar('التالي').click();await at.getByText('2 من 3').waitFor();await bar('رفض التعديل').click();await bar('رفض التعديل').click();await body.getByText('رُفض تعديل السعر').waitFor();await read('refused');
});

test('memberships: activated by the team that was read, and never refused from here',async t=>{
 const page=await open(t,'home',{setup:world}),{sheet,title,at,body,bar}=parts(page);
 await line(page,'memberships').click();await title.getByText('سارة').waitFor();assert.equal(await at.textContent(),'1 من 2');
 for(const words of ['الياسمين','YAS','لمى'])assert.ok((await body.textContent()).includes(words),words);
 assert.equal(await sheet.getByRole('button',{name:/رفض/}).count(),0);
 await bar('تفعيل العضوية').click();await sheet.locator('#queue-form').getByText('الياسمين').waitFor();await bar('تفعيل العضوية').click();await body.getByText('فُعّلت عضوية «سارة»').waitFor();assert.doesNotMatch(await plain(body),PENDING);
 assert.deepEqual(await sent(page,'admin_approve_marketer_membership'),[{p_member:uuid(3301),p_expected_team:uuid(3200)}]);
 // A team that is stopped takes nobody in: said, with no button that the server would refuse.
 await bar('التالي').click();await title.getByText('هبة').waitFor();await body.getByText('الفريق موقوف').waitFor();assert.equal(await sheet.getByRole('button',{name:'تفعيل العضوية'}).count(),0);
});

test('additional teams: the same key after a lost answer, the reason of a refusal, and the row opens its own',async t=>{
 const page=await open(t,'home',{setup:world}),{sheet,title,at,body,bar}=parts(page);
 await line(page,'team-requests').click();await title.getByText('النخبة').waitFor();assert.equal(await at.textContent(),'1 من 2');
 await page.evaluate(()=>{window.once={admin_team_request_decide:'lost'};});
 await bar('قبول الفريق').click();await sheet.locator('[name=note]').fill('بالتوفيق');await bar('قبول وإنشاء الفريق').click();await body.getByText('لم يصل جواب الخادم').waitFor();
 await bar('إعادة المحاولة').click();await body.getByText('864200').first().waitFor();await bar('التالي').waitFor();assert.doesNotMatch(await plain(body),PENDING);
 const [first,again]=await sent(page,'admin_team_request_decide');assert.equal(first.p_key,again.p_key);assert.deepEqual([again.p_approve,again.p_note],[true,'بالتوفيق']);
 await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#sheet').open);
 await page.evaluate(()=>{location.hash='#teams';});await page.locator('[data-action="team-tab"][data-value="requests"]').click();
 await page.locator('#team-requests').getByRole('button',{name:'القرار'}).click();await title.getByText('الربيع').waitFor();
 // Decided by another account meanwhile: the word of the server for it is known, and nothing is sent twice.
 await page.evaluate(()=>{window.once={admin_team_request_decide:'سبق اتخاذ قرار في هذا الطلب'};});
 await bar('رفض الطلب').click();await sheet.locator('[name=note]').fill('الاسم مكرر');await bar('رفض الطلب').click();await body.getByText('بُتّ فيه من حساب آخر').waitFor();
});

test('an account that only reads has no way in, and one limited to the pickups decides there',async t=>{
 const reads=await open(t,'pickups',{setup:world,arg:{role:'staff',perms:['console:pickups:read']}});
 await reads.locator('[data-pickup-row],.pickup-row').first().waitFor();assert.equal(await reads.getByRole('button',{name:'البتّ فيها واحدًا بعد آخر'}).filter({visible:true}).count(),0);
 const writes=await open(t,'pickups',{setup:world,arg:{role:'staff',perms:['console:pickups:write']}}),{title,at,bar}=parts(writes);
 await writes.getByRole('button',{name:'البتّ فيها واحدًا بعد آخر'}).click();await title.getByText('صاحبة 1').waitFor();assert.equal(await at.textContent(),'1 من 3');assert.ok(await bar('إسناد لكابتن').isVisible());
});

test('what cannot be read is said, and nothing opens over the home page',async t=>{
 const page=await open(t,'home',{setup:world});await line(page,'team-requests').waitFor();
 await page.evaluate(()=>{window.replies.admin_team_requests=()=>Promise.reject(Object.assign(Error('Failed to fetch'),{code:''}));});
 await line(page,'team-requests').click();await page.locator('#toast,.toast').getByText(/تعذّر|لم يصل|الاتصال/).first().waitFor();
 assert.equal(await page.evaluate(()=>document.querySelector('#sheet').open),false);assert.equal(await line(page,'team-requests').isEnabled(),true);
});

test('the lists start the same queue: the priced orders and the members who wait',async t=>{
 const page=await open(t,'orders',{setup:world}),{sheet,title}=parts(page);
 await page.locator('.orders-panel').waitFor();assert.equal(await page.getByRole('button',{name:'البتّ فيها واحدًا بعد آخر'}).count(),0,'only beside what waits');
 await page.evaluate(()=>document.querySelector('[data-action="order-status"][data-value="pricing"]').click());
 await page.getByRole('button',{name:'البتّ فيها واحدًا بعد آخر'}).click();await title.getByText('101').waitFor();
 await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#sheet').open);
 await page.waitForFunction(()=>document.activeElement?.dataset.action==='decide');
 // In the order itself the decision stands right under its state.
 await page.locator('[data-action="order"]').first().waitFor();await page.evaluate(id=>{const b=document.createElement('button');b.dataset.action='order';b.dataset.value=id;document.querySelector('#page').append(b);b.click();},uuid(101));
 await sheet.locator('.price-request').waitFor();
 assert.ok(await sheet.locator('.price-request').evaluate(e=>e.getBoundingClientRect().bottom<innerHeight-60&&!!(e.compareDocumentPosition(document.querySelector('#sheet .order-first'))&Node.DOCUMENT_POSITION_FOLLOWING)));
 await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#sheet').open);
 await page.evaluate(()=>{location.hash='#teams';});await page.locator('[data-action="team-tab"][data-value="memberships"]').click();
 await page.getByRole('button',{name:'البتّ فيها واحدًا بعد آخر'}).click();await title.getByText('سارة').waitFor();
});
