// The order's page answers a caller from its first screen: where the order is, who has it, when it comes and how much she pays:
// node tests/console-order-answer-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,DESK,PHONE}=require('./console-live-harness.cjs');
const NOON={time:'2026-12-27T09:00:00Z'}; // a Sunday, noon in Damascus
const HOUR=36e5,uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const tidy=text=>text.replace(/\s+/g,' ').trim(),said=place=>place.evaluate(el=>el.innerText).then(tidy);
/** Opens «الطلبات» once its orders are as the test wants them. `change` runs in the page, over server.orders. */
async function orders(t,change,{size=DESK,arg,setup}={}){
 const page=await open(t,'home',{size,clock:NOON,...(setup?{setup}:{})});await page.locator('.nav-item,.tab-item').first().waitFor({state:'attached'});
 await page.evaluate(change,arg);
 await page.locator(':is(.nav-item,.tab-item)[href$="#orders"]').locator('visible=true').first().click();
 await page.locator(size.width>760?'[data-row-order]':'#page .order-card').first().waitFor();
 return page;
}
const show=async(page,n)=>{
 const row=page.locator(`[data-row-order="${uuid(n)}"]`).first();
 await (await row.evaluate(el=>el.nodeName==='TR')?row.locator('[data-action="order"]'):row).click();
 await page.locator('#sheet-title',{hasText:'#'+n}).waitFor();await page.locator('#sheet .order-shares').waitFor();
};
const answer=page=>page.getByTestId('order-answer');
/** The record stands still, at its top. */
const still=page=>page.waitForFunction(()=>!document.querySelector('#sheet').getAnimations({subtree:true}).some(a=>a.playState==='running'));

