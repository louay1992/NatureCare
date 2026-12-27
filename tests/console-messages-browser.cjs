// Where the messages stand in the console itself: on a phone they come over the bottom of an open window, above its bar, and leave
// its title, its steps between records and its field free; beside a record on the desktop they follow the free column; and the
// connection strip has a line of its own.
const assert=require('node:assert/strict');
const {withConsole,json}=require('./console-real-client.cjs');

const id=n=>'00000000-0000-4000-8000-0000000000'+String(n).padStart(2,'0'),at='2026-12-20T10:00:00Z';
const orders=[41,42,43].map(n=>({id:id(n),order_no:n,status:'assigned',order_source:'marketer_app',customer_name:'زبونة '+n,customer_phone:'0944000'+n+'0',customer_address:'المزة، بناء '+n,
 captain_id:null,area_id:null,total:55,delivery_fee:5,created_at:at,changed_at:at,items:[],order_items:[],events:[]}));
const answers={admin_order_export:{total:1,truncated:false,orders:[orders[0]],items:[]},
 admin_order_directory:{total:3,amount:165,offset:0,limit:50,rows:orders,facets:{all:3,assigned:3}},working_orders:orders};

withConsole(async open=>{
 for(const viewport of [{width:390,height:844},{width:320,height:640},{width:1440,height:900}]){
  const {page,context,mode,faults,settle}=await open({viewport}),name=viewport.width+': ',phone=viewport.width<=760;
  Object.assign(mode.answers,answers);let letGo;mode.fail=async route=>{if(/admin_order_export$/.test(route.request().url()))await new Promise(done=>{letGo=done;});return route.fulfill(json(200,mode.reply(route)));};
  const sheet=page.locator('#sheet'),confirm=page.locator('#confirm'),message=page.locator('.nc-message:not([data-state=leaving])'),seen=s=>page.locator(s).locator('visible=true').first();
  const box=async l=>{const b=await l.boundingBox();return {left:b.x,right:b.x+b.width,top:b.y,bottom:b.y+b.height};};
  // On a phone the other actions of an order stand behind one button.
  const note=async()=>{if(phone)await sheet.getByRole('button',{name:'إجراءات أخرى'}).click();await (phone?page.locator('#order-more'):sheet).getByRole('button',{name:'كتابة ملاحظة',exact:true}).click();};
  const over=(a,b)=>a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
  /** None of `free` lies under the message, which is whole inside the screen. */
  const clear=async(why,free)=>{
   await message.first().waitFor();await page.waitForTimeout(450);const m=await box(message.first());
   assert.ok(m.left>=0&&m.right<=viewport.width&&m.top>=0&&m.bottom<=viewport.height,name+why+': whole on the screen '+JSON.stringify(m));
   for(const [what,l] of Object.entries(free))assert.equal(over(m,await box(l)),false,name+why+': '+what+' is free '+JSON.stringify([m,await box(l)]));
  };
  await page.evaluate(()=>{location.hash='orders';});await page.waitForTimeout(150);await settle();
  await seen('#page [data-row-order="'+id(42)+'"] [data-action=order],#page [data-action=order][data-value="'+id(42)+'"]').click();await settle();
  await note();await confirm.locator('textarea').fill('بعد العصر');await confirm.locator('[data-action=confirm-yes]').click();await settle();
  await sheet.evaluate(s=>s.scrollTo(0,0));
  await clear('after a decision',{title:sheet.locator('#sheet-title'),previous:sheet.getByRole('button',{name:'السابق'}),next:sheet.getByRole('button',{name:'التالي'}),bar:sheet.locator('.sheet-footer').last()});
  // The press on «التالي» goes through at once.
  await sheet.getByRole('button',{name:'التالي'}).click({timeout:1500});await settle();await sheet.locator('.sheet-head h2').filter({hasText:'#43'}).waitFor({timeout:3000});
  // Over the quick search its field stays free, to read and to write in.
  const close=async()=>{await sheet.locator('[data-action=record-back],[data-action=close]').locator('visible=true').first().click();await sheet.waitFor({state:'hidden'});};
  await note();await confirm.locator('textarea').fill('بعد العصر');await confirm.locator('[data-action=confirm-yes]').click();await settle();await close();
  await seen('[data-action=search]').click();await clear('over the quick search',{field:page.locator('#command input').first(),close:page.locator('#command [data-action=search-close]')});
  await page.locator('#command [data-action=search-close]').click();

  if(!phone){
   // Said over the list alone, and then an order opens beside it: the message goes to the column that is left.
   await page.clock.fastForward(5000);await page.waitForTimeout(300);
   await seen('#page details:has([data-action=orders-export])>summary').click();await seen('#page [data-action=orders-export]').click();await message.first().waitFor();await page.waitForTimeout(450);
   assert.equal(await sheet.evaluate(d=>d.open),false);await seen('[data-row-order="'+id(41)+'"] td').click();await sheet.locator('.sheet-head').waitFor();
   await clear('an order opened after it',{record:sheet});letGo();await settle();await page.locator('#toast .nc-message',{hasText:'صُدّر'}).waitFor();await close();await clear('and closed again',{});
   const middle=async()=>{const m=await box(message.first()),bar=await box(page.locator('.topbar'));return Math.abs((m.left+m.right)/2-(bar.left+bar.right)/2);};
   assert.ok(await middle()<2,name+'in the middle of the free column');
  }
  // ---- the connection strip has a line of its own ----
  await page.evaluate(()=>{dispatchEvent(new Event('offline'));Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});dispatchEvent(new Event('offline'));});
  const strip=page.locator('.nc-offline:not([data-state=leaving])');await strip.waitFor();await page.waitForTimeout(450);
  const under=async why=>{const line=await box(strip);for(const b of await page.locator('.topbar :is(button,a,input),.orders-bar :is(button,input,summary)').locator('visible=true').all()){const at=await box(b);if(at.bottom>0&&at.top<viewport.height)assert.equal(over(line,at),false,name+why+': the strip leaves '+(await b.innerText()||await b.getAttribute('aria-label'))+' free '+JSON.stringify([line,at]));}};
  await under('at the top of the page');
  if(!phone){await page.evaluate(()=>{document.querySelector('.orders-panel,.orders-table').style.paddingBottom='1500px';scrollTo(0,400);});await page.waitForTimeout(100);await under('further down');}
  assert.deepEqual(faults,[]);await context.close();
 }
 console.log('console messages browser: passed');
}).catch(error=>{console.error(error);process.exit(1);});
