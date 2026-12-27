// An account of the console is invited, or its access changed, with a ready set of sections, and the owner reads what the
// person will see before it is sent: node tests/console-access-sets-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,reads,weakText,DESK,PHONE}=require('./console-live-harness.cjs');
const said=place=>place.evaluate(el=>el.textContent.replace(/\s+/g,' ').trim());
const all=place=>place.evaluateAll(list=>list.filter(el=>el.getClientRects().length).map(el=>el.textContent.replace(/\s+/g,' ').trim()));
const write=ids=>ids.split(' ').map(id=>`console:${id}:write`),read=ids=>ids.split(' ').map(id=>`console:${id}:read`);
const SETS={
 orders:[...write('orders followups decisions shipping'),...read('stock coverage')],
 stock:write('stock invoices transfers peer-stock'),
 money:[...write('finance rounds captain-requests pickups rewards custody-reconciliation peer-cash'),...read('financial-statements incentives')],
};
/** The owner, whose session is confirmed, with these accounts. The invitations and the changes are kept as the server keeps them. */
const owner=({accounts=[],delay=0}={})=>{
 window.access={role:'full',is_owner:true,perms:null};window.accounts=accounts;window.serverDelay=delay;
 const refused=(message,more)=>Promise.reject(Object.assign(Error(message),more));
 window.replies={
  owner_has_strong_session:()=>true,owner_admin_invites:()=>window.accounts,
  // window.answer: what the test puts in the place of the next answer.
  'owner-invite-admin':async body=>{const say=window.answer;window.answer=null;if(say)await say(refused);
   window.accounts=[...window.accounts,{email:body.console_email,name:body.name,role:body.mode==='full'?'full':'staff',permissions:body.permissions,status:'pending'}];
   return {ok:true,email:body.console_email,mode:body.mode,permissions:body.permissions};},
  owner_save_console_permissions:async a=>{const say=window.answer;window.answer=null;if(say)await say(refused);
   const row=window.accounts.find(x=>x.email===a.p_email);
   if(JSON.stringify(row.permissions)!==JSON.stringify(a.p_previous))await refused('تغيّرت الصلاحيات. حدّث القائمة قبل الحفظ',{code:'PT409'});
   Object.assign(row,{role:a.p_mode==='full'?'full':'staff',permissions:a.p_permissions});
   return {email:a.p_email,mode:a.p_mode,permissions:a.p_permissions};},
 };
};
const account=(name,permissions,more={})=>({email:'samer@example.test',name,role:'staff',permissions,status:'active',...more});
const sheet=page=>page.locator('#admin-invite-form');
const invite=async page=>{await page.getByRole('button',{name:'دعوة مستخدم',exact:true}).locator('visible=true').first().click();await sheet(page).waitFor();return sheet(page);};
// On a phone the whole card is the button; on a computer the row has one.
const edit=async(page,name)=>{const row=page.locator('.admin-account-row,.admin-account-card').filter({hasText:name});await row.waitFor();
 await (await row.evaluate(el=>el.matches('button'))?row:row.getByRole('button',{name:'تعديل الصلاحيات'})).click();await sheet(page).waitFor();return sheet(page);};
const pick=(form,name)=>form.locator('.access-set b').getByText(name,{exact:true}).click();
const next=form=>form.getByRole('button',{name:'معاينة ما سيراه',exact:true});
const back=form=>form.getByRole('button',{name:'تعديل الاختيار',exact:true});
const send=form=>form.getByRole('button',{name:'إرسال الدعوة',exact:true});
const view=form=>form.getByRole('region',{name:'ما سيراه في اللوحة'});
/** What the preview says: the entries of the menu, its bar and its statements. */
const preview=async form=>({count:await said(form.locator('.access-menu-head small')),menu:await all(form.locator('.access-entry b')),bar:await all(form.locator('.access-bar-tab')),facts:await all(form.locator('.access-facts li'))});
const sections=async()=>(await import('../console-model.js')).SECTION_ROUTES.map(([id])=>id).filter(id=>id!=='home');
const sent=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).map(c=>c[1]),name);

