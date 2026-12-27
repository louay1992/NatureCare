// The other lists on a desk: the title carries the section's line and its actions, the first row of the card is the
// list's own tools, and the rows are short. A phone gets its own cards and tools. Data here is invented.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),AT='2026-12-19T08:00:00Z',many=f=>Array.from({length:30},(_,i)=>f(i));
const page=(rows,more={})=>({total:rows.length,offset:0,limit:50,rows,...more});
const captain='مهند العلي';
const LISTS={
 invoices:{rpc:'inventory_invoice_page',tools:['فاتورة جديدة','الأعمدة'],data:page(many(i=>({id:id(i),invoice_no:100+i,reference:'REF-'+i,source:'مصنع الغوطة',warehouse_name:'المستودع الرئيسي',submitter_name:captain,submitter_role:'admin',received_on:'2026-12-01',lines:4,status:['pending','approved','rejected'][i%3]})))},
 transfers:{rpc:'stock_transfer_page',tools:['مناقلة جديدة','الأعمدة'],data:page(many(i=>({id:id(i),transfer_no:40+i,shipping_reference:'SH-'+i,source_name:'المستودع الرئيسي',destination_name:'مستودع حلب',captain_name:captain,status:'draft',remaining:5,differences:0,dispatched_by:'هدى',last_received_by:null})))},
 followups:{rpc:'admin_followups',tools:['تحديث','الأعمدة'],data:page(many(i=>({id:id(i),order_no:1200+i,kind:i%2?'call':'postpone',customer:'أم خالد',captain,province:'دمشق',area:'المزة',reason:'customer_request',deliver_from:'2026-12-20T10:00:00Z',deliver_to:'2026-12-20T14:00:00Z',due_at:AT,postpone_count:2,confirmed:true})),{counts:{postponed:30}})},
 'captain-requests':{rpc:'admin_captain_payment_requests',tools:['تحديث','الأعمدة'],data:page(many(i=>({id:id(i),request_no:70+i,captain,captain_id:id(9),kind:i%2?'expense':'transfer',method:'postal',amount:12500,note:'وصل المكتب',created_at:AT,status:'pending'})),{counts:{pending:30},captains:[]})},
 activity:{rpc:'admin_audit',tools:['حفظ العرض'],data:page(many(()=>({at:AT,action:'UPDATE',kind:'products',name:'زيت الأرغان',actor:'هدى',fields:['price']})))},
 incentives:{rpc:'admin_incentive_board',tools:['تحديث'],data:page([],{counts:{}})},
 staff:{rpc:'admin_user_directory',tools:['حساب جديد','الأعمدة','حفظ العرض'],data:page(many(i=>({id:id(i),name:captain+' '+i,phone:'09440001'+String(10+i),active:true,due:1500,balance:1500,warehouse:'مستودع المزة',areas:['المزة','كفرسوسة']})),{role:'captain',counts:{captain:30}})},
};
// How many lines the tools of a card may take, and how far into it the first row may start. The users have seven roles as
// well as a search and a total, so they get a line more until the screen is wide.
const lines=(name,width)=>name==='staff'?(width>1900?1:width>1400?2:3):width>1400?1:3;
const top=(name,width)=>width<=1400?210:name==='staff'?160:125;
const measure=(p,tools)=>p.evaluate(tools=>{
 const seen=e=>e.getClientRects().length&&e.getBoundingClientRect().height>2,box=e=>e.getBoundingClientRect();
 const panel=[...document.querySelectorAll('#page .panel')].find(x=>x.querySelector('table')||x.querySelector('.empty')),bar=[...panel.querySelectorAll('input[type=search],select,[role=tab]')].filter(e=>seen(e)&&!e.closest('details:not([open])')).map(box);
 const rows=[...panel.querySelectorAll('tbody tr')].map(r=>box(r).height).sort((a,b)=>a-b);
 return {again:[...panel.querySelectorAll('.panel-head h2')].filter(seen).length,
  tools:tools.filter(t=>![...document.querySelectorAll('#page .page-heading button')].some(b=>seen(b)&&b.textContent.trim()===t)),
  start:bar.length?Math.min(...bar.map(b=>b.top))-box(panel).top:null,lines:new Set(bar.map(b=>Math.round((b.top+b.bottom)/2/14))).size,
  first:rows.length?Math.round(box(panel.querySelector('tbody tr')).top-box(panel).top):null,low:rows[0],mid:rows[rows.length>>1],wide:document.documentElement.scrollWidth-innerWidth};
},tools);
withConsole(async open=>{
 const problems=[];
 for(const [width,height] of [[2048,1050],[1440,900],[1024,768]]){
  const c=await open({viewport:{width,height}}),p=c.page;
  c.mode.answers.commerce_admin_data={categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}};
  for(const {rpc,data} of Object.values(LISTS))c.mode.answers[rpc]=data;
  for(const [name,{tools,data}] of Object.entries(LISTS)){
   await p.goto(p.url().replace(/#.*/,'#'+name));await p.locator('#page .panel').first().waitFor();await c.settle();
   if(name==='staff'){await p.locator('[data-action="users-role"][data-value=captain]').click();await c.settle();}
   if(data.rows.length)await p.locator('#page tbody tr').first().waitFor();
   const m=await measure(p,tools),say=t=>problems.push(`${name} ${width}: ${t}`);
   if(m.again)say('the card says the title again');
   if(m.tools.length)say('not beside the title: '+m.tools);
   if(m.start>24)say('the tools start at '+m.start);
   if(m.lines>lines(name,width))say('lines of tools: '+m.lines);
   if(m.first>top(name,width))say('the first row starts '+m.first+' into the card');
   if(m.low<40||m.mid>(width>1400?56:80))say(`rows ${m.low}–${m.mid}`);
   if(m.wide)say('sideways '+m.wide);
  }
  problems.push(...c.faults);await c.context.close();
 }
 assert.deepEqual(problems,[]);
 // A long name or note takes a second line in its own column: it never runs over the column beside it.
 const LONG='مؤسسة نور الهدى عبد الرحمن الخطيب للعناية الطبيعية من ريف دمشق الغربي';
 for(const width of [1920,1440]){
  const c=await open({viewport:{width,height:900}}),p=c.page,rows=LISTS['captain-requests'].data;
  Object.assign(c.mode.answers,{admin_captain_payment_requests:{...rows,rows:rows.rows.map(r=>({...r,note:LONG}))},
   admin_inventory_warehouses:[{id:'w0',name:'المستودع الرئيسي',main:true,province:'دمشق',captains:'',products:21,low:0}],
   admin_inventory_page:page(many(i=>({product_id:'p'+i,name:LONG+' '+i,code:'NC-00'+i,category:'العناية بالبشرة',qty:40,reserved:3,available:37,stock_state:'ok',last_movement:AT})))});
  const over=()=>p.locator('#page tbody').first().evaluate(body=>[...body.querySelectorAll('td')].filter(td=>{const text=document.createRange(),cell=td.getBoundingClientRect();text.selectNodeContents(td);
   return [...text.getClientRects()].some(r=>r.width>1&&(r.left<cell.left-1||r.right>cell.right+1));}).length);
  await p.goto(p.url().replace(/#.*/,'#captain-requests'));await p.locator('#page .creq-note-cell').first().waitFor();await c.settle();
  assert.equal(await over(),0,'a note runs over the next column at '+width);
  assert.ok((await p.locator('#page .creq-note-cell').first().boundingBox()).width>=160,'a note is read in lines, not word by word');
  await p.goto(p.url().replace(/#.*/,'#stock'));await p.locator('[data-action="inventory-warehouse"]').first().click();await p.locator('#page [data-stock-row]').first().waitFor();await c.settle();
  assert.equal(await over(),0,'a product runs over the next column at '+width);
  await c.context.close();
 }
 // What must not be missed is in sight where the table is wider than its card: the alert of a follow-up, the state of an
 // invoice beside its pinned button, the action of a shipping order; and a day with its hour takes one line. The sidebar
 // shows the section that is open, wherever it was opened from.
 const shipment=i=>({id:id(i),order_no:1300+i,created_at:AT,customer_name:'أم خالد',customer_phone:'0944100101',province:'حلب',area:'الشهباء',company_name:'زاجل',waybill_no:'ZJ-100'+i,stage:'in_transit',
  due:{state:'recall',days:9},total:150000,company_amount:150000,collection_fee:3500,cod_state:'not_due',payment_mode:'cod',officer_name:'سامي'});
 for(const [name,width,height,urgent,stamp] of [['followups',1280,800,['مُصعّد للإدارة','تجاوز بداية الفترة']],['invoices',1024,768,['بانتظار الاعتماد']],['shipping',1280,800,['إجراء'],'td:first-child small'],['activity',768,1024,[],'td:first-child small']]){
  const c=await open({viewport:{width,height}}),p=c.page;c.mode.answers.commerce_admin_data={categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}};
  const late=LISTS.followups.data;Object.assign(c.mode.answers,{admin_followups:{...late,rows:late.rows.map(r=>({...r,escalated:true,delivery_due:true}))},inventory_invoice_page:LISTS.invoices.data,admin_audit:LISTS.activity.data,
   admin_shipping_overview:{companies:[],officers:[{captain_id:'c1',name:'سامي',shipping_balance:280000,delivered:2,in_flight:1}],officer_fees:[],reimbursements:[],return_losses:[],stages:{}},admin_shipping_orders:page(many(shipment))});
  await p.goto(p.url().replace(/#.*/,'#'+name));await p.locator('#page tbody tr').first().waitFor();await c.settle();
  const seen=await p.evaluate(([texts,stamp])=>{
   const row=document.querySelector('#page tbody tr'),own=(root,text)=>[...root.querySelectorAll('*')].filter(e=>e.textContent.trim()===text).at(-1);
   const lines=e=>{const r=document.createRange();r.selectNodeContents(e);return new Set([...r.getClientRects()].map(b=>Math.round(b.top))).size;};
   const nav=document.querySelector('.sidebar nav').getBoundingClientRect(),at=document.querySelector('.sidebar .nav-item[aria-current=page]').getBoundingClientRect();
   return {hidden:texts.filter(t=>{const e=own(row,t);if(!e)return true;const b=e.getBoundingClientRect(),y=(b.top+b.bottom)/2;return ![b.left+2,b.right-2].every(x=>{const hit=document.elementFromPoint(x,y);return hit&&(e.contains(hit)||hit.contains(e))&&row.contains(hit);});}),
    broken:stamp?lines(row.querySelector(stamp)):1,entry:at.top>=nav.top-1&&at.bottom<=nav.bottom+1};
  },[urgent,stamp]);
  assert.deepEqual(seen,{hidden:[],broken:1,entry:true},name+' at '+width);
  if(name==='invoices'){assert.ok((await p.locator('#page tbody tr').first().boundingBox()).height<=52,'the number and the reference take two lines at most');assert.ok(await p.getByRole('button',{name:'عرض الفاتورة'}).count(),'the icon keeps its name');}
  if(name==='shipping'){const [a,b]=await p.locator('.summary-card p:last-child>*').evaluateAll(l=>l.slice(0,2).map(e=>{const r=e.getBoundingClientRect();return [r.left,r.right];}));assert.ok(a[0]-b[1]>=4,'the two counts stand apart');}
  await c.context.close();
 }
 // The chosen filter of a row of buttons is seen, not only heard, in the light and the dark look.
 for(const look of ['modern','dark']){
  const c=await open({viewport:{width:1440,height:900}}),p=c.page;Object.assign(c.mode.answers,{admin_captain_payment_requests:LISTS['captain-requests'].data});
  for(const route of ['captain-requests','staff','followups']){
   await p.evaluate(([to,style])=>{document.documentElement.dataset.ncStyle=style;location.hash=to;},[route,look]);await c.settle();
   const row=p.locator('#page .segmented').first();await row.waitFor();
   const [chosen,other]=await row.evaluate(el=>{const paint=e=>{const s=getComputedStyle(e);return s.backgroundColor+' '+s.borderTopColor;};
    return [paint(el.querySelector(':scope>.tab-indicator')||el.querySelector(':scope>.selected')),paint([...el.children].find(b=>b.matches('.button:not(.selected)')))];});
   assert.notEqual(chosen,other,'the chosen filter of '+route+' looks like the others ('+look+')');
  }
  await c.context.close();
 }
 // «الأعمدة» still opens the columns of the list, and the focus comes back to it.
 let c=await open({viewport:{width:1440,height:900}}),p=c.page;c.mode.answers.stock_transfer_page=LISTS.transfers.data;
 await p.goto(p.url().replace(/#.*/,'#transfers'));await p.locator('#page tbody tr').first().waitFor();await c.settle();
 const columns=p.locator('.page-heading [data-work-columns]');await columns.click();await p.locator('.wt-dialog').waitFor();
 await p.keyboard.press('Escape');await p.locator('.wt-dialog').waitFor({state:'detached'});
 assert.equal(await columns.evaluate(b=>b===document.activeElement),true);await c.context.close();
 // A phone names the section in its bar: the head of the card is for a reader, and its action stands beside the filters.
 c=await open({viewport:{width:390,height:844}});p=c.page;c.mode.answers.stock_transfer_page=LISTS.transfers.data;
 await p.goto(p.url().replace(/#.*/,'#transfers'));await p.locator('#page .record-card').first().waitFor();await c.settle();
 assert.ok((await p.locator('#page h2',{hasText:'مناقلات المستودعات'}).boundingBox()).height<=2);assert.ok(await p.locator('.pl-tools').getByRole('button',{name:'مناقلة جديدة'}).isVisible());
 assert.equal(await p.locator('[data-work-columns]:visible').count(),0,'cards have no columns to arrange');
 await c.context.close();
}).then(()=>console.log('✓ lists on a desk: the title carries the line and the actions, one row of tools, short rows; a phone gets cards and the same action')).catch(e=>{console.error(e);process.exit(1);});
