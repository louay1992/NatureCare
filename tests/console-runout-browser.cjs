// «ينفد قريبًا» (console-runout.js): the products that run out, across all warehouses, from the number on the home page to the
// transfer, the invoice and the product. Synthetic data; the figures are the server's own (20261231040000_stock_low_rule.sql).
const {test}=require('node:test'),assert=require('node:assert/strict');
const {open,reads,weakText,PHONE,uuid}=require('./console-live-harness.cjs');

const W1=uuid(3),MAIN=uuid(4),W3=uuid(5),P=n=>uuid(700+n);
/** A server with the low-stock rule: six products in three warehouses, and what the lists answer from them. */
function server({main,w1,w3,missing=[],access=null,many=0}={}){
 window.access=access;window.missing=missing;
 const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const at=(id,available,more={})=>({id,available,reserved:0,state:available<1?'out':available<4?'low':'ok',incoming:0,openable:0,sold_28:0,days_left:null,...more});
 const product=(n,name,cells,more)=>({product_id:uuid(700+n),name,code:'SKU'+n,category:'عناية',published:n!==4,reserved:cells.reduce((a,c)=>a+c.reserved,0),available:cells.reduce((a,c)=>a+c.available,0),
  incoming:cells.reduce((a,c)=>a+c.incoming,0),openable:cells.reduce((a,c)=>a+c.openable,0),sold_7:0,sold_28:0,days_left:null,nearest_days:null,days_reason:null,
  short_in:cells.filter(c=>c.available<4).length,out_in:cells.filter(c=>c.available<1).length,warehouses:cells,...more});
 const all=[
  product(1,'زيت الأرغان المغربي للشعر والبشرة والأظافر بتركيبة مركّزة من الدرجة الأولى',[at(main,0),at(w1,0,{reserved:2,incoming:12,sold_28:28,days_left:0}),at(w3,0)],{sold_7:9,sold_28:28,days_left:0,nearest_days:0}),
  product(2,'صابون الغار',[at(main,40,{sold_28:20,days_left:55}),at(w1,2,{sold_28:21,days_left:2}),at(w3,0,{sold_28:4,openable:24})],{sold_7:30,sold_28:45,days_left:26,nearest_days:2}),
  product(3,'كريم الورد',[at(main,60),at(w1,3),at(w3,30)],{sold_7:1,sold_28:2,days_reason:'few_orders'}),
  product(4,'سيروم',[at(main,0),at(w1,2),at(w3,9)],{days_reason:'new'}),
  product(5,'شامبو',[at(main,50),at(w1,20)],{days_reason:'no_sales'}),
  product(6,'لم يصل بعد',[],{days_reason:'no_sales'}),
  ...Array.from({length:many},(_,i)=>product(100+i,'منتج كثير '+i,[at(main,9),at(w1,1)],{days_left:9+i,nearest_days:9+i}))];
 const names={[main]:['المستودع الرئيسي',true],[w1]:['مستودع سامي',false],[w3]:['مستودع نور للتوصيل في ريف دمشق',false]};
 const scope=(p,w)=>{const c=p.warehouses.find(x=>x.id===w);return !w?{...p,state:!p.warehouses.length?'none':p.available<1?'out':p.short_in?'low':'ok'}
  :c?{...p,...c,product_id:p.product_id,state:c.state,sold_7:0,short_in:c.available<4?1:0,out_in:c.available<1?1:0,nearest_days:c.days_left,days_reason:c.days_left==null?'no_sales':null,warehouses:[c]}
  :{...p,available:0,state:'none',warehouses:[],short_in:0,out_in:0,days_left:null,nearest_days:null,days_reason:'no_sales'};};
 const take=(rows,state)=>rows.filter(r=>state==='all'||r.state===state||state==='short'&&['out','low'].includes(r.state));
 const rank={out:0,low:1,ok:2,none:3},soon=r=>Math.min(r.nearest_days??1e9,r.days_left??1e9);
 window.listed=a=>{
  const rows=all.map(p=>scope(p,a.p_warehouse)).filter(r=>(r.name+r.code+r.product_id).includes(a.p_search||'')&&(!a.p_category||r.category==='عناية'&&a.p_category==='c1')),counts={all:rows.length};
  for(const s of ['short','out','low','none','ok'])counts[s]=take(rows,s).length;
  const list=take(rows,a.p_state).sort((x,y)=>a.p_sort==='name'?x.name.localeCompare(y.name,'ar'):a.p_sort==='sold'?y.sold_28-x.sold_28:rank[x.state]-rank[y.state]||soon(x)-soon(y));
  return {today:'2026-12-27',threshold:3,total:list.length,counts,warehouses:Object.entries(names).filter(([id])=>!a.p_warehouse||a.p_warehouse===id).map(([id,[name,main]])=>({id,name,main})),rows:list.slice(a.p_offset,a.p_offset+a.p_limit)};
 };
 const known=!missing.includes('admin_stock_runout'),cells=w=>all.map(p=>scope(p,w));
 window.replies={
  admin_stock_runout:a=>{if(window.runoutFails)throw Error('انقطع الاتصال بالخادم');return window.listed(a);},
  admin_inventory_warehouses:()=>Object.entries(names).map(([id,[name,main]])=>({id,name,main,province:'دمشق',captains:main?'':id===w1?'سامي':'نور',products:cells(id).filter(r=>r.available>0).length,low:take(cells(id),'short').length,
   ...known&&{out:take(cells(id),'out').length,none:take(cells(id),'none').length}})),
  admin_inventory_page:a=>{const rows=take(cells(a.p_warehouse),a.p_state==='available'?'all':a.p_state).filter(r=>a.p_state!=='available'||r.available>0).filter(r=>(r.name+r.code).includes(a.p_search||''))
    .map(r=>({product_id:r.product_id,name:r.name,code:r.code,category:r.category,qty:Math.max(0,r.available),reserved:0,available:r.available,last_movement:null,stock_state:r.available<1?'out':r.available<4?'low':'ok',...known&&{state:r.state}}));
   return {total:rows.length,rows:rows.slice(a.p_offset,a.p_offset+a.p_limit)};},
  commerce_admin_data:()=>({categories:[{id:'c1',name:'عناية'}],provinces:[],areas:[],audit:[],teams:[],memberships:[],settings:{},
   media:[{id:'m1',product_id:uuid(702),kind:'image',role:'card',url:'/console-assets/logo.svg',thumb_url:'/console-assets/logo.svg'}]}),
  console_section_data:()=>({warehouses:Object.entries(names).map(([id,[name,is_main]])=>({id,name,is_main})),captains:[{id:uuid(1),name:'سامي',active:true,warehouse_id:w1}],categories:[{id:'c1',name:'عناية'}]})
 };
 window.tables={warehouses:Object.entries(names).map(([id,[name,is_main]])=>({id,name,is_main})),captains:[{id:uuid(1),name:'سامي',active:true,warehouse_id:w1},{id:uuid(2),name:'نور',active:true,warehouse_id:w3}]};
 const short=window.listed({p_state:'short',p_offset:0,p_limit:50});
 window.lowStock={id:'low_stock',tone:'red',count:short.total,out:short.counts.out,never:short.counts.none,threshold:3,names:short.rows.slice(0,5).map(r=>r.name).join('، '),route:'stock',...known&&{filter:{page:'runout',state:'short'}}};
 // The harness makes its own server object after this script.
 let kept;Object.defineProperty(window,'server',{configurable:true,get:()=>kept,set(v){kept=v;Object.defineProperty(v,'attention',{get:()=>[window.lowStock],set(){}});}});
}
const start=(t,hash,{size,...arg}={})=>open(t,hash,{size,setup:server,arg:{main:MAIN,w1:W1,w3:W3,...arg}});
const rows=page=>page.locator('#page [data-runout-row]');
const last=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).at(-1)?.[1],name);
const view=page=>page.locator('#page [data-action=stock-view][data-value=runout]');
const said=async at=>(await at.innerText()).replace(/\s+/g,' ').trim();
const wide=page=>page.evaluate(()=>{const e=document.scrollingElement;return e.scrollWidth-e.clientWidth;});

