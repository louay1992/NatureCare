// What is wrong in a form is said under its field, in Arabic, and the screen goes to the first one (showFieldErrors and
// watchInvalid in console-feedback.js): the new order, the shared editor, and what the server refuses. Neither the bar with
// the buttons nor the keyboard covers the field or its message.
const assert=require('node:assert/strict');
const {withConsole,json}=require('./console-real-client.cjs');

withConsole(async open=>{
 for(const viewport of [{width:1440,height:900},{width:390,height:844},{width:320,height:640}]){
  const {page,context,mode,faults,settle}=await open({viewport}),name=viewport.width+': ';
  mode.answers.commerce_admin_data={categories:[],provinces:[{id:'p1',name:'دمشق',active:true}],areas:[{id:'a1',province_id:'p1',name:'المزة',delivery_fee:7,active:true,captain_id:'c1'}],audit:[],teams:[],memberships:[],media:[],settings:{}};
  mode.answers.admin_user_directory={total:0,rows:[],counts:{},limit:50,offset:0};
  mode.answers.admin_products=[{id:'x1',name:'وردة',price:100,active:true},{id:'x2',name:'ياسمين',price:50,active:true}];
  await page.reload();await page.waitForSelector('#page>*');await settle();
  // A field as the person sees it: its message, whether it has the focus, and whether both can be seen and touched.
  const look=selector=>page.evaluate(s=>{
   const el=document.querySelector(s),box=el&&(el.getAttribute('aria-describedby')||'').split(' ').map(id=>document.getElementById(id)).find(x=>x?.textContent.trim());
   const seen=x=>{if(!x)return false;const r=x.getBoundingClientRect(),at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return Boolean(at&&(at===x||x.contains(at)||at.contains(x)&&at.closest('.field')));};
   return {message:box?.textContent.trim()||'',wrong:el?.getAttribute('aria-invalid')==='true',focus:document.activeElement===el,seen:seen(el),told:seen(box)};
  },selector);
  const shown=message=>({message,wrong:true,focus:true,seen:true,told:true});
  // «إنشاء الطلب» checks the form: the summary computes itself (27 December 2026). A product is said at the field that searches for it.
  const at=n=>n==='product'?'#order-create [data-pick=product] input':'#order-create [name='+n+']',send=()=>page.locator('#order-create [type=submit]').click();
  const add=async name=>{await page.locator(at('product')).fill(name);await page.locator('#order-create [data-pick=product] [role=option]').first().click();};

  // ---- the new order: every wrong field at once, and the first one in front of the person ----
  await page.evaluate(()=>{location.hash='orders';});await settle();
  await page.getByRole('button',{name:'طلب جديد'}).locator('visible=true').first().click();await page.locator(at('name')).waitFor();
  await send();
  assert.deepEqual(await look(at('phone')),shown('يلزم كتابة رقم موبايل الزبون.'),name+'the first wrong field');
  assert.equal(await page.locator('#order-form-error').textContent(),'',name+'nothing is said at the bottom, under the bar');
  for(const [n,text] of [['name','يلزم كتابة اسم الزبون'],['province','يلزم اختيار المحافظة'],['address','يلزم كتابة عنوان الزبون'],['product','اختيار المنتج']]){const x=await look(at(n));assert.ok(x.wrong&&x.message.includes(text),name+n+' says its own: '+x.message);}
  assert.equal((await look(at('area'))).wrong,false,name+'the area waits for its province');
  await page.locator(at('name')).fill('سمر');
  assert.deepEqual([(await look(at('name'))).wrong,(await look(at('name'))).message],[false,''],name+'a field that is written in lets go of its message');
  await page.locator(at('province')).selectOption('p1');await page.locator(at('area')).selectOption('a1');
  await page.locator(at('phone')).fill('0944123456');await page.locator(at('address')).fill('المزة، شارع 7');
  // Two lines: the message goes to the line that is wrong.
  await add('وردة');await add('ياسمين');
  await page.locator('.order-line').nth(1).locator('[name=qty]').fill('0');
  await send();
  assert.deepEqual(await look('.order-line:nth-child(2) [name=qty]'),shown('الكمية عدد صحيح بين 1 و10000.'),name+'the quantity of the second line');
  assert.equal((await look('.order-line:nth-child(1) [name=qty]')).wrong,false);
  // The keyboard takes the lower part of the screen: the field and its message stay above it and above the bar.
  if(viewport.width===390){await page.setViewportSize({width:390,height:460});await page.clock.fastForward(600);await page.waitForTimeout(150);
   assert.deepEqual(await look('.order-line:nth-child(2) [name=qty]'),shown('الكمية عدد صحيح بين 1 و10000.'),name+'with the keyboard open');await page.setViewportSize(viewport);}
  await page.locator('.order-line').nth(1).locator('[name=qty]').fill('2');
  // What the server refuses is about the whole order: said where the summary stands.
  mode.fail=route=>route.request().url().endsWith('/commerce_admin_quote_direct_order')?route.fulfill(json(400,{code:'P0001',message:'المنطقة خارج التغطية اليوم'})):route.fulfill(json(200,mode.reply(route)));
  await page.locator('.order-line').nth(1).locator('[name=qty]').fill('3');await page.locator('#order-quote .form-error').waitFor();await page.locator('#order-quote .form-error').scrollIntoViewIfNeeded();
  assert.ok(await page.evaluate(()=>{const box=document.querySelector('#order-quote .form-error'),r=box.getBoundingClientRect();return box.textContent==='المنطقة خارج التغطية اليوم'&&document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===box;}),name+'the refusal can be read');
  mode.fail=null;await page.locator('#order-create .sheet-footer [data-action=close]').click();await page.locator('#confirm').getByRole('button',{name:'مغادرة'}).click();await page.locator('#sheet').waitFor({state:'hidden'});

  // ---- the shared editor: the browser's own check speaks Arabic, under the field ----
  await page.evaluate(()=>{location.hash='coverage';});await settle();
  await page.locator('#page').getByRole('button',{name:'محافظة جديدة'}).first().click();
  await page.locator('#editor [type=submit]').first().click();
  const first=await page.evaluate(()=>{const el=document.querySelector('#editor [aria-invalid=true]');return el&&'#editor [name='+el.name+']';});
  assert.ok(first,name+'the first empty field is marked');
  assert.deepEqual(await look(first),shown('هذا الحقل مطلوب.'),name+'an empty field of the shared editor');
  await page.locator('#sheet [data-action=close]').first().click();await page.locator('#sheet').waitFor({state:'hidden'});

  // ---- a new account: what the console itself checks is under its field too, and a list of boxes says it at its head ----
  mode.fail=route=>route.fulfill(json(200,new URL(route.request().url()).pathname.endsWith('/warehouses')?[{id:'w1',name:'مستودع المزة',active:true,is_main:false}]:mode.reply(route)));
  await page.evaluate(()=>{location.hash='staff';});await page.reload();await page.waitForSelector('#page>*');await settle();
  await page.locator('[data-action="users-role"][data-value="captain"]').first().click();await settle();
  await page.locator('[data-action="edit"][data-value="staff"]').first().click();
  const staff=n=>page.locator('#editor [name='+n+']');await staff('role').selectOption('captain');
  await staff('name').fill('كابتن');await staff('phone').fill('12345');await staff('password').fill('Journey#2026');await staff('province_id').selectOption('p1');await staff('warehouse_id').selectOption('w1');
  await page.locator('#editor [type=submit]').first().click();
  assert.deepEqual(await look('#editor [name=phone]'),shown('رقم موبايل سوري من 10 أرقام يبدأ بـ09، أو ما يعادله بالصيغة الدولية.'),name+'the phone of a new account');
  await staff('phone').fill('0944123456');await page.locator('#editor [type=submit]').first().click();
  assert.deepEqual(await look('#editor [name=areas]'),shown('يلزم اختيار منطقة توصيل واحدة على الأقل.'),name+'the areas of a new captain');
  await page.locator('#sheet [data-action=close]').first().click();await page.locator('#confirm').getByRole('button',{name:'مغادرة'}).click();await page.locator('#sheet').waitFor({state:'hidden'});

  // ---- the file of a product: a wrong field behind another tab brings its tab, the button is never silent ----
  await page.evaluate(()=>{location.hash='catalogue';});await settle();
  await page.locator('#page [data-action=edit][data-value^="new-product"]').locator('visible=true').first().click();
  await page.locator('#editor [name=name]').locator('visible=true').first().fill('كريم الورد');
  const save=page.locator('#sheet button[type=submit]').locator('visible=true').first();
  await save.click();
  assert.equal(await page.locator('#editor .studio-tab[aria-selected=true]').getAttribute('data-value'),'pricing',name+'the tab of the first wrong field');
  assert.deepEqual(await look('#editor [name=price]'),shown('هذا الحقل مطلوب.'),name+'the price of a new product');
  assert.deepEqual(faults,[]);await context.close();
 }
 console.log('console form errors browser: passed');
}).catch(error=>{console.error(error);process.exit(1);});
