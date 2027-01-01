// A live refresh redraws the captain's whole order list. A customer-reply panel the captain opened («حل الاعتراض» with
// its chosen reason, «موعد الوصول») must stay open, with its reason and focus, across that redraw for the same reply,
// and must not come back once the reply moved to another revision or state. Same fixture as tests/refresh-browser.cjs.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const sdk=`window.fixtureApi={counts:{}};window.supabase={createClient:()=>{
 const id='00000000-0000-0000-0000-000000000001';
 const order={id,order_no:921,order_source:'marketer_app',fulfillment:'delivery',status:'assigned',captain_id:'captain-1',customer_name:'زبون تجريبي',customer_phone:'0944000000',customer_address:'دمشق، المزة',created_at:'2026-11-25T09:00:00Z',status_at:'2026-11-25T09:00:00Z',total:30000,items_total:25000,list_total:25000,delivery_fee:5000,order_items:[{id:'item-1',product_id:'p1',qty:1,unit_price:25000,list_price:25000,products:{name:'منتج تجريبي'}}]};
 const captain={id:'captain-1',auth_user_id:'fixture-user',email:'fixture@example.test',name:'كابتن تجريبي',active:true,warehouse_id:'warehouse-1'};
 const table=(name,known)=>{let shipping=false;const q={select:()=>q,eq:(k,v)=>{if(k==='fulfillment')shipping=true;return q},order:()=>q,limit:()=>q,range:()=>q,abortSignal:()=>q,maybeSingle:async()=>({data:captain,error:null}),then:resolve=>{
   fixtureApi.counts[name]=(fixtureApi.counts[name]||0)+1;
   return Promise.resolve({data:name==='orders'?(shipping?[]:[order]):name==='captains'?[captain]:name==='settings'?(known===undefined?[{key:'business_name',value:'متجر تجريبي'},{key:'currency',value:'ل.س'}]:{revision:'r1',live:{},...(known==='r1'?{}:{display:{business_name:'متجر تجريبي',currency:'ل.س'}})}):[],error:null}).then(resolve);
 }};return q};
 const channel={on:()=>channel,subscribe:()=>channel};
 return {auth:{getSession:async()=>({data:{session:{user:{id:'fixture-user',email:'fixture@example.test'},access_token:'fixture-jwt'}}})},from:table,
 rpc:(name,args)=>name==='captain_reference_settings'?table('settings',args.p_known):name==='working_orders'?table('orders'):Promise.resolve({data:name==='subscription_access'?{schema:1,allowed:true,configured:false}:name==='my_access'?{role:'full'}:name==='dashboard_stats'?{}:[],error:null}),channel:()=>channel,removeAllChannels:async()=>{}};
}};`;
(async()=>{
 const root=process.cwd();let browser;
 const server=http.createServer(async(req,res)=>{try{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(pathname==='/app-version.json'){res.setHeader('content-type','application/json');res.setHeader('cache-control','no-store');res.end(JSON.stringify({schema:1,admin:'a'.repeat(64),captain:'a'.repeat(64)}));return;}
  const file=path.resolve(root,'.'+pathname);if(!file.startsWith(root+path.sep))throw Error();
  let data=await fs.readFile(file);if(pathname.endsWith('.html'))data=data.toString().replace('content="__APP_BUILD__"','content="'+'a'.repeat(64)+'"');
  res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(data);
 }catch(_){res.writeHead(404);res.end()}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH});const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',timezoneId:'Asia/Amman'});
  await context.route('**/*',route=>route.request().url().match(/cdn\.jsdelivr\.net|\/vendor\/supabase\.js/)?route.fulfill({contentType:'application/javascript',body:sdk}):route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/captain.html?native=1&host=android');await page.locator('#app').waitFor({state:'visible'});await page.locator('#splash').waitFor({state:'hidden'});
  await page.waitForFunction(()=>!appRefresh.flight);
  await page.addStyleTag({content:'html{scroll-behavior:auto!important}'});
  await page.evaluate(async()=>{
   // Only this test redraws: the live controller stops, and a covered live state keeps the 15 s and 20 s timers quiet.
   live?.stop();liveState='paused';
   const rpc=sb.rpc;
   window.testOrder=D.orders[0].id;
   window.testReply={approval:'dispute',issue:'items',revision:4,can_settle:true,can_correct:false};
   sb.rpc=(name,args)=>{
    if(name==='express_staff'&&args.p_action==='settle'){
     window.settled=args;Object.assign(window.testReply,{approval:'resolved',can_settle:false});
     return Promise.resolve({data:{ok:true}});
    }
    if(name==='express_replies')return Promise.resolve({data:{[testOrder]:{...testReply}}});
    return rpc(name,args);
   };
   await refreshReplies();
  });
  const slot=page.locator('.oc2 [data-customer-reply]').first();
  const settle=slot.locator('details',{hasText:'حل الاعتراض'}),reason=settle.locator('select'),eta=slot.locator('details',{hasText:'موعد الوصول'});
  const isOpen=panel=>panel.evaluate(d=>d.open);
  const replies=change=>page.evaluate(async change=>{Object.assign(window.testReply,change);await refreshReplies()},change);
  // A redraw replaces the slot node; the marker proves the list was drawn again.
  const mark=()=>page.evaluate(()=>{document.querySelector('[data-customer-reply]').dataset.stale='1'});
  const redrawn=()=>page.evaluate(()=>!document.querySelector('[data-customer-reply]').dataset.stale);

  // The live refresh path (captain-live → refresh → fetchData → render_if_idle) keeps the open panel and its reason.
  await settle.locator('summary').click();await reason.selectOption('items');await reason.evaluate(el=>el.blur());
  await mark();const reads=await page.evaluate(()=>fixtureApi.counts.orders);
  await page.evaluate(()=>refresh());
  assert.ok(await page.evaluate(()=>fixtureApi.counts.orders)>reads,'the live refresh must read the orders again');
  assert.equal(await redrawn(),true,'the live refresh must redraw the list');
  assert.equal(await isOpen(settle),true,'a live refresh must not close the open dispute panel');
  assert.equal(await reason.inputValue(),'items','a live refresh must keep the chosen reason');

  // A live patch draws while the reason list has focus: the panel, the reason and the focus stay.
  await reason.focus();await mark();
  await page.evaluate(()=>livePatched(me.id));
  assert.equal(await redrawn(),true);
  assert.equal(await isOpen(settle),true);assert.equal(await reason.inputValue(),'items');
  assert.equal(await page.evaluate(()=>document.activeElement?.matches('[data-customer-reply] details select')),true,'focus must stay on the reason');
  await reason.evaluate(el=>el.blur());

  // The same revision with another detail (the page was opened) redraws the slot and keeps the panel.
  await replies({first_opened:new Date().toISOString()});
  assert.equal(await isOpen(settle),true);assert.equal(await reason.inputValue(),'items');

  // Another revision is another reply: its panel starts closed, with no reason.
  await replies({revision:5});
  assert.equal(await page.evaluate(()=>orderReplies[testOrder].revision),5);
  assert.equal(await isOpen(settle),false,'a new revision must not reopen the old panel');assert.equal(await reason.inputValue(),'');
  // The same on a list redraw that meets a new revision.
  await settle.locator('summary').click();await reason.selectOption('price');await reason.evaluate(el=>el.blur());
  await page.evaluate(()=>{window.testReply.revision=6;orderReplies[testOrder]={...orderReplies[testOrder],revision:6};render_if_idle()});
  assert.equal(await isOpen(settle),false);assert.equal(await reason.inputValue(),'');

  // Open, choose, refresh live, then settle with the kept reason.
  await settle.locator('summary').click();await reason.selectOption('items');await reason.evaluate(el=>el.blur());
  await page.evaluate(()=>refresh());
  assert.equal(await isOpen(settle),true);assert.equal(await reason.inputValue(),'items');
  await slot.locator('[data-reply-action=settle]').click();
  await page.click('#dk');
  await slot.locator('strong',{hasText:'تم حل الاعتراض'}).waitFor();
  assert.equal(await page.evaluate(()=>window.settled.p_revision),6);
  assert.deepEqual(await page.evaluate(()=>window.settled.p_data),{reason:'items',contacted:true,total:30000});

  // A reply that is no longer a dispute drops the panel; a later dispute starts closed, without the old reason.
  await replies({approval:'dispute',revision:7,can_settle:true});
  await settle.locator('summary').click();await reason.selectOption('mistake');await reason.evaluate(el=>el.blur());
  await replies({approval:'confirmed',can_settle:false});
  assert.equal(await settle.count(),0);
  await replies({approval:'dispute',can_settle:true});
  assert.equal(await isOpen(settle),false,'a reason that no longer applies must not come back');assert.equal(await reason.inputValue(),'');

  // The arrival time panel of an order in delivery stays open across a live refresh, until the time itself changes.
  await replies({approval:'pending',revision:8,can_settle:false,stage:'in_delivery',door:false});
  await eta.locator('summary').click();await mark();
  await page.evaluate(()=>refresh());
  assert.equal(await redrawn(),true);
  assert.equal(await isOpen(eta),true,'a live refresh must not close the arrival time panel');
  await replies({eta:new Date(Date.now()+600000).toISOString()});
  assert.equal(await isOpen(eta),false,'a new arrival time is a new state');

  assert.deepEqual(errors,[]);await context.close();
  console.log('captain: open reply panels keep their reason and focus across live redraws, and reset on a new revision or state');
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve))}
})().catch(error=>{console.error(error);process.exitCode=1});