test('the number on the home page opens «ينفد قريبًا» with the same number',async t=>{
 const page=await start(t,'home'),row=page.locator('[data-attention-key="attention-open:low_stock"]');
 await row.waitFor();
 const words=await said(row);
 assert.match(words,/^4 منتجات بمخزون منخفض/);assert.doesNotMatch(words,/منشور/);
 assert.match(words,/نفد منتج واحد منها من كل المستودعات/);
 await row.locator('[data-action=attention-open]').click();
 await rows(page).first().waitFor();
 assert.equal(await page.evaluate(()=>location.hash),'#stock');
 assert.equal(await view(page).getAttribute('aria-pressed'),'true');
 assert.equal(await rows(page).count(),4);
 assert.deepEqual(await last(page,'admin_stock_runout'),{p_warehouse:null,p_search:'',p_category:null,p_state:'short',p_sort:'urgent',p_offset:0,p_limit:50});
 assert.match(await said(page.locator('#page [data-action=runout-state][aria-pressed=true]')),/4$/);
});

test('a line says where the product is short, what is on its way, what was sold and how long it lasts',async t=>{
 const page=await start(t,'stock');await view(page).click();await rows(page).first().waitFor();
 const line=async n=>said(page.locator(`#page [data-runout-row="${P(n)}"]`));
 const oil=await line(1),soap=await line(2),cream=await line(3),serum=await line(4);
 assert.match(oil,/نفد من كل المستودعات/);assert.match(oil,/12/);
 assert.match(soap,/ناقص في مستودعين/);assert.match(soap,/نافد في مستودع واحد/);
 assert.match(soap,/مستودع سامي/);assert.match(soap,/مستودع نور للتوصيل/);
 assert.match(soap,/45 منها 30 في 7 أيام/);assert.match(soap,/نحو 26 يومًا/);assert.match(soap,/مستودع سامي بعد يومين/);
 assert.match(cream,/طلبات قليلة لا تكفي للحساب/);assert.match(serum,/منتج جديد، أقل من 14 يومًا/);
 for(const words of [oil,soap,cream,serum])assert.doesNotMatch(words,/∞|(^|\s)0 (يوم|أيام)|لا أيام/);
 assert.equal(await page.locator(`#page [data-runout-row="${P(2)}"] img`).count(),1,'the picture of the product');
 // Its warehouses fold under it, by the keyboard too, and nothing is read for them.
 const before=await reads(page,'admin_stock_runout'),fold=page.locator(`#page [data-action=runout-open][data-value="${P(2)}"]`);
 await fold.focus();await page.keyboard.press('Enter');
 assert.equal(await fold.getAttribute('aria-expanded'),'true');
 assert.equal(await fold.evaluate(e=>e===document.activeElement),true);
 const under=page.locator(`#page [data-runout-under="${P(2)}"]`);
 assert.equal(await under.locator('[data-runout-at]').count(),3);
 assert.match(await said(under.locator(`[data-runout-at="${W3}"]`)),/نافد.*24/);
 await page.keyboard.press('Enter');assert.equal(await under.count(),0);
 assert.equal(await reads(page,'admin_stock_runout'),before);
});

