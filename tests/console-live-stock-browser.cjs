// Drives the captain invoices, the transfers and the stock while they change by themselves (docs/console-realtime.ar.md),
// in a real browser against the synthetic server of console-live-harness.cjs: node tests/console-live-stock-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,live,reads,uuid,DESK,PHONE}=require('./console-live-harness.cjs');
const ids=(page,attr)=>page.locator(`#page [${attr}]:visible`).evaluateAll((rows,a)=>rows.map(r=>r.getAttribute(a)),attr);

describe('the live inventory of the console',{concurrency:4},()=>{
test('a new captain invoice waits behind a button, and the list and its table stay where they are',async t=>{
 const page=await open(t,'invoices');
 await live(page).waitFor();
 await page.locator('[data-invoice-row]').first().waitFor();
 const before=await ids(page,'data-invoice-row');
 await page.evaluate(()=>{document.querySelectorAll('[data-invoice-row]').forEach(r=>{r.kept=true;});server.invoices.unshift(server.invoice(5));signal('invoices','invoice',uuid(805));});
 const button=page.getByRole('button',{name:'وصلت فاتورة جديدة'});
 await button.waitFor();
 assert.deepEqual(await ids(page,'data-invoice-row'),before);
 assert.equal(await page.evaluate(()=>[...document.querySelectorAll('[data-invoice-row]')].every(r=>r.kept)),true);
 await button.click();
 await page.locator(`[data-invoice-row="${uuid(805)}"].live-changed`).waitFor();
 assert.equal((await ids(page,'data-invoice-row'))[0],uuid(805));
});

test('an invoice decided elsewhere changes in its row, and one that left the filter stays, marked',async t=>{
 const page=await open(t,'invoices');
 await live(page).waitFor();
 const row=n=>page.locator(`[data-invoice-row="${uuid(800+n)}"]`);
 await row(3).waitFor();
 await page.evaluate(()=>{server.invoices.find(i=>i.invoice_no===3).status='approved';signal('invoices','invoice',uuid(803));});
 await row(3).getByText('معتمدة').waitFor();
 assert.equal(await page.locator('#page .live-changed').count(),1);
 await page.locator('[data-invoice-field="status"]').selectOption('pending');
 await row(3).waitFor({state:'detached'});
 await page.evaluate(()=>{server.invoices.find(i=>i.invoice_no===2).status='rejected';signal('invoices','invoice',uuid(802));});
 await page.getByRole('button',{name:'فاتورة خرجت من القائمة · تحديث'}).click();
 await row(2).waitFor({state:'detached'});
 assert.equal(await row(4).count(),1);
});

test('an invoice being reviewed never changes under the reader: it says so and offers the last copy',async t=>{
 const page=await open(t,'invoices'),sheet=page.locator('#sheet');
 await live(page).waitFor();
 await page.locator(`[data-invoice-row="${uuid(804)}"]`).getByRole('button',{name:'عرض الفاتورة'}).click();
 await sheet.getByRole('button',{name:'اعتماد المخزون'}).waitFor();
 await page.evaluate(()=>{server.invoices.find(i=>i.invoice_no===4).status='approved';signal('invoices','invoice',uuid(804));});
 const notice=sheet.locator('.live-notice');
 await notice.getByText('تغيّرت هذه الفاتورة').waitFor();
 await notice.getByText('الحالة الآن: معتمدة').waitFor();
 assert.equal(await sheet.getByRole('button',{name:'اعتماد المخزون'}).count(),1,'what is being read stays as it was');
 await notice.getByRole('button',{name:'عرض آخر نسخة'}).click();
 await sheet.getByRole('button',{name:'اعتماد المخزون'}).waitFor({state:'detached'});
 await sheet.getByText('معتمدة').first().waitFor();
 assert.equal(await notice.count(),0);
});

test('the staff member\'s own approval is not announced as someone else\'s',async t=>{
 const page=await open(t,'invoices',{setup:()=>{window.serverDelay=60;}}),sheet=page.locator('#sheet');
 await live(page).waitFor();
 await page.locator(`[data-invoice-row="${uuid(804)}"]`).getByRole('button',{name:'عرض الفاتورة'}).click();
 await page.evaluate(()=>{window.notices=0;new MutationObserver(()=>{if(document.querySelector('.live-notice'))window.notices++;}).observe(document.body,{childList:true,subtree:true});});
 await sheet.getByRole('button',{name:'اعتماد المخزون'}).click();
 await sheet.getByText('معتمدة').first().waitFor();
 await page.waitForTimeout(1200);
 assert.equal(await page.evaluate(()=>window.notices),0);
 await page.locator(`[data-invoice-row="${uuid(804)}"]`).getByText('معتمدة').waitFor({state:'attached'});
});

test('an open transfer changes in place, and its next action is asked of the copy on screen',async t=>{
 const page=await open(t,'transfers'),sheet=page.locator('#sheet');
 await live(page).waitFor();
 await page.locator(`[data-transfer-row="${uuid(853)}"]`).getByRole('button').first().click();
 await sheet.getByRole('button',{name:'تأكيد الشحن'}).waitFor();
 await sheet.evaluate(s=>{s.querySelector('.sheet-body').kept=true;});
 await page.evaluate(()=>{const t=server.transfers.find(x=>x.transfer_no===3);Object.assign(t,{status:'in_transit',revision:3,shipping_reference:'TRK-9'});Object.assign(t.items[0],{shipped:10,remaining:10});signal('transfers','transfer',uuid(853));});
 await sheet.getByRole('button',{name:/استلام/}).waitFor();
 assert.equal(await sheet.evaluate(s=>s.querySelector('.sheet-body').kept),true);
 assert.equal(await sheet.getByRole('button',{name:'تأكيد الشحن'}).count(),0);
 assert.equal(await sheet.locator('.live-notice').count(),0);
 await sheet.getByRole('button',{name:/استلام/}).click();
 await sheet.locator('[name^="received:"]').fill('10');
 await sheet.locator('form [type=submit]').click();
 await page.waitForFunction(()=>window.calls.some(c=>c[0]==='stock_transfer_action'));
 assert.equal(await page.evaluate(()=>window.calls.find(c=>c[0]==='stock_transfer_action')[1].p_revision),3);
});

test('a transfer that changes while its form is open keeps every typed word and says so',async t=>{
 const page=await open(t,'transfers'),sheet=page.locator('#sheet');
 await live(page).waitFor();
 await page.locator(`[data-transfer-row="${uuid(853)}"]`).getByRole('button').first().click();
 await sheet.getByRole('button',{name:'تأكيد الشحن'}).click();
 const reference=sheet.locator('[name=reference]');
 await reference.fill('TRK-100');
 await page.evaluate(()=>{const t=server.transfers.find(x=>x.transfer_no===3);Object.assign(t,{status:'draft',revision:3});signal('transfers','transfer',uuid(853));});
 const notice=sheet.locator('.live-notice');
 await notice.getByText('تغيّرت هذه المناقلة').waitFor();
 assert.equal(await reference.inputValue(),'TRK-100');
 await notice.getByRole('button',{name:'عرض آخر نسخة'}).click();
 await page.locator('#confirm').getByRole('button',{name:'مغادرة'}).click();
 await sheet.getByRole('button',{name:/تعديل/}).waitFor();
 assert.equal(await reference.count(),0);
});

test('a sale changes the product in its row and the warehouse\'s counts; another warehouse\'s reads nothing',async t=>{
 const page=await open(t,'stock');
 await live(page).waitFor();
 await page.locator(`[data-warehouse-row="${uuid(3)}"]`).getByRole('button',{name:'عرض المخزون'}).click();
 const row=page.locator(`[data-stock-row="${uuid(705)}"]`);
 await row.waitFor();await live(page).waitFor();
 const search=page.locator('[data-stock-search]');
 await search.focus();
 await page.waitForTimeout(700);
 const n=await reads(page,'admin_inventory_page');
 await page.evaluate(()=>signal('stock','stock',uuid(4)));
 await page.evaluate(()=>signal('stock','supply'));
 await page.waitForTimeout(900);
 assert.equal(await reads(page,'admin_inventory_page'),n);
 await page.evaluate(()=>{Object.assign(server.stock[4],{qty:1,available:1,reserved:0,stock_state:'low'});server.warehouses[0]={...server.warehouses[0],low:2};signal('stock','stock',uuid(3));});
 await row.getByText('منخفض').waitFor();
 await page.locator('.warehouse-counts').getByText('2',{exact:true}).waitFor();
 assert.equal(await search.evaluate(x=>x===document.activeElement),true);
 assert.equal(await page.locator('.live-new:visible').count(),0);
});

test('a new movement waits behind the button in the warehouse\'s own list',async t=>{
 const page=await open(t,'stock');
 await live(page).waitFor();
 await page.locator(`[data-warehouse-row="${uuid(3)}"]`).getByRole('button',{name:'عرض المخزون'}).click();
 await page.getByRole('button',{name:'الحركات',exact:true}).click();
 await page.locator('[data-movement-row]').first().waitFor();await live(page).waitFor();
 await page.evaluate(()=>{server.movements.unshift({...server.movements[0],id:uuid(990),qty:-3});signal('stock','stock',uuid(3));});
 await page.getByRole('button',{name:'سُجّلت حركة جديدة'}).click();
 await page.locator(`[data-movement-row="${uuid(990)}"].live-changed`).waitFor();
});

test('the directory of warehouses and the supply panel change by themselves',async t=>{
 const page=await open(t,'stock');
 await live(page).waitFor();
 const row=page.locator(`[data-warehouse-row="${uuid(3)}"]`);
 await row.waitFor();
 await page.evaluate(()=>{server.warehouses[0]={...server.warehouses[0],low:7};server.supply.counts.held_orders=3;signal('stock','stock',uuid(3));});
 await row.getByText('7',{exact:true}).waitFor();
 await page.locator('.supply-tabs').getByText('3',{exact:true}).waitFor();
 assert.equal(await page.locator('#page tr.live-changed').count(),1);
});

test('a staff member hears only the inventory lists they may read',async t=>{
 const page=await open(t,'stock',{setup:()=>{window.access={role:'staff',perms:['console:stock:read']};}});
 await live(page).waitFor();
 await page.evaluate(()=>{location.hash='#invoices';});
 await page.waitForTimeout(400);
 assert.deepEqual(await page.evaluate(()=>[...new Set(window.joins)]),['console:stock']);
});

for(const width of [320,390,768,1440])test('nothing overflows at '+width+' px while an invoice waits and another is being reviewed',async t=>{
 const page=await open(t,'invoices',{size:{width,height:width<760?700:900}}),sheet=page.locator('#sheet');
 await live(page).waitFor();
 await page.locator('[data-invoice-row]').first().waitFor();
 await page.evaluate(()=>{server.invoices.unshift(server.invoice(5,{source:'مورد باسم طويل جدًا من ريف دمشق لا ينتهي في سطر واحد'}));signal('invoices','invoice',uuid(805));});
 await page.getByRole('button',{name:'وصلت فاتورة جديدة'}).waitFor();
 const wide=()=>page.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('.topbar,.topbar .live-slot,.live-strip,.live-notice')].map(x=>x.scrollWidth-x.clientWidth)].filter(x=>x>1));
 assert.deepEqual(await wide(),[]);
 await page.locator('[data-invoice-row]').first().getByRole('button',{name:'عرض الفاتورة'}).click();
 await sheet.getByRole('button',{name:'اعتماد المخزون'}).waitFor();
 await page.evaluate(()=>{server.invoices.find(i=>i.invoice_no===4).status='approved';signal('invoices','invoice',uuid(804));});
 await sheet.locator('.live-notice').evaluate(n=>Promise.all(n.getAnimations().map(a=>a.finished)));
 assert.deepEqual(await wide(),[]);
 assert.equal(await sheet.evaluate(s=>{const n=s.querySelector('.live-notice').getBoundingClientRect(),f=[...s.querySelectorAll('.sheet-footer')].pop().getBoundingClientRect();return n.top>=0&&n.bottom<=f.top+1&&f.bottom<=innerHeight+1;}),true);
});
});
