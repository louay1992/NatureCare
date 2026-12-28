// What is typed in a record that stands beside its list (the desktop), or in a step inside a record: whatever would take its
// place asks first. «رجوع» keeps the form and its text; «مغادرة» goes on to what was pressed, in one press. What only changes
// the list beside it (a status, a filter) asks nothing and leaves the form alone.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');

const id=n=>'00000000-0000-4000-8000-0000000000'+String(n).padStart(2,'0');
const orders=[41,42,43].map(n=>({id:id(n),order_no:n,status:'assigned',order_source:'marketer_app',customer_name:'زبونة '+n,customer_phone:'0944000'+n+'0',customer_address:'المزة، بناء '+n,
 captain_id:null,area_id:null,total:55,delivery_fee:5,created_at:'2026-12-20T10:00:00Z',changed_at:'2026-12-20T10:00:00Z',items:[],order_items:[],events:[]}));
const line={product_id:id(70),name:'كريم مرطب',code:'1070',requested:5,prepared:0,shipped:0,received:0,damaged:0,missing:0,excess:0,remaining:0};
const transfer={id:id(60),transfer_no:7,status:'draft',revision:1,source_id:id(80),source_name:'المستودع الرئيسي',destination_id:id(81),destination_name:'مستودع حلب',note:'',created_at:'2026-12-20T10:00:00Z',items:[line],events:[]};
const answers={admin_search:{orders:[{id:id(43),order_no:43,customer:'زبونة 43',phone:'0944000430'}]},
 admin_order_directory:{total:3,amount:165,offset:0,limit:50,rows:orders,facets:{all:3,assigned:3}},working_orders:orders,
 stock_transfer_page:{total:1,rows:[{...transfer,remaining:5,differences:0}]},stock_transfer_details:transfer};

withConsole(async open=>{
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const {page,context,mode,faults,settle}=await open({viewport}),name=viewport.width+': ',desk=viewport.width>760;
  Object.assign(mode.answers,answers);
  const sheet=page.locator('#sheet'),confirm=page.locator('#confirm'),visible=s=>page.locator(s).locator('visible=true').first();
  const asks=async why=>{await confirm.getByText('مغادرة التعديل؟').waitFor({timeout:3000}).catch(()=>assert.fail(name+why+': asks first'));};
  const answer=async text=>{await confirm.getByRole('button',{name:text,exact:true}).click();await page.waitForTimeout(80);};
  const go=async hash=>{await page.evaluate(h=>{location.hash=h;},hash);await page.waitForTimeout(150);await settle();};

  if(desk){
   await go('orders');
   const customer=sheet.locator('#editor [name=customer_name]');
   const edit=async n=>{await page.locator('[data-row-order="'+id(n)+'"] [data-action=order]').first().click();await sheet.locator('[data-value="order-edit:'+id(n)+'"]').click();await customer.waitFor();};
   const kept=async(why,text)=>{assert.equal(await confirm.evaluate(d=>d.open),false,name+why+': nothing is asked');assert.equal(await customer.inputValue(),text,name+why+': the text stays');};
   const shows=n=>sheet.locator('.sheet-head h2').filter({hasText:'#'+n}).waitFor({timeout:3000});

   // Nothing typed: another row opens at once, as before.
   await edit(41);await page.locator('[data-row-order="'+id(42)+'"] .order-customer b').click();await shows(42);assert.equal(await confirm.evaluate(d=>d.open),false);
   // Typed: the row itself, its number, and «طلب جديد» all ask.
   await edit(41);await customer.fill('ريم الخطيب');
   for(const [why,press] of [['another row',()=>page.locator('[data-row-order="'+id(42)+'"] .order-customer b').click()],
    ['another order’s number',()=>page.locator('[data-row-order="'+id(42)+'"] [data-action=order]').first().click()],
    ['a new order',()=>visible('#page [data-action=order-new]').click()]]){
    await press();await asks(why);await answer('متابعة التعديل');await kept(why,'ريم الخطيب');
   }
   // The arrows of the list: the same.
   await page.locator('[data-row-order="'+id(41)+'"] [data-action=order]').first().focus();await page.keyboard.press('ArrowDown');await asks('the arrow keys');await answer('متابعة التعديل');await kept('the arrow keys','ريم الخطيب');
   // What only changes the list leaves the form alone.
   await visible('#page details[data-popover]:has([data-action=order-status]) > summary').click();await visible('#page [data-action=order-status][data-value=assigned]').click();await settle();await kept('a status of the list','ريم الخطيب');
   await page.keyboard.press('Escape');
   // The search opens over the form; its result takes the form's place.
   await visible('[data-action=search]').click();await page.locator('#command input').first().fill('43');await settle();
   await page.locator('#command [data-action=search-result][data-value="order:'+id(43)+'"]').first().click();await asks('a result of the search');await answer('متابعة التعديل');
   if(await page.locator('#command').evaluate(d=>d.open))await page.locator('#command [data-action=search-close]').click();
   await kept('a result of the search','ريم الخطيب');
   // A yes goes on in the same press.
   await page.locator('[data-row-order="'+id(42)+'"] .order-customer b').click();await asks('another row');await answer('مغادرة دون حفظ');await shows(42);assert.equal(await customer.count(),0);
   assert.equal(await page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});dispatchEvent(e);return !e.defaultPrevented;}),true,name+'and nothing is left unsaved');
   await sheet.locator('[data-action=close]').first().click();
  }

  // A step inside a record: «رجوع للتفاصيل» in a transfer.
  await go('transfers');
  await visible('[data-action=transfer-view]').click();
  // On a phone it is behind «إجراءات أخرى» (console-record-bar.js).
  const edits=async()=>{if(!desk){await sheet.getByRole('button',{name:'إجراءات أخرى'}).click();await page.locator('#order-more').getByRole('button',{name:'تعديل المسودة'}).click();}else await sheet.locator('[data-transfer-operation=edit]').click();};
  await edits();
  const back=sheet.locator('[data-transfer-back]'),note=sheet.locator('[name=note]');await back.waitFor();
  await back.click();await edits();await note.fill('تصل قبل الظهر');
  await back.click();await asks('back to the transfer');await answer('متابعة التعديل');assert.equal(await note.inputValue(),'تصل قبل الظهر');
  await back.click();await asks('back to the transfer');await answer('مغادرة دون حفظ');await sheet.locator('[data-transfer-operation=edit]').waitFor({state:'attached'});
  await visible('#sheet :is([data-action=close],[data-action=record-back])').click();await sheet.waitFor({state:'hidden'});
  // Escape again and again: the browser closes a window by force after the first refusal; the typed text comes back with it.
  await go('coverage');await page.locator('#page').getByRole('button',{name:'محافظة جديدة'}).first().click();
  const place=sheet.locator('form input:not([type=checkbox]):not([type=hidden])').first();await place.fill('ريف دمشق');
  for(let i=0;i<7;i++){await page.keyboard.press('Escape');await page.waitForTimeout(120);}
  assert.equal(await sheet.evaluate(d=>d.open),true,name+'Escape seven times: the window stays');assert.equal(await place.inputValue(),'ريف دمشق');
  if(!await confirm.evaluate(d=>d.open)){await page.keyboard.press('Escape');}await asks('Escape');await answer('مغادرة دون حفظ');await sheet.waitFor({state:'hidden'});
  assert.deepEqual(faults,[]);await context.close();
 }
 console.log('console leave record browser: passed');
}).catch(error=>{console.error(error);process.exit(1);});