test('the states with their counts, the warehouse, the category, the search and the headings narrow and order it',async t=>{
 const page=await start(t,'stock');await view(page).click();await rows(page).first().waitFor();
 const state=k=>page.locator(`#page [data-action=runout-state][data-value=${k}]`),asked=()=>last(page,'admin_stock_runout'),names=()=>page.locator('#page [data-runout-row]').evaluateAll(l=>l.map(e=>e.dataset.runoutRow));
 assert.deepEqual(await page.locator('#page [data-action=runout-state]').evaluateAll(l=>l.map(e=>e.innerText.replace(/\s+/g,' ').trim())),
  ['منخفض أو نافد 4','نفد من كل المستودعات 1','ناقص في مستودع أو أكثر 3','لم يُخزَّن 1','متوفر 1','الكل 6']);
 await state('none').click();await page.waitForFunction(()=>document.querySelectorAll('#page [data-runout-row]').length===1);
 assert.match(await said(rows(page).first()),/لم يُخزَّن/);
 await state('all').click();await page.waitForFunction(()=>document.querySelectorAll('#page [data-runout-row]').length===6);
 await page.locator('#page [data-sort-by="runout:sold"]').click();await page.waitForFunction(id=>document.querySelector('#page [data-runout-row]')?.dataset.runoutRow===id,P(2));
 assert.equal((await asked()).p_sort,'sold');
 assert.equal(await page.locator('#page th[aria-sort=descending]').count(),1);
 await page.locator('#page [data-sort-by="runout:name"]').click();await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_stock_runout').at(-1)[1].p_sort==='name');
 // One warehouse: its own words, its own counts.
 await page.locator('#page [data-runout-field=warehouse]').selectOption(W1);
 await page.waitForFunction(()=>/^نافد/.test(document.querySelector('#page [data-action=runout-state][data-value=out]')?.innerText.trim()));
 assert.deepEqual([(await asked()).p_warehouse,(await asked()).p_offset],[W1,0]);
 await state('short').click();await page.waitForFunction(()=>document.querySelectorAll('#page [data-runout-row]').length===4);
 assert.match(await said(page.locator(`#page [data-runout-row="${P(2)}"]`)),/منخفض/);
 // The search keeps the caret, and the way out of filters that hide every line is one press.
 const field=page.locator('#page [data-runout-search]');await field.click();await page.keyboard.type('لا شيء بهذا');
 await page.locator('#page [data-action=list-clear][data-value=runout]').waitFor();
 assert.equal(await field.evaluate(e=>e===document.activeElement&&e.value),'لا شيء بهذا');
 await page.locator('#page [data-action=list-clear][data-value=runout]').click();
 await page.waitForFunction(()=>document.querySelectorAll('#page [data-runout-row]').length===4);
 assert.deepEqual([(await asked()).p_warehouse,(await asked()).p_search,(await asked()).p_state],[null,'','short']);
 assert.equal(names.length>=0,true);
});

