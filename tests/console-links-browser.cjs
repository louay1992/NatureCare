// An open record has an address of its own (console-links.js, wired in console-app.js): a reload opens it again over its list,
// Back closes it, «نسخ الرابط» copies it, and a colleague who opens it signed out signs in first and then stands on it.
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,reads,DESK,PHONE,uuid}=require('./console-live-harness.cjs');

// One team, one marketer and one product beside the orders, follow-ups and transfers of the harness. A test takes a record away
// with window.gone, and holds or fails a read with window.replies.
const setup=()=>{
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),T='2026-12-20T08:00:00Z';
 const team={id:id(600),team_no:7,name:'فريق الشام',code:'SHAM2026',active:true,supervisor_id:id(601),supervisor:'سلمى',marketers:3,pending:0,orders:3};
 const person={id:id(610),user_id:id(611),name:'ميرا الحلبي',phone:'0933111222',status:'approved',team:'فريق الشام',team_code:'SHAM2026',balance:0,held:0,decided_at:T};
 const product={id:id(620),name:'كريم الورد',category_id:id(621),category:'عناية',price:100,price_usd:1,cost:40,cost_usd:.4,manual_prices:false,max_order_qty:5,marketer_profit_cap:20,marketer_points:0,supervisor_points:0,sales_unit:'قطعة',
  active:true,app_published:true,archived_at:null,summary:'ملخص',description:'',usage:'',ingredients:'',warnings:'',tags:[],updated_at:T,created_at:T,media:[],collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:12,reserved:2},sold_30d:7};
 // The clipboard of this page alone: the tests run side by side.
 Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}}});
 const there=(row,said)=>{if(window.gone)throw Error(said);return row;};
 window.replies={
  admin_team_directory:args=>({total:1,offset:args.p_offset,limit:args.p_limit,rows:[team],summary:{teams:1,active:1,approved:3,pending:0}}),
  admin_team_details:async()=>there({...team,margin:10,supervisor:{id:team.supervisor_id,name:'سلمى',phone:'0911000001'},manager:null,deputy:null,members:{approved:3,pending:0,suspended:0,rejected:0},product_margins:0,orders:{open:3,delivered:4,returned:0}},'الفريق غير موجود'),
  admin_user_directory:args=>({role:args.p_role,total:args.p_role==='marketer'?1:0,offset:0,limit:50,rows:args.p_role==='marketer'?[person]:[],counts:{captain:0,marketer:1,supervisor:0,manager:0,deputy:0}}),
  admin_user_details:async()=>there({...person,role:'marketer',province:'دمشق',team:{id:team.id,name:team.name,code:team.code,active:true,supervisor:'سلمى',manager:null,deputy:null},orders:{total:1,open:1,delivered:0,returned:0,cancelled:0},requested_at:T},'المسوّقة غير موجودة'),
  admin_catalogue:()=>({products:window.gone?[]:[product],collections:[],tags:[]}),
  ...window.gone&&{admin_order_details:async()=>{throw Error('الطلب غير موجود');},stock_transfer_details:async()=>{throw Error('المناقلة غير متاحة لهذا الحساب');},admin_followups:()=>({rows:[],counts:{postponed:0,calls:0}})}
 };
};
// What stands in each section: the row that opens it, its address, and words only it says.
const KINDS=[
 {kind:'الطلب',section:'orders',at:'orders/'+uuid(160),row:`#page [data-action="order"][data-value="${uuid(160)}"]`,title:'الطلب #160',gone:'الطلب غير موجود'},
 {kind:'المنتج',section:'catalogue',at:'catalogue/'+uuid(620),row:`#page [data-value="product:${uuid(620)}"]`,title:'كريم الورد',gone:'المنتج غير موجود'},
 {kind:'الفريق',section:'teams',at:'teams/'+uuid(600),row:`#page [data-action="team-details"][data-value="${uuid(600)}"]`,title:'فريق الشام',gone:'الفريق غير موجود'},
 {kind:'الحساب',section:'staff',at:'staff/marketer/'+uuid(610),row:`#page [data-action="user-details"][data-value="${uuid(610)}"]`,title:'ميرا الحلبي',gone:'المسوّقة غير موجودة',before:page=>page.locator('#page [data-action="users-role"][data-value="marketer"]').locator('visible=true').first().click()},
 {kind:'المتابعة',section:'followups',at:'followups/'+uuid(402),row:`#page [data-action="ops-followup"][data-value="${uuid(402)}"]`,title:'متابعة الطلب #102',gone:'المتابعة غير موجودة'},
 {kind:'المناقلة',section:'transfers',at:'transfers/'+uuid(852),row:`#page [data-action="transfer-view"][data-value="${uuid(852)}"]`,title:'مناقلة 2',gone:'المناقلة غير متاحة'},
];
const [ORDER,,TEAM,,FOLLOWUP]=KINDS;
const at=page=>page.evaluate(()=>location.hash.slice(1)),title=page=>page.locator('#sheet[open] #sheet-title');
/** The record is on screen under its own address. */
const shows=async(page,{title:text,at:address},message='')=>{await title(page).filter({hasText:text}).waitFor();await page.waitForFunction(a=>location.hash==='#'+a,address).catch(async()=>assert.equal(await at(page),address,message));};
/** Only the list of `section` is on screen, under its own address. */
const lists=async(page,section,message='')=>{await page.waitForFunction(()=>!document.querySelector('#sheet').open);await page.waitForFunction(s=>location.hash==='#'+s,section).catch(async()=>assert.equal(await at(page),section,message));
 assert.equal(await page.locator('#main').getAttribute('data-route'),section,message);};
