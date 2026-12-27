// Drives the real console UI against synthetic server responses: order status, delivery, cancel and error handling.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
const base={customer_phone:'0911111111',customer_address:'عنوان',captain_id:'e0000000-0000-4000-8000-123456789012',area_id:null,total:55,delivery_fee:5,created_at:'2026-11-28T10:00:00Z'};
const orders=[
 {...base,id:'o1',order_no:41,status:'assigned',order_source:'marketer_app',customer_name:'<i>زبون</i>'},
 {...base,id:'o2',order_no:42,status:'assigned',order_source:'marketer_app',customer_name:'زبون ثان'},
 {...base,id:'o3',order_no:43,status:'delivered',order_source:'marketer_app',customer_name:'زبون مسلّم'}
];
window.calls=[];
const answer=data=>Promise.resolve({data,error:null}),failure=message=>Promise.resolve({data:null,error:{message}});
const rows={captains:[{id:base.captain_id,name:'كابتن',active:true}]};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const q={then:(ok,err)=>Promise.resolve({data:rows[table]||[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 rpc:(name,args)=>{
  window.calls.push([name,args]);
  const find=id=>orders.find(o=>o.id===args.p_order);
  if(name==='working_orders')return answer(orders);
  if(name==='admin_order_directory')return answer({total:orders.length,amount:0,offset:0,limit:50,rows:orders,facets:{all:orders.length}});
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[]});
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='set_order_status'){
   if(args.p_status==='other'&&!args.p_note)return failure('اكتب الملاحظة');
   find().status=args.p_status;return answer(null);
  }
  if(name==='cancel_order'){
   if(args.p_order==='o2')return failure('لا يمكن إلغاء هذا الطلب');
   find().status='cancelled';return answer(null);
  }
  if(name==='deliver_order'){find().status='delivered';return answer(null);}
  if(name==='return_order'){find().status='returned';return answer(null);}
  if(name==='order_return_context')return answer({order_id:args.p_order,order_no:find().order_no,kind:'delivery',eligible:find().status==='delivered',reason:null,revision:'r1',
   items:[{item_id:'i1',name:'Rose',qty:2,returned_qty:0,remaining_qty:2,unit_price:25}],summary:{},history:[]});
  if(name==='order_return_preview')return answer({items:[{item_id:'i1',name:'Rose',qty:args.p_items[0].qty,unit_price:25}],refund:25*args.p_items[0].qty,owed_reduction:25*args.p_items[0].qty,cod_reduction:0,
   customer_refund_by:'captain',shares:[{user_id:'u1',role:'marketer',name:'ميرا',amount:2*args.p_items[0].qty}],shares_posted:true,points:5,warehouse_id:'w1',warehouse:'المستودع الرئيسي',all_returned:args.p_items[0].qty===2,delivery_fee_kept:5});
  if(name==='order_return_submit'){if(args.p_items[0].qty===2)find().status='returned';return answer({id:'rcpt-1',order_id:args.p_order,refund:25*args.p_items[0].qty,owed_reduction:25*args.p_items[0].qty,cod_reduction:0,all_returned:args.p_items[0].qty===2,replayed:false});}
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};
// window.hold='name' keeps the next call of that function waiting until window.release().
const make=window.supabase.createClient;
window.supabase.createClient=()=>{const c=make(),rpc=c.rpc;c.rpc=(name,args)=>{if(window.hold!==name)return rpc(name,args);window.hold='';window.held=name;return new Promise(go=>{window.release=()=>{window.held='';go();};}).then(()=>rpc(name,args));};return c;};`;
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
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:900}});
  const errors=[];
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/console#orders');
  const sheet=page.locator('#sheet'),confirm=page.locator('#confirm');
  const open=async id=>{await page.locator('[data-action="order"][data-value="'+id+'"]').first().click();await sheet.locator('.order-manage').waitFor();};
  // On a phone the other actions of the order stand behind one button.
  const more=async name=>{await sheet.getByRole('button',{name:'إجراءات أخرى'}).click();await page.locator('#order-more').getByRole('button',{name}).click();};
  const calls=()=>page.evaluate(()=>window.calls.filter(c=>/order/.test(c[0])&&!/^(working_orders|admin_order_directory|admin_order_details|admin_order_trace|admin_order_revisions)$/.test(c[0])).map(c=>[c[0],c[1]]));

  // 1) Status change records the chosen status and refreshes the visible state.
  await open('o1');
  assert.ok(await sheet.getByRole('button',{name:'قيد التوصيل'}).count(),'status button is offered');
  await sheet.getByRole('button',{name:'قيد التوصيل'}).click();
  await confirm.locator('[data-action="confirm-yes"]').click();
  await sheet.locator('.detail-status').getByText('قيد التوصيل').waitFor();
  assert.deepEqual((await calls()).pop(),['set_order_status',{p_order:'o1',p_status:'in_delivery',p_note:null}]);
  assert.equal(await sheet.getByRole('button',{name:'قيد التوصيل'}).count(),0,'the current status is no longer offered');

  // 2) The "other" status needs a note: the dialog blocks an empty submit and never calls the server.
  const before=(await calls()).length;
  await sheet.getByRole('button',{name:'سجّل: ملاحظة أخرى'}).click();
  await confirm.locator('[data-action="confirm-yes"]').click();
  assert.match(await confirm.locator('#prompt-error').textContent(),/يلزم كتابة الملاحظة/);
  assert.equal((await calls()).length,before);
  await confirm.locator('#prompt-note').fill('الزبون طلب الاتصال لاحقاً');
  await confirm.locator('[data-action="confirm-yes"]').click();
  await sheet.locator('.detail-status').getByText('ملاحظة أخرى').waitFor();
  assert.deepEqual((await calls()).pop(),['set_order_status',{p_order:'o1',p_status:'other',p_note:'الزبون طلب الاتصال لاحقاً'}]);

  // 3) Delivery and cancellation, with the dialog text escaped as plain text.
  // Cancelling cannot be undone: its button is red, and the way out beside it never says «إلغاء» too.
  const untouched=(await calls()).length;
  await sheet.getByRole('button',{name:'إلغاء الطلب'}).click();
  assert.deepEqual(await confirm.locator('.button-row .button').allInnerTexts(),['رجوع','إلغاء الطلب']);
  assert.match(await confirm.locator('[data-action="confirm-yes"]').getAttribute('class'),/\bdanger\b/);
  await confirm.getByRole('button',{name:'رجوع',exact:true}).click();
  assert.equal((await calls()).length,untouched,'going back sends nothing');
  await sheet.getByRole('button',{name:'تأكيد التسليم'}).click();
  await confirm.locator('[data-action="confirm-yes"]').click();
  await sheet.locator('.detail-status').getByText('تم التسليم').waitFor();
  assert.deepEqual((await calls()).pop(),['deliver_order',{p_order:'o1',p_note:null}]);
  assert.equal(await sheet.getByRole('button',{name:'إلغاء الطلب'}).count(),0,'a delivered order cannot be cancelled');
  // A delivered order takes a partial or full return: choose the pieces, a reason is required, the server's exact
  // effect (refund, captain due, reversed shares) is reviewed before the receipt.
  await sheet.getByRole('button',{name:'تسجيل مرتجع (جزئي أو كامل)'}).click();
  await confirm.getByLabel('كمية إرجاع Rose',{exact:true}).first().waitFor();
  assert.ok(await confirm.locator('[data-action="or-review"]').isDisabled(),'nothing to review before a piece is chosen');
  await confirm.locator('[data-action="or-all"]').click();
  await confirm.locator('[data-action="or-review"]').click();
  await confirm.locator('#or-error').getByText('يلزم كتابة سبب المرتجع من 3 أحرف على الأقل.').waitFor();
  await confirm.locator('#or-reason').fill('الزبون رفض المنتج');
  // Closing the window keeps what was chosen and typed for this order until it is sent.
  await page.keyboard.press('Escape');await confirm.waitFor({state:'hidden'});
  await sheet.getByRole('button',{name:'تسجيل مرتجع (جزئي أو كامل)'}).click();await confirm.locator('#or-reason').waitFor();
  assert.deepEqual([await confirm.locator('#or-reason').inputValue(),await confirm.locator('[data-or-item]').first().inputValue()],['الزبون رفض المنتج','2']);
  await confirm.locator('[data-action="or-review"]').click();
  await confirm.getByText('هذه آخر قطع الطلب').waitFor();
  assert.match(await confirm.textContent(),/ميرا/);
  await confirm.locator('[data-action="or-send"]').click();
  await confirm.getByText('أُغلق الطلب مرتجعًا كاملًا.').waitFor();
  assert.deepEqual((await calls()).filter(c=>c[0]==='order_return_submit').map(c=>({...c[1],p_request:typeof c[1].p_request})),
   [{p_request:'string',p_order:'o1',p_revision:'r1',p_items:[{item_id:'i1',qty:2}],p_note:'الزبون رفض المنتج',p_restock:true}]);
  await confirm.locator('[data-action="or-done"]').click();
  assert.deepEqual(await page.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('naturecare-order-return'))),[],'nothing of a sent receipt stays behind');
  await sheet.locator('.detail-status').getByText('مرتجع').waitFor();
  assert.equal(await sheet.locator('.order-actions i').count(),0,'customer text is never markup');

  // 4) A server refusal is written in the window that asked, with the reason still in its field, and leaves the order
  // unchanged behind it.
  await sheet.getByRole('button',{name:'إغلاق'}).click();
  await open('o2');
  await sheet.getByRole('button',{name:'إلغاء الطلب'}).click();
  await confirm.locator('#prompt-note').fill('الزبون ألغى');
  await confirm.locator('[data-action="confirm-yes"]').click();
  await confirm.locator('#confirm-problem').getByText('لا يمكن إلغاء هذا الطلب').waitFor();
  assert.equal(await confirm.locator('#prompt-note').inputValue(),'الزبون ألغى','the reason is still there');
  await confirm.locator('[data-action="confirm-no"]').click();
  assert.ok(await sheet.getByRole('button',{name:'تأكيد التسليم'}).count(),'order o2 is still assigned');

  // 5) Cancelling the dialog never reaches the server.
  const beforeCancel=(await calls()).length;
  await sheet.getByRole('button',{name:'تأكيد التسليم'}).click();
  await confirm.locator('[data-action="confirm-no"]').click();
  assert.equal((await calls()).length,beforeCancel);

  // 6) A delivered order from the marketer app now offers the return (approved settlement path).
  await sheet.getByRole('button',{name:'إغلاق'}).click();
  await open('o3');
  assert.equal(await sheet.getByRole('button',{name:'تسجيل مرتجع (جزئي أو كامل)'}).count(),1);

  // 7) On a phone, on a slow line: the pressed button says that it works, a second press and the way out do nothing until
  // the server answers, and the message then lies over the order, not behind it.
  await page.setViewportSize({width:390,height:844});await page.goto(origin+'/console#orders');await page.reload();
  await open('o2');
  await more('كتابة ملاحظة');
  await confirm.locator('#prompt-note').fill('يتصل قبل الوصول');
  await page.evaluate(()=>{window.hold='set_order_note';});
  const yes=confirm.locator('[data-action="confirm-yes"]');
  await yes.click();await page.waitForFunction(()=>window.held==='set_order_note');
  assert.equal((await yes.innerText()).trim(),'جارٍ الحفظ…');
  assert.equal(await yes.isDisabled(),true);assert.equal(await yes.getAttribute('aria-busy'),'true');
  await yes.click({force:true});await page.keyboard.press('Escape');
  assert.equal(await confirm.evaluate(d=>d.open),true,'the window waits for the answer');
  await page.evaluate(()=>window.release());
  const said=page.locator('#toast .nc-message',{hasText:'حُفظت الملاحظة.'});await said.waitFor();
  assert.equal(await confirm.evaluate(d=>d.open),false);
  assert.equal((await calls()).filter(c=>c[0]==='set_order_note').length,1,'saved once');
  await page.waitForTimeout(400);
  assert.equal(await said.evaluate(m=>{const r=m.getBoundingClientRect();return m.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),true,'nothing covers the message');
  assert.equal(await sheet.evaluate(d=>d.open),true);

  // 8) The way back works as soon as it is saved, even while the lists are still being read again, and the order does not
  // come back by itself.
  await more('كتابة ملاحظة');
  await page.evaluate(()=>{window.hold='working_orders';});
  await confirm.locator('[data-action="confirm-yes"]').click();
  await page.waitForFunction(()=>window.held==='working_orders');
  await sheet.locator('.record-back').click();
  await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  await page.evaluate(()=>window.release());await page.waitForTimeout(500);
  assert.equal(await sheet.evaluate(d=>d.open),false,'she left the order: it stays closed');
  assert.equal(errors.length,0,'no page errors: '+errors.join('; '));
  console.log('Console order actions passed: status, note requirement, delivery, refusal handling and returns with profit reversal.');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
