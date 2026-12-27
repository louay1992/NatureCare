// After a refresh that failed, a press that needs the latest data does not fall silent: it says why it waits and offers the
// refresh, and once the data has been read the same press goes on. A press during another save says that too.
const assert=require('node:assert/strict');
const {withConsole,json}=require('./console-real-client.cjs');

const id=n=>'00000000-0000-4000-8000-0000000000'+String(n).padStart(2,'0'),at='2026-12-20T10:00:00Z';
const order={id:id(41),order_no:41,status:'new',order_source:'marketer_app',customer_name:'زبونة 41',customer_phone:'0944000410',customer_address:'المزة، بناء 41',captain_id:null,area_id:id(5),
 total:55,delivery_fee:5,created_at:at,changed_at:at,items:[],order_items:[],events:[]};
const answers={
 commerce_admin_data:{categories:[],provinces:[{id:id(4),name:'دمشق',active:true}],areas:[{id:id(5),name:'المزة',province_id:id(4),captain_id:id(6),active:true}],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}},
 admin_order_directory:{total:1,amount:55,offset:0,limit:50,rows:[order],facets:{all:1,new:1}},working_orders:[order],admin_order_export:{total:1,truncated:false,orders:[order],items:[]},
 stock_transfer_page:{total:0,rows:[]},
 earnings_admin_pickups:{requests:[{id:id(30),request_no:30,status:'pending',name:'ريم',amount:100,fee:5,net:95,requested_at:at}],captains:[],provinces:[],settings:{},counts:{}},
};
const tables={captains:[{id:id(6),name:'سامي',active:true,warehouse_id:id(7)}],warehouses:[{id:id(7),name:'المستودع الرئيسي',active:true}]};