test('from a line: a transfer from the warehouse that has pieces, an invoice, and the product',async t=>{
 const page=await start(t,'stock');await view(page).click();await rows(page).first().waitFor();
 const row=n=>page.locator(`#page [data-runout-row="${P(n)}"]`);
 // No warehouse has the oil: only a purchase helps. The main warehouse has no serum to send.
 for(const n of [1,4])assert.equal(await row(n).locator('[data-action=runout-transfer]').count(),0);
 // Soap is short in two warehouses: she chooses, and the draft is filled.
 await row(2).locator('[data-action=runout-transfer]').click();
 const shut=async()=>{await sheet.locator('[data-action=close]').first().click();
  // The draft came filled: leaving it is asked about, as for the draft of all the low products.
  const ask=page.locator('#confirm[open] [data-action=confirm-yes]');if(await ask.waitFor({timeout:1500}).then(()=>true,()=>false))await ask.click();
  await page.waitForFunction(()=>!document.querySelector('#sheet').open);};
 const sheet=page.locator('#sheet'),choice=sheet.locator('.low-stock-choice');
 await choice.first().waitFor();assert.equal(await choice.count(),2);
 await choice.filter({hasText:'مستودع نور'}).click();
 const form=sheet.locator('[data-transfer-form]');await form.waitFor();
 assert.equal(await form.locator('[name=source_id]').inputValue(),MAIN);
 assert.equal(await form.locator('[name=captain_id]').inputValue(),uuid(2));
 assert.equal(await form.locator('[data-transfer-line]').count(),1);
 assert.equal(await form.locator('[data-transfer-line] input').inputValue(),'4','up to one above the limit');
 await shut();
 // Cream is short in one: straight to its draft.
 await row(3).locator('[data-action=runout-transfer]').click();await form.waitFor();
 assert.equal(await form.locator('[name=captain_id]').inputValue(),uuid(1));assert.equal(await form.locator('[data-transfer-line] input').inputValue(),'1');
 await shut();
 await row(1).locator('[data-action=runout-invoice]').click();
 const invoice=sheet.locator('#inventory-invoice-form');await invoice.waitFor();
 assert.equal(await invoice.locator('[name=warehouse]').inputValue(),MAIN);
 assert.match(await said(invoice.locator('[data-line]')),/زيت الأرغان/);
 await shut();
 assert.equal(await row(2).locator('[data-action=way]').count(),1,'its name opens the product');
 // The list of one warehouse holds no stock of the main one: it is asked by the product's id, since a name can be shared.
 await page.locator('#page [data-runout-field=warehouse]').selectOption(W1);
 await page.waitForFunction(()=>document.querySelectorAll('#page [data-runout-state],#page .ro-row').length>0&&!document.querySelector('#page .paged[aria-busy]'));
 await row(2).locator('[data-action=runout-transfer]').click();await form.waitFor();
 assert.equal((await last(page,'admin_stock_runout')).p_search,P(2));
 assert.equal(await form.locator('[name=captain_id]').inputValue(),uuid(1));
});

