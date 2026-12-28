// Drives the real console against a synthetic server: the home page lists what needs action (count or amount, age,
// who acts) and opens exactly those records with the same filter; one search reaches orders, products, people and
// teams on the server; an order shows the trace of every action (statuses, stock moved, shares, collection); the
// audit log is filtered and paged on the server.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];
const answer=data=>Promise.resolve({data,error:null});
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const hours=h=>new Date(Date.now()-h*36e5).toISOString();
const order={id:uuid(500),order_no:9001,status:'delivered',order_source:'marketer_app',customer_name:'زبون قديم',customer_phone:'0933999000',captain_id:uuid(1),captain:'سامي',total:250,items_total:245,delivery_fee:5,
 created_at:hours(80),status_at:hours(70),products:[{name:'ورد',qty:2}],items:[{id:'i',product_id:uuid(10),name:'ورد',qty:2,unit_price:122.5,line_total:245}],
 breakdown:{items_total:245,delivery_fee:5,total:250,product_value:200,cost:80,supervisor:20,marketer:25,manager:4,deputy:0,company_net:116},events:[],price_requests:[],ledger:[],can:{edit:false,cancel:false,reassign:false,change_marketer:false}};
const trace={entries:[{at:hours(80),type:'status',status:'new',note:null,by:null},{at:hours(79),type:'status',status:'in_delivery',note:null,by:'captain@example.test'},
  {at:hours(79),type:'stock',kind:'sale',qty:-2,warehouse:'مستودع المزة',product:'ورد',note:'تحويل الحجز إلى تسليم',by:null},
  {at:hours(70),type:'status',status:'delivered',note:null,by:'captain@example.test'},{at:hours(70),type:'ledger',kind:'order_profit',role:'marketer',amount:25,person:'ميرا',note:'تسليم طلب رقم 9001'}],
 reserved:[],collection:{captain:'سامي',counted:true,owed:245,captain_due:900,last_payment_at:null}};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const q={then:(ok,err)=>Promise.resolve({data:[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 rpc:(name,args)=>{
  window.calls.push([name,args]);
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_attention')return answer({items:[{id:'stale',tone:'red',count:3,oldest:hours(50),route:'orders',filter:{stale:true}},
    {id:'withdrawals',tone:'amber',count:2,amount:30000,oldest:hours(5),route:'rewards'},{id:'not_ready',tone:'amber',count:1,names:'زيت',route:'catalogue',filter:{status:'published_issues'}},
    {id:'captain_due',tone:'blue',count:4,amount:900,route:'finance'}],at:new Date().toISOString()});
  if(name==='admin_home_trends'){const series=Array.from({length:14},(_,i)=>({day:new Date(Date.UTC(2026,10,18+i)).toISOString().slice(0,10),created:i+1,delivered:i,collected:i*1000,payments:i?1:0}));
    return answer({days:14,from:series[0].day,to:series[13].day,currency:'ل.س',series,totals:{created:105,created_delivered:42,delivered:91,collected:91000,payments:13},
     split:{delivered:42,moving:30,postponed:18,ended:15},yesterday:{created:11,delivered:12,collected:9000}});}
  if(name==='admin_order_directory')return answer({total:0,amount:0,offset:0,limit:50,rows:[],facets:{}});
  if(name==='admin_catalogue')return answer({products:[],collections:[],tags:[]});
  if(name==='admin_search')return answer({orders:args.p_query==='9001'?[{id:order.id,order_no:9001,customer:'زبون قديم',phone:'0933999000',status:'delivered',total:250}]:[],products:[],
    people:args.p_query==='رنا'?[{role:'marketer',id:uuid(31),name:'رنا',phone:'0900000202'}]:[],teams:[]});
  if(name==='admin_order_details')return answer(order);
  if(name==='admin_order_trace')return answer(trace);
  if(name==='admin_user_details')return answer({role:'marketer',id:uuid(31),user_id:uuid(32),name:'رنا',phone:'0900000202',status:'approved',team:{name:'فريق الفل',id:uuid(1),code:'A22001'}});
  if(name==='admin_financial_people')return answer({rows:[{person_type:'user',id:uuid(32),name:'رنا',role:'marketer',team:'فريق الفل'}]});
  if(name==='admin_user_directory')return answer({role:args.p_role,total:0,offset:0,limit:50,rows:[],counts:{}});
  if(name==='admin_audit'){const rows=Array.from({length:50},(_,i)=>({id:1000-i-args.p_offset,kind:i%2?'products':'sales_teams',action:'UPDATE',at:hours(i),name:'سجل '+(i+args.p_offset),actor:'admin@example.test',fields:[i%2?'price':'default_margin','name']}));
    return answer({total:120,offset:args.p_offset,limit:50,rows:args.p_filters.kind?rows.filter(r=>r.kind===args.p_filters.kind):rows,kinds:['products','sales_teams']});}
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;
(async()=>{
 const root=path.resolve('dist');
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'/console.html':pathname);
  try{const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.json')?'application/json':'text/html; charset=utf-8');res.end(bytes);}
  catch{res.statusCode=404;res.end('not found');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:900}});
  const errors=[];
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  const sheet=page.locator('#sheet');
  const last=name=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).pop()?.[1],name);

  // 1) Home: each item says what, how many or how much, since when, who acts, and opens those records.
  await page.goto(origin+'/console#home');
  const panel=page.locator('.action-home');
  await panel.getByText('3 طلبات متأخرة').waitFor();
  const text=await panel.textContent();
  for(const t of ['المسؤول: التشغيل','الأقدم منذ يومين','طلبا قبض بانتظار القرار','30,000','منتج منشور واحد مع نواقص','زيت','مستحقة على 4 كباتن','المسؤول: المالية'])assert.ok(text.includes(t),t);
  const rowsShown=await panel.locator('.attention-row').count();
  assert.equal(rowsShown,5,'four from the server plus the delivery-coverage setup the console checks itself');
  assert.equal(await page.locator('.nav-item[href$="#home"] b').textContent(),String(rowsShown),'the menu shows how many items need action');
  // The comparison through yesterday at the same hour is independent of the order-status distribution.
  assert.doesNotMatch(await page.locator('#page').textContent(),/كل شيء يبدأ من هنا/);
  const today=page.locator('.today-panel');
  await today.locator('[data-today="created"] strong').waitFor();
  const kpi=async k=>[(await today.locator(`[data-today="${k}"] strong`).textContent()).trim(),(await today.locator(`[data-today="${k}"] .today-base`).textContent()).replace(/\s+/g,' ').trim()];
  assert.deepEqual(await kpi('created'),['14','أمس 11 \u2066+27%\u2069']);
  assert.deepEqual(await kpi('delivered'),['13','أمس 12 \u2066+8%\u2069']);
  assert.deepEqual(await kpi('collected'),['13,000','أمس 9,000 \u2066+44%\u2069']);
  const [listBox,todayBox]=[await panel.boundingBox(),await today.boundingBox()];
  const split=page.locator('.split-panel'),line=page.locator('.nc-home-line');
  const [lineBox,splitBox]=await Promise.all([line.boundingBox(),split.boundingBox()]);
  // Finding 48: the actions stand beside the chart on the first screen; the distribution comes after both.
  assert.ok(lineBox.x>=listBox.x+listBox.width&&Math.abs(lineBox.y-listBox.y)<4,'the chart and the actions stand side by side');
  assert.ok(lineBox.y>=todayBox.y+todayBox.height-1&&splitBox.y>=Math.max(lineBox.y+lineBox.height,listBox.y+listBox.height)-1,'today, the chart with the actions, then the distribution');
  assert.deepEqual(await split.locator('.split-legend button').evaluateAll(all=>all.map(b=>b.getAttribute('aria-label'))),['مسلَّم 42 40%، من 105، فتح الطلبات','جارية 30 29%، من 105، فتح الطلبات','مؤجل 18 17%، من 105، فتح الطلبات','أُغلق دون تسليم 15 14%، من 105، فتح الطلبات']);
  assert.equal(await split.locator('.nc-order-ring .nc-fraction').count(),4,'all four order states shown');
  assert.equal(await split.locator('.split-total').textContent(),'105');
  assert.equal(await line.locator('[data-overview-days="7"]:visible .nc-line-day').count(),7);
  await line.locator('[data-range-days="14"]').click();
  const slider=line.locator('[data-overview-days="14"] input');
  await slider.focus();
  assert.match(await slider.getAttribute('aria-valuetext'),/أُنشئ 14، سُلّم 13/);
  await page.keyboard.press('ArrowRight');
  assert.match(await slider.getAttribute('aria-valuetext'),/أُنشئ 13، سُلّم 12/);
  await line.locator('[data-range-days="7"]').click();
  await line.locator('.nc-line-table').click();
  await page.locator('.chart-table[open] summary:focus').waitFor();
  // Trends: the captains' cash day by day, readable without hovering. The orders have their own chart, the line (finding 52).
  const trends=page.locator('.trends-panel');
  await trends.locator('.bar-chart').waitFor();
  assert.equal(await trends.locator('[data-chart-plot="cash"] .bar').count(),13,'13 days with cash');
  assert.equal(await trends.locator('.chart-table tbody tr').count(),14);
  await trends.locator('[data-chart-plot="cash"] .bar-chart').focus();
  const tip=trends.locator('[data-chart-plot="cash"] .chart-tip');
  await tip.locator('strong').first().waitFor();
  assert.equal(await tip.locator('strong').first().textContent(),'13,000 ل.س','focus shows the newest day');
  await page.keyboard.press('ArrowRight');
  assert.equal(await tip.locator('strong').first().textContent(),'12,000 ل.س','the right arrow moves to the older day in RTL');
  // Each part of the bar opens the orders list on the same rule and period.
  await split.locator('[data-action="home-split"][data-value="postponed"]').click();
  await page.locator('.nav-item[aria-current="page"][href="/console#orders"]').waitFor();
  await page.waitForFunction(()=>{const f=window.calls.filter(c=>c[0]==='admin_order_directory').pop()?.[1].p_filters;return f&&JSON.stringify(f.statuses)==='["postponed"]'&&f.from==='2026-11-18';});
  await page.goto(origin+'/console#home');await page.locator('.action-home').waitFor();
  // Sidebar rail: folds, explains each icon on hover, is remembered by this browser and expands again.
  await page.getByRole('button',{name:'طي القائمة'}).click();
  await page.waitForFunction(()=>document.querySelector('.sidebar').getBoundingClientRect().width<100);
  assert.equal(await page.evaluate(()=>localStorage.getItem('naturecare-console-sidebar')),'rail');
  await page.locator('.nav-item[href="/console#orders"]').hover();
  await page.locator('.rail-tip.visible',{hasText:'الطلبات'}).waitFor();
  assert.equal(await page.locator('.nav-item[href="/console#orders"]').getAttribute('aria-current'),null);
  assert.ok(await page.getByRole('link',{name:'الطلبات',exact:true}).isVisible(),'the label stays the accessible name');
  await page.reload();await page.locator('.action-home').waitFor();
  const expand=page.getByRole('button',{name:'توسيع القائمة'});
  assert.equal(await expand.getAttribute('aria-expanded'),'false');
  await expand.focus();await page.keyboard.press('Enter');
  await page.waitForFunction(()=>document.querySelector('.sidebar').getBoundingClientRect().width>180);
  assert.equal(await page.getByRole('button',{name:'طي القائمة'}).evaluate(b=>b===document.activeElement),true,'focus stays on the toggle');
  // Sheet scrim at 70%.
  await page.locator('.sidebar [data-action="profile"]').click();
  await sheet.getByRole('heading',{name:'حساب الإدارة'}).waitFor();
  assert.match(await sheet.evaluate(d=>getComputedStyle(d,'::backdrop').backgroundColor),/rgba\(20, 44, 36, 0\.7\)/);
  await page.keyboard.press('Escape');
  await panel.getByRole('button',{name:'عرض الطلبات المتأخرة'}).click();
  await page.locator('.nav-item[aria-current="page"][href="/console#orders"]').waitFor();
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_order_directory').pop()?.[1].p_filters.stale===true);
  await page.locator('.filter-chip',{hasText:'متأخرة'}).waitFor();
  await page.goto(origin+'/console#home');
  await page.locator('.action-home').getByRole('button',{name:'إصلاح المنتجات'}).click();
  await page.locator('.nav-item[aria-current="page"][href="/console#catalogue"]').waitFor();
  assert.ok((await page.locator('[data-popover="cat-status"] > summary').textContent()).includes('منشور مع نواقص'),'the catalogue opens on the same filter');

  // 2) One search on the server: a person opens the users list on her; an order not loaded locally opens with its trace.
  await page.keyboard.press('Control+k').catch(()=>{});
  if(!await page.locator('#global-search').count())await page.locator('[data-action="search"]').click();
  await page.locator('#global-search').fill('رنا');
  await page.locator('.search-result',{hasText:'مسوّقة · 0900000202'}).click();
  await page.locator('.nav-item[aria-current="page"][href="/console#staff"]').waitFor();
  await page.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_user_directory'&&c[1].p_role==='marketer'&&c[1].p_search==='0900000202'));
  await page.locator('#sheet [data-profile-tab="summary"]').waitFor();
  await page.locator('#sheet [data-profile-tab="membership"]').click();
  await page.locator('#sheet [role="tabpanel"]:visible').getByText(/فريق الفل/).first().waitFor();
  await page.locator('#sheet [data-action="close"]').first().click();
  await page.locator('[data-action="search"]').click();
  await page.locator('#global-search').fill('٠٩٠٠٠٠٠٢٠٢');
  await page.locator('.nc-result-group[aria-label="السجلات المالية"]').getByText('رنا').waitFor();
  await page.locator('#global-search').fill('الطلبات المتأخرة');
  await page.locator('.search-result[data-value="filtered-orders:quick"]').click();
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_order_directory').pop()?.[1].p_filters.stale===true);
  await page.locator('.filter-chip',{hasText:'متأخرة'}).waitFor();
  await page.locator('[data-action="search"]').click();
  await page.locator('#global-search').fill('٩٠٠١');
  await page.locator('.search-result',{hasText:'#9001 · زبون قديم'}).click();
  await sheet.locator('.trace-block').waitFor();
  const tr=await sheet.locator('.trace-block').textContent();
  for(const t of ['تتبع الأثر','خروج 2 × ورد من مستودع المزة','ربح ميرا (مسوّقة)','محتسب على الكابتن سامي','captain@example.test','لا مخزون محجوز الآن'])assert.ok(tr.includes(t),t);
  assert.equal(await sheet.locator('.trace-list li').count(),5);
  await sheet.getByRole('button',{name:'إغلاق'}).first().click();

  // 3) The audit log, filtered and paged on the server.
  await page.goto(origin+'/console#activity');
  await page.locator('.audit-table tbody tr').first().waitFor();
  assert.equal(await page.locator('.audit-table tbody tr').count(),50);
  assert.ok((await page.locator('.audit-table tbody tr').first().textContent()).includes('الحقول المتغيرة: اسم الفريق، نسبة المشرفة'));
  await page.locator('[data-audit-filter="kind"]').selectOption('products');
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_audit').pop()[1].p_filters.kind==='products');
  await page.getByRole('button',{name:'التالي'}).click();
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_audit').pop()[1].p_offset===50);
  assert.deepEqual((await last('admin_audit')).p_filters,{kind:'products'});
  assert.equal(errors.length,0,'no page errors: '+errors.join('; '));
  console.log('Console insight passed: action home with deep links, server search, order trace and the audit log.');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