describe('the order answers a caller',{concurrency:2},()=>{
test('on a phone the status, the customer, the products and the captain are read without scrolling, and the bar holds the next action',async t=>{
 const page=await orders(t,()=>{
  const at=(o,more)=>Object.assign(server.order(o),more);
  at(160,{status:'in_delivery',customer_name:'عبد الرحمن محمد أبو الخير الطباع',products:[{name:'كريم الورد الدمشقي المرطب للبشرة',qty:2},{name:'زيت',qty:1}],
   postponed:{id:uuid(400),deliver_from:'2026-12-28T11:00:00Z',deliver_to:'2026-12-28T14:00:00Z',confirmed:false,reason:'no_answer',outcome:null,postpone_count:2,version:1}});
 },{size:PHONE});
 await show(page,160);await still(page);
 const sheet=page.locator('#sheet'),bar=await sheet.locator('.order-manage').boundingBox();
 const parts={status:sheet.locator('.detail-status'),answer:answer(page),customer:sheet.getByRole('link',{name:/^اتصال بالزبون/}),address:sheet.locator('.order-address'),
  products:sheet.locator('.order-goods li').last(),captain:sheet.getByRole('link',{name:'اتصال بالكابتن سامي'})};
 for(const [name,part] of Object.entries(parts)){const box=await part.boundingBox();assert.ok(box&&box.y>=0&&box.y+box.height<=bar.y,`${name} is above the bar: ${JSON.stringify(box)}, the bar at ${bar.y}`);}
 assert.equal(await sheet.evaluate(s=>s.scrollTop),0);
 assert.equal(await sheet.evaluate(s=>s.scrollWidth-s.clientWidth),0,'nothing sticks out');
 // The order she asks about is read in this order.
 const tops=await Promise.all([parts.status,parts.answer,parts.customer,parts.products,parts.captain,sheet.locator('.order-due')].map(async p=>(await p.boundingBox()).y));
 assert.deepEqual(tops,[...tops].sort((a,b)=>a-b));
 assert.ok(bar.y+bar.height<=PHONE.height&&bar.y>PHONE.height*.8,'at the foot of the screen');
 assert.deepEqual(await sheet.locator('.order-manage .button').locator('visible=true').allInnerTexts(),['تأكيد التسليم','إجراءات أخرى']);
 for(const box of await sheet.locator('.order-manage .button').locator('visible=true').evaluateAll(all=>all.map(el=>el.offsetHeight)))assert.ok(box>=48,box+' px');
 // The keyboard of the phone takes a third of the screen: the bar stands on what is left.
 await page.setViewportSize({width:PHONE.width,height:500});const low=await sheet.locator('.order-manage').boundingBox();
 assert.ok(low.y+low.height<=500&&low.y>300,JSON.stringify(low));
});

test('where it is, who has it, when it comes and how much she pays are said in words',async t=>{
 const page=await orders(t,hour=>{
  const now=Date.now(),at=ms=>new Date(now+ms).toISOString(),set=(n,more)=>Object.assign(server.order(n),{payment:{method:'cash',status:'due',delivery_mode:'street'}},more);
  set(160,{status:'in_delivery',captain_eta:at(5*hour)});
  set(159,{status:'assigned'});
  set(158,{status:'new',captain_id:null,captain:null,captain_phone:null});
  set(157,{status:'no_answer',captain_eta:at(-2*hour),payment:{method:'shamcash_cod',status:'due',delivery_mode:'street'}});
  set(156,{status:'delivered',status_at:at(-20*hour),delivered_at:at(-21*hour)});
  set(152,{status:'delivered',status_at:at(-17*hour),delivered_at:at(-17*hour)});
  set(155,{status:'cancelled',cancelled_by:'captain',status_at:at(-hour)});
  set(154,{status:'in_delivery',payment:{method:'shamcash_prepaid',status:'paid',delivery_mode:'street'},postponed:{id:uuid(400),deliver_from:at(26*hour),deliver_to:at(29*hour),confirmed:true,reason:'customer_request',postpone_count:1}});
  set(153,{status:'in_delivery',payment:undefined,postponed:undefined,customer_name:null,customer_phone:null,captain:null,products:[]});
 },{arg:HOUR});
 const says={
  160:'خرج للتوصيل مع الكابتن سامي. الوقت الذي حدّده الكابتن: اليوم الساعة 5. يدفع الزبون 265 ل.س نقدًا عند الاستلام.',
  159:'أُسند للكابتن سامي، ولم يخرج للتوصيل بعد. لم يُحدَّد وقت الوصول بعد. يدفع الزبون 265 ل.س نقدًا عند الاستلام.',
  158:'لم يُسند لكابتن بعد، فلا موعد للتوصيل. يدفع الزبون 265 ل.س نقدًا عند الاستلام.',
  157:'مع الكابتن سامي، ولم يرد الزبون في آخر محاولة. فات الوقت الذي حدّده الكابتن: اليوم الساعة 10. يدفع الزبون 265 ل.س بشام كاش عند الاستلام.',
  156:'سلّمه الكابتن سامي أمس الساعة 3. المبلغ عند التسليم 265 ل.س نقدًا.',
  // An evening says that it is one: «الساعة 7» alone could be the morning.
  152:'سلّمه الكابتن سامي أمس الساعة 7 مساءً. المبلغ عند التسليم 265 ل.س نقدًا.',
  155:'ألغاه الكابتن اليوم الساعة 11، ولن يُوصَّل.',
  154:'مع الكابتن سامي. مؤجل إلى الغد، من 2 إلى 5 الاثنين، 28 كانون الأول · مؤكد مع الزبون · سبب التأجيل: طلب الزبون دفع الزبون 265 ل.س مسبقًا، ولا يدفع شيئًا عند الاستلام.',
  // An older server, and an order with holes: still a sentence, and never an empty line.
  153:'خرج للتوصيل مع الكابتن سامي. لم يُحدَّد وقت الوصول بعد. يدفع الزبون 265 ل.س عند الاستلام.'};
 for(const [n,words] of Object.entries(says)){
  await show(page,Number(n));assert.equal(await said(answer(page)),words,'#'+n);
  for(const line of await answer(page).locator('p').allInnerTexts())assert.ok(line.trim(),'#'+n+' has no empty line');
  // What is asked for at the door is asked for only while it is owed: not once paid, delivered or cancelled.
  assert.equal(await page.locator('#sheet .order-due .total > b').innerText(),/يدفع الزبون/.test(words)&&!/لا يدفع/.test(words)?'المبلغ المطلوب من الزبون':'إجمالي الطلب','#'+n);
 }
 // The page stays open: the time passes, and then the day.
 await show(page,160);await page.clock.fastForward('06:00:00');
 await page.waitForFunction(()=>/فات الوقت الذي حدّده الكابتن: اليوم الساعة 5/.test(document.querySelector('.order-answer').textContent));
 assert.equal(await answer(page).locator('p',{hasText:'فات الوقت'}).evaluate(p=>p.hasAttribute('data-warn')),true);
 await page.clock.fastForward('08:00:00');
 await page.waitForFunction(()=>/فات الوقت الذي حدّده الكابتن: أمس الساعة 5/.test(document.querySelector('.order-answer').textContent));
});

test('the details of an order complete its first screen without moving a line of it',async t=>{
 for(const size of [DESK,PHONE]){
  const page=await orders(t,()=>{window.holdDetails=true;Object.assign(server.order(160),{products:[{name:'زيت',qty:3}],status:'in_delivery',note:'الاتصال قبل الوصول'});},{size});
  await page.locator(`[data-row-order="${uuid(160)}"]`).first().locator(size===PHONE?':scope':'[data-action="order"]').click();
  await page.waitForFunction(()=>window.answerDetails);await still(page);
  const words=()=>page.locator('#sheet').evaluate(s=>[...s.querySelectorAll('.detail-status *,.order-answer *,.order-first *,.order-manage *')].filter(n=>n.getClientRects().length&&[...n.childNodes].some(c=>c.nodeType===3&&c.data.trim())).map(n=>{const r=n.getBoundingClientRect();return [n.textContent.trim(),Math.round(r.x),Math.round(r.y)].join('|');}));
  const before=await words();for(const word of ['زيت','زبون 160','سامي','265 ل.س'])assert.ok(before.some(w=>w.startsWith(word+'|')),word+' is there before the details: '+before);
  await page.evaluate(()=>answerDetails());await page.locator('#sheet .order-shares').waitFor();
  const after=await words();for(const word of before)assert.ok(after.includes(word),word+' moved, or went');
  assert.ok(after.some(w=>w.startsWith('180 ل.س|')),'what the line costs came with them');
 }
});

test('the profits are folded, open again for whoever opened them, and are not there for whom the server gives none',async t=>{
 const page=await orders(t,()=>{});const sheet=page.locator('#sheet'),net=sheet.getByText('صافي الشركة من المنتجات'),fold=sheet.locator('.order-shares > summary');
 await show(page,160);await still(page);
 assert.equal(await net.isVisible(),false);assert.equal(await fold.innerText(),'الأرباح والحصص');
 await fold.click();await net.waitFor();
 await show(page,159);await net.waitFor();
 await page.reload();await page.locator('[data-row-order]').first().waitFor();await show(page,160);await net.waitFor();
 // Another account on the same browser has not opened them.
 assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('order-shares'))),['naturecare-console-order-shares:f0000000-0000-4000-8000-123456789012']);
 await fold.click();await net.waitFor({state:'hidden'});await show(page,159);assert.equal(await net.isVisible(),false,'and folded again');
 // The details could not be read: nothing folded over nothing.
 await page.evaluate(()=>{window.replies={admin_order_details:()=>null};});
 await page.locator(`[data-row-order="${uuid(158)}"] [data-action="order"]`).click();await sheet.locator('#sheet-title',{hasText:'#158'}).waitFor();
 await page.waitForFunction(()=>!document.querySelector('#sheet .order-late'));
 assert.equal(await sheet.locator('.order-shares').count(),0);
});