test('a warehouse: its header, its filter and its table agree, and «ينفد قريبًا» is where she returns',async t=>{
 const page=await start(t,'stock');await view(page).click();await rows(page).first().waitFor();
 await page.locator(`#page [data-action=runout-open][data-value="${P(2)}"]`).click();
 await page.locator(`#page [data-runout-at="${W1}"] [data-action=runout-warehouse]`).click();
 await page.locator('#page [data-stock-row]').first().waitFor();
 assert.equal(await page.locator('#page [data-stock-row]').count(),1);
 const head=page.locator('#page .warehouse-counts');
 assert.match(await said(head),/4 مواضع منخفضة أو نافدة/);
 await page.locator('#page [data-action=stock-short]').click();
 await page.waitForFunction(()=>document.querySelectorAll('#page [data-stock-row]').length===4);
 assert.equal((await last(page,'admin_inventory_page')).p_state,'short');
 assert.equal(await page.locator('#page [data-stock-field=availability]').inputValue(),'short');
 for(const words of await page.locator('#page [data-stock-row]').allInnerTexts())assert.match(words,/منخفض|نافد/);
 await page.locator('#page .warehouse-profile [data-action=inventory-warehouse]').click();
 await rows(page).first().waitFor();
});

test('a server before the rule keeps the warehouses, their words and the way from the home page',async t=>{
 const page=await start(t,'home',{missing:['admin_stock_runout']}),row=page.locator('[data-attention-key="attention-open:low_stock"]');
 await row.waitFor();await row.locator('[data-action=attention-open]').click();
 await page.waitForFunction(()=>location.hash==='#catalogue');
 await page.evaluate(()=>{location.hash='#stock';});
 await page.locator('#page [data-warehouse-row]').first().waitFor();
 assert.equal(await view(page).count(),0);assert.equal(await reads(page,'admin_stock_runout'),0);
 await page.locator(`#page [data-action=inventory-warehouse][data-value="${W1}"]`).click();await page.locator('#page [data-stock-row]').first().waitFor();
 assert.deepEqual(await page.locator('#page [data-stock-field=availability] option').allTextContents(),['كل الحالات','متوفر للبيع','منخفض','نافد']);
});

test('a server that names the page and does not have it: the warehouses, without a word of failure',async t=>{
 const page=await start(t,'stock');await view(page).waitFor();
 await page.evaluate(()=>{window.missing=['admin_stock_runout'];});
 await view(page).click();
 await page.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_stock_runout')&&!document.querySelector('#page [data-action=stock-view]'));
 assert.ok(await page.locator('#page [data-warehouse-row]').count());assert.equal(await page.locator('#page [role=alert]').count(),0);
});

test('a failed reading keeps the page and offers it again',async t=>{
 const page=await start(t,'stock',{many:60});await page.evaluate(()=>{window.runoutFails=true;});
 await view(page).click();const again=page.locator('#page [role=alert] [data-action=inventory-retry]');
 await again.waitFor();await page.evaluate(()=>{window.runoutFails=false;});await again.click();
 await rows(page).first().waitFor();assert.equal(await rows(page).count(),50);
 // The next page fails: the lines stay, and the same page is asked for again.
 await page.evaluate(()=>{window.runoutFails=true;});await page.locator('#page [data-action=runout-page][data-value=next]').click();
 const retry=page.locator('#page .pager-error button');await page.waitForFunction(()=>/انقطع|تعذّر/.test(document.querySelector('#page').innerText));
 assert.equal(await rows(page).count(),50);assert.ok(await retry.count());
 await page.evaluate(()=>{window.runoutFails=false;});await retry.click();
 await page.waitForFunction(()=>document.querySelectorAll('#page [data-runout-row]').length===14);
});

