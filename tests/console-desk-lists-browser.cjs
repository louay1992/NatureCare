// The other lists on a desk: the title carries the section's line and its actions, the first row of the card is the
// list's own tools, and the rows are short. A phone keeps the head of the card. Data here is invented.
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
 incentives:{rpc:'admin_incentive_board',tools:['الإعدادات والتفعيل','تحديث'],data:page([],{counts:{}})},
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
 // «الأعمدة» still opens the columns of the list, and the focus comes back to it.
 let c=await open({viewport:{width:1440,height:900}}),p=c.page;c.mode.answers.stock_transfer_page=LISTS.transfers.data;
 await p.goto(p.url().replace(/#.*/,'#transfers'));await p.locator('#page tbody tr').first().waitFor();await c.settle();
 const columns=p.locator('.page-heading [data-work-columns]');await columns.click();await p.locator('.wt-dialog').waitFor();
 await p.keyboard.press('Escape');await p.locator('.wt-dialog').waitFor({state:'detached'});
 assert.equal(await columns.evaluate(b=>b===document.activeElement),true);await c.context.close();
 // A phone keeps the head of the card, with its action.
 c=await open({viewport:{width:390,height:844}});p=c.page;c.mode.answers.stock_transfer_page=LISTS.transfers.data;
 await p.goto(p.url().replace(/#.*/,'#transfers'));await p.locator('#page tbody tr').first().waitFor();await c.settle();
 assert.ok(await p.locator('.panel-head h2').isVisible());assert.ok(await p.locator('.panel-head').getByRole('button',{name:'مناقلة جديدة'}).isVisible());
 await c.context.close();
}).then(()=>console.log('✓ lists on a desk: the title carries the line and the actions, one row of tools, short rows; a phone keeps the head of the card')).catch(e=>{console.error(e);process.exit(1);});