test('an account that may not read the cost sees the shares without it: no line, no column and no zero in its place',async t=>{
 // The answers of the server for an account with the cost and for one without it: the same fields, the three figures null.
 const change=sees=>{
  const hide=o=>sees?o:{...o,...'company_amount' in o?{company_amount:null}:{},...'company_net' in o?{company_net:null}:{},...'cost' in o?{cost:null}:{}};
  // No order brings the company's amount to who may not read it, so the column is hers alone.
  if(!sees)for(const o of server.orders)o.company_amount=null;
  Object.assign(server.order(160),hide({company_amount:231}),{marketer_profit:29});
  // A direct order has no marketer, so without the company's amount there is nothing to say of it.
  Object.assign(server.order(159),hide({company_amount:260}),{marketer_profit:null,marketer:null,order_source:'operations'});
  const item=(id,name,qty,cost)=>hide({id,product_id:id,name,qty,unit_price:60,line_total:60*qty,admin_price:50,supervisor_share:5,marketer_price:55,marketer_profit:5,cost,manager_share:1,deputy_share:.5});
  window.replies={admin_order_details:({p_order})=>({...server.orders.find(o=>o.id===p_order),items:[item('i1','زيت',3,20),item('i2','ورد',1,null)],price_requests:[],events:[],ledger:[],can:{},
   can_view_profit_balances:false,profits:[{role:'marketer',name:'ميرا',profit:29}],
   breakdown:hide({items_total:260,delivery_fee:5,total:265,product_value:210,cost:80,supervisor:21,marketer:29,manager:4,deputy:2,company_net:124})})};
 };
 for(const size of [DESK,PHONE])for(const sees of [true,false]){
  const page=await orders(t,change,{size,arg:sees}),row=n=>page.locator(`[data-row-order="${uuid(n)}"]`).first(),at=(size===DESK?'desk':'phone')+(sees?', with the cost':', without it');
  if(size===DESK){
   const head=await page.locator('.orders-table thead th').allInnerTexts(),cell=n=>row(n).locator('.order-amounts-cell').innerText().then(tidy);
   assert.ok(head.includes(sees?'الشركة والربح':'ربح المسوّقة')&&head.every(tidy),at+': '+head);
   assert.deepEqual([await cell(160),await cell(159)],sees?['الشركة 231 ل.س ربح المسوّقة 29 ل.س','الشركة 260 ل.س']:['29 ل.س','—'],at);
  }else assert.deepEqual([await row(160).locator('.order-card-amounts').allInnerTexts(),await row(159).locator('.order-card-amounts').allInnerTexts()].map(all=>all.map(tidy)),
   sees?[['الشركة 231 ل.س ربح المسوّقة 29 ل.س'],['الشركة 260 ل.س']]:[['ربح المسوّقة 29 ل.س'],[]],at);
  await show(page,160);await still(page);
  const shares=page.locator('#sheet .order-shares');await shares.locator('summary').click();await shares.locator('.breakdown').waitFor();
  const text=await said(shares),heads=await shares.locator('.order-lines').last().locator('th').allInnerTexts();
  for(const words of ['التكلفة','صافي الشركة من المنتجات','المبلغ الإجمالي للشركة'])assert.equal(text.includes(words),sees,at+': '+words);
  for(const words of ['قيمة المنتجات بسعر الإدارة 210 ل.س','حصة المشرفة الإجمالية 21 ل.س','ربح المسوّقة 29 ل.س','حصة مديرة المبيعات 4 ل.س','حصة نائبة المديرة 2 ل.س'])assert.ok(text.includes(words),at+': '+words+' in '+text);
  assert.ok(!/(^|\s)0 ل\.س|null|NaN|undefined/.test(text),at+': '+text);
  // Each row of the table has a cell under every heading; a product without a recorded cost says «—» only to who reads costs.
  assert.deepEqual(await shares.locator('.order-lines').last().locator('tbody tr').evaluateAll(all=>all.map(r=>r.cells.length)),[heads.length,heads.length],at);
  assert.deepEqual([heads.includes('التكلفة'),text.includes('—')],[sees,sees],at);
  assert.equal(await page.locator('#sheet').evaluate(s=>s.scrollWidth-s.clientWidth),0,at+': nothing sticks out');
 }
});