// The lines of one question never stand under another: a tab, a search or a filter that could not be read says so in the place of
// the list. A page of the same list that failed, and the list read again after her own action, keep what is there (above).
test('a tab or a search that could not be read shows the error in the place of the list',async t=>{
 for(const size of [undefined,PHONE]){
  const page=await start(t,'stock',{size,many:60});await view(page).click();await rows(page).first().waitFor();
  const alert=page.locator('#page .runout-panel [role=alert]'),tab=value=>page.locator(`#page [data-action=runout-state][data-value=${value}]`);
  const failed=async()=>{await alert.getByText('انقطع الاتصال بالخادم').waitFor();assert.equal(await rows(page).count(),0,'no line of the question before');assert.equal(await page.locator('#page .pager-error').count(),0);};
  await page.evaluate(()=>{window.runoutFails=true;});await tab('out').click();await failed();
  assert.equal(await tab('out').getAttribute('aria-pressed'),'true');assert.equal(await page.evaluate(()=>document.activeElement.dataset.value),'out');
  await page.evaluate(()=>{window.runoutFails=false;});await alert.locator('[data-action=inventory-retry]').click();
  await rows(page).first().waitFor();assert.equal(await rows(page).count(),1);
  await page.evaluate(()=>{window.runoutFails=true;});await page.locator('#page [data-runout-search]').fill('صابون');await failed();
  await page.evaluate(()=>{window.runoutFails=false;});await alert.locator('[data-action=inventory-retry]').click();
  await page.getByText('لا نتائج').first().waitFor();
 }
});

test('the other stock lists do the same: a warehouse, its invoices and its transfers',async t=>{
 const page=await start(t,'stock');
 await page.evaluate(()=>{
  const many=(n,make)=>Array.from({length:n},(_,i)=>make(i)),list=rows=>a=>({total:rows.length,rows:rows.slice(a.p_offset,a.p_offset+50)});
  Object.assign(window.replies,{
   inventory_invoice_page:list(many(60,i=>({id:'i'+i,invoice_no:i+1,reference:'R-'+i,warehouse_name:'مستودع سامي',submitter_name:'الإدارة',submitted_by_admin:true,received_on:'2026-12-20',lines:1,status:'approved'}))),
   stock_transfer_page:list(many(60,i=>({id:'t'+i,transfer_no:i+1,source_name:'المستودع الرئيسي',destination_name:'مستودع سامي',captain_name:'سامي',status:'draft',remaining:1,differences:0})))});
  for(const name of ['admin_inventory_page','inventory_invoice_page','stock_transfer_page']){const answer=window.replies[name];window.replies[name]=a=>{if(window.listFails)throw Error('انقطع الاتصال بالخادم');return answer(a);};}
 });
 await page.locator(`#page [data-action=inventory-warehouse][data-value="${W1}"]`).click();
 const alert=page.locator('#page .inventory-status[role=alert]'),tab=name=>page.locator(`#page [data-action=inventory-tab][data-value=${name}]`);
 for(const [name,row,field,value] of [['inventory','[data-stock-row]','[data-stock-field=availability]','out'],['invoices','[data-invoice-row]','[data-invoice-field=status]','pending'],['transfers','[data-transfer-row]','[data-transfer-field=status]','completed']]){
  if(name!=='inventory')await tab(name).click();
  const lines=page.locator('#page '+row);await lines.first().waitFor();
  if(name!=='inventory'){
   // A page of the same list that failed keeps the lines.
   await page.evaluate(()=>{window.listFails=true;});await page.locator('#page .orders-pager [data-value=next],#page [data-action$="-page"][data-value=next]').first().click();
   await page.locator('#page .pager-error button').waitFor();assert.equal(await lines.count(),50,name);
  }
  await page.evaluate(()=>{window.listFails=true;});await page.locator('#page '+field).selectOption(value);
  await alert.getByText('انقطع الاتصال بالخادم').waitFor();assert.equal(await lines.count(),0,name+': no line of the question before');
  await page.evaluate(()=>{window.listFails=false;});await alert.locator('button').click();await alert.waitFor({state:'detached'});await lines.first().waitFor();
 }
});

