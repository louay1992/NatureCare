// A new order while the customer is on the line (console-order-create.js, console-picker.js, wired in console-app.js): the phone
// comes first and brings what is known of her, the summary computes itself, and products and marketers are chosen by typing:
// node tests/console-order-call-browser.cjs
const assert=require('node:assert/strict');
const {withConsole,json}=require('./console-real-client.cjs');

const HER='0944123456',OTHER='0933000222',NEW='0955000111',MOVED='0966000444',ONE='0988000555',DAY=864e5;
const picture='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 8 8%22/%3E';
const data={categories:[],provinces:[{id:'p1',name:'دمشق',active:true},{id:'p2',name:'حلب',active:true}],
 areas:[{id:'a1',province_id:'p1',name:'المزة',delivery_fee:7,active:true,captain_id:'c1'},{id:'a2',province_id:'p1',name:'كفرسوسة',delivery_fee:9,active:true,captain_id:null},{id:'a3',province_id:'p2',name:'العزيزية',delivery_fee:11,active:true,captain_id:null}],
 audit:[],settings:{},teams:[{id:'t1',name:'فريق الورد',join_code:'ROSE7',active:true}],
 memberships:[{id:'m1',name:'رنا الخطيب',phone:'0991000001',status:'approved',team_id:'t1'},{id:'m2',name:'هبة منصور',phone:'0991000002',status:'approved',team_id:'t1'}],
 media:[{id:'g1',product_id:'x1',kind:'image',role:'card',url:picture}]};
const products=[{id:'x1',name:'كريم الورد',price:100,barcode:'6210000000017',active:true,app_published:true,marketer_profit_cap:20},{id:'x2',name:'ماسك الطين',price:60,active:true,app_published:true,marketer_profit_cap:20},{id:'x3',name:'زيت الأرغان',price:80,active:true,app_published:false,marketer_profit_cap:null}];
const quoted=body=>{const items=body.p_items.filter(i=>i.product_id).map(i=>{const p=products.find(p=>p.id===i.product_id);return {product_id:p.id,name:p.name,qty:i.qty,unit_price:p.price+(body.p_member?10+i.profit:0)};}),sum=items.reduce((s,i)=>s+i.qty*i.unit_price,0);return {items,items_total:sum,delivery_fee:7,total:sum+7,revision:'v'+sum};};