test('on a phone the other actions open behind one button, each with its question, and what cannot be undone stands last',async t=>{
 const page=await orders(t,()=>Object.assign(server.order(160),{status:'in_delivery'}),{size:PHONE}),sheet=page.locator('#sheet'),more=page.locator('#order-more');
 await show(page,160);await sheet.locator('[data-action=order-postpone]').waitFor({state:'attached'});await still(page);
 const opener=sheet.getByRole('button',{name:'إجراءات أخرى'}),opened=async()=>{await opener.click();await more.waitFor();await more.evaluate(m=>Promise.all(m.getAnimations().map(a=>a.finished)));};
 await opened();
 assert.deepEqual((await more.locator('.contact-choice').allInnerTexts()).map(tidy),['سجّل: لم يرد','سجّل: مغلق','سجّل: ملاحظة أخرى','كتابة ملاحظة','تغيير المسوّقة','تأجيل','تعديل الطلب','إسناد لكابتن آخر','إلغاء الطلب']);
 for(const h of await more.locator('.contact-choice').evaluateAll(all=>all.map(el=>el.offsetHeight)))assert.ok(h>=48,h+' px');
 const box=await more.boundingBox();assert.deepEqual([box.x,box.width,Math.round(box.y+box.height)],[0,PHONE.width,PHONE.height]);
 // A press beside it only closes it.
 await page.touchscreen.tap(190,20);await more.waitFor({state:'hidden'});assert.equal(await sheet.evaluate(s=>s.open),true);
 // One of them: its question, then the order in its new state, and the focus where the finger was.
 await opened();await more.getByRole('button',{name:'سجّل: لم يرد'}).click();await more.waitFor({state:'hidden'});
 await page.locator('#confirm').getByText('تغيير حالة الطلب #160').waitFor();await page.locator('#confirm [data-action="confirm-no"]').click();
 assert.equal(await opener.evaluate(b=>b===document.activeElement),true);
 // The order changes while the sheet is open: it offers what the order offers now.
 await opened();await page.evaluate(()=>{const o=server.order(160);o.status='delivered';o.delivered_at=new Date().toISOString();signal('orders','order',o.id);});
 await page.waitForFunction(()=>[...document.querySelectorAll('#order-more .contact-choice')].map(b=>b.innerText.trim()).join()==='كتابة ملاحظة,طلبات التبديل');
 await page.keyboard.press('Escape');await more.waitFor({state:'hidden'});assert.equal(await sheet.evaluate(s=>s.open),true);
 assert.deepEqual((await sheet.locator('.order-manage .button').locator('visible=true').allInnerTexts()).map(tidy),['تسجيل مرتجع (جزئي أو كامل)','إجراءات أخرى']);
});

