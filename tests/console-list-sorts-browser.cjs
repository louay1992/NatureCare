// Sorting the lists from the headings of their columns: what is asked of the server, what the heading says, and that the list
// stands still under the reader. node tests/console-list-sorts-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,reads,DESK,PHONE,uuid}=require('./console-live-harness.cjs');
const ROWS={orders:'[data-row-order]',teams:'.teams-table tbody tr',staff:'.users-table tbody tr',transfers:'[data-transfer-row]',invoices:'[data-invoice-row]',catalogue:'.catalogue-table tbody tr',finance:'[data-finance-row]'};
/** A section, reached from the home page as a person does, with `change` done to the server before. */
async function section(t,name,{change=()=>{},arg,size=DESK,setup,options}={}){
 const page=await open(t,'home',{size,options,...(setup?{setup}:{})});await page.locator('.nav-item,.tab-item').first().waitFor({state:'attached'});
 await page.evaluate(change,arg);await go(page,name);
 return page;
}
async function go(page,name){
 await page.evaluate(name=>{location.hash=name;},name);
 await page.locator(page.viewportSize().width>760?`#page ${ROWS[name]}`:'#page :is(.order-card,.pl-card,.cat-line)').first().waitFor();
}
const heading=(page,by)=>page.locator(`#page [data-sort-by="${by}"]`),head=(page,by)=>page.locator('#page th',{has:page.locator(`[data-sort-by="${by}"]`)});
const way=(page,by)=>head(page,by).getAttribute('aria-sort');
/** The first records on screen, by what `cell` finds in a row. */
const first=(page,name,cell,n=4)=>page.locator(`#page ${ROWS[name]}`).evaluateAll((rows,[cell,n])=>rows.slice(0,n).map(r=>r.querySelector(cell).textContent.trim()),[cell,n]);
const asked=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).map(c=>c[1]),name);
const last=async(page,name)=>(await asked(page,name)).at(-1);
const settled=page=>page.waitForFunction(()=>!document.querySelector('#page [aria-busy=true],#page .is-loading'));
const at=page=>page.evaluate(()=>document.activeElement.dataset.sortBy||document.activeElement.nodeName);
/** The next answer of a function waits until the returned one is called. */
const hold=async(page,name)=>{await page.evaluate(name=>{window.held={...window.held,[name]:new Promise(go=>{window.letGo=go;})};},name);return ()=>page.evaluate(()=>window.letGo());};