withConsole(async open=>{
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const {page,context,mode,faults,settle}=await open({viewport}),name=viewport.width+': ',desk=viewport.width>760;
  Object.assign(mode.answers,answers);const usual=mode.reply;let down=false,letGo=null;
  mode.fail=async route=>{
   const url=new URL(route.request().url()),fn=url.pathname.split('/rpc/')[1]||'';
   if(fn==='commerce_admin_data'&&down)return route.fulfill(json(503,{message:'upstream'}));
   if(fn==='admin_order_export')await new Promise(done=>{letGo=done;});
   if(fn==='commerce_save')return route.fulfill(json(200,id(4)));
   return route.fulfill(json(200,tables[url.pathname.split('/rest/v1/')[1]]||usual(route)));
  };
  const sheet=page.locator('#sheet'),confirm=page.locator('#confirm'),seen=s=>page.locator(s).locator('visible=true').first();
  const go=async hash=>{await page.evaluate(h=>{location.hash=h;},hash);await page.waitForTimeout(150);await settle();};
  // The menu's own refresh, whatever stands over it.
  const refresh=async()=>{await page.evaluate(()=>document.querySelector('.topbar [data-action=refresh],[data-action=refresh]').click());await settle();};
  const said=page.locator('#toast .nc-message',{hasText:'لم يكتمل آخر تحديث'}),again=said.getByRole('button',{name:'إعادة المحاولة'}),read=page.locator('#toast .nc-message',{hasText:'حُدّثت البيانات'});
  const waits=async why=>{
   await said.waitFor({timeout:3000}).catch(()=>assert.fail(name+why+': the press says why it waits'));assert.equal(await said.count(),1);
   const box=await said.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=viewport.width&&box.y>=0&&box.y+box.height<=viewport.height,name+why+': in view');
   assert.equal(await said.evaluate(el=>{const r=el.getBoundingClientRect(),top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return el.contains(top);}),true,name+why+': over what is open');
  };
  const back=async()=>{down=false;await again.click();await settle();await read.waitFor();assert.equal(await said.count(),0);};
  const close=async()=>{await sheet.locator('[data-action=record-back],[data-action=close]').locator('visible=true').first().click();await page.waitForTimeout(300);};
  // On a phone the other actions of an order stand behind one button.
  const decision=async()=>{if(!desk)await sheet.getByRole('button',{name:'إجراءات أخرى'}).click();await (desk?sheet.locator('[data-action=order-act]'):page.locator('#order-more .contact-choice')).locator('visible=true').first().click();};
  await go('orders');await refresh();

  // ---- An order: its assignment, and every other decision in it.
  down=true;await refresh();
  await seen('[data-action=order][data-value="'+id(41)+'"]').click();await settle();
  await sheet.locator('[data-action=assign]').locator('visible=true').first().click();await waits('the assignment');assert.equal(await confirm.evaluate(d=>d.open),false);
  await decision();await waits('a decision of the order');assert.equal(await confirm.evaluate(d=>d.open),false);
  // Still no answer: it says so again, and nothing is lost.
  await again.click();await settle();await waits('a refresh that failed again');
  await back();await sheet.locator('[data-action=assign]').locator('visible=true').first().click();await confirm.getByText('إسناد الطلب #41').waitFor();await confirm.locator('[data-action=confirm-no]').click();await close();

  // ---- What opens a window: a new order, a transfer, the decision on a payout.
  down=true;await refresh();await seen('#page [data-action=order-new]').click();await waits('a new order');assert.equal(await sheet.evaluate(d=>d.open),false);
  await back();await seen('#page [data-action=order-new]').click();await sheet.locator('#order-create').waitFor();await close();
  await go('transfers');down=true;await refresh();await seen('#page [data-action=transfer-new]').click();await waits('a new transfer');await back();
  await go('pickups');down=true;await refresh();await seen('[data-action=pickup-details]').click();
  await sheet.locator('[data-action=earn-wd]').first().click();await waits('a payout');await back();await sheet.locator('[data-action=earn-wd]').first().click();await confirm.getByRole('heading',{name:/ريم/}).waitFor();await confirm.locator('[data-action=confirm-no]').click();await close();

  // ---- An editor: it opens after the refresh, and a save keeps what was typed until then.
  await go('coverage');down=true;await refresh();await seen('#page [data-action=edit][data-value=province]').click();await waits('an editor');await back();
  await seen('#page [data-action=edit][data-value=province]').click();await sheet.locator('#editor [name=name]').fill('ريف دمشق');down=true;await refresh();
  mode.sent.length=0;await sheet.locator('#editor button[type=submit]').locator('visible=true').first().click();await waits('a save');assert.ok(!mode.sent.includes('commerce_save'));
  assert.equal(await sheet.locator('#editor [name=name]').inputValue(),'ريف دمشق');await back();assert.equal(await sheet.locator('#editor [name=name]').inputValue(),'ريف دمشق',name+'the refresh leaves the form alone');
  await sheet.locator('#editor button[type=submit]').locator('visible=true').first().click();await settle();assert.ok(mode.sent.includes('commerce_save'),name+'and then it is sent');

  // ---- Another operation under way.
  if(desk){
   await go('orders');await seen('#page details:has([data-action=orders-export])>summary').click();await seen('#page [data-action=orders-export]').click();await page.waitForTimeout(200);
   await seen('#page [data-action=order-new]').click();await page.locator('#toast .nc-message',{hasText:'تجري عملية أخرى'}).waitFor({timeout:3000}).catch(()=>assert.fail(name+'a press during another operation says so'));
   assert.equal(await sheet.evaluate(d=>d.open),false);letGo();await settle();
   // The file is written by a worker, in its own time.
   await page.locator('#toast .nc-message',{hasText:'صُدّر'}).waitFor();await seen('#page [data-action=order-new]').click();await sheet.locator('#order-create').waitFor();
  }
  assert.deepEqual(faults,[]);await context.close();
 }
 console.log('console held browser: passed');
}).catch(error=>{console.error(error);process.exit(1);});