describe('ready access sets',{concurrency:2},()=>{
test('on a phone a ready set is chosen, what the person will see is read, and the invitation goes with its sections',async t=>{
 const page=await open(t,'staff',{size:PHONE,setup:owner}),form=await invite(page);
 assert.deepEqual(await all(form.locator('.access-set b')),['الطلبات','المستودع','المالية','كل الأقسام','اختيار قسم بقسم']);
 assert.equal(await form.locator('.access-set input:checked').count(),0,'nothing is chosen for the owner');
 assert.equal(await view(form).isVisible(),false,'the preview is its own step on a phone');assert.equal(await send(form).isVisible(),false);
 // The address is asked for before the preview, not after it.
 await pick(form,'المستودع');await next(form).click();
 await form.getByText('هذا الحقل مطلوب.').waitFor();assert.equal(await view(form).isVisible(),false);
 await form.getByLabel('البريد الإلكتروني').fill('Layla@example.test');await form.getByLabel('الاسم (اختياري)').fill('ليلى حسن');
 // «Go» on the keyboard leads to the preview too; it never sends what was not read.
 await form.getByLabel('الاسم (اختياري)').press('Enter');await view(form).waitFor();
 assert.deepEqual(await sent(page,'owner-invite-admin'),[]);
 assert.equal(await said(form.locator('.access-menu-head b')),'قائمة ليلى حسن');
 assert.deepEqual(await preview(form),{count:'5 أقسام',menu:['المستودعات والمخزون','طلبات انتظار المنتجات','فواتير المنتجات','المناقلات والتحويلات'],
  bar:['المخزون','الفواتير','المناقلات','بين الكباتن','المزيد'],
  facts:['يرى أسماء زبائن الطلبات المنتظرة، دون أرقامهم','لا يرى التكلفة ولا الربح','لا يسجّل قبضًا ولا دفعًا']});
 // Back, by the button and by the phone's own Back, returns to the choice as it was; the sheet stays.
 for(const way of [()=>back(form).click(),()=>page.goBack()]){
  await way();await next(form).waitFor();assert.equal(await view(form).isVisible(),false);
  assert.equal(await form.getByRole('radio',{name:/^المستودع/}).isChecked(),true);assert.equal(await form.getByLabel('الاسم (اختياري)').inputValue(),'ليلى حسن');
  await next(form).click();await view(form).waitFor();
 }
 await send(form).click();await form.waitFor({state:'hidden'});
 assert.deepEqual(await sent(page,'owner-invite-admin'),[{console_email:'layla@example.test',name:'ليلى حسن',mode:'custom',permissions:SETS.stock}]);
 await page.locator('.admin-account-card').filter({hasText:'ليلى حسن'}).waitFor();
});

test('the account that receives a set opens the console with the menu, the bar and the first section of the preview',async t=>{
 const page=await open(t,'staff',{size:PHONE,setup:owner}),form=await invite(page);
 await form.getByLabel('البريد الإلكتروني').fill('layla@example.test');
 for(const [id,name] of [['orders','الطلبات'],['stock','المستودع'],['money','المالية']]){
  await pick(form,name);await next(form).click();await view(form).waitFor();const promised=await preview(form),first=await said(form.locator('.access-bar-tab.is-first'));await back(form).click();
  const own=await open(t,'',{size:PHONE,setup:perms=>{window.access={role:'staff',perms};},arg:SETS[id]});
  await own.locator('.tabbar .tab-item').first().waitFor();
  assert.deepEqual(await all(own.locator('.tabbar .tab-label')),promised.bar,name+': the bar');
  assert.deepEqual(await own.locator('.sidebar .nav-item:not([hidden]) > span').allTextContents(),promised.menu,name+': the menu');
  assert.equal(await said(own.locator('.tab-item[aria-current] .tab-label')),first,name+': the first section');
 }
});

test('a bar of few sections fills the phone, and no two of its icons are the same',async t=>{
 for(const [grants,count] of [[write('invoices shipping'),3],[write('orders catalogue shipping'),4],[SETS.stock,5],[SETS.money,5]]){
  const page=await open(t,'',{size:PHONE,setup:perms=>{window.access={role:'staff',perms};},arg:grants});await page.locator('.tabbar .tab-item').first().waitFor();
  const items=await page.locator('.tabbar .tab-item').evaluateAll(list=>list.map(el=>{const r=el.getBoundingClientRect();return [Math.round(r.left),Math.round(r.width),el.querySelector('use').getAttribute('href')];}));
  assert.equal(items.length,count);assert.ok(items.at(-1)[0]<=8,'the bar ends at the edge: '+items.at(-1)[0]);
  assert.ok(Math.max(...items.map(x=>x[1]))-Math.min(...items.map(x=>x[1]))<=1,'its places are equal');
  assert.equal(new Set(items.map(x=>x[2])).size,count,'one icon each: '+items.map(x=>x[2].split('#')[1]));
 }
});

test('on a computer the choice and what will be seen stand side by side, and a set can be changed section by section',async t=>{
 const page=await open(t,'staff',{setup:owner}),form=await invite(page);
 await view(form).getByText('يلزم اختيار قسم واحد على الأقل لإرسال الدعوة.').waitFor();assert.equal(await next(form).isVisible(),false);
 await form.getByLabel('البريد الإلكتروني').fill('layla@example.test');
 await send(form).click();await form.getByRole('alert').filter({hasText:'يلزم اختيار قسم واحد على الأقل'}).waitFor();
 await pick(form,'الطلبات');
 assert.equal(await said(form.locator('.admin-invite-error')),'','the refusal leaves with the choice');
 const [a,b]=[await form.locator('.access-choose').boundingBox(),await view(form).boundingBox()];
 assert.ok(b.x+b.width<=a.x&&Math.abs(a.y-b.y)<40,'the preview stands beside the choice');
 assert.deepEqual((await preview(form)).facts,['يرى أسماء الزبائن وأرقامهم وعناوينهم','يرى تكلفة المنتجات وربح الشركة','يسجّل في المال: تأكيد التسليم، الدفع المسبق وأجور الشحن وتعويضاته','لا يستلم دفعات الكباتن']);
 assert.deepEqual(await all(form.locator('.access-entry i')),['تعديل','قراءة فقط','تعديل','قراءة فقط','قراءة فقط','تعديل']);
 // The list section by section starts from the set and says how far it went.
 assert.equal(await form.getByLabel('الشحن',{exact:true}).isVisible(),false);
 await pick(form,'اختيار قسم بقسم');const custom=form.locator('.access-set').filter({hasText:'اختيار قسم بقسم'});
 assert.equal(await form.getByLabel('الشحن',{exact:true}).inputValue(),'write');assert.equal(await said(custom.locator('small')),'بدأت من «الطلبات»');
 await form.getByLabel('الشحن',{exact:true}).selectOption('read');await form.getByLabel('المنتجات والأصناف',{exact:true}).selectOption('read');
 assert.equal(await said(custom.locator('small')),'بدأت من «الطلبات» مع تعديلين');
 assert.equal(await said(form.locator('.access-list summary small')),'5 قراءة فقط · 3 قراءة وتعديل');
 assert.equal((await preview(form)).count,'8 أقسام','the list and the menu count the same sections');
 assert.deepEqual((await preview(form)).facts.slice(2),['يسجّل في المال: تأكيد التسليم','لا يستلم دفعات الكباتن']);
 // A search that finds nothing says so and changes nothing.
 await form.getByLabel('بحث في الأقسام').fill('لا شيء كهذا');await form.getByText('لا أقسام مطابقة للبحث.').waitFor();
 await form.getByLabel('بحث في الأقسام').fill('');
 await form.getByRole('button',{name:'مسح الاختيارات'}).click();await view(form).getByText('لن يرى شيئًا بعد').waitFor();
 await send(form).click();await form.getByRole('alert').filter({hasText:'يلزم اختيار قسم واحد على الأقل'}).waitFor();
 await form.getByRole('button',{name:'قراءة لكل الأقسام'}).click();await view(form).getByText('لا يسجّل قبضًا ولا دفعًا').waitFor();
 await pick(form,'كل الأقسام');await view(form).getByText('يسجّل كل العمليات المالية').waitFor();
 assert.deepEqual(await sent(page,'owner-invite-admin'),[]);
 await send(form).click();await form.waitFor({state:'hidden'});
 assert.deepEqual(await sent(page,'owner-invite-admin'),[{console_email:'layla@example.test',name:'',mode:'full',permissions:[]}]);
});

test('leaving full access for every section one by one is a change, and so is the way back',async t=>{
 const every=['home'].concat(await sections());
 const page=await open(t,'staff',{setup:owner,arg:{accounts:[account('نور',[],{role:'full'}),account('سامر ديب',every.map(id=>`console:${id}:write`),{email:'all@example.test'}),account('ليلى',read('orders'),{email:'layla@example.test'})]}});
 let form=await edit(page,'نور');const changes=()=>all(form.locator('.access-change,.access-same'));
 assert.deepEqual(await changes(),['لا تغيير عن صلاحياته الحالية.']);
 await pick(form,'اختيار قسم بقسم');
 const ONLY='مؤشرات الرئيسية ومخططاتها، الموافقة على المسوّقات وإيقافهن، إعدادات التوصيل السريع';
 assert.deepEqual(await changes(),['لن يبقى حسابًا كامل الصلاحيات، ومما يغيب عنه: '+ONLY,'سيفقد الوصول إلى: إدارة صفحة تحميل التطبيقات']);
 assert.equal(await form.getByRole('button',{name:'استعادة صلاحياته الحالية'}).isVisible(),false,'its present access is the set «كل الأقسام»');
 await pick(form,'كل الأقسام');assert.deepEqual(await changes(),['لا تغيير عن صلاحياته الحالية.']);
 assert.equal((await preview(form)).facts.at(-1),'لا يدعو مستخدمين للوحة ولا يغيّر صلاحياتهم');
 await form.getByRole('button',{name:'رجوع',exact:true}).click();await page.getByRole('button',{name:'مغادرة دون حفظ'}).click();await form.waitFor({state:'hidden'});
 form=await edit(page,'سامر ديب');assert.deepEqual(await changes(),['لا تغيير عن صلاحياته الحالية.']);
 await pick(form,'كل الأقسام');
 assert.deepEqual(await changes(),['سيصبح حسابًا كامل الصلاحيات، ومما يُضاف له: '+ONLY,'سيُضاف: إدارة صفحة تحميل التطبيقات']);
 await form.getByRole('button',{name:'حفظ الصلاحيات',exact:true}).click();await form.waitFor({state:'hidden'});
 assert.deepEqual((await sent(page,'owner_save_console_permissions')).map(x=>x.p_mode),['full']);
 // One section it reads today becomes one it changes: it is not counted among the new ones.
 form=await edit(page,'ليلى');await pick(form,'كل الأقسام');
 const {count}=await preview(form),n=parseInt(count);
 assert.equal((await changes())[1],`سيُضاف: تعديل الطلبات، ${n-1} قسمًا في قائمته أدناه`);
});

test('a look at a ready set takes nothing: what the account has now, and what was chosen by hand, are one press away',async t=>{
 for(const size of [PHONE,DESK]){
  const page=await open(t,'staff',{size,setup:owner,arg:{accounts:[account('سامر ديب',[...write('orders catalogue'),...read('teams')])]}});
  let form=await edit(page,'سامر ديب');const own=form.getByRole('button',{name:'استعادة صلاحياته الحالية',exact:true}),mine=form.getByRole('button',{name:'استعادة اختيارك السابق',exact:true});
  const level=name=>form.getByLabel(name,{exact:true}).inputValue(),note=()=>said(form.locator('.access-set').last().locator('small'));
  assert.deepEqual([await own.isVisible(),await mine.isVisible()],[false,false],'nothing to restore yet');
  // By keyboard one arrow is enough to choose the set beside it, and one more to come back.
  await form.locator('[name=access_set]:checked').focus();await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowUp');
  assert.equal(await note(),'بدأت من «الطلبات»');assert.equal(await mine.isVisible(),false);
  await own.click();assert.equal(await note(),'بدأت من صلاحياته الحالية');
  assert.deepEqual([await level('الطلبات'),await level('المنتجات والأصناف'),await level('الفرق والمسوّقات'),await level('الشحن')],['write','write','read','none']);
  assert.equal(await form.locator('.access-same').count(),1);assert.equal(await own.isVisible(),false);
  assert.equal(await page.evaluate(()=>document.activeElement.name),'access_set','the focus is not lost with the button');
  // A list changed by hand waits too, and the present access beside it.
  await form.getByLabel('الشحن',{exact:true}).selectOption('write');await pick(form,'المستودع');await pick(form,'المالية');await pick(form,'اختيار قسم بقسم');
  assert.equal(await level('الشحن'),'none');assert.deepEqual([await own.isVisible(),await mine.isVisible()],[true,true]);
  await mine.click();assert.equal(await note(),'بدأت من صلاحياته الحالية مع تعديل واحد');assert.equal(await level('الشحن'),'write');
  assert.deepEqual([await own.isVisible(),await mine.isVisible()],[true,false]);
  await own.click();assert.equal(await level('الشحن'),'none');
  // An invitation has no present access: only what was chosen by hand comes back.
  await form.locator('.access-back').click();await page.getByRole('button',{name:'مغادرة دون حفظ'}).click();await form.waitFor({state:'hidden'});
  form=await invite(page);await pick(form,'اختيار قسم بقسم');await form.getByLabel('الشحن',{exact:true}).selectOption('read');await pick(form,'الطلبات');await pick(form,'اختيار قسم بقسم');
  assert.equal(await own.isVisible(),false);await mine.click();assert.equal(await level('الشحن'),'read');assert.equal(await level('الطلبات'),'none');
 }
});

test('what a choice changes is said to a screen reader in one short sentence',async t=>{
 const page=await open(t,'staff',{setup:owner,arg:{accounts:[account('سامر ديب',[...read('orders stock'),...write('finance peer-stock')])]}});
 let form=await invite(page);const status=form.getByRole('status');
 await pick(form,'المستودع');assert.equal(await said(status),'5 أقسام في قائمته.');
 await form.getByRole('button',{name:'رجوع',exact:true}).click();await page.getByRole('button',{name:'مغادرة دون حفظ'}).click();await form.waitFor({state:'hidden'});
 form=await edit(page,'سامر ديب');
 await pick(form,'المستودع');assert.equal(await said(status),'5 أقسام في قائمته. المفقود: قسمان. المضاف: قسمان. التعديل المضاف: قسمان.');
 await pick(form,'اختيار قسم بقسم');await form.getByRole('button',{name:'استعادة صلاحياته الحالية'}).click();assert.equal(await said(status),'5 أقسام في قائمته. لا تغيير عن صلاحياته الحالية.');
});

test('the kind of the invitation is changed where it was pressed, and the window keeps its width',async t=>{
 for(const width of [1000,1440,1920]){
  const page=await open(t,'staff',{size:{width,height:900},setup:owner}),form=await invite(page),place=()=>form.evaluate(el=>[document.getElementById('sheet'),...el.querySelectorAll('.invite-kind-option')].map(x=>{const r=x.getBoundingClientRect();return [r.left,r.top,r.width].map(Math.round);}));
  await page.waitForFunction(()=>!document.getAnimations().some(a=>a.playState==='running'&&a.effect?.getTiming().iterations!==Infinity));
  const before=await place(),partner=await form.locator('.invite-kind-option').last().boundingBox();
  await page.mouse.dblclick(partner.x+partner.width/2,partner.y+partner.height/2);
  assert.equal(await form.locator('[name=invite_kind]:checked').inputValue(),'partner','a double press chooses it once');
  assert.deepEqual(await place(),before,'nothing moved at '+width);
  // Its fields stand under the choice, not across the window.
  const [field,choice]=[await form.locator('[data-invite-partner]').boundingBox(),await form.locator('.invite-kind').boundingBox()];
  assert.ok(field.x>=choice.x-1&&field.x+field.width<=choice.x+choice.width+1);
 }
});

test('enlarged to 400% a failure is read by itself, over nothing',async t=>{
 const page=await open(t,'staff',{size:{width:360,height:225},setup:owner}),form=await invite(page);
 await form.getByLabel('البريد الإلكتروني').fill('layla@example.test');await pick(form,'المستودع');await next(form).click();
 await page.evaluate(()=>{window.answer=refused=>refused('');});await send(form).click();
 const error=form.locator('.admin-invite-error');await error.filter({hasText:'تعذّر تأكيد إرسال الدعوة'}).waitFor();
 // Every line of it can be brought into sight, and what is painted there is the message.
 const hidden=await error.locator('span').evaluate(el=>{
  const wrong=[],range=document.createRange();range.selectNodeContents(el);
  for(let i=0;i<range.getClientRects().length;i++){
   el.closest('.admin-invite-error').scrollIntoView({block:i?'end':'start'});
   const r=range.getClientRects()[i],at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
   if(!at||!el.parentElement.contains(at))wrong.push(i+': '+(at?.className||'outside'));
  }
  return wrong;});
 assert.deepEqual(hidden,[]);
 const [say,title]=[await error.boundingBox(),await form.locator('#access-side-title').boundingBox()];
 assert.ok(say.y>=title.y+title.height||say.y+say.height<=title.y,'the message stands over the title');
 // The buttons stay, and the choice can still be reached from here.
 const foot=await form.locator('.sheet-footer').boundingBox();assert.ok(foot.y+foot.height<=226);
 await back(form).click();await next(form).waitFor();
});

test('changing an account says first what it loses, what becomes reading only and what is added',async t=>{
 const before=[...write('orders finance peer-stock'),...read('stock')];
 for(const size of [PHONE,DESK]){
  const page=await open(t,'staff',{size,setup:owner,arg:{accounts:[account('سامر ديب',before)]}}),form=await edit(page,'سامر ديب');
  assert.equal(await page.locator('#sheet-title').textContent(),'صلاحيات سامر ديب');
  // Its sections are no ready set: it opens section by section, as it is.
  assert.equal(await form.getByRole('radio',{name:/^اختيار قسم بقسم/}).isChecked(),true);assert.equal(await form.getByLabel('المستودعات والمخزون',{exact:true}).inputValue(),'read');
  await pick(form,'المستودع');if(size===PHONE)await next(form).click();
  assert.deepEqual(await all(form.locator('.access-change')),['سيفقد الوصول إلى: الطلبات، التحصيل والحسابات','سيُضاف: تعديل المستودعات والمخزون، تعديل طلبات انتظار المنتجات، فواتير المنتجات، مناقلات المستودعات']);
  if(size===PHONE)await back(form).click();
  await pick(form,'اختيار قسم بقسم');await form.getByLabel('المناقلات بين الكباتن',{exact:true}).selectOption('read');if(size===PHONE)await next(form).click();
  assert.equal((await all(form.locator('.access-change'))).includes('سيصبح للقراءة فقط: المناقلات بين الكباتن'),true);
  await form.getByRole('button',{name:'حفظ الصلاحيات',exact:true}).click();await form.waitFor({state:'hidden'});
  assert.deepEqual(await sent(page,'owner_save_console_permissions'),[{p_email:'samer@example.test',p_mode:'custom',p_permissions:[...write('stock invoices transfers'),...read('peer-stock')],p_previous:before}]);
 }
});

test('an account saved without a change keeps its sections, and one made with a set opens on that set',async t=>{
 const old=[...write('catalogue'),...read('teams')];
 const page=await open(t,'staff',{setup:owner,arg:{accounts:[account('سامر ديب',old),account('ليلى حسن',SETS.money,{email:'layla@example.test'}),account('نور',[],{email:'nour@example.test',role:'full'})]}});
 let form=await edit(page,'سامر ديب');
 assert.equal(await form.locator('.access-change').count(),0);
 await form.getByRole('button',{name:'حفظ الصلاحيات',exact:true}).click();await form.waitFor({state:'hidden'});
 assert.deepEqual((await sent(page,'owner_save_console_permissions'))[0].p_permissions,old);
 for(const [name,set] of [['ليلى حسن','المالية'],['نور','كل الأقسام']]){
  form=await edit(page,name);assert.equal(await form.getByRole('radio',{name:new RegExp('^'+set)}).isChecked(),true,name);
  await form.getByRole('button',{name:'رجوع',exact:true}).click();await form.waitFor({state:'hidden'});
 }
});

test('while it is sent nothing can be pressed twice, a failure keeps the choices with a new try, and a refusal speaks for itself',async t=>{
 for(const size of [PHONE,DESK]){
  const page=await open(t,'staff',{size,setup:owner}),form=await invite(page),error=form.locator('.admin-invite-error');
  await form.getByLabel('البريد الإلكتروني').fill('layla@example.test');await pick(form,'المستودع');if(size===PHONE)await next(form).click();
  // The answer waits until the test lets it go: the button says what is going on, and everything is held.
  await page.evaluate(()=>{window.answer=refused=>new Promise(go=>{window.fail=()=>go(refused(''));});});
  await send(form).click();const waiting=form.getByRole('button',{name:'جارٍ إرسال الدعوة…'});await waiting.waitFor();
  assert.equal(await waiting.isDisabled(),true);assert.equal(await form.locator('button:enabled,input:enabled').count(),0);
  await page.evaluate(()=>window.fail());
  await error.filter({hasText:'تعذّر تأكيد إرسال الدعوة'}).waitFor();
  const again=form.getByRole('button',{name:'إعادة المحاولة',exact:true});await again.waitFor();
  const [say,foot]=[await error.boundingBox(),await form.locator('.sheet-footer').boundingBox()];
  assert.ok(say.y+say.height<=foot.y+1&&say.y>=0,'the failure stands above the buttons');
  assert.equal(await form.locator('[name=access_set]:checked').inputValue(),'stock');
  // The server's own refusal is no failure to try again: its words say what to do, and the account is not made.
  await page.evaluate(()=>{window.answer=refused=>refused('يوجد حساب إداري بهذا البريد. عدّل صلاحياته من قائمة الحسابات',{status:409});});
  await again.click();await error.filter({hasText:'يوجد حساب إداري بهذا البريد'}).waitFor();
  await send(form).waitFor();assert.equal(await page.evaluate(()=>window.accounts.length),0);
  await send(form).click();await form.waitFor({state:'hidden'});
  assert.deepEqual((await sent(page,'owner-invite-admin')).map(x=>x.permissions),[SETS.stock,SETS.stock,SETS.stock]);
 }
});

test('when someone else changed the account first, nothing is overwritten and the change is shown against what it has now',async t=>{
 const before=read('orders');
 const page=await open(t,'staff',{setup:owner,arg:{accounts:[account('سامر ديب',before)]}}),form=await edit(page,'سامر ديب');
 await pick(form,'المستودع');await page.evaluate(()=>{window.accounts[0].permissions=['console:orders:read','console:finance:write'];});
 await form.getByRole('button',{name:'حفظ الصلاحيات',exact:true}).click();
 await form.locator('.admin-invite-error').filter({hasText:'تغيّرت الصلاحيات'}).waitFor();
 assert.equal(await page.evaluate(()=>window.accounts[0].permissions.length),2);
 await form.getByRole('button',{name:'عرض صلاحياته الآن',exact:true}).click();
 await form.locator('.access-change').filter({hasText:'سيفقد الوصول إلى: الطلبات، التحصيل والحسابات'}).waitFor();
 assert.equal(await form.getByRole('radio',{name:/^المستودع/}).isChecked(),true,'the choice is kept');
 await form.getByRole('button',{name:'حفظ الصلاحيات',exact:true}).click();await form.waitFor({state:'hidden'});
 assert.deepEqual(await page.evaluate(()=>window.accounts[0].permissions),SETS.stock);
 assert.deepEqual((await sent(page,'owner_save_console_permissions')).map(x=>x.p_previous.length),[1,2]);
});

test('only the owner is offered the invitation and the access of an account',async t=>{
 const page=await open(t,'staff',{setup:()=>{window.access={role:'full',perms:null};}});
 await page.getByRole('tab',{name:/كباتن التوصيل/}).waitFor();
 assert.equal(await page.getByRole('button',{name:'دعوة مستخدم'}).count(),0);assert.equal(await page.getByRole('tab',{name:/حسابات اللوحة/}).count(),0);
 assert.equal(await reads(page,'owner_admin_invites'),0);
});

test('at every width, with long names, large text, a slow answer and no motion, nothing is cut and every control can be pressed',async t=>{
 const long='ليلى عبد الرحمن الحسن المصطفى من مستودع المنطقة الشرقية الجديد في حلب';
 for(const [width,height] of [[320,640],[390,844],[768,1024],[1440,900],[1920,1080]]){
  const page=await open(t,'staff',{size:{width,height},options:{reducedMotion:'reduce'},setup:owner,arg:{delay:700,accounts:[account(long,read('orders catalogue teams finance activity settings'))]}});
  await page.evaluate(()=>document.documentElement.setAttribute('data-type','large'));
  const form=await edit(page,'ليلى');
  const fits=where=>form.evaluate((el,where)=>{
   const wrong=[],seen=n=>n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden',box=el.getBoundingClientRect();
   if(document.documentElement.scrollWidth>innerWidth)wrong.push('the page scrolls sideways');
   for(const n of el.querySelectorAll('.sheet-body,.access-choose,.access-side'))if(seen(n)&&n.scrollWidth>n.clientWidth+1)wrong.push(n.className+' scrolls sideways');
   for(const n of el.querySelectorAll('button,select,summary,.access-set,.invite-kind-option')){const r=n.getBoundingClientRect();if(seen(n)&&r.height<43.5)wrong.push((n.className||n.name)+' is '+Math.round(r.height)+'px high');}
   for(const n of el.querySelectorAll('.access-side *,.access-set *,.sheet-footer *')){const r=n.getBoundingClientRect();if(seen(n)&&r.width&&(r.left<box.left-1||r.right>box.right+1))wrong.push(n.className+' leaves the sheet');}
   const foot=el.querySelector('.sheet-footer').getBoundingClientRect();if(foot.bottom>innerHeight+1)wrong.push('the buttons are under the screen');
   if(innerWidth<=760)for(const n of el.querySelectorAll('input:not([type=radio]),select'))if(seen(n)&&parseFloat(getComputedStyle(n).fontSize)<16)wrong.push(n.name+' zooms the phone');
   return wrong.map(x=>where+': '+x);
  },where+' at '+width);
  assert.deepEqual(await fits('the list'),[]);
  for(const name of ['الطلبات','المالية','كل الأقسام']){
   await pick(form,name);if(width<900)await next(form).click();await view(form).waitFor();
   assert.deepEqual(await fits(name),[]);assert.equal(await form.evaluate(el=>el.getAnimations({subtree:true}).length),0,'no motion');
   if(width<900)await back(form).click();
  }
 }
});

test('what is written can be read in every style, light and dark',async t=>{
 const page=await open(t,'staff',{setup:owner,arg:{accounts:[account('سامر ديب',read('orders catalogue'))]}}),form=await edit(page,'سامر ديب');
 await form.getByLabel('المنتجات والأصناف',{exact:true}).selectOption('none');await form.getByLabel('الشحن',{exact:true}).selectOption('write');
 assert.equal(await form.locator('.access-set,.access-change,.access-entry,.access-facts li').count()>10,true);
 assert.deepEqual(await weakText(page,'#admin-invite-form :is(.access-set,.access-list,.access-side)'),[]);
});
});