describe('sorting from the headings',{concurrency:2},()=>{
test('the orders: three presses, one value with the menu, and it lasts through a page, a record and another section',async t=>{
 const page=await section(t,'orders',{change:()=>{server.order(150).total=900;server.order(149).total=1;}});
 await heading(page,'orders:customer').waitFor();
 // Newest first is the number from the last one, and its heading says so.
 assert.equal(await way(page,'orders:number'),'descending');assert.equal(await page.locator('#page th[aria-sort]').count(),1);
 const menu=page.locator('[data-order-filter=sort]');
 // The amounts from the highest, then from the lowest, then the list as it was.
 await heading(page,'orders:total').click();await page.waitForFunction(()=>document.querySelector('#page .order-number').textContent==='#150');await settled(page);
 assert.equal((await last(page,'admin_order_directory')).p_filters.sort,'total_desc');assert.equal(await way(page,'orders:total'),'descending');assert.equal(await menu.inputValue(),'total_desc');assert.equal(await at(page),'orders:total');
 await heading(page,'orders:total').click();await page.waitForFunction(()=>document.querySelector('#page .order-number').textContent==='#149');await settled(page);
 assert.equal(await way(page,'orders:total'),'ascending');
 await heading(page,'orders:total').click();await page.waitForFunction(()=>document.querySelector('#page .order-number').textContent==='#160');await settled(page);
 assert.equal((await last(page,'admin_order_directory')).p_filters.sort,undefined);assert.equal(await menu.inputValue(),'newest');assert.equal(await head(page,'orders:total').getAttribute('aria-sort'),null);
 // The keyboard: Enter sorts and stays on the heading, before the answer as after it.
 await heading(page,'orders:customer').focus();
 const answer=await hold(page,'admin_order_directory');await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.querySelector('#page [aria-busy=true]'));assert.equal(await at(page),'orders:customer');assert.equal(await page.locator('#page [data-row-order]').count(),50);
 await answer();await settled(page);assert.equal(await at(page),'orders:customer');assert.equal(await menu.inputValue(),'customer_asc');assert.equal(await way(page,'orders:customer'),'ascending');
 // Another page is another part of the same order; a live change moves no row.
 await page.locator('.pager-step[data-value=next]').click();await settled(page);
 const sent=await last(page,'admin_order_directory');assert.equal(sent.p_offset,50);assert.equal(sent.p_filters.sort,'customer_asc');
 const seen=await first(page,'orders','.order-number',50);
 const read=await reads(page,'admin_order_directory');
 await page.evaluate(n=>{const o=server.order(n);o.customer_name='زبون 999';signal('orders','order',o.id);},Number(seen[4].slice(1)));
 await page.locator('[data-row-order]',{hasText:'زبون 999'}).waitFor();
 assert.ok(await reads(page,'admin_order_directory')>read);assert.equal((await last(page,'admin_order_directory')).p_filters.sort,'customer_asc');
 assert.deepEqual(await first(page,'orders','.order-number',50),seen);
 // A record and back, another section and back: the same order.
 await page.locator('#page .record-link').nth(3).click();await page.locator('#sheet[open]').waitFor();await page.keyboard.press('Escape');await page.locator('#sheet[open]').waitFor({state:'detached'});
 assert.deepEqual(await first(page,'orders','.order-number',50),seen);
 await go(page,'teams');await go(page,'orders');await settled(page);
 assert.equal(await way(page,'orders:customer'),'ascending');assert.equal((await last(page,'admin_order_directory')).p_filters.sort,'customer_asc');
 // The menu and the heading are one choice, and clearing the filters is not another order.
 await menu.selectOption('captain_asc');await settled(page);assert.equal(await way(page,'orders:captain'),'ascending');
 await page.locator('[data-order-filter=search]').fill('زبون 15');await page.locator('[data-action=order-filters-reset]:visible').first().click();await settled(page);
 assert.equal(await way(page,'orders:captain'),'ascending');
});

test('the teams, the people, the transfers and the invoices are sorted by the server, whole and not by the page',async t=>{
 const page=await section(t,'teams',{change:()=>{server.teams.find(t=>t.team_no===57).name='آثار';Object.assign(server.teams.find(t=>t.team_no===58),{supervisor:null});server.people.find(p=>p.name==='زياد 59').due=999999;
  server.transfers.unshift(server.transfer(9,{source_name:'أكرم',status:'draft'}));server.invoices[0].warehouse_name='أكرم';}});
 await heading(page,'teams:name').waitFor();
 // The rows stay on screen, dimmed, until the answer: the first page of the whole list.
 const answer=await hold(page,'admin_team_directory');await heading(page,'teams:name').click();
 await page.locator('#page .paged.is-loading').waitFor();assert.equal(await page.locator('.teams-table tbody tr').count(),50);
 await answer();await settled(page);
 assert.equal((await first(page,'teams','.record-link',1))[0],'آثار');assert.equal((await last(page,'admin_team_directory')).p_filters.sort,'name_asc');assert.equal(await way(page,'teams:name'),'ascending');assert.equal(await at(page),'teams:name');
 await heading(page,'teams:marketers').click();await settled(page);assert.equal((await last(page,'admin_team_directory')).p_filters.sort,'marketers_desc');
 // It is no filter: nothing to clear, and clearing the filters keeps it.
 assert.equal(await page.locator('#page .filter-chips').count(),0);
 await page.locator('[data-teams-search]').fill('الورد');await page.locator('#page .filter-chips').getByRole('button',{name:'مسح الفلاتر'}).click();await settled(page);
 assert.equal((await last(page,'admin_team_directory')).p_filters.sort,'marketers_desc');
 await page.locator('[data-action=teams-page][data-value=next]').click();await settled(page);
 const team=await last(page,'admin_team_directory');assert.deepEqual([team.p_offset,team.p_filters.sort],[50,'marketers_desc']);

 await go(page,'staff');await page.locator('[data-action=users-role][data-value=captain]').click();await heading(page,'users:captain:due').waitFor();
 // They come by name already: that heading says it.
 assert.equal(await way(page,'users:captain:name'),'ascending');
 await heading(page,'users:captain:due').click();await page.waitForFunction(()=>document.querySelector('.users-table tbody tr').textContent.includes('زياد 59'));
 assert.deepEqual(await last(page,'admin_user_directory'),{p_role:'captain',p_search:null,p_limit:50,p_offset:0,p_sort:'due_desc'});
 // Each kind of people has its own columns and its own choice.
 await page.locator('[data-action=users-role][data-value=marketer]').click();await heading(page,'users:marketer:balance').waitFor();
 assert.equal('p_sort' in await last(page,'admin_user_directory'),false);assert.equal(await way(page,'users:marketer:name'),'ascending');
 await page.locator('[data-action=users-role][data-value=captain]').click();await heading(page,'users:captain:due').waitFor();await settled(page);assert.equal(await way(page,'users:captain:due'),'descending');

 await go(page,'transfers');await heading(page,'transfers:source').click();await settled(page);
 assert.deepEqual(await last(page,'stock_transfer_page'),{p_warehouse:null,p_status:'all',p_offset:0,p_sort:'source_asc'});
 assert.equal((await first(page,'transfers','td',1))[0],'مناقلة 9');
 await go(page,'invoices');await heading(page,'invoices:warehouse').click();await settled(page);
 assert.deepEqual(await last(page,'inventory_invoice_page'),{p_warehouse:null,p_search:'',p_status:'all',p_offset:0,p_sort:'warehouse_asc'});
 assert.equal((await first(page,'invoices','strong',1))[0],'#4');
 // One question about the sorts in the whole session.
 assert.equal((await asked(page,'admin_user_directory')).filter(a=>a.p_limit===1).length,1);
});

test('a live change of a sorted list is read in the same order, and moves nothing',async t=>{
 const page=await section(t,'invoices');
 await heading(page,'invoices:number').click();await heading(page,'invoices:number').click();await settled(page);
 const seen=await first(page,'invoices','strong');assert.deepEqual(seen,['#1','#2','#3','#4']);
 const read=await reads(page,'inventory_invoice_page');
 await page.evaluate(()=>{const i=server.invoices.find(x=>x.invoice_no===3);i.status='approved';i.lines=9;signal('invoices','invoice',i.id);});
 await page.locator('[data-invoice-row]',{hasText:'معتمدة'}).waitFor();
 assert.ok(await reads(page,'inventory_invoice_page')>read);assert.equal((await last(page,'inventory_invoice_page')).p_sort,'number_asc');assert.deepEqual(await first(page,'invoices','strong'),seen);
});

test('a server without the sorts: the headings of before, the orders keep the ones they had, and nothing fails',async t=>{
 const page=await section(t,'orders',{setup:()=>{window.missing=['sorts'];}});
 await heading(page,'orders:total').waitFor();
 await page.waitForFunction(()=>!document.querySelector('.nc-sort-wait'));
 assert.deepEqual(await page.locator('#page [data-sort-by]').evaluateAll(all=>all.map(b=>b.dataset.sortBy)),['orders:number','orders:total']);
 assert.equal(await page.locator('[data-order-filter=sort] option').count(),5);
 await heading(page,'orders:total').click();await settled(page);assert.equal((await last(page,'admin_order_directory')).p_filters.sort,'total_desc');
 for(const name of ['teams','staff','transfers','invoices']){
  await go(page,name);await settled(page);
  assert.equal(await page.locator('#page [data-sort-by]').count(),0,name);assert.equal(await page.locator('#page .nc-sort-wait').count(),0,name);
 }
 assert.equal(await page.locator('.nc-message').count(),0);
 // A choice kept from a newer server is dropped, without a word.
 await page.evaluate(()=>{for(const key of Object.keys(localStorage).filter(k=>k.includes('orders-filters')))localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)),sort:'customer_asc'}));});
 await page.reload();await go(page,'orders');await settled(page);
 assert.equal(await page.locator('#page [data-row-order]').count(),50);assert.equal(await way(page,'orders:number'),'descending');assert.equal(await page.locator('.nc-message,#page .form-error').count(),0);
});

