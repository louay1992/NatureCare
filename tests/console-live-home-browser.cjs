// Drives the home page while its numbers change by themselves (docs/console-realtime.ar.md), in a real browser against
// the synthetic server of console-live-harness.cjs: node tests/console-live-home-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,live,reads,uuid,DESK,PHONE,weakText}=require('./console-live-harness.cjs');
const quiet=page=>page.waitForFunction(()=>{const n=window.calls.length;if(window.seenCalls!==n){window.seenCalls=n;window.seenAt=performance.now();}return performance.now()-window.seenAt>700;});
// The console home, loaded, with its live line up and the reads of the arrival a minute behind it: each number has its own
// pace between two reads (the longest is a minute), so the next change of each is read at once.
async function home(t,options){
 const page=await open(t,'home',{clock:true,...options});
 await live(page).waitFor();
 await page.locator('[data-attention-list] .attention-row').first().waitFor();
 await page.locator('.today-kpi[data-today="created"] strong[data-count]').waitFor();
 for(let i=0;i<3;i++){await quiet(page);await page.clock.fastForward(61000);}
 await quiet(page);
 await page.evaluate(()=>{document.querySelector('.home-workspace').kept=true;window.calls=[];});
 return page;
}
const row=(page,key)=>page.locator(`[data-attention-key="${key}"]`);
const kept=page=>page.evaluate(()=>document.querySelector('.home-workspace').kept===true);

describe('the live home page of the console',{concurrency:4},()=>{
test('a new order moves the counts at once and waits behind the button of the latest orders',async t=>{
 const page=await home(t);
 const latest=()=>page.locator('[data-home-order]').evaluateAll(rows=>rows.map(r=>r.dataset.homeOrder)),before=await latest();
 assert.equal(before.length,5);
 await page.evaluate(()=>{server.add(161,{status:'new',captain_id:null,captain:null});signal('orders','order',uuid(161));});
 await page.waitForFunction(()=>document.querySelector('.today-kpi[data-today="open"] strong').dataset.count==='61');
 await page.locator('.journey-step[data-value="new"] b',{hasText:/^1$/}).waitFor();
 assert.deepEqual(await latest(),before);
 await page.getByRole('button',{name:'وصل طلب جديد'}).click();
 await page.waitForFunction(id=>document.querySelector('[data-home-order]').dataset.homeOrder===id,uuid(161));
 assert.equal(await kept(page),true,'the page was never drawn again');
});

test('a signal reads only the numbers it feeds',async t=>{
 const page=await home(t),called=()=>page.evaluate(()=>[...new Set(window.calls.map(c=>c[0]))].sort());
 await page.evaluate(()=>signal('home','peer'));
 await page.waitForFunction(()=>window.calls.length);await quiet(page);
 assert.deepEqual(await called(),['peer_transfer_attention']);
 await page.evaluate(()=>{window.calls=[];signal('stock','supply');});
 await page.waitForFunction(()=>window.calls.length);await quiet(page);
 assert.deepEqual(await called(),['admin_stock_attention','admin_wait_supply_drafts']);
});

test('what no longer needs a decision stays in its place and says so; what is new comes last; the count follows',async t=>{
 const page=await home(t),keys=()=>page.locator('[data-attention-key]:visible').evaluateAll(rows=>rows.map(r=>r.dataset.attentionKey));
 const count=()=>page.locator('[data-attention-count]').textContent(),before=await keys(),n=Number((await count()).match(/\d+/)[0]);
 await row(page,'attention-open:withdrawals').getByRole('button').focus();
 await page.evaluate(()=>{server.attention=[server.attention[1],{id:'memberships',tone:'amber',count:1,oldest:'2026-12-20T08:00:00Z',route:'teams'},{id:'captain_due',tone:'red',count:3,amount:5000,route:'finance'}];signal('home','attention');});
 await row(page,'attention-open:captain_due').waitFor();
 assert.deepEqual(await keys(),[...before,'attention-open:captain_due','attention-open:memberships'],'no row moved');
 const left=row(page,'attention-open:withdrawals');
 await left.getByText('لم يعد يحتاج تدخلًا').waitFor();
 assert.equal(await left.getByRole('button').count(),0,'nothing to press on it');
 assert.equal(await page.evaluate(()=>document.activeElement.className),'live-over','the keyboard stands where it was');
 assert.equal(Number((await count()).match(/\d+/)[0]),n+1);
 await page.locator('[data-action="refresh"]').first().click();
 await left.waitFor({state:'detached'});
 await page.waitForFunction(()=>document.querySelector('.attention-group>.attention-row').dataset.attentionKey==='attention-open:captain_due');
});

test('a captain invoice decided elsewhere leaves its button, and the next one takes its place only with a later change',async t=>{
 const page=await home(t),panel=row(page,'pending-invoices'),sub=n=>panel.locator(`[data-sub-row="${uuid(800+n)}"]`);
 const shown=()=>panel.locator('[data-sub-row]').evaluateAll(rows=>rows.map(r=>r.dataset.subRow));
 await sub(3).waitFor();
 await page.evaluate(()=>{server.invoices.find(i=>i.invoice_no===2).status='approved';signal('invoices','invoice',uuid(802));});
 await sub(2).getByText('لم تعد معلّقة').waitFor();
 assert.equal(await sub(2).getByRole('button').count(),0);
 assert.equal(await sub(3).getByRole('button').count(),1);
 assert.deepEqual(await shown(),[801,802,803].map(uuid),'no other invoice under the finger');
 await page.evaluate(()=>{server.add(161);signal('orders','order',uuid(161));});
 await page.getByRole('button',{name:'وصل طلب جديد'}).waitFor();
 assert.deepEqual(await shown(),[801,802,803].map(uuid),'nor with a change of something else right after');
 await quiet(page);await page.clock.fastForward(61000);
 await page.evaluate(()=>signal('invoices','invoice',uuid(802)));
 await sub(4).waitFor();
 assert.deepEqual(await shown(),[801,804,803].map(uuid));
});

test('a list that grows keeps what is being read where it is',async t=>{
 const page=await home(t,{size:PHONE,setup:()=>addEventListener('DOMContentLoaded',()=>{for(const n of [1,2])server.invoices.find(i=>i.invoice_no===n).status='approved';})});
 const under=row(page,'ops-open:decisions:open'),top=()=>under.evaluate(n=>Math.round(n.getBoundingClientRect().top));
 await under.evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));
 const before=await top();
 await page.evaluate(()=>{server.invoices.unshift(server.invoice(5));signal('invoices','invoice',uuid(805));});
 await row(page,'pending-invoices').locator(`[data-sub-row="${uuid(805)}"]`).waitFor();
 assert.equal(await top(),before);
});

