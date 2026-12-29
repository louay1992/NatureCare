// While a list is read on a phone, the search and filters over it and the shelf under it leave the screen; they come back as
// soon as the finger turns (finding 54: they covered 44% of the orders and up to 59% of the products). They never leave
// under a field in use, an open menu, a keyboard or a screen reader, and nothing in the page moves with them.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');

const long='مؤسسة الياسمين الدمشقي للعناية الطبيعية بالبشرة والشعر — فرع المزة الغربية';
const orders=Array.from({length:40},(_,i)=>({id:'o'+i,order_no:600+i,status:i%3?'no_answer':'new',customer_name:i===3?long:'زبون '+(i+1),customer_phone:'09123456'+String(i).padStart(2,'0'),customer_address:'دمشق',
 total:150000+i,items_total:140000,delivery_fee:10000,created_at:'2026-12-20T10:00:00Z',status_at:'2026-12-20T10:00:00Z',order_source:'marketer_app',captain:'كابتن المزة',captain_id:'c1',area:'المزة',province:'دمشق',products:[{name:'زيت الأرغان',qty:1}]}));
const products=Array.from({length:40},(_,i)=>({id:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),name:i===3?long:'منتج '+(i+1),category_id:null,category:'العناية بالبشرة',price:12500,price_usd:1,cost:7000,cost_usd:.5,manual_prices:false,
 max_order_qty:5,marketer_profit_cap:2000,marketer_points:0,supervisor_points:0,sales_unit:'قطعة',active:true,app_published:true,archived_at:null,summary:'ملخص',description:'',usage:'',ingredients:'',warnings:'',tags:[],updated_at:'2026-12-20T08:00:00Z',created_at:'2026-11-01T08:00:00Z',
 media:[],collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:12,reserved:2},sold_30d:7}));

const offers=Array.from({length:14},(_,i)=>({id:'00000000-0000-4000-8000-0000000007'+String(i).padStart(2,'0'),title:i?'عرض '+(i+1):long,description:'',kind:'discount',scope:'all',product_ids:[],products:[],category_id:null,collection_id:null,discount_type:'percent',discount_value:10,
 starts_at:'2026-12-01T00:00:00Z',ends_at:null,active:true,status:'active',max_per_order:null,total_limit:null,position:i,created_at:'2026-12-01T00:00:00Z',updated_at:'2026-12-01T00:00:00Z',usage:{orders:0,units:0,discount_total:0},used:false}));