const press=(page,row)=>page.locator(row).locator('visible=true').first().click();
const said=(page,text)=>page.locator('.nc-message',{hasText:text});
const copy=page=>page.locator('#sheet').getByRole('button',{name:'نسخ الرابط'});
const copyRoom=async page=>(await page.waitForFunction(()=>{const b=document.querySelector('#sheet [data-action="link-copy"]');return b&&Math.min(b.offsetWidth,b.offsetHeight);})).jsonValue();

describe('links to records',{concurrency:3},()=>{
for(const size of [DESK,PHONE])for(const kind of KINDS)test(`${kind.kind} has an address, ${size.width}`,async t=>{
 const page=await open(t,'home',{size,setup});await page.locator('.nav-item,.tab-item').first().waitFor({state:'attached'});
 await page.evaluate(s=>{location.hash=s;},kind.section);await kind.before?.(page);
 await press(page,kind.row);await shows(page,kind);
 // Its section and its own number, nothing about a person.
 assert.match(kind.at,/^[a-z-]+(\/[a-z]+)?\/[0-9a-f-]{36}$/);
 // The details of a team or an account draw the head again when they come: the button is found and measured in one step, or the
 // one just taken away is measured, which has no size.
 const room=await copyRoom(page);assert.ok(room>=(size===PHONE?44:32),'room for a finger: '+room);
 await copy(page).click();await said(page,'نُسخ رابط '+kind.kind).waitFor();
 assert.equal(await page.evaluate(()=>window.copied),await page.evaluate(()=>location.origin+'/console#')+kind.at);
 // A reload: the same record over the same list, and no step more in the history.
 const steps=await page.evaluate(()=>history.length);
 await page.reload();await shows(page,kind,'the record is open again');assert.equal(await page.locator('#main').getAttribute('data-route'),kind.section);
 await page.locator(kind.row).first().waitFor({state:'attached'});assert.equal(await page.evaluate(()=>history.length),steps);
 await page.goBack();await lists(page,kind.section,'Back closes it');
 await page.waitForFunction(id=>document.activeElement?.closest?.('#page')&&document.activeElement.closest('[data-value]')?.dataset.value.includes(id),kind.at.split('/').at(-1)).catch(()=>assert.fail('the focus is back on its row'));
 await page.goForward();await shows(page,kind,'and forward opens it again');
 // Its own way out leaves the address of the list, and the next Back leaves the section.
 await page.locator(size===PHONE&&await page.locator('#sheet .record-back').isVisible()?'#sheet .record-back':'#sheet [data-action="close"]').locator('visible=true').first().click();await lists(page,kind.section);
 await page.goBack();await lists(page,'home','one step for the record, one for the section');
});

for(const size of [DESK,PHONE])test(`Back before its details came leaves the focus on its row, ${size.width}`,async t=>{
 const page=await open(t,ORDER.at,{size,setup});await shows(page,ORDER);
 // Back is pressed the moment its name stands over the list, as a quick finger would.
 await page.addInitScript(([row,title])=>{const turn=setInterval(()=>{if(!document.querySelector(row)||!document.querySelector('#sheet[open] #sheet-title')?.textContent.includes(title))return;clearInterval(turn);history.back();},1);},[ORDER.row,ORDER.title]);
 await page.reload();await lists(page,ORDER.section);
 await page.waitForFunction(id=>document.activeElement?.closest?.('#page [data-value]')?.dataset.value===id,uuid(160)).catch(()=>assert.fail('the focus is back on its row'));
});

for(const size of [DESK,PHONE])test(`a colleague opens the link, ${size.width}`,async t=>{
 // Signed out: she signs in first and lands on it. Back is the list of its section.
 const page=await open(t,TEAM.at,{size,setup:`(${setup})();window.signedOut=true;`});
 await page.locator('#login-form').waitFor();assert.equal(await at(page),TEAM.at,'the address waits behind the login');
 await page.locator('#login-form [name=email]').fill('qa@example.test');await page.locator('#login-form [name=password]').fill('x');await page.locator('#login-form button[type=submit]').click();
 await shows(page,TEAM);await page.goBack();await lists(page,'teams');
 // Signed in, in a new tab.
 const other=await open(t,ORDER.at,{size,setup});await shows(other,ORDER);
 await other.locator(size===PHONE?'#sheet .record-back':'#sheet [data-action="close"]').locator('visible=true').first().click();await lists(other,'orders');
});

test('a record that is gone, or not for this account, says so over a section that opens',async t=>{
 for(const kind of KINDS){
  const page=await open(t,kind.at,{setup:`window.gone=true;(${setup})();`});
  await said(page,'تعذّر فتح الرابط: '+kind.gone).waitFor();await lists(page,kind.section,kind.kind);
  assert.equal(await page.evaluate(()=>history.state?.nc),'route','the section is the step in the history');
 }
 // No orders for this account: its first section opens, and the message names the one that is missing.
 const page=await open(t,ORDER.at,{setup:()=>{window.access={role:'staff',perms:['console:transfers:read']};}});
 await said(page,'لا يفتح هذا الحساب قسم «الطلبات»').waitFor();await lists(page,'transfers');
 assert.equal(await reads(page,'admin_order_details'),0,'and nothing of the order is asked for');
 // A reader opens what he may see.
 const reader=await open(t,'transfers/'+uuid(852),{setup:()=>{window.access={role:'staff',perms:['console:transfers:read']};}});await shows(reader,KINDS[5]);await copy(reader).waitFor();
});

test('a link that is cut or old still opens its section',async t=>{
 const page=await open(t,'orders/',{setup});await page.locator('[data-row-order]').first().waitFor();await lists(page,'orders');
 for(const [hash,section] of [['orders/زبون','orders'],['orders/'+uuid(160)+'/x/y','orders'],['staff/'+uuid(610),'staff'],['nothing/'+uuid(1),'home'],['teams','teams']]){
  await page.evaluate(h=>{location.hash=h;},hash);await lists(page,section,hash);
 }
});

test('a server that does not answer keeps the link, and «إعادة المحاولة» opens it',async t=>{
 const page=await open(t,ORDER.at,{setup:`(${setup})();window.replies.admin_order_details=()=>Promise.reject(Object.assign(Error('Failed to fetch')));`});
 const sheet=page.locator('#sheet[open]');await sheet.getByText('تعذّر الاتصال بالخادم').waitFor();assert.equal(await at(page),ORDER.at);
 await page.evaluate(()=>{delete window.replies.admin_order_details;});await sheet.getByRole('button',{name:'إعادة المحاولة'}).click();await shows(page,ORDER);
});

for(const size of [DESK,PHONE])test(`the address follows what is open, ${size.width}`,async t=>{
 const page=await open(t,'orders',{size,setup});await press(page,ORDER.row);await shows(page,ORDER);
 const next={title:'الطلب #159',at:'orders/'+uuid(159)};
 await page.locator('.nc-sequence').getByRole('button',{name:'التالي'}).click();await shows(page,next,'the next order takes the address');
 // Held down or pressed in a row: the one she stops at.
 for(let n=0;n<3;n++)await page.locator('.nc-sequence').getByRole('button',{name:'التالي'}).click();await shows(page,{title:'الطلب #156',at:'orders/'+uuid(156)});
 await page.goBack();await lists(page,'orders','one Back, however many orders were passed');
 // A record inside another: each has its own step and its own address, also after a reload in the inner one.
 await page.evaluate(()=>{location.hash='followups';});await press(page,FOLLOWUP.row);await shows(page,FOLLOWUP);
 const inner={title:'الطلب #102',at:'orders/'+uuid(102)};
 await page.locator(`#sheet [data-action="order"][data-value="${uuid(102)}"]`).first().click();await shows(page,inner);
 await page.reload();await shows(page,inner);assert.equal(await page.locator('#main').getAttribute('data-route'),'followups','over the section it was opened from');
 await page.goBack();await shows(page,FOLLOWUP,'Back returns to the follow-up');
 await page.goBack();await lists(page,'followups');await page.goBack();await lists(page,'orders');
 // A link typed or pasted while a record is open.
 await press(page,ORDER.row);await shows(page,ORDER);
 await page.evaluate(h=>{location.hash=h;},next.at);await shows(page,next,'another order');
 await page.evaluate(h=>{location.hash=h;},TEAM.at);await shows(page,TEAM,'a record of another section');assert.equal(await page.locator('#main').getAttribute('data-route'),'teams');
 await page.goBack();await lists(page,'teams');
});

test('unsaved work is asked about before a link or Back, and a no keeps the address',async t=>{
 const page=await open(t,'orders',{setup});await press(page,ORDER.row);await shows(page,ORDER);
 await page.locator('#sheet').getByRole('button',{name:'تعديل الطلب'}).first().click();const form=page.locator('#sheet form#editor');await form.waitFor();
 await form.locator('textarea,input[type=text],input:not([type])').locator('visible=true').first().fill('قيمة جديدة');
 const confirm=page.locator('#confirm'),answer=name=>confirm.getByRole('button',{name,exact:true}).click();
 for(const leave of [()=>page.goBack(),()=>page.evaluate(h=>{location.hash=h;},'orders/'+uuid(159)),()=>page.evaluate(h=>{location.hash=h;},TEAM.at)]){
  await leave();await confirm.getByText('مغادرة التعديل؟').waitFor();await answer('متابعة التعديل');
  await page.waitForFunction(a=>location.hash==='#'+a,ORDER.at);assert.ok(await form.isVisible(),'the form stays');
 }
 await page.goBack();await confirm.getByText('مغادرة التعديل؟').waitFor();await answer('مغادرة دون حفظ');await lists(page,'orders','no step was left behind');
});

test('a clipboard that refuses shows the address',async t=>{
 const page=await open(t,ORDER.at,{setup:`(${setup})();navigator.clipboard.writeText=()=>Promise.reject(Error('no'));`});
 await shows(page,ORDER);await copy(page).click();await said(page,'تعذّر النسخ. الرابط: ').waitFor();assert.ok((await said(page,'تعذّر النسخ').innerText()).includes('/console#'+ORDER.at));
});
});