test('beside the list every action is in the page, the next one in its bar, and none is offered twice',async t=>{
 const page=await orders(t,()=>{Object.assign(server.order(160),{status:'assigned'});Object.assign(server.order(159),{status:'cancelled'});Object.assign(server.order(158),{status:'returned'});for(const n of [157,156])Object.assign(server.order(n),{status:'new',captain_id:null,captain:null});server.order(156).area_id=null;}),sheet=page.locator('#sheet');
 const bar=async()=>(await sheet.locator('.order-manage .button').locator('visible=true').allInnerTexts()).map(tidy),rest=async()=>(await sheet.locator('.order-actions .button').locator('visible=true').allInnerTexts()).map(tidy);
 // «تأجيل» comes once the server said that it has the step.
 await show(page,160);await sheet.locator('[data-action=order-postpone]').waitFor();
 assert.deepEqual(await bar(),['سجّل: قيد التوصيل','تأجيل','تعديل الطلب','إسناد لكابتن آخر']);
 assert.deepEqual(await rest(),['سجّل: لم يرد','سجّل: مغلق','سجّل: ملاحظة أخرى','تأكيد التسليم','إلغاء الطلب','كتابة ملاحظة','تغيير المسوّقة']);
 await show(page,159);assert.deepEqual([await bar(),await rest()],[['استرجاع الطلب'],['كتابة ملاحظة']]);
 await show(page,158);assert.deepEqual([await bar(),await rest()],[['كتابة ملاحظة'],[]]);
 // It waits: for the captain of its area, or for any when its area has none.
 await show(page,157);assert.deepEqual(await bar(),['إسناد إلى سامي','تعديل الطلب','إسناد لكابتن آخر']);
 await show(page,156);assert.deepEqual(await bar(),['إسناد لكابتن','تعديل الطلب']);
});

test('an account that may only read the orders gets the whole answer and no empty bar',async t=>{
 for(const size of [DESK,PHONE]){
  const page=await orders(t,()=>Object.assign(server.order(160),{status:'in_delivery'}),{size,setup:()=>{window.access={role:'staff',perms:['console:home:read','console:orders:read']};}}),sheet=page.locator('#sheet');
  await show(page,160);
  assert.match(await said(answer(page)),/^خرج للتوصيل مع الكابتن سامي\./);
  await page.waitForFunction(()=>!document.querySelector('#sheet .order-manage').getClientRects().length);
  assert.equal(await sheet.locator('.order-actions').isVisible(),false);
  await sheet.getByRole('link',{name:'اتصال بالزبون زبون 160'}).waitFor();
 }
});
});