test('an account that only reads the warehouses reads the page and is offered nothing it may not do',async t=>{
 const page=await start(t,'stock',{access:{role:'staff',perms:['console:stock:read']}});
 await view(page).click();await rows(page).first().waitFor();
 await page.locator(`#page [data-action=runout-open][data-value="${P(2)}"]`).click();
 assert.equal(await page.locator('#page :is([data-action=runout-transfer],[data-action=runout-invoice]) >> visible=true').count(),0);
 assert.ok(await page.locator('#page [data-action=runout-state] >> visible=true').count()>3);
 assert.ok(await page.locator('#page [data-action=runout-warehouse] >> visible=true').count());
 assert.equal(await page.locator('#page [data-action=way]').count(),0,'the products are not hers to open');
 // The name is still the name of the line, and not a remark.
 assert.deepEqual(await page.locator('#page .ro-name .way-text').first().evaluate(e=>{const c=getComputedStyle(e);return [Number(c.fontWeight)>=600,c.color===getComputedStyle(document.querySelector('#page h2')).color,parseFloat(c.fontSize)>=14];}),[true,true,true]);
});

test('a phone: cards with the same facts and actions, and nothing wider than the screen',async t=>{
 for(const size of [{width:320,height:700},PHONE]){
  const page=await start(t,'stock',{size});await view(page).click();await rows(page).first().waitFor();
  assert.equal(await rows(page).count(),4);assert.equal(await wide(page),0,size.width+': no sideways page');
  const card=page.locator(`#page [data-runout-row="${P(2)}"]`);assert.match(await said(card),/ناقص في مستودعين.*بيع 45 في 28 يومًا.*نحو 26 يومًا/);
  await card.locator('summary').click();
  assert.equal(await card.locator('[data-runout-at]').count(),3);
  assert.ok(await card.locator('[data-runout-at] .badge').evaluateAll(all=>all.every(b=>b.getBoundingClientRect().height<32)),size.width+': the state of a warehouse stands on one line');
  for(const b of await card.locator('button >> visible=true').all()){const box=await b.boundingBox();assert.ok(box.height>=44&&box.x>=0&&box.x+box.width<=size.width,await b.innerText()+' '+JSON.stringify(box));}
  await card.locator('[data-action=runout-transfer]').first().click();await page.locator('#sheet .low-stock-choice').first().waitFor();
  await page.locator('#sheet [data-action=close]').first().click();await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  await page.locator('#page [data-popover=runout-filters]>summary').click();
  await page.locator('#page [data-runout-field=warehouse]').selectOption(W1);
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_stock_runout').at(-1)[1].p_warehouse);
  assert.equal(await wide(page),0);
 }
});

test('the header of a warehouse without a province starts with its captain',async t=>{
 const page=await start(t,'stock');await page.locator('#page [data-warehouse-row]').first().waitFor();
 await page.evaluate(()=>{const all=window.replies.admin_inventory_warehouses;window.replies.admin_inventory_warehouses=()=>all().map(w=>({...w,province:''}));});
 await page.locator('[data-action="refresh"]').first().click();await page.locator(`#page [data-action=inventory-warehouse][data-value="${W1}"]`).click();
 await page.locator('#page [data-stock-row]').first().waitFor();assert.equal(await said(page.locator('#page .warehouse-profile p')),'سامي');
});

test('the quick search opens it, and its words can be read in every style',async t=>{
 const page=await start(t,'home');await page.locator('[data-attention-key]').first().waitFor();
 await page.keyboard.press('Control+k');await page.locator('#command input[type=search]').fill('ينفد');
 await page.locator('#command [data-action=search-result]').filter({hasText:'ينفد قريبًا'}).first().click();
 await rows(page).first().waitFor();assert.equal(await rows(page).count(),4);
 assert.deepEqual(await weakText(page,'#page [data-runout-row]'),[]);
 // The warehouses under a line, their headings with them.
 await page.locator(`#page [data-action=runout-open][data-value="${P(2)}"]`).click();await page.locator('#page [data-runout-under]').waitFor();
 assert.deepEqual(await weakText(page,'#page [data-runout-under]'),[]);
 assert.ok(await page.locator('#page .ro-under th').first().evaluate(e=>parseFloat(getComputedStyle(e).fontSize))>=12);
});
