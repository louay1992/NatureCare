// Lists with little width: a search field that shows what is typed in it, whole labels, amounts and names, and enough of the list
// under a large text: node tests/console-narrow-lists-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open}=require('./console-live-harness.cjs');

describe('lists with little width',{concurrency:2},()=>{
test('the search of the orders has room to be read, on a tablet and beside an open order',async t=>{
 for(const [width,opened] of [[768,false],[820,false],[1280,true],[1440,true]]){
  const page=await open(t,'orders',{size:{width,height:900}}),name=`${width}${opened?' beside an order':''}: `,bar=page.locator('#page .orders-bar'),input=bar.locator('.page-search input');
  if(opened){await page.locator('#page .orders-table tbody tr').nth(1).click();await page.locator('#sheet.docked .order-manage').waitFor();}
  const cut=await bar.locator('summary>span:not(.sr-only),select').evaluateAll(l=>l.filter(e=>e.getClientRects().length&&e.offsetWidth>4&&e.scrollWidth>e.clientWidth+1).map(e=>e.innerText.slice(0,20)));
  assert.deepEqual(cut,[],name+'no label is cut');
  const room=await input.evaluate(e=>e.clientWidth);assert.ok(room>=(opened?80:300),name+'the field shows what is typed, '+room);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  if(!opened)continue;
  assert.deepEqual(await page.locator('#page .orders-table b.amount').evaluateAll(l=>l.slice(0,4).map(e=>{const at=[...e.getClientRects()].map(r=>r.top);return Math.max(...at)-Math.min(...at)<8;})),[true,true,true,true],name+'an amount keeps its currency beside it');
  assert.ok(await page.locator('#page .table-scroll').evaluate(e=>e.scrollWidth-e.clientWidth)<=0,name+'and the table still fits');
  const menu=bar.locator('[data-popover=more]');await menu.locator('summary').click();
  assert.equal(await menu.getByRole('button',{name:'زبائن دائمون'}).isVisible(),true,name+'what the bar has no room for is in the menu');
 }
});

test('the captain of a balance keeps a readable name on a tablet',async t=>{
 const balances=()=>{window.balances=[1,2].map(n=>({captain_id:'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),name:n===1?'سامي عبد الرحمن الخطيب':'نور',balance:1000*n,shipping_balance:0,delivered_total:5000*n,paid_total:4000*n}));};
 for(const width of [768,820]){
  const page=await open(t,'finance',{size:{width,height:1024},setup:balances}),cell=page.locator('#page .finance-table tbody tr').first().locator('td').first();
  await cell.waitFor();const wide=await cell.evaluate(e=>e.offsetWidth);
  assert.ok(wide>=144,`${width}: ${wide}`);
 }
});

test('a date of a filter is read whole on a phone',async t=>{
 for(const width of [320,390]){
  const page=await open(t,'profitability',{size:{width,height:844,isMobile:true,hasTouch:true}}),dates=page.locator('#page .profit-fields input[type=date]');
  await page.locator('#page [data-popover="profit-filters"]>summary').click();await dates.first().waitFor();
  for(const wide of await dates.evaluateAll(l=>l.map(e=>e.offsetWidth)))assert.ok(wide>=176,`${width}: ${wide}`);
  await page.close();
  // Every sheet of filters keeps that: the transfers between captains lay their filters two in a line.
  const peer=await open(t,'peer-stock',{size:{width,height:844,isMobile:true,hasTouch:true}}),sheet=peer.locator('#page [data-popover="peer-filters"]');
  await sheet.locator('summary').first().click();await sheet.locator('input[type=date]').first().waitFor();
  for(const wide of await sheet.locator('input[type=date]').evaluateAll(l=>l.map(e=>e.offsetWidth)))assert.ok(wide>=176,`${width} between captains: ${wide}`);
 }
});

test('a large text leaves the list its room, and covers no control',async t=>{
 for(const [width,height,size] of [[320,640,24],[320,640,32],[390,844,32]]){
  const page=await open(t,'orders',{size:{width,height,isMobile:true,hasTouch:true}}),name=`${width} with ${size}px: `;
  const cdp=await page.context().newCDPSession(page);await cdp.send('Page.setFontSizes',{fontSizes:{standard:size}});await page.waitForTimeout(200);
  await page.evaluate(()=>{document.scrollingElement.scrollTop=500;});await page.waitForTimeout(300);
  const seen=await page.evaluate(()=>{let list=0;for(let y=0;y<innerHeight;y+=2)if(document.elementFromPoint(innerWidth/2,y)?.closest('.order-card'))list+=2;
   const box=s=>[...document.querySelectorAll(s)].filter(e=>e.getClientRects().length).map(e=>e.getBoundingClientRect())[0],hit=(a,b)=>!!(a&&b&&a.width>2&&b.width>2&&a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1);
   return {list,live:hit(box('.topbar [data-action=search]'),box('.topbar .live-state')),title:hit(box('.orders-title'),box('.orders-bar .page-search')),wide:document.documentElement.scrollWidth-innerWidth};});
  assert.ok(seen.list>=height*.45,name+'most of what is free belongs to the list, '+seen.list);
  assert.deepEqual([seen.live,seen.title,seen.wide],[false,false,0],name+'nothing lies over anything');
 }
});
});