test('the connection fails: the rows stay with the order that was, a retry goes on, and the question is asked again',async t=>{
 const page=await section(t,'orders',{setup:()=>{let n=0;window.replies={admin_user_directory:()=>{if(!n++)throw Error('Failed to fetch');window.replies.admin_user_directory=null;return {rows:[]};}};}});
 // Not known yet: the first names are there, and the room of the others is kept.
 await page.locator('#page .nc-sort-wait').first().waitFor();
 await heading(page,'orders:total').click();await heading(page,'orders:customer').waitFor();await settled(page);
 await page.evaluate(()=>{window.replies={admin_order_directory(){window.replies={};throw Error('Failed to fetch');}};});
 const seen=await first(page,'orders','.order-number',50);
 await heading(page,'orders:customer').click();const retry=page.locator('#page .orders-panel').getByRole('button',{name:'إعادة المحاولة'});await retry.waitFor();
 assert.deepEqual(await first(page,'orders','.order-number',50),seen);
 await retry.click();await settled(page);assert.equal((await last(page,'admin_order_directory')).p_filters.sort,'customer_asc');
});

test('the lists that are whole in the browser: Arabic letters, numbers as numbers, and not one question to the server',async t=>{
 const page=await section(t,'catalogue',{setup:()=>{
  window.balances=[['1','سامي',500,9000],['2','نور',12000,100],['3','آدم',-3,2000]].map(([n,name,balance,paid])=>({captain_id:'00000000-0000-4000-8000-00000000000'+n,name,balance,paid_total:paid,delivered_total:balance+paid}));
  const product=(n,more)=>({id:'00000000-0000-4000-8000-'+String(3000+n).padStart(12,'0'),name:'صابون '+n,category_id:'c1',category:'العناية',price:1000+n,price_usd:null,cost:400,cost_usd:null,manual_prices:true,max_order_qty:null,marketer_profit_cap:20,
   marketer_points:0,supervisor_points:0,sales_unit:'قطعة',active:true,app_published:true,archived_at:null,summary:'',description:'',usage:'',ingredients:'',warnings:'',tags:[],updated_at:'2026-12-01T08:00:00Z',created_at:'2026-11-01T08:00:00Z',
   media:[],collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:50+n,reserved:0},sold_30d:n,published_at:'2026-11-01T08:00:00Z',fresh:false,popular_rank:null,...more});
  const family=(n,option,more)=>({option_name:'الحجم',option_value:option,family_id:'00000000-0000-4000-8000-000000003070',family_name:'إكليل الجبل',...more});
  const products=[...Array.from({length:58},(_,i)=>product(i+1)),product(70,family(70,'كبير',{price:700,stock:{on_hand:1,reserved:0}})),product(60,{name:'بخور',price:950,stock:{on_hand:900,reserved:0}}),product(71,family(71,'صغير',{stock:{on_hand:2,reserved:0}})),
   product(61,{name:'أرغان',price:12000,stock:{on_hand:9,reserved:4}})];
  window.replies={admin_catalogue:()=>({rankings:{new_count:20,new_days:30,popular_days:30,popular_count:12},products,collections:[],tags:[],price_guidance:{},marketer_tiers:{enabled:false,product_ids:[]}}),admin_availability_overview:()=>({})};
 }});
 const names=(n=4)=>first(page,'catalogue','.record-link b',n);
 await page.locator('.catalogue-page [data-value=next],.pager-step[data-value=next]').first().click();
 await page.waitForFunction(()=>document.querySelectorAll('.catalogue-table tbody tr').length<20);
 const read=(await page.evaluate(()=>window.calls.length));
 // The whole list, from its first page; a family stands at the place of its own name with its options under it.
 await heading(page,'products:name').click();
 assert.deepEqual(await names(6),['أرغان','إكليل الجبل','صغير','كبير','بخور','صابون 1']);assert.equal(await way(page,'products:name'),'ascending');assert.equal(await at(page),'products:name');
 await heading(page,'products:price').click();assert.deepEqual(await names(2),['أرغان','صابون 58']);
 await heading(page,'products:price').click();assert.deepEqual((await names(5)),['إكليل الجبل','صغير','كبير','بخور','صابون 1']);
 // What is running out comes first; an available piece is one that no order holds.
 await heading(page,'products:stock').click();assert.deepEqual(await names(4),['إكليل الجبل','صغير','كبير','أرغان']);assert.equal(await way(page,'products:stock'),'ascending');
 // A filter keeps the order, and the third press is the list as it was.
 await page.locator('#page [data-cat-filter=search]').fill('صابون 2');await page.waitForFunction(()=>document.querySelectorAll('.catalogue-table tbody tr').length<20);
 assert.deepEqual(await names(3),['صابون 2','صابون 20','صابون 21']);
 await heading(page,'products:stock').click();assert.deepEqual(await names(2),['صابون 29','صابون 28']);
 await heading(page,'products:stock').click();assert.equal(await page.locator('#page th[aria-sort]').count(),0);
 assert.deepEqual(await page.evaluate(n=>window.calls.slice(n).map(c=>c[0]),read),[]);
 // Pictures, boxes and buttons are no columns to sort by.
 assert.equal(await page.locator('#page th').count()-await page.locator('#page [data-sort-by]').count(),3);

 await go(page,'finance');const people=()=>first(page,'finance','td',3);
 assert.equal(await way(page,'finance:due'),'descending');
 const before=await page.evaluate(()=>window.calls.length);
 await heading(page,'finance:name').click();assert.deepEqual((await people()).map(x=>x.split(/\s/)[0]),['آدم','سامي','نور']);
 await heading(page,'finance:paid').click();assert.deepEqual((await people()).map(x=>x.split(/\s/)[0]),['سامي','آدم','نور']);assert.equal(await at(page),'finance:paid');
 await heading(page,'finance:due').click();assert.deepEqual((await people()).map(x=>x.split(/\s/)[0]),['نور','سامي','آدم']);
 assert.equal(await page.evaluate(()=>window.calls.length),before);
});