withConsole(async open=>{
 for(const viewport of [{width:1440,height:900},{width:390,height:844},{width:320,height:640}]){
  const {page,context,mode,faults,settle}=await open({viewport}),name=viewport.width+': ',now=await page.evaluate(()=>Date.now());
  const known={known:true,phone:HER,name:'سمر الحلبي',province_id:'p1',province:'دمشق',area_id:'a1',area:'المزة',address:'المزة، شارع 7',note:'الاتصال قبل الوصول',
   first_order_at:new Date(now-90*DAY).toISOString(),last_order_at:new Date(now-DAY).toISOString(),open:1,past:{delivered:4,returned:0,cancelled:1},
   orders:[{id:'o41',order_no:41,status:'in_delivery',created_at:new Date(now-DAY).toISOString(),total:107,products:[{name:'كريم الورد',qty:1}]},{id:'o9',order_no:9,status:'delivered',created_at:new Date(now-30*DAY).toISOString(),total:60,products:[{name:'ماسك الطين',qty:1}]}]};
  const people={[HER]:known,[OTHER]:{...known,phone:OTHER,name:'هدى',area_id:'a2',area:'كفرسوسة',address:'خلف الحديقة',note:null,open:0,past:{delivered:1,returned:0,cancelled:0},orders:[]},
   [ONE]:{...known,phone:ONE,name:'ريم',note:null,open:1,past:{delivered:0,returned:0,cancelled:0},orders:[{...known.orders[0],id:'o55',order_no:55,status:'assigned'}]},
   [MOVED]:{...known,phone:MOVED,name:'لمى',area_id:'a9',area:'الميدان',open:2,orders:[]}};
  Object.assign(mode.answers,{commerce_admin_data:data,admin_products:products,commerce_admin_submit_direct_order:'new1'});
  // The orders of a number as the list has them, with their appointments.
  const later={deliver_from:new Date(new Date(now+3*DAY).setUTCHours(11,0,0,0)).toISOString(),deliver_to:new Date(new Date(now+3*DAY).setUTCHours(14,0,0,0)).toISOString()};
  const listed=phone=>{const rows=phone===HER?[{id:'o41',order_no:41,status:'in_delivery',created_at:known.last_order_at,customer_name:'سمر الحلبي',customer_phone:HER,total:107,postponed:{id:'f1',version:1,...later,confirmed:false,reason:'customer_request',postpone_count:1}}]:[];return {rows,total:rows.length,offset:0,limit:50,facets:{}};};
  const shelf=products.map(p=>({product_id:p.id,name:p.name,qty:p.id==='x1'?5:0,reserved:p.id==='x1'?2:0}));
  // Every request answered by what it asks; `slow[name]` holds the answers of one function until the test lets them go, `wrong[name]` fails it.
  const asked=[],slow={},wrong={};
  mode.fail=async route=>{
   const request=route.request(),call=request.url().split('/rpc/')[1]?.split('?')[0]||'',body=request.postDataJSON?.()||{};
   if(call)asked.push([call,body]);
   if(slow[call])await slow[call](body);
   // 'lost': the request left and its answer never came.
   if(wrong[call]==='lost')return route.abort('failed');
   if(wrong[call])return route.fulfill(json(...wrong[call]));
   const table=new URL(request.url()).pathname.split('/').pop();
   if(table==='captains'||table==='warehouses')return route.fulfill(json(200,table==='captains'?[{id:'c1',name:'سامي',active:true,warehouse_id:'w1'}]:[{id:'w1',name:'مستودع المزة',active:true}]));
   return route.fulfill(json(200,call==='admin_customer_by_phone'?people[body.p_phone]||{known:false,phone:body.p_phone}:/quote/.test(call)?quoted(body):call==='warehouse_inventory'?shelf:call==='admin_order_directory'&&body.p_filters?.search?listed(body.p_filters.search):mode.reply(route)));
  };
  const calls=call=>asked.filter(x=>x[0]===call).map(x=>x[1]),quotes=()=>calls('commerce_admin_quote_direct_order');
  const form=page.locator('#order-create'),at=n=>form.locator('[name='+n+']').first(),submit=form.locator('[type=submit]'),line=form.locator('#order-known [role=status]'),box=page.locator('#order-quote .quote-box');
  const search=form.locator('[data-pick=product] input'),options=form.locator('[data-pick=product] [role=option]');
  const values=()=>page.evaluate(()=>Object.fromEntries(['phone','name','province','area','address','note'].map(n=>[n,document.querySelector('#order-create [name='+n+']').value])));
  const start=async()=>{await page.getByRole('button',{name:'طلب جديد'}).locator('visible=true').first().click();await form.waitFor();};
  // Left as a person leaves it: the close button, and «مغادرة» when something was typed.
  const leave=async()=>{
   await page.locator('#sheet .sheet-head [data-action=close]').click();await page.waitForFunction(()=>!document.querySelector('#sheet').open||document.querySelector('#confirm').open);
   if(await page.locator('#confirm').isVisible())await page.locator('#confirm').getByRole('button',{name:'مغادرة'}).click();
   await page.locator('#sheet').waitFor({state:'hidden'});
  };
  const said=async(text,why)=>{await page.waitForFunction(t=>document.querySelector('#order-known [role=status]')?.textContent.replace(/\s+/g,' ').trim()===t,text,{timeout:4000}).catch(async()=>assert.equal(await line.textContent(),text,name+why));};
  const add=async(typed,product)=>{await search.fill(typed);await options.filter({hasText:product}).first().click();};
  await page.evaluate(()=>{location.hash='orders';});await page.reload();await page.waitForSelector('#page>*');await settle();

  // ---- the phone comes first, and brings what is known of her ----
  await start();
  assert.equal(await page.evaluate(()=>document.activeElement.name),'phone',name+'the form opens on the phone');
  await page.keyboard.type('094412345');assert.equal(calls('admin_customer_by_phone').length,0,name+'an unfinished number is not looked up');
  await page.keyboard.type('6');await said('لهذا الرقم 6 طلبات سابقة، آخرها أمس','the line of a known customer');
  assert.deepEqual(await values(),{phone:HER,name:'سمر الحلبي',province:'p1',area:'a1',address:'المزة، شارع 7',note:''},name+'what is known fills the empty fields, the note does not');
  assert.deepEqual(calls('admin_customer_by_phone'),[{p_phone:HER}],name+'asked once');
  assert.match(await form.locator('#order-known').textContent(),/طلب جارٍ واحد.*#41.*قيد التوصيل.*كريم الورد/s,name+'her open order, before a second one');
  // «وين طلبي؟»: the order she is waiting for says that it is postponed, and until when, and its day is the one it was placed on.
  const running=form.locator('#order-known').getByRole('button',{name:/#41/}),spoken=async()=>(await running.textContent()).replace(/\s+/g,' ').trim();
  await running.getByText('مؤجل إلى').waitFor();assert.match(await spoken(),/#41 · قيد التوصيل · طُلب أمس.*مؤجل إلى .*، من 2 إلى 5 · مقترح.*كريم الورد/s,name+'the appointment of her order');
  assert.equal(await running.getAttribute('aria-label'),null,name+'what is on the button is its name');
  // Her old note is offered while it is not written: one typed by hand takes the offer away, and it is never there twice.
  const old=form.getByRole('button',{name:/إضافة ملاحظة آخر طلب/});
  await at('note').fill('رجاءً الاتصال قبل الوصول');assert.equal(await old.count(),0,name+'the note is there already');await at('note').fill('');assert.equal(await old.count(),1);
  await old.click();
  assert.equal(await at('note').inputValue(),'الاتصال قبل الوصول',name+'the old note is added when it is asked for');
  assert.equal(await page.locator('#sheet').evaluate(s=>s.scrollWidth-s.clientWidth),0,name+'nothing sticks out');
  if(viewport.width<761)assert.deepEqual(await form.evaluate(f=>[...f.querySelectorAll('.sheet-footer .button,.check-field span')].map(x=>getComputedStyle(x).fontSize)),['15px','15px','15px','15px'],name+'the words of the buttons and of the choices');

  // ---- another number: what came with the first one leaves with it, what was written stays ----
  await at('address').fill('المزة، بناء 12');await at('phone').fill('09330002');
  assert.deepEqual(await values(),{phone:'09330002',name:'',province:'',area:'',address:'المزة، بناء 12',note:'الاتصال قبل الوصول'},name+'nothing of the first customer is left under another number');
  assert.equal(await line.textContent(),'');
  await at('phone').fill(OTHER);await said('لهذا الرقم طلب سابق واحد، أمس','one order');
  assert.deepEqual(await values(),{phone:OTHER,name:'هدى',province:'p1',area:'a2',address:'المزة، بناء 12',note:'الاتصال قبل الوصول'},name+'what was typed is never written over');
  // An order that is still on its way is not one of her past ones.
  await at('phone').fill(ONE);await said('لهذا الرقم طلب واحد، أمس','the only order, which is running');
  // An answer that comes after the number was changed is dropped.
  let release;slow.admin_customer_by_phone=body=>body.p_phone===HER?new Promise(r=>{release=r;}):null;
  await at('phone').fill(HER);await at('phone').fill(NEW);
  await page.waitForTimeout(150);release();await page.waitForTimeout(150);
  assert.equal(await at('name').inputValue(),'',name+'a late answer of an earlier number');assert.equal((await form.locator('#order-known').textContent()).trim(),'',name+'an unknown number says nothing');
  slow.admin_customer_by_phone=null;
  // Her area is not served any more: the rest is filled, and the area is left to choose, with a word about it.
  await at('address').fill('');await at('phone').fill(MOVED);await said('لهذا الرقم 7 طلبات سابقة، آخرها أمس','an area that is closed');
  assert.match(await form.locator('#order-known').textContent(),/طلبان جاريان.*قائمة الطلبات/s,name+'open orders older than the last five are said with the place that lists them');
  assert.deepEqual([await at('province').inputValue(),await at('area').inputValue(),await at('address').inputValue()],['p1','','المزة، شارع 7']);
  assert.match(await form.locator('#order-area-hint').textContent(),/«الميدان» ليست في القائمة/);assert.equal(await form.locator('#order-area-hint').textContent(),'منطقة آخر طلب «الميدان» ليست في القائمة الآن.');await at('area').selectOption('a1');assert.equal(await form.locator('#order-area-hint').textContent(),'');
  // The draft that comes back from the device knows what was filled: under another number it leaves as well.
  await page.reload();await page.waitForSelector('#page>*');await settle();await start();await said('لهذا الرقم 7 طلبات سابقة، آخرها أمس','the draft that came back');
  assert.equal(await at('name').inputValue(),'لمى');await at('phone').fill(NEW);assert.deepEqual([await at('name').inputValue(),await at('area').inputValue()],['','a1'],name+'only what was chosen by hand stays');
  await leave();

  // ---- the appointment of her order is still being read, or could not be ----
  slow.admin_order_directory=()=>new Promise(r=>{release=r;});
  await start();await at('phone').fill(HER);await running.getByText('جارٍ قراءة موعد التوصيل…').waitFor();
  release();slow.admin_order_directory=null;await running.getByText('مؤجل إلى').waitFor();await leave();
  wrong.admin_order_directory=[400,{code:'P0001',message:'boom'}];
  await start();await at('phone').fill(HER);await form.locator('#order-known').getByText('تعذّرت قراءة موعد التوصيل، فقد يكون الطلب مؤجلًا.').waitFor();
  assert.doesNotMatch(await spoken(),/جارٍ/);wrong.admin_order_directory=null;
  await form.locator('#order-known').getByRole('button',{name:'إعادة المحاولة'}).click();await running.getByText('مؤجل إلى').waitFor();
  assert.equal(await form.locator('#order-known').getByText('تعذّرت').count(),0);await leave();

  // ---- the lookup fails, and a server that does not know it ----
  wrong.admin_customer_by_phone=[400,{code:'P0001',message:'boom'}];
  await start();await at('phone').fill(HER);await form.locator('#order-known').getByRole('button',{name:'إعادة المحاولة'}).waitFor();
  assert.match(await form.locator('#order-known').textContent(),/تعذّر البحث عن طلبات سابقة/);wrong.admin_customer_by_phone=null;
  await form.locator('#order-known').getByRole('button',{name:'إعادة المحاولة'}).click();await said('لهذا الرقم 6 طلبات سابقة، آخرها أمس','after another try');await leave();
  wrong.admin_customer_by_phone=[404,{code:'PGRST202',message:'Could not find the function public.admin_customer_by_phone(p_phone) in the schema cache'}];
  await start();await at('phone').fill(HER);await page.waitForTimeout(200);
  assert.equal((await form.locator('#order-known').textContent()).trim(),'',name+'an older server: the form as it was');
  const before=calls('admin_customer_by_phone').length;await at('phone').fill(OTHER);await page.waitForTimeout(100);
  assert.equal(calls('admin_customer_by_phone').length,before,name+'and it is not asked again');
  // The rest of the form works the same there.
  await at('name').fill('هدى');await at('province').selectOption('p1');await at('area').selectOption('a1');await at('address').fill('خلف الحديقة');await add('طين','ماسك');
  await box.waitFor();assert.match(await box.textContent(),/67/);await leave();wrong.admin_customer_by_phone=null;
  await page.reload();await page.waitForSelector('#page>*');await settle();

  // ---- the summary computes itself ----
  await start();
  assert.equal(await submit.isDisabled(),false,name+'«إنشاء الطلب» is never dead');
  await submit.click();assert.match(await form.locator('.field:has([name=phone])').textContent(),/يلزم كتابة رقم موبايل الزبون/,name+'a missing field is said at the field');
  assert.match(await form.locator('[data-pick=product]').textContent(),/يلزم اختيار المنتج/);assert.equal(quotes().length>0&&calls('commerce_admin_submit_direct_order').length>0,false);
  await at('phone').fill(HER);await said('لهذا الرقم 6 طلبات سابقة، آخرها أمس','known again');
  const count=quotes().length;slow.commerce_admin_quote_direct_order=()=>new Promise(r=>{release=r;});
  await add('ورد','كريم الورد');
  await submit.filter({hasText:'جارٍ الاحتساب…'}).waitFor();assert.equal(await submit.isDisabled(),true,name+'the button says what it waits for');
  // Two quick changes ask once, with the last of them.
  await at('qty').fill('2');await at('qty').fill('3');
  await page.clock.fastForward(500);while(quotes().length===count)await page.waitForTimeout(20);
  assert.deepEqual(quotes().slice(count).map(x=>x.p_items),[[{product_id:'x1',qty:3}]],name+'one question for quick changes');
  release();slow.commerce_admin_quote_direct_order=null;await box.waitFor();assert.match(await box.textContent(),/307/);
  assert.match(await form.locator('#order-total').textContent(),/307/,name+'the total stands beside the button');
  assert.equal(await submit.isDisabled(),false);assert.match(await submit.textContent(),/إنشاء الطلب/);
  // The customer's own words have no price: the summary stays, and the button stays ready.
  const stood=quotes().length;
  for(const [n,text] of [['note','الاتصال قبل الوصول بنصف ساعة'],['name','سمر'],['address','المزة، بناء 5']]){await at(n).pressSequentially(text.slice(0,6));assert.equal(await box.count(),1,name+n+' leaves the summary');assert.equal(await submit.isDisabled(),false,name+n+' leaves the button');}
  await page.clock.fastForward(1000);await page.waitForTimeout(80);assert.equal(quotes().length,stood,name+'and nothing is asked');
  // An answer for what the order was before is dropped.
  const held=[];slow.commerce_admin_quote_direct_order=body=>body.p_items[0].qty===4?new Promise(r=>held.push(r)):null;
  await at('qty').fill('4');await page.clock.fastForward(500);while(!held.length)await page.waitForTimeout(20);
  assert.equal(await box.count(),1,name+'the old summary stays, dimmed');assert.equal(await page.locator('#order-quote').evaluate(el=>el.classList.contains('is-loading')),true);
  await at('qty').fill('1');await page.clock.fastForward(500);await page.waitForFunction(()=>/107/.test(document.querySelector('#order-quote .total')?.textContent));
  held[0]();await page.waitForTimeout(120);assert.match(await box.locator('.total').textContent(),/107/,name+'the late price is dropped');slow.commerce_admin_quote_direct_order=null;
  // A refusal of the server is said where the summary stands, with another try.
  wrong.commerce_admin_quote_direct_order=[400,{code:'P0001',message:'المنطقة خارج التغطية اليوم'}];
  await at('qty').fill('2');await page.clock.fastForward(500);await page.locator('#order-quote').getByText('المنطقة خارج التغطية اليوم').waitFor();
  assert.equal(await page.locator('#order-quote h3').textContent(),'ملخص الطلب',name+'under the name of what failed');
  wrong.commerce_admin_quote_direct_order=null;await page.locator('#order-quote').getByRole('button',{name:'إعادة المحاولة'}).click();
  await page.waitForFunction(()=>/207/.test(document.querySelector('#order-quote .total')?.textContent));
  // A press on «إنشاء الطلب» without a total creates nothing, and says so beside the button; the words leave with the total.
  wrong.commerce_admin_quote_direct_order=[400,{code:'P0001',message:'المنطقة خارج التغطية اليوم'}];
  await at('qty').fill('3');await page.clock.fastForward(500);await page.locator('#order-quote').getByText('المنطقة خارج التغطية اليوم').waitFor();
  const tried=quotes().length,none=form.locator('#order-form-error').getByText('لم يُنشأ الطلب، لأن المبلغ الإجمالي لم يُحتسب بعد.');
  await submit.click();await none.waitFor();await page.clock.fastForward(50);while(quotes().length===tried)await page.waitForTimeout(20);
  await submit.filter({hasText:'إنشاء الطلب'}).waitFor();assert.equal(await none.isVisible(),true,name+'it stays while there is no total');
  await page.waitForFunction(()=>{const b=document.querySelector('#order-form-error').getBoundingClientRect(),foot=document.querySelector('#order-create .sheet-footer').getBoundingClientRect();return b.height>0&&b.top>=0&&b.bottom<=foot.top+1;},null,{timeout:4000}).catch(()=>assert.fail(name+'in sight above the button'));
  wrong.commerce_admin_quote_direct_order=null;await submit.click();await page.clock.fastForward(50);
  await page.waitForFunction(()=>/307/.test(document.querySelector('#order-quote .total')?.textContent));assert.equal(await form.locator('#order-form-error').textContent(),'');
  assert.equal(calls('commerce_admin_submit_direct_order').length,0,name+'and nothing was created');
  // The server says that more is asked for than the captain has.
  assert.match(await form.locator('.order-line').first().textContent(),/المتاح 3/,name+'what is on the shelf of her captain');
  await at('qty').fill('4');assert.match(await form.locator('.order-line').first().textContent(),/المتاح 3 فقط/,name+'more than there is');
  await leave();

  // ---- the answer to «إنشاء الطلب» while the last field still has the focus ----
  // A tap on a phone does not take the focus: the press comes from the page itself, as it does there.
  await start();await at('phone').fill(HER);await said('لهذا الرقم 6 طلبات سابقة، آخرها أمس','known for the press');await add('ورد','كريم الورد');await page.clock.fastForward(500);await box.waitFor();
  const wrote=()=>calls('commerce_admin_submit_direct_order'),problem=form.locator('#order-form-error'),tap=async text=>{await at('note').click();await page.keyboard.type(text);await submit.evaluate(b=>b.click());};
  for(const [answer,words] of [[[400,{code:'P0001',message:'المنتج لم يعد متاحًا'}],/المنتج لم يعد متاحًا/],['lost',/لم يصل|انقطع|الاتصال/]]){
   wrong.commerce_admin_submit_direct_order=answer;await tap(' أ');
   await page.waitForFunction(()=>document.querySelector('#order-form-error').textContent);assert.match(await problem.textContent(),words,name+'the answer is said');
   assert.match(await submit.textContent(),/إنشاء الطلب/);assert.equal(await submit.isDisabled(),false);
  }
  // It may have been created: the same press again is the same order, whatever has the focus.
  const twice=wrote().length;wrong.commerce_admin_submit_direct_order=[400,{code:'P0001',message:'تغيّر السعر أو أجرة التوصيل؛ راجع الملخص'}];
  await submit.evaluate(b=>b.click());await problem.getByText('تغيّر السعر أو أجرة التوصيل، فأُعيد احتساب الملخص.',{exact:false}).waitFor();
  assert.equal(wrote().length,twice+1);assert.equal(wrote().at(-1).p_request,wrote().at(-2).p_request,name+'one order, one request');
  wrong.commerce_admin_submit_direct_order=null;await leave();

  // ---- products and marketers by typing ----
  await start();await at('phone').fill(HER);await said('لهذا الرقم 6 طلبات سابقة، آخرها أمس','known once more');
  await search.click();await options.first().waitFor();assert.equal(await options.count(),3,name+'the list opens before anything is typed');
  // A phone brings the field to the middle of the screen a moment later (console-shell.js): its list still ends above the buttons.
  await page.waitForTimeout(900);
  assert.ok(await page.evaluate(()=>document.querySelector('[data-pick=product] .pick-pop').getBoundingClientRect().bottom<=document.querySelector('#order-create .sheet-footer').getBoundingClientRect().top+1),name+'the whole list is above the buttons');
  assert.ok(await options.filter({hasText:'كريم الورد'}).locator('img').count()&&/100/.test(await options.filter({hasText:'كريم الورد'}).textContent()),name+'its picture and price');
  assert.match(await options.filter({hasText:'ماسك الطين'}).textContent(),/غير متوفر/,name+'and what is not on the shelf');
  await search.press('Escape');assert.equal(await options.first().isVisible(),false,name+'Escape closes the list alone');assert.equal(await page.locator('#sheet').evaluate(s=>s.open),true);
  await search.fill('لا شيء كهذا');assert.match(await form.locator('[data-pick=product]').textContent(),/لا منتج بهذا الاسم أو الباركود/);
  // A barcode reader types the code and presses Enter.
  await search.fill('6210000000017');await page.keyboard.press('Enter');
  assert.equal(await at('product').inputValue(),'x1');assert.match(await form.locator('.order-line').textContent(),/كريم الورد/,name+'the choice stays visible');assert.equal(await search.inputValue(),'');
  await add('ورد','كريم الورد');assert.equal(await form.locator('.order-line').count(),1);assert.equal(await at('qty').inputValue(),'2',name+'the same product again is one more of it');
  await form.getByRole('button',{name:'كمية أكثر من كريم الورد'}).click();assert.equal(await at('qty').inputValue(),'3');
  // The words that are left in the search are not a product, and the order does not go without a word about them.
  await search.fill('طين');await search.press('Escape');await submit.click();assert.match(await form.locator('[data-pick=product] .field-error').textContent(),/«طين»/);await search.fill('');
  await form.getByText('باسم مسوّقة معتمدة').click();const her=form.locator('[data-pick=member] input'),names=form.locator('[data-pick=member] [role=option]');
  assert.equal(await form.locator('.order-line').count(),1,name+'the products stay when the kind of the order changes');
  for(const typed of ['هبه','0991000002','+963 991 000 002'])await her.fill(typed),assert.deepEqual(await names.locator('b').allTextContents(),['هبة منصور'],name+typed);
  await her.fill('rose7');assert.equal(await names.count(),2,name+'by the code of the team');
  await her.fill('رنا');await her.press('Enter');assert.equal(await at('member').inputValue(),'m1');assert.match(await form.locator('#order-who').textContent(),/رنا الخطيب.*فريق الورد/s,name+'and she stays visible');
  await page.clock.fastForward(500);await page.waitForFunction(()=>/337/.test(document.querySelector('#order-quote .total')?.textContent));
  await leave();

  // ---- her open order, and back to the new one ----
  await start();await at('phone').fill(HER);await said('لهذا الرقم 6 طلبات سابقة، آخرها أمس','before opening');await add('ورد','كريم الورد');
  mode.answers.admin_order_details={id:'o41',order_no:41,status:'in_delivery',order_source:'operations',customer_name:'سمر',customer_phone:HER,total:107,delivery_fee:7,created_at:known.last_order_at,items:[]};
  await form.locator('#order-known').getByRole('button',{name:/#41/}).click();
  await page.locator('#sheet').getByRole('heading',{name:'الطلب #41'}).waitFor();assert.equal(await page.locator('#confirm').evaluate(d=>d.open),false,name+'nothing is lost, so nothing is asked');
  await page.locator('#toast').getByRole('button',{name:'العودة إلى الطلب الجديد'}).click();await form.waitFor();
  assert.deepEqual([await at('phone').inputValue(),await at('name').inputValue(),await at('product').inputValue()],[HER,'سمر الحلبي','x1'],name+'the new order is as it was left');
  // A draft that an older copy of the page kept with an empty first line: the buttons of a product are that product's.
  await page.evaluate(()=>{const key='naturecare-new-order',x=JSON.parse(localStorage.getItem(key));x.draft.lines.unshift({product:'',qty:'1',profit:'0'});localStorage.setItem(key,JSON.stringify(x));});
  await page.reload();await page.waitForSelector('#page>*');await settle();await start();
  await form.getByRole('button',{name:'كمية أكثر من كريم الورد'}).click();assert.equal(await at('qty').inputValue(),'2',name+'one more of the product');
  await form.getByRole('button',{name:'حذف كريم الورد من الطلب'}).click();assert.equal(await form.locator('.order-line').count(),0,name+'and it leaves with one press');
  await leave();

  // ---- from an empty form to a created order, by the keyboard alone ----
  if(viewport.width===1440){
   await start();let actions=0;const type=async t=>{actions++;await page.keyboard.type(t);},press=async()=>{actions++;await page.keyboard.press('Enter');};
   await type(HER);await press();await page.waitForFunction(()=>document.activeElement.closest('[data-pick=product]'));
   await type('ورد');await press();await type('2');await press();await press();
   assert.equal(await page.evaluate(()=>document.activeElement.type),'submit',name+'Enter in an empty search goes on to the button');
   await page.clock.fastForward(500);await box.waitFor();
   const [sent]=await Promise.all([page.waitForRequest(q=>q.url().endsWith('/commerce_admin_submit_direct_order')),press()]);
   assert.deepEqual(sent.postDataJSON().p_customer,{name:'سمر الحلبي',phone:HER,address:'المزة، شارع 7',note:''});assert.deepEqual(sent.postDataJSON().p_items,[{product_id:'x1',qty:2}]);
   assert.ok(actions<=8,'eight actions at most: '+actions);
   await settle();
  }
  assert.deepEqual(faults,[]);await context.close();
 }

 // ---- a long catalogue: a letter is answered at once, and few rows are drawn ----
 {const {page,context,mode,faults,settle}=await open(),many=Array.from({length:3000},(_,i)=>({id:'n'+i,name:'منتج العناية رقم '+i,price:10+i,barcode:'62100'+String(i).padStart(8,'0'),active:true,app_published:true}));
  Object.assign(mode.answers,{commerce_admin_data:data,admin_products:many});await page.evaluate(()=>{location.hash='orders';});await page.reload();await page.waitForSelector('#page>*');await settle();
  await page.getByRole('button',{name:'طلب جديد'}).locator('visible=true').first().click();const search=page.locator('[data-pick=product] input'),options=page.locator('[data-pick=product] [role=option]');
  await search.fill('العناية');assert.equal(await options.count(),30);assert.match(await page.locator('[data-pick=product] .pick-note').textContent(),/أول 30 من 3,000/);
  // The quickest of a few letters: the machine that runs the check may be busy with something else during the others.
  const spent=await search.evaluate(el=>Math.min(...['منتج','منتج ا','منتج الع','منتج العن','منتج العنا','منتج العناي'].map(t=>{const from=performance.now();el.value=t;el.dispatchEvent(new InputEvent('input',{bubbles:true}));return performance.now()-from;})));
  assert.ok(spent<60,'a letter among 3000 products: '+Math.round(spent)+' ms');
  await search.fill('رقم 2999');assert.equal(await options.count(),1);assert.deepEqual(faults,[]);await context.close();}

 // ---- an account with the orders alone: no marketers, no pictures and no stock reach it, and the form works ----
 {const {page,context,mode,faults,settle}=await open({viewport:{width:390,height:844}});
  mode.answers.my_access={role:'staff',perms:['console:orders:read','console:orders:write'],is_owner:false};
  mode.answers.console_section_data={provinces:data.provinces,areas:data.areas,products:products.map(({id,name,price,active,app_published,barcode})=>({id,name,price,active,app_published,barcode})),teams:[],captains:[],warehouses:[]};
  mode.answers.commerce_admin_quote_direct_order=quoted({p_items:[{product_id:'x1',qty:1}]});
  await page.evaluate(()=>{location.hash='orders';});await page.reload();await page.waitForSelector('#page>*');await settle();
  await page.getByRole('button',{name:'طلب جديد'}).locator('visible=true').first().click();const form=page.locator('#order-create');
  await form.locator('[name=phone]').fill(NEW);await form.locator('[name=province]').selectOption('p1');await form.locator('[name=area]').selectOption('a1');
  await form.locator('[data-pick=product] input').fill('ورد');await form.locator('[role=option]').first().click();await page.locator('#order-quote .quote-box').waitFor();
  assert.doesNotMatch(await form.locator('#order-lines').textContent(),/متاح|متوفر/,'the stock it may not read is not spoken of');assert.deepEqual(faults,[]);await context.close();}
 console.log('console order call browser: passed');
}).catch(error=>{console.error(error);process.exit(1);});
