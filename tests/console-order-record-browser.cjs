// The open order when an answer is missing: details that could not be read say so at the top, with a way to read them again, and
// are read by themselves once the connection is back or the lists were refreshed; a decision whose answer was lost is checked
// when its question is closed; and after a decision the record stays where it was being read.
const assert=require('node:assert/strict');
const {withConsole,json}=require('./console-real-client.cjs');

const id=n=>'00000000-0000-4000-8000-0000000000'+String(n).padStart(2,'0'),at='2026-12-20T10:00:00Z';
const order=()=>({id:id(41),order_no:41,status:'assigned',order_source:'marketer_app',customer_name:'زبونة 41',customer_phone:'0944000410',customer_address:'المزة، بناء 41',captain_id:null,area_id:null,
 total:55,delivery_fee:5,created_at:at,changed_at:at,items:[],order_items:[],events:[]});
const full=o=>({...o,warehouse:'مستودع المزة',captain:'سامي',items:[{id:'i1',product_id:id(70),name:'كريم مرطب',qty:1,unit_price:50,line_total:50}],items_total:50,price_requests:[],ledger:[],
 events:Array.from({length:12},(_,i)=>({status:'assigned',note:'ملاحظة '+i,at})),breakdown:{items_total:50,delivery_fee:5,total:55,product_value:50,cost:20,supervisor:5,marketer:5,manager:0,deputy:0,company_net:20},can:{edit:true,cancel:true}});

withConsole(async open=>{
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const {page,context,mode,faults,settle}=await open({viewport}),name=viewport.width+': ',o=order();
  const list=()=>({total:1,amount:55,offset:0,limit:50,rows:[o],facets:{all:1,assigned:1}});
  let unread=true,lost=false;
  mode.fail=route=>{
   const url=new URL(route.request().url()),fn=url.pathname.split('/rpc/')[1]||'';
   if(unread&&(/^admin_order_(details|trace|revisions)$/.test(fn)||/\/rest\/v1\/order_(items|events)$/.test(url.pathname)))return route.fulfill(json(503,{message:'upstream'}));
   if(fn==='cancel_order'){o.status='cancelled';return lost?route.abort('connectionreset'):route.fulfill(json(200,null));}
   if(fn==='set_order_note'){o.note='بعد العصر';return route.fulfill(json(200,null));}
   if(fn==='admin_order_directory')return route.fulfill(json(200,list()));
   if(fn==='working_orders')return route.fulfill(json(200,[o]));
   if(fn==='admin_order_details')return route.fulfill(json(200,full(o)));
   return route.fulfill(json(200,mode.reply(route)));
  };
  const sheet=page.locator('#sheet'),again=sheet.getByRole('button',{name:'إعادة المحاولة'}),confirm=page.locator('#confirm');
  await page.evaluate(()=>{location.hash='orders';});await page.waitForTimeout(150);await settle();
  await page.locator('#page [data-action=order]').locator('visible=true').first().click();await settle();

  // ---- the details did not arrive ----
  await again.waitFor({timeout:3000}).catch(()=>assert.fail(name+'a way to read them again'));
  assert.match(await sheet.locator('.sheet-body').innerText(),/تعذّرت قراءة تفاصيل الطلب/);
  assert.doesNotMatch(await sheet.innerText(),/جارٍ/,name+'nothing says that it is still being read');
  assert.ok(await again.evaluate((el,h)=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=h*.6;},viewport.height),name+'at the top of the record');
  await again.click();await settle();assert.equal(await again.count(),1,name+'still no answer: it stays');
  assert.equal(await sheet.evaluate(s=>s.contains(document.activeElement)),true,name+'the focus stays in the record');
  // The lists were refreshed: the open order is read with them.
  unread=false;await page.evaluate(()=>document.querySelector('[data-action=refresh]').click());await settle();
  await sheet.getByText('مستودع المزة').first().waitFor({timeout:3000}).catch(()=>assert.fail(name+'read again with the lists'));assert.equal(await again.count(),0);

  // ---- the line was cut: the order is read once it is back ----
  await sheet.locator('[data-action=record-back],[data-action=close]').locator('visible=true').first().click();await page.waitForTimeout(300);unread=true;
  await page.locator('#page [data-action=order]').locator('visible=true').first().click();await settle();await again.waitFor();
  unread=false;await page.evaluate(()=>{dispatchEvent(new Event('offline'));dispatchEvent(new Event('online'));});await settle();
  await sheet.getByText('مستودع المزة').first().waitFor({timeout:3000}).catch(()=>assert.fail(name+'read again by itself once the connection is back'));

  // ---- a decision leaves the record where it was being read, and the focus on the button that took it ----
  // Beside the list the actions stand in the page; on a phone they are behind «إجراءات أخرى» in its bar, wherever she reads.
  const desk=viewport.width>760;
  const press=async label=>{const b=(desk?sheet:page.locator('#order-more')).getByRole('button',{name:label,exact:true}).first();if(!desk){await sheet.evaluate(s=>s.scrollTo(0,400));await sheet.getByRole('button',{name:'إجراءات أخرى'}).click();}await b.scrollIntoViewIfNeeded();await b.click();await confirm.locator('textarea').fill('بعد العصر');},place=()=>sheet.evaluate(s=>s.scrollTop);
  await press('كتابة ملاحظة');const before=await place();assert.ok(before>100,name+'the actions stand further down: '+before);
  await confirm.locator('[data-action=confirm-yes]').click();await settle();await sheet.getByText('ملاحظة الطلب:').waitFor();
  assert.ok(Math.abs(await place()-before)<140,name+'it did not jump to the top: '+before+' → '+await place());
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.value||document.activeElement.className),desk?id(41)+':note:':id(41),name+'the focus is back on the action');

  // ---- the answer of a decision is lost: once its question is closed, the order is what the server says ----
  lost=true;await press('إلغاء الطلب');await confirm.locator('[data-action=confirm-yes]').click();await settle();
  assert.match(await confirm.innerText(),/لم يصل جواب الخادم/);await confirm.locator('[data-action=confirm-no]').click();await settle();
  assert.match(await sheet.locator('.detail-status').innerText(),/ملغى|ملغي/,name+'the state the server holds');
  await page.locator('#toast .nc-message',{hasText:'الحالة الآن'}).waitFor({timeout:3000}).catch(()=>assert.fail(name+'and it is said'));
  assert.deepEqual(faults,[]);await context.close();
 }
 console.log('console order record browser: passed');
}).catch(error=>{console.error(error);process.exit(1);});
