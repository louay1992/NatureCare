// The orders table on a desk: the customer's name has its own line, ordinary rows are shown whole at 1440 pixels, and a
// text that has to be cut is shown in full to the mouse and to the keyboard. Data here is invented.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');
const LONG='مؤسسة الياسمين الدمشقي للعناية الطبيعية والتوزيع في ريف دمشق الغربي والمناطق المجاورة لها';
const people=[['أم خالد','0944100101','المزة','دمشق','مهند العلي','رهف الحسن','فريق الياسمين'],['سارة الخطيب','0933200202','جرمانا','ريف دمشق','سامر قباني','لينا درويش','فريق الورد'],
 ['هبة الأحمد','0988300303','صحنايا','ريف دمشق','نور الدين حمود','غنى المصري','فريق النرجس']];
const orders=Array.from({length:30},(_,i)=>{const [customer_name,customer_phone,area,province,captain,marketer,team]=people[i%3];
 return {id:'o'+i,order_no:1200+i,status:['new','assigned','delivered'][i%3],order_source:'marketer_app',customer_name:i===4?LONG:customer_name,customer_phone,area,province,captain,captain_phone:'0944000001',team_no:7,team,marketer,
  total:2650+i*10,company_amount:2100,marketer_profit:250,delivery_fee:150,items_count:3,products:[{name:'زيت الأرغان',qty:2},{name:'صابون الغار',qty:1}],
  note:i%5===0?'اتصال مساءً':null,created_at:'2026-12-19T08:00:00Z',status_at:'2026-12-19T09:00:00Z'};});
const directory={total:orders.length,amount:1,offset:0,limit:50,rows:orders,facets:{all:30,new:10,assigned:10,delivered:10}};