test('a phone: the order is chosen among the filters, and the cards follow it',async t=>{
 const page=await section(t,'teams',{size:PHONE,change:()=>{server.teams.find(t=>t.team_no===57).name='آثار';}});
 assert.equal(await page.locator('#page [data-sort-by]').count(),0);
 await page.locator('#page [data-popover=team-filters]>summary').click();
 const order=page.locator('#page select[data-sort-list=teams]');await order.waitFor();
 assert.ok((await order.boundingBox()).height>=44);
 await order.selectOption('name_asc');await page.waitForFunction(()=>document.querySelector('#page .pl-card .record-card-title').textContent==='آثار');
 assert.equal(await page.locator('#page details.pl-sheet[open]').count(),1);assert.equal(await order.inputValue(),'name_asc');
 // It is no filter of the button.
 assert.equal((await page.locator('#page [data-popover=team-filters]>summary').innerText()).trim(),'فلاتر');
 await page.locator('#page .popover-done').click();
 for(const [name,list] of [['transfers','transfers'],['invoices','invoices']]){
  await go(page,name);await page.locator('#page .pl-sheet>summary').first().click();
  await page.locator(`#page select[data-sort-list=${list}]`).selectOption('number_asc');await settled(page);
  assert.equal((await last(page,name==='transfers'?'stock_transfer_page':'inventory_invoice_page')).p_sort,'number_asc');
  await page.locator('#page .popover-done').click();
 }
 await go(page,'staff');await page.locator('[data-action=users-role][data-value=captain]').click();await page.locator('#page [data-popover=users-sort]>summary').click();
 await page.locator('#page select[data-sort-list="users:captain"]').selectOption('due_desc');await page.waitForFunction(()=>document.querySelector('#page .pl-card .record-card-title').textContent==='أحمد 60'||document.querySelector('#page .pl-card').textContent.includes('60,000'));
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
});
});
