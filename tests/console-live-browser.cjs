// Drives the console's live sections (docs/console-realtime.ar.md) in a real browser against a synthetic server whose
// channel answers, sends signals and fails on request: node tests/console-live-browser.cjs
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http'),{describe,test,before,after}=require('node:test');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
const answer=data=>new Promise(r=>setTimeout(()=>r({data:structuredClone(data),error:null}),window.serverDelay||0));
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
window.uuid=uuid;window.calls=[];window.rooms={};window.joins=[];window.joinAnswer=window.joinAnswer||'SUBSCRIBED';
const P=uuid(900),A=uuid(901),C1=uuid(1),C2=uuid(2),W1=uuid(3);
const order=(n,more)=>({id:uuid(n),order_no:n,status:'assigned',customer_name:'زبون '+n,customer_phone:'0933'+String(n).padStart(6,'0'),customer_address:'المزة، شارع '+n,province_id:P,province:'دمشق',area_id:A,area:'المزة',
 delivery_fee:5,created_at:'2026-11-29T08:00:00Z',status_at:'2026-11-29T08:00:00Z',order_source:'marketer_app',captain_id:C1,captain:'سامي',captain_phone:'0944000001',team_no:7,team:'فريق الشام',team_code:'SHAM2026',member_id:uuid(30),marketer:'ميرا',
 total:265,items_total:260,items_count:3,products:[{name:'زيت',qty:3}],pricing:false,...more});
const S=window.server={orders:[],followups:[],decisions:[],requests:[],express:[],
 add:(n,more)=>S.orders.unshift(order(n,more)),order:n=>S.orders.find(o=>o.order_no===n)};