withConsole(async open=>{
 // The share of the screen that stays in place over the page: what is fixed or sticky under three of five points of a line.
 const covered=page=>page.evaluate(()=>{
  const held=e=>{for(let n=e;n&&n!==document.documentElement;n=n.parentElement)if(/fixed|sticky/.test(getComputedStyle(n).position)&&!n.closest('.table-scroll'))return true;return false;};
  let lines=0;for(let y=1;y<innerHeight;y+=2)if([.1,.3,.5,.7,.9].filter(x=>held(document.elementFromPoint(innerWidth*x,y))).length>=3)lines+=2;
  return lines/innerHeight*100;
 });
 const phone=async viewport=>{
  const it=await open({viewport}),{page,context,mode}=it,cdp=await context.newCDPSession(page);
  mode.answers.admin_order_directory={total:400,amount:9e6,offset:0,limit:50,rows:orders,facets:{all:400,stale:0,waiting:0}};
  mode.answers.admin_catalogue={products,collections:[],tags:[]};mode.answers.admin_offers={offers};
  await page.emulateMedia({reducedMotion:'no-preference'});
  // A real finger: it goes down the glass or up it, holds for a moment and lets go.
  const swipe=async by=>{
   const x=viewport.width/2,send=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints}),steps=Math.ceil(Math.abs(by)/20);let y=viewport.height*(by>0?.75:.4);
   await send('touchStart',[{x,y}]);for(let i=0;i<steps;i++){y-=by/steps;await send('touchMove',[{x,y}]);await page.waitForTimeout(16);}
   await page.waitForTimeout(50);await send('touchEnd',[]);await page.waitForTimeout(320);
  };
  const go=async route=>{await page.evaluate(to=>{location.hash=to;},route);await it.settle();};
  // Is this part of a bar on the screen, whole and under nothing?
  const stands=selector=>page.locator(selector).first().evaluate(el=>{const b=el.getBoundingClientRect(),at=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);return b.top>=0&&b.bottom<=innerHeight&&(el.contains(at)||el===at);});
  return {...it,swipe,go,stands};
 };
 const SEARCH='#page .orders-bar .page-search',NEW='#page [data-action="order-new"]';

 for(const viewport of [{width:390,height:844},{width:320,height:640}]){
  const {page,context,faults,swipe,go,stands,settle}=await phone(viewport),name=viewport.width+': ';
  await go('orders');
  assert.ok(await stands(SEARCH)&&await stands(NEW),name+'at the top of the page the bars stand');
  await page.evaluate(()=>{window.moved=[];for(const e of ['transitionrun','animationstart'])document.addEventListener(e,x=>{if(x.target.closest?.('.orders-bar'))window.moved.push(x.propertyName||x.animationName);},true);});
  const place=()=>page.evaluate(()=>[document.documentElement.scrollHeight,Math.round(document.querySelectorAll('.order-card')[9].getBoundingClientRect().top+scrollY)]),before=await place();

  // ---- reading down, and the finger turns ----
  await swipe(300);await swipe(300);
  assert.ok(await covered(page)<=22,name+'while the orders are read the bars cover '+(await covered(page)).toFixed(1)+'%');
  assert.deepEqual(await place(),before,name+'nothing in the page moves with them');
  await swipe(-30);
  assert.ok(await stands(SEARCH)&&await stands(NEW),name+'the finger turns: the search and the actions are back');
  await swipe(200);assert.ok(await covered(page)<=22,name+'and down again they leave');
  assert.deepEqual(await page.evaluate(()=>[...new Set(window.moved)]),['translate'],name+'only by moving');

  // ---- what brings them back where they are ----
  await page.locator('#page .orders-bar [data-popover="filters"]>summary').focus();
  assert.ok(await stands('#page .orders-bar [data-popover="filters"]>summary'),name+'a screen reader that reaches a filter sees it');
  await page.evaluate(()=>document.activeElement.blur());await swipe(120);assert.ok(await covered(page)<=22,name+'read on');
  await page.keyboard.press('Tab');assert.ok(await stands(SEARCH),name+'the first key brings them back');
  for(let i=0;i<4;i++)await page.keyboard.press('Shift+Tab');
  const under=await page.evaluate(()=>{const a=document.activeElement,b=a.getBoundingClientRect(),bar=document.querySelector('.orders-bar').getBoundingClientRect();return a.matches('.order-card')?b.top-bar.bottom:0;});
  assert.ok(under>=-1,name+'and a card reached backwards is not under them ('+under+')');

  // ---- a field in use, an open menu, the page moved by no finger ----
  await page.evaluate(()=>{document.activeElement.blur();scrollTo(0,600);});await swipe(-60);
  await page.locator(SEARCH+' input').focus();await swipe(300);assert.ok(await stands(SEARCH),name+'they stay with the field that is typed in');
  await page.evaluate(()=>document.activeElement.blur());await swipe(-60);
  await page.locator('#page .orders-bar [data-popover="status"]>summary').evaluate(el=>el.click());await page.waitForTimeout(500);
  const menu=await page.locator('#page [data-popover="status"] .popover-panel').boundingBox();
  assert.ok(Math.abs(menu.y+menu.height-viewport.height)<=2&&menu.x<=1,name+'a menu opened after they came back rises from the edge of the screen');
  await page.evaluate(()=>scrollBy(0,300));await page.waitForTimeout(80);assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('bars-away')),false,name+'and they stay with it');
  await page.keyboard.press('Escape');await page.evaluate(()=>{document.activeElement.blur();for(const d of document.querySelectorAll('.popover[open]'))d.open=false;scrollTo(0,0);});await swipe(300);await swipe(300);

  // ---- another section starts with its bars, whole; a tall toolbar brings back its search and filters only ----
  assert.ok(await covered(page)<=22);await page.evaluate(()=>{location.hash='catalogue';});await page.locator('#page .catalogue-panel .orders-bar').waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('bars-away')),false,name+'a new section starts with its bars');await settle();
  await swipe(300);await swipe(300);await swipe(300);assert.ok(await covered(page)<=22,name+'the products: '+(await covered(page)).toFixed(1)+'%');
  await swipe(-30);assert.ok(await stands(SEARCH),name+'and their search comes back');
  assert.ok(await page.evaluate(()=>document.querySelector('.orders-bar').getBoundingClientRect().bottom-document.querySelector('.topbar').getBoundingClientRect().bottom)<=140,name+'with the filters, without the title and the tabs over it');

  // ---- the button that floats over the offers is no part of the bar: it stays, and it still answers ----
  await page.evaluate(()=>scrollTo(0,0));await page.locator('#page .compact-tabs button',{hasText:'العروض'}).first().click();await settle();
  await swipe(300);await swipe(300);assert.ok(await page.evaluate(()=>document.documentElement.classList.contains('bars-away')),name+'the offers are read without their bar');
  assert.ok(await stands('#page [data-action="offer-new"]'),name+'and «عرض جديد» still answers a tap');

  // ---- the tabs of a section are a bar too (these two pages are longer than the small screen only) ----
  if(viewport.width===320)for(const [route,bar] of [['points','.club-nav'],['investments','.inv-nav']]){
   await go(route);
   await swipe(300);await swipe(250);assert.ok(await covered(page)<=22,name+route+': '+(await covered(page)).toFixed(1)+'%');
   await swipe(-30);assert.ok(await stands(bar),name+route+': its tabs are back');
  }

  // ---- without motion they appear and disappear ----
  await page.emulateMedia({reducedMotion:'reduce'});await go('orders');await page.evaluate(()=>{window.moved=[];});
  await swipe(300);await swipe(300);assert.ok(await covered(page)<=22,name+'they leave under reduced motion too');await swipe(-30);assert.ok(await stands(SEARCH));
  assert.deepEqual(await page.evaluate(()=>window.moved),[],name+'and nothing moves');
  assert.deepEqual(faults,[],name+'no page error');await context.close();
 }

 // One press after typing does what it says: the focus leaves the field first, and nothing may move under the finger then.
 for(const width of [390,320]){
  const {page,context,mode,settle,go}=await phone({width,height:width===320?640:844}),name=width+': ',press=async box=>{await page.mouse.move(box.x+box.width/2,box.y);await page.mouse.down();await page.waitForTimeout(90);await page.mouse.up();await settle();};
  await go('orders');const search=page.locator('#page .page-search input'),top=()=>page.locator('.order-card').first().evaluate(e=>Math.round(e.getBoundingClientRect().top)),before=await top();
  await search.focus();await page.waitForTimeout(250);assert.equal(await top(),before,name+'the list stays where it is when the field takes the focus');
  const card=await page.locator('.order-card').first().boundingBox();await press({...card,y:card.y+card.height-22});
  assert.equal(await page.locator('#sheet[open]').count(),1,name+'the lower part of a card opens its order at once');await page.keyboard.press('Escape');await page.locator('#sheet[open]').waitFor({state:'detached'});
  const all=mode.answers.admin_order_directory;mode.answers.admin_order_directory={...all,total:0,amount:0,rows:[],facets:{all:0,stale:0,waiting:0}};
  await search.fill('زززق');const clear=page.getByRole('button',{name:'مسح البحث والفلاتر'});await clear.waitFor();mode.answers.admin_order_directory=all;
  assert.equal(await search.evaluate(e=>e===document.activeElement),true);const box=await clear.boundingBox();await press({...box,y:box.y+box.height/2});
  assert.deepEqual([await search.inputValue(),await page.locator('.order-card').count()>0],['',true],name+'one press on «مسح البحث والفلاتر» brings the orders back');
  await page.waitForTimeout(500);assert.equal(await page.locator('#page .orders-bar-end').evaluate(e=>getComputedStyle(e).visibility),'visible',name+'and the shelf is back');
  await context.close();
 }

 // A screen reader scrolls the page without touching it.
 {
  const {page,context,go,stands}=await phone({width:390,height:844});
  await go('orders');await page.evaluate(()=>scrollTo(0,900));await page.waitForTimeout(100);
  assert.ok(await stands(SEARCH),'a page that no finger moves keeps its bars');await context.close();
 }
 // The computer keeps its toolbar.
 {
  const {page,context,mode,settle}=await open({viewport:{width:1440,height:900}});
  mode.answers.admin_order_directory={total:400,amount:9e6,offset:0,limit:50,rows:orders,facets:{all:400,stale:0,waiting:0}};
  await page.evaluate(()=>{location.hash='orders';});await settle();await page.mouse.move(700,600);await page.mouse.wheel(0,900);await page.waitForTimeout(150);
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('bars-away')),false,'on a computer nothing leaves');await context.close();
 }
 console.log('console scroll bars: passed');
}).catch(error=>{console.error(error);process.exit(1);});