(async()=>{
 await withConsole(async open=>{
  const at=async viewport=>{const c=await open({viewport});c.mode.answers.admin_order_directory=directory;await c.page.goto(c.page.url().replace(/#.*/,'#orders'));await c.page.locator('.order-row').first().waitFor();await c.settle();return c;};
  const c=await at({width:1440,height:900}),{page}=c;

  // The name has its own line; the phone and the area stand under it.
  const cell=page.locator('.order-row').first().locator('td').nth(1);
  const lines=await cell.evaluate(td=>{const box=text=>{const w=document.createTreeWalker(td,NodeFilter.SHOW_TEXT);for(let n;(n=w.nextNode());)if(n.data.includes(text)){const r=document.createRange();r.selectNodeContents(n);const b=r.getBoundingClientRect();return {top:b.top,bottom:b.bottom};}};
   return {name:box('أم خالد'),phone:box('0944100101'),area:box('المزة')};});
  assert.ok(lines.area.top>=lines.name.bottom-6&&lines.phone.top>=lines.name.bottom-6,'the phone and the area are below the name: '+JSON.stringify(lines));

  // Ordinary rows are whole; only the invented long name is cut.
  const cut=()=>page.evaluate(()=>[...document.querySelectorAll('.order-row td *')].filter(e=>e.childElementCount===0||e.matches('.clip,.product-first'))
   .filter(e=>getComputedStyle(e).display!=='inline'&&getComputedStyle(e).overflowX!=='visible'&&e.clientWidth>2&&(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+3)).map(e=>e.closest('tr').dataset.rowOrder+': '+e.textContent.trim()));
  assert.deepEqual((await cut()).filter(t=>!t.startsWith('o4:')),[],'nothing in an ordinary row is cut at 1440');
  // With room to spare: another machine draws the same letters a little wider.
  await page.setViewportSize({width:1420,height:900});assert.deepEqual((await cut()).filter(t=>!t.startsWith('o4:')),[],'and twenty pixels are left');await page.setViewportSize({width:1440,height:900});
  assert.equal(await page.evaluate(()=>{const s=document.querySelector('.orders-table').closest('.table-scroll');return s.scrollWidth-s.clientWidth;}),0,'and the table fits');

  // The rows keep their height, and at least forty pixels to press.
  const heights=await page.locator('.order-row').evaluateAll(rows=>rows.map(r=>r.offsetHeight));
  assert.ok(Math.min(...heights)>=40&&heights[0]<=46,'an ordinary row stays on two lines: '+heights.slice(0,5));
  // A long name takes the whole width of its column before it is cut, and adds no line to its row.
  const long=page.locator('.order-row').nth(4);
  assert.deepEqual([heights[4]<=46,await long.locator('.order-customer').evaluate(td=>td.clientWidth-td.querySelector('.clip').clientWidth<=16)],[true,true],'a long name: '+heights[4]);

  // The dots under the last letter of «الحلبي» reach out of the short line, and the hour stands beside the number.
  assert.equal(await page.locator('.order-row .clip').first().evaluate(e=>getComputedStyle(e).overflowY),'visible','a name keeps the dots of its last letter');
  const stamp=await page.locator('.order-row .record-link').first().evaluate(b=>{const at=t=>{const w=document.createTreeWalker(b,NodeFilter.SHOW_TEXT);for(let n;(n=w.nextNode());)if(t.test(n.data)){const r=document.createRange();r.selectNodeContents(n);return [...new Set([...r.getClientRects()].map(x=>Math.round(x.top)))];}return [];};return {number:at(/1200/),day:at(/كانون/),hour:at(/:\d\d/)};});
  assert.ok(stamp.day.length===1&&stamp.hour.length===1&&stamp.day[0]>stamp.number[0]+8&&Math.abs(stamp.hour[0]-stamp.number[0])<8,'the number with its hour, then the day: '+JSON.stringify(stamp));

  // The long name is shown whole under the mouse, and to a keyboard that stands on the order.
  const tip=page.locator('.cut-tip.visible');
  await page.locator('.order-row').nth(4).locator('td').nth(1).locator('.clip').first().hover();
  await page.clock.fastForward(600);await tip.waitFor();
  assert.equal(await tip.textContent(),LONG);
  await page.mouse.move(2,2);await page.clock.fastForward(300);await tip.waitFor({state:'hidden'});
  await page.locator('.order-row').nth(3).locator('.record-link').focus();await page.keyboard.press('Tab');await page.clock.fastForward(100);
  await tip.waitFor();assert.equal(await tip.textContent(),LONG);
  assert.equal(await page.evaluate(()=>document.activeElement.closest('tr').dataset.rowOrder),'o4');
  await page.keyboard.press('Escape');await tip.waitFor({state:'hidden'});
  // Its ring is drawn over the next row, not under it.
  assert.deepEqual(await page.locator('.order-row .wt-identity').evaluateAll(l=>{const z=i=>Number(getComputedStyle(l[i]).zIndex);return [z(4)>z(5),z(3)===z(5)];}),[true,true],'the lower edge of the ring is covered');
  // A row that is whole says nothing twice.
  await page.keyboard.press('Tab');await page.clock.fastForward(600);assert.equal(await tip.count(),0);
  // Whoever leaves the console takes the names along: the bubble stands outside the page that is emptied.
  await page.locator('.order-row').nth(4).locator('td').nth(1).locator('.clip').first().hover();await page.clock.fastForward(600);await tip.waitFor();
  c.mode.answers.my_access={role:'none',perms:[]};await page.evaluate(()=>dispatchEvent(new Event('focus')));await page.locator('.login-page').waitFor();
  assert.equal(await page.evaluate(name=>document.body.textContent.includes(name),LONG),false,'the login page still holds the name of a customer');
  assert.deepEqual(c.faults,[]);await c.context.close();
  // Laptops: the state of every order is in sight, nothing scrolls sideways at 1366, and rows keep two lines, beside an
  // open order as well (they keep the height they had, so that the list does not move).
  for(const viewport of [{width:1280,height:800},{width:1366,height:768}]){
   const lap=await at(viewport),{page:p}=lap,look=()=>p.evaluate(()=>{const s=document.querySelector('.orders-table').closest('.wt-scroll,.table-scroll'),b=s.getBoundingClientRect(),rows=[...document.querySelectorAll('.order-row')];
    return {over:s.scrollWidth-s.clientWidth,tall:rows.map(r=>r.offsetHeight).filter(h=>h>46),hidden:rows.filter(r=>r.querySelector('.status-cell .status-line').getBoundingClientRect().left<b.left-1).length};});
   let now=await look();assert.deepEqual([now.tall,now.hidden],[[],0],viewport.width+': '+JSON.stringify(now));if(viewport.width===1366)assert.equal(now.over,0,'the table fits a laptop');
   assert.ok(await p.locator('.product-first').evaluateAll(l=>l.every(e=>{const q=e.querySelector('b').getBoundingClientRect(),c=e.closest('td').getBoundingClientRect();return q.left>=c.left&&q.right<=c.right;})),'a cut product keeps its quantity');
   await p.locator('.order-row .record-link').nth(1).click();await p.locator('.workspace.has-record').waitFor();await lap.settle();
   now=await look();assert.deepEqual(now,{over:0,tall:[],hidden:0},viewport.width+' beside an order');await lap.context.close();
  }
  // A tall screen has the same short rows, not wider gutters.
  const tall=await at({width:2048,height:1050}),t=await tall.page.locator('.order-row').evaluateAll(rows=>rows.map(r=>r.getBoundingClientRect()).map(b=>[b.height,b.bottom<=innerHeight]));
  assert.ok(t.every(([h])=>h>=40&&h<=52),'rows at 2048: '+t.slice(0,6).map(x=>x[0]));
  assert.ok(t.filter(x=>x[1]).length>=15,'whole orders at 2048: '+t.filter(x=>x[1]).length);
  await tall.context.close();
 });
 console.log('✓ orders on a desk: the name on its own line, nothing cut at 1440, the full text for the mouse and the keyboard');
})().catch(e=>{console.error(e);process.exit(1);});