test('what is read under the list keeps its place while the list grows above it',async t=>{
 const page=await home(t,{size:PHONE,setup:()=>addEventListener('DOMContentLoaded',()=>{for(const n of [1,2])server.invoices.find(i=>i.invoice_no===n).status='approved';})});
 const chart=page.locator('.nc-home-line'),top=()=>chart.evaluate(n=>Math.round(n.getBoundingClientRect().top));
 // The iPhone does not hold the place by itself, as this browser does.
 await page.evaluate(()=>{document.documentElement.style.overflowAnchor='none';});
 await chart.evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));
 const before=await top();
 await page.evaluate(()=>{server.invoices.unshift(server.invoice(5));signal('invoices','invoice',uuid(805));});
 await row(page,'pending-invoices').locator(`[data-sub-row="${uuid(805)}"]`).waitFor();
 assert.equal(await top(),before);
});

test('a new need and a new order that come together are both read out, one after the other',async t=>{
 const page=await home(t);
 await page.evaluate(()=>{window.heard=[];const said=document.querySelector('.live-said');new MutationObserver(()=>heard.push(said.textContent)).observe(said,{childList:true,characterData:true,subtree:true});
  server.invoices.unshift(server.invoice(5));server.attention.push({id:'campaigns_ending',tone:'blue',count:1,names:'حملة',route:'offers'});server.add(161);
  signal('home','attention');signal('orders','order',uuid(161));});
 await page.getByRole('button',{name:'وصل طلب جديد'}).waitFor();await row(page,'attention-open:campaigns_ending').waitFor();
 for(let i=0;i<4;i++){await page.clock.fastForward(1000);await page.waitForTimeout(60);}
 const heard=await page.evaluate(()=>window.heard);
 assert.ok(heard.some(x=>x.startsWith('بند جديد يحتاج تدخلك: ')),heard.join(' | '));
 assert.ok(heard.includes('وصل طلب جديد'),heard.join(' | '));
});

test('in every style of the console what is lit or dimmed stays readable',async t=>{
 const page=await home(t);
 await page.evaluate(()=>{server.invoices.find(i=>i.invoice_no===2).status='approved';Object.assign(server.attention[1],{count:9});server.attention=[server.attention[1]];server.orders[0].customer_name='اسم جديد';signal('invoices','invoice',uuid(802));signal('home','attention');signal('orders','order',server.orders[0].id);});
 await page.locator('[data-sub-row].live-gone').waitFor();await page.locator('.attention-row.live-changed').waitFor();await page.locator('.attention-row.live-gone').waitFor();
 assert.deepEqual(await weakText(page,'.attention-row:is(.live-changed,.live-gone),[data-sub-row].live-gone,[data-home-order].live-changed'),[]);
});