for(let n=101;n<=(window.orderCount||160);n++)S.add(n);
for(let n=1;n<=3;n++){
 S.followups.push({id:uuid(400+n),order_id:uuid(100+n),order_no:100+n,kind:'postpone',customer:'زبون '+n,captain:'سامي',area:'المزة',province:'دمشق',reason:'customer_request',deliver_from:'2026-12-20T09:00:00Z',deliver_to:'2026-12-20T12:00:00Z',due_at:'2026-12-20T08:00:00Z',postpone_count:1,order_status:'postponed',events:[]});
 S.decisions.push({id:uuid(500+n),order_id:uuid(100+n),order_no:100+n,status:'open',reason:'other',note:'سؤال '+n,captain:'سامي',customer:'زبون '+n,total:100,order_status:'in_delivery',created_at:'2026-12-20T08:00:00Z'});
 S.requests.push({id:'r'+n,request_no:n,captain_id:'c1',captain:'سامي',kind:'payment',method:'cash',amount:1000*n,status:'pending',note:'دفعة '+n,created_at:'2026-12-20T08:00:00Z',proof:null});
 S.express.push({id:uuid(100+n),order_no:100+n,area_id:A,captain:'سامي',phase:'offered',approval:'pending',message:null,total:100*n,extra:10,created:'2026-12-20T08:00:00Z',offered_until:'2099-01-01T00:00:00Z',revision:1,payer:'profit',response:{can_settle:n===2}});
}
window.signal=(section,kind,id)=>window.rooms['console:'+section]?.forEach(r=>r.heard?.({event:'changed',payload:{kind,id:id??null,revision:1}}));
window.dropLive=()=>{window.joinAnswer='CHANNEL_ERROR';for(const list of Object.values(window.rooms))for(const r of [...list])r.status?.('CHANNEL_ERROR');};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const rows={captains:[{id:C1,name:'سامي',active:true,warehouse_id:W1},{id:C2,name:'نور',active:true,warehouse_id:W1}],warehouses:[{id:W1,name:'مستودع المزة'}]}[table]||[];
  const q={then:(ok,err)=>Promise.resolve({data:rows,error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 realtime:{setAuth:async()=>{},disconnect:async()=>{}},getChannels:()=>Object.values(window.rooms).flat(),
 channel:(topic,options)=>{const room={topic,private:options?.config?.private,on(type,filter,fn){if(filter.event==='changed')room.heard=fn;return room;},
  subscribe(fn){room.status=fn;window.joins.push(topic);(window.rooms[topic]=window.rooms[topic]||[]).push(room);if(window.joinAnswer)setTimeout(()=>fn?.(window.joinAnswer),0);return room;}};return room;},
 removeChannel:async room=>{window.rooms[room.topic]=(window.rooms[room.topic]||[]).filter(r=>r!==room);},removeAllChannels:async()=>{window.rooms={};},
 rpc:(name,args)=>{
  window.calls.push([name,args]);
  if(name==='my_access')return answer(window.access||{role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[{id:P,name:'دمشق',active:true}],areas:[{id:A,name:'المزة',province_id:P,captain_id:C1,delivery_fee:5,active:true}],audit:[],teams:[],memberships:[],media:[],settings:{}});
  if(name==='admin_products')return answer([{id:uuid(11),name:'زيت',price:50}]);
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_team_filters')return answer({supervisors:[],managers:[],deputies:[]});
  if(name==='admin_order_directory'){
   const f=args.p_filters,st=f.statuses||[],count=s=>S.orders.filter(o=>o.status===s).length;
   const rows=S.orders.filter(o=>(!st.length||st.includes(o.status))&&(!f.search||(o.customer_name+o.order_no).includes(f.search)));
   return answer({total:rows.length,amount:rows.reduce((a,o)=>a+o.total,0),offset:args.p_offset,limit:args.p_limit,rows:rows.slice(args.p_offset,args.p_offset+args.p_limit),
    facets:{all:S.orders.length,waiting:0,new:count('new'),assigned:count('assigned'),in_delivery:count('in_delivery'),followup:0,delivered:count('delivered'),cancelled:count('cancelled'),returned:0,pricing:0,stale:0}});
  }
  if(name==='admin_order_details'){const o=S.orders.find(x=>x.id===args.p_order);
   // Held on request: the test answers at the moment it chooses.
   return (window.holdDetails?data=>new Promise(r=>{window.answerDetails=()=>r({data:structuredClone(data),error:null});}):answer)({...o,items:[{id:'i1',product_id:uuid(11),name:'زيت',qty:3,unit_price:60,list_price:60,line_total:180,admin_price:50,supervisor_share:5,marketer_price:55,marketer_profit:5,cost:20,manager_share:1,deputy_share:0}],warehouse:'مستودع المزة',member_status:'approved',
    breakdown:{items_total:260,delivery_fee:5,total:o.total,product_value:210,cost:80,supervisor:21,marketer:29,manager:4,deputy:0,company_net:125},events:[],price_requests:[],ledger:[],can:{edit:true,cancel:true,reassign:true,change_marketer:true}});}
  if(name==='set_order_note'){S.orders.find(x=>x.id===args.p_order).note=args.p_note;setTimeout(()=>window.signal('orders','order',args.p_order),0);return answer(null);}
  if(name==='edit_order')return answer(null);
  if(name==='admin_followups'){const now=S.followups.filter(f=>args.p_filter!=='overdue');return answer({rows:now,counts:{today:0,tomorrow:0,later:0,overdue:0,postponed:S.followups.length,unconfirmed:0}});}
  if(name==='admin_decisions'){const of=s=>S.decisions.filter(d=>d.status===s);return answer({rows:of(args.p_status),counts:{open:of('open').length,answered:of('answered').length,closed:of('closed').length}});}
  if(name==='admin_captain_payment_request'){const r=S.requests.find(x=>x.id===args.p_id);return answer({...r,captain_balance:100000,captain_delivery:0,captain_shipping:0,can_decide:true,others:[],recent:[]});}
  if(name==='admin_captain_payment_requests'){const st=args.p_filter?.status||'pending',of=s=>S.requests.filter(r=>r.status===s),pending=of('pending'),total=pending.reduce((a,r)=>a+r.amount,0);
   return answer({rows:st==='all'?S.requests:of(st),counts:{pending:pending.length,approved:of('approved').length,rejected:0,cancelled:0,all:S.requests.length},pending_total:total,pending_by_captain:{c1:{count:pending.length,total}},captains:[{id:'c1',name:'سامي'}],can_decide:true});}
  if(name==='express_report')return answer({from:'2026-12-14',to:'2026-12-20',today:'2026-12-20',day:'2026-12-19',rows:[],reasons:[],
   rewards:[{captain:C1,name:'سامي',score:{n:10,delivered:6,fees:1500,rate:10,amount:150}},{captain:C2,name:'نور',approved:true,score:{n:10,delivered:8,fees:2000,rate:15,amount:300}}]});
  if(name==='express_admin')return answer(args.p_action==='history'?{events:[],messages:[]}:{paused:false,policies:{},orders:S.express});
  return answer([]);
 }})};`;
let browser,server,origin;
before(async()=>{
 const root=path.resolve('dist');
 server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname,file=path.join(root,pathname==='/console'?'/console.html':pathname);
  try{const bytes=await fs.readFile(file);res.setHeader('content-type',{'.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'}[path.extname(file)]||'text/html; charset=utf-8');res.end(bytes);}
  catch{res.statusCode=404;res.end('not found');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
});
after(async()=>{await browser?.close();server?.close();});
const DESK={width:1440,height:900},PHONE={width:390,height:844};
/** A signed-in console on `hash`; every page error fails the test that opened it. */
async function open(t,hash,{size=DESK,setup=()=>{},arg,options={}}={}){
 const context=await browser.newContext({serviceWorkers:'block',viewport:size,hasTouch:size.width<760,...options}),errors=[];
 context.setDefaultTimeout(10000);
 await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
 await context.addInitScript(setup,arg);
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 t.after(async()=>{await context.close();assert.deepEqual(errors,[]);});
 await page.goto(origin+'/console#'+hash);
 return page;
}
const live=page=>page.locator('.topbar .live-state[data-state="live"]');
const rowNumbers=page=>page.locator('#page [data-row-order]:visible').evaluateAll(rows=>[...new Set(rows.map(r=>Number(r.textContent.match(/#(\d{3})/)[1])))]);
const reads=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).length,name);
// A section of Express rises 4 px while it opens: a place is measured once that is over.
const settled=dialog=>dialog.evaluate(d=>Promise.allSettled(d.getAnimations({subtree:true}).filter(a=>a.animationName.startsWith('ex-')).map(a=>a.finished)));

// Each test has its own page and its own server, so four run at a time.
describe('the live sections of the console',{concurrency:4},()=>{
test('a new order waits behind a button and the list stays where it is until it is pressed',async t=>{
 const page=await open(t,'orders');
 await live(page).waitFor();
 assert.equal((await rowNumbers(page))[0],160);
 await page.evaluate(()=>{server.add(161);signal('orders','order',uuid(161));});
 const button=page.getByRole('button',{name:'وصل طلب جديد'});
 await button.waitFor();
 assert.equal((await rowNumbers(page))[0],160,'nothing moved');
 await button.click();
 await page.waitForFunction(()=>document.querySelector('#page [data-row-order]').textContent.includes('#161'));
 assert.equal((await rowNumbers(page)).length,50);
 await button.waitFor({state:'hidden'});
});

test('a changed order is updated in its row, and nothing else on the page is rebuilt',async t=>{
 const page=await open(t,'orders');
 await live(page).waitFor();
 await page.evaluate(()=>{document.querySelectorAll('#page [data-row-order]').forEach(r=>{r.kept=true;});document.querySelector('[data-popover="filters"] > summary').click();
  Object.assign(server.order(158),{status:'in_delivery',captain:'نور'});signal('orders','order',uuid(158));});
 const row=page.locator('#page .orders-table tr[data-row-order]',{hasText:'#158'});
 await page.waitForFunction(()=>[...document.querySelectorAll('#page tr[data-row-order]')].some(r=>r.textContent.includes('#158')&&r.textContent.includes('نور')));
 assert.equal(await row.evaluate(r=>r.kept&&r.classList.contains('live-changed')),true,'the same row, tinted');
 assert.equal(await page.locator('#page .live-changed').count(),1);
 assert.equal(await page.evaluate(()=>[...document.querySelectorAll('#page [data-row-order]')].every(r=>r.kept)),true);
 assert.equal(await page.locator('[data-popover="filters"][open]').count(),1,'an open filter panel stays open');
 assert.equal(await page.locator('.live-new:visible').count(),0,'nothing is waiting');
});

test('an order that left the filtered view stays, marked, until the list is refreshed',async t=>{
 const page=await open(t,'orders');
 await live(page).waitFor();
 await page.locator('[data-popover="status"] > summary').click();
 await page.locator('.order-facets [data-value="assigned"]').click();
 await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_order_directory').pop()[1].p_filters.statuses?.[0]==='assigned');
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('#page [aria-busy="true"]'));
 await page.evaluate(()=>{server.order(159).status='delivered';signal('orders','order',uuid(159));});
 const button=page.getByRole('button',{name:'طلب خرج من القائمة · تحديث'});
 await button.waitFor();
 assert.equal(await page.locator('#page tr.live-gone').count(),1);
 assert.equal((await rowNumbers(page))[1],159,'it keeps its place');
 await button.click();
 await page.waitForFunction(()=>!document.querySelector('#page tr[data-row-order="'+uuid(159)+'"]'));
 assert.equal(await page.locator('#page .live-gone').count(),0);
});

test('on a later page the button opens the first one',async t=>{
 const page=await open(t,'orders');
 await live(page).waitFor();
 await page.locator('#page .pager [data-action]').last().click();
 await page.waitForFunction(()=>document.querySelector('#page [data-row-order]').textContent.includes('#110'));
 await page.evaluate(()=>{server.add(161);signal('orders','order',uuid(161));});
 const button=page.getByRole('button',{name:'وصل طلب جديد'});
 await button.waitFor();
 assert.equal((await rowNumbers(page))[0],110);
 await button.click();
 await page.waitForFunction(()=>document.querySelector('#page [data-row-order]').textContent.includes('#161'));
 await button.waitFor({state:'hidden'});
});

test('the open order changes in place while it is read',async t=>{
 const page=await open(t,'orders'),sheet=page.locator('#sheet');
 await live(page).waitFor();
 await page.locator('#page tr[data-row-order]',{hasText:'#160'}).click();
 await sheet.getByText('مستودع المزة').first().waitFor();
 await sheet.evaluate(s=>{s.scrollTop=200;s.querySelector('.sheet-body').kept=true;});
 const at=await sheet.evaluate(s=>s.scrollTop);
 await page.evaluate(()=>{Object.assign(server.order(160),{customer_phone:'0999123456',status:'in_delivery'});signal('orders','order',uuid(160));});
 await sheet.getByText('0999123456').first().waitFor();
 assert.equal(await sheet.evaluate(s=>s.querySelector('.sheet-body').kept),true,'the same record, not drawn again');
 assert.equal(await sheet.evaluate(s=>s.scrollTop),at);
 assert.ok(await sheet.locator('.live-changed').count()>=1,'what changed is tinted');
 assert.equal(await sheet.locator('.live-notice').count(),0);
});

test('an order that changes while it is edited keeps every typed word and says so',async t=>{
 const page=await open(t,'orders'),sheet=page.locator('#sheet');
 await live(page).waitFor();
 await page.locator('#page tr[data-row-order]',{hasText:'#160'}).click();
 await sheet.getByRole('button',{name:'تعديل الطلب'}).click();
 const phone=sheet.locator('[name=customer_phone]');
 await phone.fill('0911111111');
 await page.evaluate(()=>{server.order(160).status='in_delivery';signal('orders','order',uuid(160));});
 const notice=sheet.locator('.live-notice');
 await notice.getByText('تغيّر هذا الطلب أثناء التعديل').waitFor();
 assert.equal(await phone.inputValue(),'0911111111');
 await notice.getByRole('button',{name:'متابعة التعديل'}).click();
 assert.equal(await notice.count(),0);
 assert.equal(await phone.inputValue(),'0911111111');
 await page.evaluate(()=>{server.order(160).captain='نور';signal('orders','order',uuid(160));});
 await notice.getByRole('button',{name:'عرض آخر نسخة'}).click();
 await page.locator('#confirm').getByRole('button',{name:'مغادرة'}).click();
 await sheet.getByText('نور').first().waitFor();
 assert.equal(await phone.count(),0,'the record itself, no longer its editor');
});

test('the staff member\'s own save is not announced as someone else\'s change',async t=>{
 const page=await open(t,'orders',{setup:()=>{window.serverDelay=60;}}),sheet=page.locator('#sheet');
 await live(page).waitFor();
 await page.locator('#page tr[data-row-order]',{hasText:'#160'}).click();
 await sheet.getByRole('button',{name:'تعديل الطلب'}).click();
 await sheet.locator('[name=note]').fill('اتصل قبل الوصول');
 await page.evaluate(()=>{window.notices=0;new MutationObserver(()=>{if(document.querySelector('.live-notice'))window.notices++;}).observe(document.body,{childList:true,subtree:true});});
 await sheet.locator('form [type=submit]').last().click();
 await sheet.getByText('اتصل قبل الوصول').first().waitFor();
 await page.waitForTimeout(1500);
 assert.equal(await page.evaluate(()=>window.notices),0);
});

test('back to a record that changed while the order behind it was read shows it as it is now',async t=>{
 const page=await open(t,'followups'),sheet=page.locator('#sheet');
 await live(page).waitFor();
 await page.locator('#page [data-ops-followup]').first().locator('button').click();
 await sheet.getByRole('button',{name:'عرض الطلب'}).click();
 await sheet.getByText('مستودع المزة').first().waitFor();
 await page.waitForFunction(()=>window.rooms['console:orders']?.length===1);
 await page.evaluate(()=>{server.followups[0].note='الزبون يفضّل المساء';server.order(101).customer_phone='0999123456';signal('followups','followup',uuid(401));signal('orders','order',uuid(101));});
 await sheet.getByText('0999123456').first().waitFor();
 await page.goBack();
 await sheet.getByText('الزبون يفضّل المساء').waitFor();
 await page.waitForFunction(()=>!window.rooms['console:orders'].length,null,{timeout:4000});
});

test('without the live line the section says so, reads every 30 seconds and catches up on its return',async t=>{
 const page=await open(t,'orders',{setup:()=>{window.joinAnswer='CHANNEL_ERROR';}});
 const state=page.locator('.topbar .live-state');
 await page.locator('.topbar .live-state[data-state="fallback"]').waitFor();
 assert.match(await state.textContent(),/يُحدَّث كل 30 ثانية/);
 await page.context().setOffline(true);
 await page.locator('.topbar .live-state[data-state="offline"]').waitFor();
 await page.evaluate(()=>{window.joinAnswer='SUBSCRIBED';server.add(161);});
 await page.context().setOffline(false);
 await page.getByRole('button',{name:'وصل طلب جديد'}).waitFor();
});

test('a live file that did not load on a weak network is asked for again',async t=>{
 const page=await open(t,'orders');
 await live(page).waitFor();
 await page.route('**/live-core.js',r=>r.abort(),{times:1});
 await page.reload();
 await page.locator('#page [data-row-order]').first().waitFor();
 await page.waitForTimeout(4000);
 assert.equal(await live(page).count(),1,'the section is live after the lost file came');
});

test('a section is listened to only while it is in view, and a page that is not live never joins',async t=>{
 const page=await open(t,'catalogue');
 await page.locator('#main[data-route="catalogue"]').waitFor();
 await page.waitForTimeout(400);
 assert.deepEqual(await page.evaluate(()=>window.joins),[]);
 assert.equal(await page.locator('.topbar .live-state').count(),0);
 await page.evaluate(()=>{location.hash='#orders';});
 await live(page).waitFor();
 assert.deepEqual(await page.evaluate(()=>[window.joins,Object.values(window.rooms).flat().every(r=>r.private)]),[['console:orders'],true]);
 await page.evaluate(()=>{location.hash='#decisions';});
 await page.waitForFunction(()=>window.rooms['console:decisions']?.length===1&&!window.rooms['console:orders'].length);
});

test('a staff member hears only the sections they may read',async t=>{
 const page=await open(t,'orders',{setup:()=>{window.access={role:'staff',perms:['console:followups:read']};}});
 await live(page).waitFor();
 await page.evaluate(()=>{location.hash='#orders';});
 await page.waitForTimeout(300);
 assert.deepEqual(await page.evaluate(()=>[...new Set(window.joins)]),['console:followups']);
});

test('deferred orders, decisions and captain requests change by themselves in the same way',async t=>{
 const page=await open(t,'followups');
 await live(page).waitFor();
 await page.evaluate(()=>{server.followups[1].postpone_count=4;signal('followups','followup',uuid(402));});
 await page.waitForFunction(()=>document.querySelector('#page [data-ops-followup="'+uuid(402)+'"]').classList.contains('live-changed'));
 await page.evaluate(()=>{location.hash='#decisions';});
 await page.locator('#page [data-ops-decision]').first().waitFor();await live(page).waitFor();
 await page.evaluate(()=>{server.decisions.push({...server.decisions[0],id:uuid(504),order_no:104});signal('decisions','decision',uuid(504));});
 await page.getByRole('button',{name:'وصل طلب قرار جديد'}).click();
 await page.locator('#page [data-ops-decision="00000000-0000-4000-8000-000000000504"].live-changed').waitFor();
 await page.evaluate(()=>{location.hash='#captain-requests';});
 await page.locator('#page [data-creq-row]').first().waitFor();await live(page).waitFor();
 await page.evaluate(()=>{server.requests.push({...server.requests[0],id:'r4',request_no:4,amount:7000});signal('captain-requests','request','r4');});
 await page.getByRole('button',{name:'وصل طلب جديد'}).click();
 await page.locator('#page [data-creq-row="r4"]:visible').waitFor();
});

test('a decision that someone else answered while the reply is typed keeps the reply',async t=>{
 const page=await open(t,'decisions'),sheet=page.locator('#sheet');
 await live(page).waitFor();
 await page.locator('#page [data-ops-decision]').first().getByRole('button').click();
 await sheet.locator('textarea').fill('رد طويل كتبه الموظف');
 await page.evaluate(()=>{server.decisions[0].status='answered';signal('decisions','decision',server.decisions[0].id);});
 await sheet.getByText('خرج طلب القرار من هذه القائمة').waitFor();
 assert.equal(await sheet.locator('textarea').inputValue(),'رد طويل كتبه الموظف');
});

test('a captain request decided by someone else shows its new state in the open record',async t=>{
 const page=await open(t,'captain-requests'),sheet=page.locator('#sheet');
 await live(page).waitFor();
 await page.locator('#page [data-creq-row="r2"]:visible').click();
 await sheet.getByRole('heading',{name:/طلب #2/}).waitFor();
 await page.evaluate(()=>{Object.assign(server.requests[1],{status:'approved',decided_at:'2026-12-20T09:00:00Z'});signal('captain-requests','request','r2');});
 await page.waitForFunction(()=>!document.querySelector('#sheet [data-action="creq-approve"]'));
 assert.equal(await sheet.locator('.live-notice').count(),0);
});

test('Express orders change in place: the open one, the chosen reason and the place in the list stay',async t=>{
 const page=await open(t,'coverage');
 await page.locator('[data-action="express-panel"]').first().click();
 const dialog=page.locator('.ex-dialog');
 await dialog.getByRole('button',{name:'متابعة الطلبات'}).click();
 await dialog.locator('.live-state[data-state="live"]').waitFor();
 const second=dialog.locator('details').nth(1);
 await second.locator('summary').click();
 await second.locator('select').selectOption('price');
 await page.evaluate(()=>{server.express.unshift({...server.express[0],id:uuid(110),order_no:110});server.express[2].total=999;signal('express','express',uuid(110));});
 await dialog.locator('summary',{hasText:'#110'}).waitFor();
 const opened=dialog.locator('details[open]');
 assert.match(await opened.locator('summary').textContent(),/#102.*999/s);
 assert.equal(await opened.locator('select').inputValue(),'price');
 await dialog.getByRole('button',{name:'إعدادات المنطقة'}).click();
 await page.waitForFunction(()=>!window.rooms['console:express'].length);
});

test('new Express orders land above the part being read without moving it, and the button takes the reader up',async t=>{
 const page=await open(t,'coverage');
 await page.locator('[data-action="express-panel"]').first().click();
 const dialog=page.locator('.ex-dialog');
 await dialog.getByRole('button',{name:'متابعة الطلبات'}).click();
 await dialog.locator('.live-state[data-state="live"]').waitFor();
 await page.evaluate(()=>{for(let n=0;n<30;n++)server.express.push({...server.express[0],id:uuid(210+n),order_no:210+n});signal('express','express');});
 const read=dialog.locator('details',{hasText:'#220'});
 await read.waitFor();
 await settled(dialog);
 await read.evaluate(row=>row.scrollIntoView({block:'center'}));
 const place=()=>read.evaluate(row=>Math.round(row.getBoundingClientRect().top)),at=await place();
 await page.evaluate(()=>{server.express.unshift({...server.express[0],id:uuid(110),order_no:110},{...server.express[0],id:uuid(111),order_no:111});signal('express','express',uuid(110));});
 const button=dialog.getByRole('button',{name:'وصل طلبان جديدان'});
 await button.waitFor();
 assert.equal(await place(),at,'the order being read did not move');
 await button.click();
 await button.waitFor({state:'hidden'});
 assert.equal(await dialog.evaluate(d=>d.scrollTop),0);
});

test('on a phone the button is a strip above the actions, and it leaves the keyboard its room',async t=>{
 const page=await open(t,'orders',{size:PHONE});
 await live(page).waitFor();
 await page.locator('#page .order-card').first().waitFor();
 await page.evaluate(()=>{scrollTo(0,600);});
 const y=await page.evaluate(()=>scrollY);
 await page.evaluate(()=>{server.add(161);server.add(162);signal('orders','order',uuid(161));signal('orders','order',uuid(162));});
 const button=page.locator('.live-strip').getByRole('button',{name:'وصل طلبان جديدان'});
 await button.waitFor();
 assert.equal(await page.evaluate(()=>scrollY),y,'the page did not move');
 await page.waitForFunction(()=>{const b=document.querySelector('.live-strip').getBoundingClientRect(),s=document.querySelector('.orders-bar-end').getBoundingClientRect();return Math.abs(b.bottom-s.top)<2&&b.height>=44&&b.width===innerWidth;});
 await page.evaluate(()=>document.documentElement.classList.add('kb-open'));
 await button.waitFor({state:'hidden'});
 await page.evaluate(()=>document.documentElement.classList.remove('kb-open'));
 await button.click();
 await page.waitForFunction(()=>document.querySelector('#page .order-card').textContent.includes('#162')&&scrollY<5);
 await button.waitFor({state:'hidden'});
});

for(const width of [320,390,768,1024,1440])test('nothing overflows at '+width+' px while something waits and a record is open',async t=>{
 const page=await open(t,'orders',{size:{width,height:width<760?700:900}}),sheet=page.locator('#sheet');
 await live(page).waitFor();
 await page.locator('#page [data-row-order]:visible').first().waitFor();
 await page.evaluate(()=>{server.add(161,{customer_name:'اسم طويل جدًا لزبونة من ريف دمشق لا ينتهي في سطر واحد'});signal('orders','order',uuid(161));});
 await page.getByRole('button',{name:'وصل طلب جديد'}).waitFor();
 const wide=()=>page.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('.topbar,.topbar .live-slot,.live-strip,.live-notice')].map(x=>x.scrollWidth-x.clientWidth)].filter(n=>n>1));
 assert.deepEqual(await wide(),[]);
 await page.locator('#page [data-row-order]:visible').first().click();
 await sheet.getByRole('button',{name:'تعديل الطلب'}).click();
 await page.evaluate(()=>{server.order(160).status='in_delivery';signal('orders','order',uuid(160));});
 await sheet.locator('.live-notice').evaluate(n=>Promise.all(n.getAnimations().map(a=>a.finished)));
 assert.deepEqual(await wide(),[]);
 assert.equal(await sheet.evaluate(s=>{const n=s.querySelector('.live-notice').getBoundingClientRect(),f=[...s.querySelectorAll('.sheet-footer')].pop().getBoundingClientRect();return n.top>=0&&n.bottom<=innerHeight&&n.bottom<=f.top+1;}),true,'in view, above the actions');
});

test('the phone strip stands above the shelf after typing, after turning the phone, and over the page in a short window',async t=>{
 const page=await open(t,'orders',{size:{width:375,height:667}});
 await live(page).waitFor();
 const search=page.locator('#page input[type=search]:visible').first();
 await search.focus();
 await page.waitForFunction(()=>document.documentElement.classList.contains('kb-open'));
 await page.evaluate(()=>{server.add(161);signal('orders','order',uuid(161));});
 await page.locator('.live-strip.is-on').waitFor({state:'attached'});
 await search.blur();
 const clear=()=>page.waitForFunction(()=>{const b=document.querySelector('.live-strip .live-new').getBoundingClientRect(),shelf=document.querySelector('.orders-bar-end'),fixed=getComputedStyle(shelf).position==='fixed',edge=(fixed?shelf:document.querySelector('.tabbar')).getBoundingClientRect().top;
  return Math.abs(b.bottom-edge)<2&&[.1,.5,.9].every(x=>document.elementFromPoint(innerWidth*x,b.top+b.height/2)?.closest('.live-strip'));},null,{timeout:3000});
 await clear();
 await page.setViewportSize({width:667,height:375});
 await clear();
 await page.setViewportSize({width:375,height:667});
 await clear();
});

test('with the console\'s own «تقليل الحركة» a changed row is still marked',async t=>{
 const page=await open(t,'orders',{setup:()=>localStorage.setItem('naturecare-console-appearance:f0000000-0000-4000-8000-123456789012',JSON.stringify({style:'modern',motion:'reduce'}))});
 await live(page).waitFor();
 await page.evaluate(()=>{server.order(158).captain='نور';signal('orders','order',uuid(158));});
 const cell=page.locator('#page tr.live-changed > td').nth(1);
 await cell.waitFor();
 const colour=x=>getComputedStyle(x).backgroundColor;
 assert.notEqual(await cell.evaluate(colour),await page.locator('#page tr[data-row-order]:not(.live-changed) > td').nth(20).evaluate(colour));
});

test('with the keyboard open the notice leaves the field being typed in and the save in view, and returns to the field',async t=>{
 for(const [width,height,short] of [[320,568,300],[375,667,350]]){
  const page=await open(t,'orders',{size:{width,height}}),sheet=page.locator('#sheet');
  await live(page).waitFor();
  await page.locator('#page .order-card').first().click();
  await sheet.getByRole('button',{name:'تعديل الطلب'}).click();
  await sheet.locator('[name=customer_address]').focus();
  await page.setViewportSize({width,height:short});
  await page.waitForTimeout(500);
  await page.evaluate(()=>{server.order(160).captain='نور';signal('orders','order',uuid(160));});
  const notice=sheet.locator('.live-notice');
  await notice.waitFor();
  await notice.evaluate(n=>Promise.all(n.getAnimations().map(a=>a.finished)));
  const seen=await page.waitForFunction(()=>{const box=n=>n.getBoundingClientRect(),f=box(document.activeElement),n=box(document.querySelector('.live-notice')),s=box([...document.querySelectorAll('#sheet .sheet-footer')].pop());
   return document.activeElement.name==='customer_address'&&f.top>=0&&f.bottom<=n.top+1&&n.bottom<=s.top+1&&s.bottom<=innerHeight+1;},null,{timeout:3000}).then(()=>true,()=>false);
  assert.equal(seen,true,width+' px: the field, the notice and the save are all in view');
  await page.setViewportSize({width,height});
  await notice.getByText('الكابتن الآن: نور').waitFor();
  await sheet.locator('[name=customer_phone]').focus();
  await notice.getByRole('button',{name:'متابعة التعديل'}).click();
  assert.equal(await page.evaluate(()=>document.activeElement.name),'customer_phone');
 }
});

// A field that is gone to is scrolled to, and the keyboard opens at about the same moment. The page is busy from just after
// that scroll starts, so what follows always lands while it is under way: on a busy page it was added to it, and the field
// ended above the screen. A notice is held until then: it is drawn, and makes its own room, before the page paints again.
test('the field stays in view when the keyboard opens, or a notice comes, while it is still being scrolled to',async t=>{
 for(const [what,at] of [['keyboard',180],['keyboard',270],['notice',0]])for(const [width,height] of [[320,300],[375,350]]){
  const page=await open(t,'orders',{size:{width,height:667}}),sheet=page.locator('#sheet');
  await live(page).waitFor();
  await page.locator('#page .order-card').first().click();
  await sheet.getByRole('button',{name:'تعديل الطلب'}).click();
  await page.setViewportSize({width,height});
  await page.waitForTimeout(500);
  if(what==='notice'){
   await page.evaluate(()=>{window.holdDetails=true;server.order(160).captain='نور';signal('orders','order',uuid(160));});
   await page.waitForFunction(()=>window.answerDetails);
  }
  await page.evaluate(([what,at])=>{
   const own=Element.prototype.scrollIntoView;let held=false;
   Element.prototype.scrollIntoView=function(o){own.call(this,o);if(held||o?.behavior!=='smooth')return;held=true;
    requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(()=>{for(const end=performance.now()+120;performance.now()<end;);window.answerDetails?.();},0)));};
   // The keyboard covers the field that was touched: nothing has scrolled to it yet.
   document.querySelector('#sheet').scrollTop=0;document.querySelector('#sheet [name=customer_address]').focus({preventScroll:true});
   if(what==='keyboard')setTimeout(()=>visualViewport.dispatchEvent(new Event('resize')),at);
  },[what,at]);
  if(what==='notice')await sheet.locator('.live-notice').waitFor();
  await page.waitForTimeout(1200);
  const [top,bottom,edge]=await page.evaluate(()=>{const f=document.activeElement.getBoundingClientRect(),n=document.querySelector('.live-notice')||[...document.querySelectorAll('#sheet .sheet-footer')].pop();return [f.top,f.bottom,n.getBoundingClientRect().top].map(Math.round);});
  assert.ok(top>=0&&bottom<=edge+1,`${what}${at?` at ${at} ms`:''}, ${width} px: the field stands from ${top} to ${bottom}, and has from 0 to ${edge}`);
 }
});

// [text, contrast against what is painted behind it, with the opacity of every ancestor] for each visible text.
const contrast=(page,selector)=>page.evaluate(selector=>{
 const pen=Object.assign(document.createElement('canvas'),{width:1,height:1}).getContext('2d',{willReadFrequently:true});
 const rgba=c=>{pen.clearRect(0,0,1,1);pen.fillStyle=c;pen.fillRect(0,0,1,1);const d=pen.getImageData(0,0,1,1).data;return [d[0],d[1],d[2],d[3]/255];};
 const over=(a,b)=>[0,1,2].map(i=>a[i]*a[3]+b[i]*(1-a[3])).concat(1);
 const light=c=>{const [r,g,b]=c.map(v=>(v/=255)<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b;};
 return [...document.querySelectorAll(selector)].filter(n=>n.getClientRects().length&&!n.closest('.button,.sr-only')&&[...n.childNodes].some(c=>c.nodeType===3&&c.data.trim())&&parseFloat(getComputedStyle(n).fontSize)>0).map(node=>{
  const chain=[];for(let n=node;n;n=n.parentElement)chain.unshift(n);
  const paint=(i,below)=>{const s=getComputedStyle(chain[i]),back=over(rgba(s.backgroundColor),below),in_=i===chain.length-1?[over(rgba(s.color),back),back]:paint(i+1,back),o=+s.opacity;return o<1?in_.map(c=>over([...c.slice(0,3),o],below)):in_;};
  const [a,b]=paint(0,[255,255,255,1]).map(light);
  return [node.textContent.trim().slice(0,24),Math.round((Math.max(a,b)+.05)/(Math.min(a,b)+.05)*100)/100];
 });
},selector);

test('a row that left says so in place of its state: readable, and no row below it moves',async t=>{
 const setup=style=>localStorage.setItem('naturecare-console-appearance:f0000000-0000-4000-8000-123456789012',JSON.stringify({style}));
 const sections=[
  ['followups','[data-ops-followup]','followup',()=>{server.followups.shift();}],
  ['decisions','[data-ops-decision]','decision',()=>{server.decisions.shift();}],
  ['captain-requests','[data-creq-row]','request',()=>{server.requests[0].status='approved';}]];
 for(const [style,size] of [['modern',DESK],['dark',PHONE]])for(const [name,selector,kind,change] of sections){
  const page=await open(t,name,{size,setup,arg:style}),rows=page.locator('#page '+selector+':visible'),where=name+', '+style+', '+size.width+' px';
  await live(page).waitFor();
  await rows.first().waitFor();
  const boxes=()=>rows.evaluateAll(all=>all.map(r=>{const b=r.getBoundingClientRect();return [Math.round(b.width),Math.round(b.height)];})),was=await boxes();
  await page.evaluate(change);
  await page.evaluate(([n,k])=>signal(n,k),[name,kind]);
  const gone=page.locator('#page .live-gone:visible').first();
  await gone.waitFor();
  assert.deepEqual(await boxes(),was,where+': no row grew');
  assert.match(await gone.evaluate(r=>[...r.querySelectorAll('*')].map(n=>getComputedStyle(n,'::after').content).join()),/خرج من القائمة/,where);
  assert.deepEqual((await contrast(page,'#page .live-gone *')).filter(x=>x[1]<4.5),[],where);
 }
});

test('the notice over an edited record and the Express button are readable in the dark look',async t=>{
 const setup=()=>localStorage.setItem('naturecare-console-appearance:f0000000-0000-4000-8000-123456789012',JSON.stringify({style:'dark'}));
 const page=await open(t,'orders',{setup}),sheet=page.locator('#sheet');
 await live(page).waitFor();
 await page.locator('#page tr[data-row-order]',{hasText:'#160'}).click();
 await sheet.getByRole('button',{name:'تعديل الطلب'}).click();
 await sheet.locator('[name=customer_phone]').fill('0911111111');
 await page.evaluate(()=>{server.order(160).status='in_delivery';signal('orders','order',uuid(160));});
 await sheet.locator('.live-notice').getByText('الحالة الآن: قيد التوصيل').waitFor();
 await sheet.locator('.live-notice').evaluate(n=>Promise.all(n.getAnimations().map(a=>a.finished)));
 assert.deepEqual((await contrast(page,'.live-notice *')).filter(x=>x[1]<4.5),[]);
 const other=await open(t,'coverage',{setup});
 await other.locator('[data-action="express-panel"]').first().click();
 const dialog=other.locator('.ex-dialog');
 await dialog.getByRole('button',{name:'متابعة الطلبات'}).click();
 await dialog.locator('.live-state[data-state="live"]').waitFor();
 await other.evaluate(()=>{for(let n=0;n<30;n++)server.express.push({...server.express[0],id:uuid(210+n),order_no:210+n});signal('express','express');});
 await dialog.locator('details',{hasText:'#220'}).evaluate(row=>row.scrollIntoView({block:'center'}));
 await other.evaluate(()=>{server.express.unshift({...server.express[0],id:uuid(110),order_no:110});signal('express','express',uuid(110));});
 await dialog.getByRole('button',{name:'وصل طلب جديد'}).waitFor();
 await other.waitForTimeout(300);
 const read=await contrast(other,'.ex-dialog .live-new-text');
 assert.equal(read.length,1);assert.deepEqual(read.filter(x=>x[1]<4.5),[]);
});

test('on a phone the connection says itself in words under the title and widens nothing',async t=>{
 for(const width of [320,375,390]){
  const size={width,height:700},was=await open(t,'captain-requests',{size});
  await was.locator('#page [data-creq-row]:visible').first().waitFor();
  await was.evaluate(()=>document.querySelector('.live-slot')?.remove());
  const over=page=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),before=await over(was);
  const page=await open(t,'captain-requests',{size,setup:()=>{window.joinAnswer='CHANNEL_ERROR';}});
  await page.locator('.topbar .live-state[data-state="fallback"]').waitFor();
  const words=page.locator('.topbar .live-state span[aria-hidden]');
  assert.equal(await words.textContent(),'يُحدَّث كل 30 ثانية');
  assert.ok(await words.isVisible(),width+' px: in words');
  assert.ok(await over(page)<=before,width+' px: no wider than without it');
  assert.equal(await page.evaluate(()=>{const s=document.querySelector('.topbar .live-state').getBoundingClientRect(),b=document.querySelector('.topbar .breadcrumbs b').getBoundingClientRect(),bar=document.querySelector('.topbar').getBoundingClientRect();
   return s.top>=b.bottom-3&&s.bottom<=bar.bottom&&[...document.querySelectorAll('.topbar-actions > *')].filter(x=>x.getClientRects().length).every(x=>{const r=x.getBoundingClientRect();return r.right<=s.left+1||r.left>=s.right-1;});}),true,width+' px: under the title, beside no button');
 }
});

test('beside an open record the title, the state and the search do not touch',async t=>{
 for(const width of [1100,1280,1440]){
  const page=await open(t,'captain-requests',{size:{width,height:900}});
  await live(page).waitFor();
  await page.locator('#page tr[data-creq-row]').first().click();
  await page.locator('.workspace.has-record').waitFor();
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(()=>{const box=s=>document.querySelector('.topbar '+s).getBoundingClientRect(),s=box('.live-state'),f=box('.command-trigger'),b=box('.breadcrumbs b');return s.left-f.right>=6&&b.left-s.right>=-1&&s.width>30;}),true,width+' px');
 }
});

test('after the press the focus is on a row, on the first page and when rows only leave',async t=>{
 const page=await open(t,'orders');
 await live(page).waitFor();
 await page.locator('#page .pager [data-action]').last().click();
 await page.waitForFunction(()=>document.querySelector('#page [data-row-order]').textContent.includes('#110'));
 await page.evaluate(()=>{server.add(161);signal('orders','order',uuid(161));});
 await page.getByRole('button',{name:'وصل طلب جديد'}).press('Enter');
 await page.waitForFunction(()=>document.activeElement.closest('[data-row-order]')?.textContent.includes('#161'),null,{timeout:4000});
 await page.goto(page.url().split('#')[0]+'#captain-requests');
 await live(page).waitFor();
 await page.locator('#page tr[data-creq-row]').first().waitFor();
 await page.evaluate(()=>{server.requests[0].status='approved';signal('captain-requests','request');});
 await page.getByRole('button',{name:'طلب خرج من القائمة · تحديث'}).press('Enter');
 await page.waitForFunction(()=>document.activeElement.closest('[data-creq-row]')&&!document.querySelector('.live-gone'),null,{timeout:4000});
});

test('orders that keep arriving are said once to a screen reader, not at every step',async t=>{
 const page=await open(t,'orders');
 await live(page).waitFor();
 await page.locator('#page [data-row-order]').first().waitFor();
 await page.evaluate(()=>{window.said=[];new MutationObserver(()=>{const text=document.querySelector('.live-said').textContent;if(text&&text!==said.at(-1))said.push(text);}).observe(document.body,{subtree:true,childList:true,characterData:true});});
 for(const [n,label] of [[161,'وصل طلب جديد'],[162,'وصل طلبان جديدان'],[163,'3 طلبات جديدة']]){
  await page.evaluate(n=>{server.add(n);signal('orders','order',uuid(n));},n);
  await page.locator('.live-new').getByText(label).waitFor();
 }
 assert.deepEqual(await page.evaluate(()=>said),['وصل طلب جديد']);
});

test('on a phone a change of the open record is said inside the sheet, the only part a screen reader reaches',async t=>{
 const page=await open(t,'orders',{size:PHONE}),sheet=page.locator('#sheet');
 await live(page).waitFor();
 await page.locator('#page .order-card').first().click();
 await sheet.getByRole('button',{name:'تعديل الطلب'}).waitFor();
 await page.evaluate(()=>{server.order(160).captain='نور';signal('orders','order',uuid(160));});
 await sheet.getByText('نور').first().waitFor();
 await page.waitForTimeout(300);
 assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.live-said')].filter(p=>p.textContent.includes('حُدّث السجل المفتوح')).map(p=>!!p.closest('dialog:modal'))),[true]);
});

test('the sums above the captain requests are not read out again at every change',async t=>{
 const page=await open(t,'captain-requests');
 await page.locator('#page .creq-hero').waitFor();
 assert.equal(await page.locator('#page .creq-hero').getAttribute('aria-live'),null);
});

test('an open Express order at the top of the list is not pushed down by a new one, which is said in the dialog',async t=>{
 const page=await open(t,'coverage');
 await page.locator('[data-action="express-panel"]').first().click();
 const dialog=page.locator('.ex-dialog');
 await dialog.getByRole('button',{name:'متابعة الطلبات'}).click();
 await dialog.locator('.live-state[data-state="live"]').waitFor();
 await page.evaluate(()=>{for(let n=0;n<20;n++)server.express.push({...server.express[0],id:uuid(210+n),order_no:210+n});signal('express','express');});
 await dialog.locator('summary',{hasText:'#229'}).waitFor();
 const second=dialog.locator('details',{hasText:'#102'});
 await second.locator('summary').click();
 await settled(dialog);
 await dialog.evaluate(d=>{d.scrollTop=0;});
 const place=()=>second.evaluate(row=>Math.round(row.getBoundingClientRect().top)),at=await place();
 await page.evaluate(()=>{server.express.unshift({...server.express[0],id:uuid(110),order_no:110});signal('express','express',uuid(110));});
 await dialog.locator('summary',{hasText:'#110'}).waitFor({state:'attached'});
 assert.equal(await place(),at,'it stayed under the hand');
 await page.waitForTimeout(200);
 assert.equal(await dialog.locator('.live-said').textContent(),'وصل طلب جديد');
});

test('an open Express order that leaves the list stays and says so, and nothing is done to it from there',async t=>{
 const page=await open(t,'coverage');
 await page.locator('[data-action="express-panel"]').first().click();
 const dialog=page.locator('.ex-dialog');
 await dialog.getByRole('button',{name:'بحاجة متابعة'}).click();
 await dialog.locator('.live-state[data-state="live"]').waitFor();
 const second=dialog.locator('details[data-ex-order="00000000-0000-4000-8000-000000000102"]');
 await second.locator('summary').click();
 await second.locator('select').selectOption('price');
 await second.locator('select').focus();
 await page.evaluate(()=>{server.express=server.express.filter(o=>o.order_no!==102);server.express[0].total=999;signal('express','express',uuid(102));});
 await dialog.locator('summary',{hasText:'999'}).waitFor();
 assert.equal(await second.count(),1,'it stays');
 assert.match(await second.locator('summary').textContent(),/خرج من القائمة/);
 assert.equal(await second.evaluate(d=>d.open),true);
 assert.equal(await second.locator('[data-settle]').count(),0,'no action that no longer applies');
 assert.equal(await page.evaluate(()=>!!document.activeElement.closest('[data-ex-order]')),true,'the focus stays on it');
 await second.locator('summary').click();
 await dialog.getByRole('button',{name:'تحديث',exact:true}).click();
 await second.waitFor({state:'detached'});
});

test('Express asks before it revokes a code, sets the reward policy or records a reward, and sends nothing when refused',async t=>{
 const page=await open(t,'coverage');
 await page.evaluate(()=>{Object.assign(server.express[0],{phase:'moving',response:{door:true}});});
 await page.locator('[data-action="express-panel"]').first().click();
 const dialog=page.locator('.ex-dialog'),ask=page.locator('#confirm');
 const sent=action=>page.evaluate(action=>calls.filter(([name,args])=>/^express_/.test(name)&&args.p_action===action).map(([,args])=>args.p_data),action);
 /** Pressed three times: refused with the button, refused with Escape, then agreed to. */
 const asked=async(action,press,said)=>{
  for(const refuse of [()=>ask.getByRole('button',{name:'إلغاء'}).click(),()=>page.keyboard.press('Escape')]){
   await press();
   await ask.locator('h2').waitFor();
   assert.deepEqual(await sent(action),[],action+' waits for the answer');
   for(const words of said)assert.match(await ask.textContent(),words);
   assert.doesNotMatch(await ask.textContent(),/undefined|null|NaN/);
   await refuse();
   await ask.waitFor({state:'hidden'});
   assert.deepEqual(await sent(action),[],action+' is not sent when refused');
   assert.equal(await dialog.evaluate(d=>d.open),true,'Express stays open');
  }
  await press();
  await ask.locator('[data-action="confirm-yes"]').click();
  await page.waitForFunction(action=>calls.some(([name,args])=>/^express_/.test(name)&&args.p_action===action),action);
  const all=await sent(action);
  assert.equal(all.length,1,action+' is sent once');
  return all[0];
 };
 await dialog.getByRole('button',{name:'متابعة الطلبات'}).click();
 const first=dialog.locator('details[data-ex-order]').first();
 const revoke=async()=>{if(!await first.evaluate(d=>d.open))await first.locator('summary').click();await first.locator('[data-rotate]').click();};
 assert.equal((await asked('rotate',revoke,[/#101/])).order,'00000000-0000-4000-8000-000000000101');
 await dialog.getByRole('button',{name:'المؤشرات والحوافز'}).click();
 const award=n=>()=>dialog.locator('[data-award]').nth(n).click();
 const approved=await asked('approve',award(0),[/150/,/سامي/,/2026-12-19/]);
 assert.deepEqual([approved.amount,approved.captain,approved.day],[150,'00000000-0000-4000-8000-000000000001','2026-12-19']);
 page.on('dialog',d=>d.accept('TR-2026-77'));
 const paid=await asked('paid',award(1),[/300/,/نور/,/2026-12-19/,/TR-2026-77/]);
 assert.deepEqual([paid.amount,paid.captain,paid.reference],[300,'00000000-0000-4000-8000-000000000002','TR-2026-77']);
 const policy=on=>async()=>{const form=dialog.locator('#ex-plan');if(!await form.isVisible())await dialog.locator('summary',{hasText:'شرائح المكافأة'}).click();
  await form.locator('[name="enabled"]').setChecked(on);await form.locator('[type="submit"],button').last().click();};
 const plan=await asked('plan',policy(true),[/جميع المناطق/,/الغد/]);
 assert.equal(plan.enabled,true);
 assert.deepEqual(plan.tiers,[{min:40,rate:5},{min:60,rate:10},{min:80,rate:15}]);
});

test('with reduced motion nothing moves',async t=>{
 const page=await open(t,'orders',{size:PHONE,options:{reducedMotion:'reduce'}});
 await live(page).waitFor();
 await page.evaluate(()=>{server.add(161);server.order(160).captain='نور';signal('orders','order',uuid(161));signal('orders','order',uuid(160));});
 await page.getByRole('button',{name:'وصل طلب جديد'}).waitFor();
 assert.deepEqual(await page.evaluate(()=>document.getAnimations().filter(a=>a.playState==='running'&&a.effect.getTiming().duration>1).map(a=>a.animationName||a.transitionProperty)),[]);
 assert.notEqual(await page.locator('#page .live-changed').first().evaluate(x=>getComputedStyle(x).backgroundColor),await page.locator('#page .order-card:not(.live-changed)').first().evaluate(x=>getComputedStyle(x).backgroundColor));
});
});
