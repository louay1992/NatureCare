// Drives the home page while its numbers change by themselves (docs/console-realtime.ar.md), in a real browser against
// the synthetic server of console-live-harness.cjs: node tests/console-live-home-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,live,reads,uuid,DESK,PHONE}=require('./console-live-harness.cjs');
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

test('captain invoices decided elsewhere leave their buttons, and a new one comes under them',async t=>{
 const page=await home(t),panel=row(page,'pending-invoices'),sub=n=>panel.locator(`[data-sub-row="${uuid(800+n)}"]`);
 await sub(4).waitFor();
 await page.evaluate(()=>{server.invoices.find(i=>i.invoice_no===3).status='approved';signal('invoices','invoice',uuid(803));});
 await sub(3).getByText('لم يعد معلّقًا').waitFor();
 assert.equal(await sub(3).getByRole('button').count(),0);
 assert.equal(await sub(4).getByRole('button').count(),1);
 await sub(1).waitFor();
 assert.deepEqual(await panel.locator('[data-sub-row]').evaluateAll(rows=>rows.map(r=>r.dataset.subRow)),[804,803,802,801].map(uuid));
});

test('today\'s numbers and the charts move where they stand, with the time they were read',async t=>{
 const page=await home(t),created=page.locator('.today-kpi[data-today="created"]');
 const chart=()=>page.locator('[data-trends-slot] [data-chart-plot]').first().innerHTML(),before=await chart();
 await created.evaluate(b=>{b.kept=true;b.focus();});
 await page.evaluate(()=>{const last=server.trends.series.at(-1);server.trends={...server.trends,totals:{...server.trends.totals,created:server.trends.totals.created+90-last.created},series:[...server.trends.series.slice(0,-1),{...last,created:90}]};server.add(161);signal('orders','order',uuid(161));});
 await page.waitForFunction(()=>document.querySelector('.today-kpi[data-today="created"] strong').dataset.count==='90');
 assert.equal(await created.evaluate(b=>b.kept&&b===document.activeElement&&b.classList.contains('live-changed')),true);
 assert.notEqual(await chart(),before);
 assert.ok((await chart()).includes('<svg'),'the chart is drawn');
 assert.equal(await kept(page),true);
});

test('without the live line the page says so and reads the light numbers every minute, the heavy ones every five',async t=>{
 const page=await home(t);
 await page.evaluate(()=>dropLive());
 await page.locator('.topbar .live-state[data-state="fallback"]').waitFor();
 assert.match(await page.locator('.topbar .live-state').textContent(),/يُحدَّث كل دقيقة/);
 const n=name=>reads(page,name);
 for(let i=0;i<10;i++){await page.clock.fastForward(30000);await page.waitForTimeout(60);}
 await quiet(page);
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