test('today\'s numbers and the charts move where they stand, with the time they were read',async t=>{
 const page=await home(t),created=page.locator('.today-kpi[data-today="created"]');
 const chart=()=>page.locator('[data-trends-slot] [data-chart-plot]').first().innerHTML(),before=await chart(),line=()=>page.locator('.nc-home-line .nc-trace').first().getAttribute('d'),lineBefore=await line();
 await created.evaluate(b=>{b.kept=true;b.focus();});
 await page.evaluate(()=>{const last=server.trends.series.at(-1);server.trends={...server.trends,totals:{...server.trends.totals,created:server.trends.totals.created+90-last.created},series:[...server.trends.series.slice(0,-1),{...last,created:90,collected:7777777}]};server.add(161);signal('orders','order',uuid(161));});
 await page.waitForFunction(()=>document.querySelector('.today-kpi[data-today="created"] strong').dataset.count==='90');
 assert.equal(await created.evaluate(b=>b.kept&&b===document.activeElement&&b.classList.contains('live-changed')),true);
 assert.ok(await chart()!==before&&await line()!==lineBefore,'the line of the orders and the bars of the cash');
 assert.ok((await chart()).includes('<svg'),'the chart is drawn');
 assert.equal(await kept(page),true);
});

test('without the live line the page says so and reads the light numbers every minute, the heavy ones every five',async t=>{
 const page=await home(t);
 await page.evaluate(()=>dropLive());
 await page.locator('.topbar .live-state[data-state="fallback"]').waitFor();
 const said='الطلبات والمهام كل دقيقة، وأرقام اليوم والتنبيهات كل 5 دقائق';
 assert.ok((await page.locator('.topbar .live-state').getAttribute('title')).includes(said));
 assert.ok((await page.locator('.live-said').textContent()).includes(said));
 assert.match(await page.locator('.topbar .live-state').textContent(),/يُحدَّث كل دقيقة/);
 const n=name=>reads(page,name);
 // A read starts a moment after its minute. A jump of the clock before it has started moves it to the next step, and every
 // later read with it, so each step ends when its reads have come.
 for(let i=0;i<10;i++){await page.clock.fastForward(30000);await quiet(page);}
 const [light,heavy]=[await n('admin_pending_inventory_invoices'),await n('admin_attention')];
 assert.ok(light>=4&&light<=6,'about once a minute, not '+light);
 assert.ok(heavy>=1&&heavy<=2,'about once in five, not '+heavy);
});

test('a page opened again shows what it held and catches up quietly',async t=>{
 const page=await home(t);
 await page.evaluate(()=>{location.hash='#catalogue';});
 await page.locator('#main[data-route="catalogue"]').waitFor();
 await page.waitForFunction(()=>!Object.values(window.rooms).flat().length);
 await page.evaluate(()=>{server.peer.disputed=2;location.hash='#home';});
 await page.locator('[data-peer-alerts-slot] .attention-row').waitFor();
});

for(const width of [320,390,430,1440])test('a row that stops waiting moves nothing and leaves nothing that looks like a button, at '+width+' px',async t=>{
 const page=await home(t,{size:{width,height:700}});
 // Every heading and button of the list, where it stands in it.
 const places=()=>page.evaluate(()=>{const top=document.querySelector('[data-attention-list]').getBoundingClientRect().top;
  return Object.fromEntries([...document.querySelectorAll('[data-attention-key]>.attention-copy>h3,[data-attention-key]>.round-icon,[data-sub-row] h3')].map(n=>[(n.closest('[data-sub-row]')?.dataset.subRow||n.closest('[data-attention-key]').dataset.attentionKey)+' '+n.nodeName,Math.round(n.getBoundingClientRect().top-top)]));}),before=await places();
 await page.evaluate(()=>{server.attention=[server.attention[1]];server.invoices.find(i=>i.invoice_no===3).status='approved';signal('home','attention');signal('invoices','invoice',uuid(803));});
 await row(page,'attention-open:withdrawals').getByText('لم يعد يحتاج تدخلًا').waitFor();
 await page.locator('[data-sub-row].live-gone').waitFor();
 assert.deepEqual(await places(),before);
 assert.deepEqual(await page.locator('[data-sub-row].live-gone .live-over-box').evaluate(n=>{const c=getComputedStyle(n);return [c.backgroundColor,c.borderTopColor,c.boxShadow];}),['rgba(0, 0, 0, 0)','rgba(0, 0, 0, 0)','none']);
});

for(const width of [320,390,768,1440])test('nothing overflows at '+width+' px while an order waits and rows have changed',async t=>{
 const page=await home(t,{size:{width,height:width<760?700:900}});
 await page.evaluate(()=>{server.add(161,{customer_name:'اسم طويل جدًا لزبونة من ريف دمشق لا ينتهي في سطر واحد'});server.attention=[{id:'low_stock',tone:'blue',count:4,names:'اسم منتج طويل جدًا من الكتالوج، واسم آخر طويل مثله',route:'stock'}];
  server.invoices.find(i=>i.invoice_no===3).status='approved';signal('orders','order',uuid(161));signal('home','attention');signal('invoices','invoice',uuid(803));});
 await page.getByRole('button',{name:'وصل طلب جديد'}).waitFor();
 await row(page,'attention-open:withdrawals').getByText('لم يعد يحتاج تدخلًا').waitFor();
 await page.locator('[data-sub-row].live-gone').waitFor();
 const wide=await page.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('.topbar,.topbar .live-slot,.live-strip,.attention-row,.attention-subrows .list-row')].map(x=>x.scrollWidth-x.clientWidth)].filter(x=>x>1));
 assert.deepEqual(wide,[]);
});
});
