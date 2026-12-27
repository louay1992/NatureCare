// Drives the real console order-creation sheet against synthetic server responses.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
const orders=[];window.calls=[];window.failNextSubmit=false;
const answer=data=>Promise.resolve({data,error:null}),failure=message=>Promise.resolve({data:null,error:{message}});
const rows={captains:[{id:'c1',name:'كابتن',active:true,warehouse_id:'w1'}],warehouses:[{id:'w1',name:'مستودع'}]};
// A basket gift tier at 300 with two gifts (20261207130000): the pick is an item {basket_gift}, taken out before pricing;
// a pick the basket does not reach is dropped. Only the direct order's fixture counts toward it.
window.basketTier=false;
const GIFTS=[{tier_id:'t1',title:'هدية 300',min_total:300,get_qty:1,product_id:'g1',name:'زيت الأرغان',image:null},{tier_id:'t1',title:'هدية 300',min_total:300,get_qty:1,product_id:'g2',name:'مرطّب الشفاه',image:null}];
const quote=(a,mode)=>{
 const price=100,lines=a.p_items.filter(i=>i.product_id),choice=a.p_items.find(i=>i.basket_gift)?.basket_gift||null;
 const items=lines.map(i=>({product_id:i.product_id,name:'وردة',qty:i.qty,unit_price:mode==='member'?price+10+i.profit:price}));
 const itemsTotal=items.reduce((s,i)=>s+i.qty*i.unit_price,0);
 let basket;
 if(window.basketTier&&mode==='direct'){
  const gifts=itemsTotal>=300?GIFTS:[],gift=gifts.find(g=>g.product_id===choice);
  if(gift)items.push({product_id:gift.product_id,name:gift.name,qty:1,unit_price:0,offer:{kind:'basket',role:'free',title:'هدية 300'}});
  basket={counted_total:itemsTotal,reached:gifts.length?{id:'t1',title:'هدية 300',min_total:300,get_qty:1}:null,next:gifts.length?null:{id:'t1',title:'هدية 300',min_total:300,get_qty:1,missing:300-itemsTotal},
   gifts,chosen:gift?gift.product_id:null,dropped:!!choice&&!gift};
 }
 return {items,items_total:itemsTotal,delivery_fee:7,total:itemsTotal+7,revision:mode+':'+itemsTotal+(basket?.chosen?':'+basket.chosen:''),...(basket?{basket}:{})};
};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const q={then:(ok,err)=>Promise.resolve({data:rows[table]||[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 rpc:async(name,args)=>{
  window.calls.push([name,args]);
  if(name==='working_orders')return answer(orders);
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[{id:'p1',name:'دمشق',active:true}],areas:[{id:'a1',province_id:'p1',name:'المزة',delivery_fee:7,active:true,captain_id:'c1'}],audit:[],teams:[{id:'t1',name:'فريق',active:true}],memberships:[{id:'m1',name:'مسوّقة',phone:'0900000000',status:'approved',team_id:'t1'}],media:[]});
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_products')return answer([{id:'x1',name:'وردة',price:100,active:true,app_published:true,marketer_profit_cap:20}]);
  if(name==='commerce_admin_quote_direct_order'){const go=()=>answer(quote(args,'direct'));return window.holdQuote?window.holdQuote.then(go):go();}
  if(name==='commerce_admin_quote_order')return answer(quote(args,'member'));
  if(name==='commerce_admin_submit_direct_order'||name==='commerce_admin_submit_order'){
   if(window.holdSubmit)await window.holdSubmit;
   if(window.failNextSubmit){window.failNextSubmit=false;return failure('تغيّر السعر أو أجرة التوصيل؛ راجع الملخص وأكد مجددًا');}
   orders.push({id:'new1',order_no:50,status:'assigned',order_source:name.includes('direct')?'operations':'marketer_app',customer_name:args.p_customer.name,customer_phone:args.p_customer.phone,customer_address:args.p_customer.address,captain_id:'c1',area_id:'a1',total:207,delivery_fee:7,created_at:'2026-11-28T10:00:00Z'});
   return answer('new1');
  }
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
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:900}});
  const errors=[];
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/console#orders');
  const sheet=page.locator('#sheet'),form=sheet.locator('#order-create'),submit=form.locator('[type=submit]');
  const calls=name=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).map(c=>c[1]),name);
  const total=()=>page.evaluate(()=>window.calls.length);
  const fill=async()=>{
   await form.locator('[name=province]').selectOption('p1');
   await form.locator('[name=area]').selectOption('a1');
   await form.locator('[name=name]').fill('زبون الاختبار');await form.locator('[name=phone]').fill('0941111111');
   await form.locator('[name=address]').fill('شارع الاختبار');
  };

  // 1) The form opens with nothing to submit, and an empty quote is refused before any server call.
  await page.locator('[data-action="order-new"]').click();await form.waitFor();
  assert.equal(await submit.isDisabled(),true);
  const before=await total();
  await form.getByRole('button',{name:'احتساب الملخص'}).click();
  // Under its own field since 27 December 2026 (console-form-errors-browser.cjs): the line at the end of the form sat behind the bar.
  assert.match(await form.locator('.field:has([name=province]) .field-error').textContent(),/المحافظة/);
  assert.equal(await total(),before,'validation happens before the server');

  // 2) Direct order: quote, see the server total, then the quote goes stale when the quantity changes.
  await fill();
  const phone=form.locator('[name=phone]');
  for(const [value,expected] of [['094123456','ناقص'],['09412345678','زائدة'],['0911234567','بادئة'],['09412a34567','أحرف'],['963941234567+','ترتيب']]){
   await phone.fill(value);
   assert.match(await form.locator('#order-phone-error').textContent(),new RegExp(expected));
   assert.equal(await phone.inputValue(),value,'invalid characters remain editable');
  }
  for(const value of ['0941234567','٠٩٤١٢٣٤٥٦٧','+963 941-234-567','+٩٦٣ ٩٤١-٢٣٤-٥٦٧']){
   await phone.fill(value);
   assert.equal(await form.locator('#order-phone-error').textContent(),'');
  }
  await phone.fill('0941111111');
  await form.locator('[name=product]').selectOption('x1');await form.locator('[name=qty]').fill('2');
  await form.getByRole('button',{name:'احتساب الملخص'}).click();
  await sheet.locator('.quote-box').waitFor();
  assert.match(await sheet.locator('.quote-box').textContent(),/207|٢٠٧/);
  assert.equal(await submit.isDisabled(),false);
  assert.deepEqual((await calls('commerce_admin_quote_direct_order')).pop(),{p_province:'p1',p_area:'a1',p_items:[{product_id:'x1',qty:2}]});
  await form.locator('[name=qty]').fill('3');
  assert.equal(await submit.isDisabled(),true,'editing invalidates the quote');
  assert.equal(await sheet.locator('.quote-box').count(),0);

  // 3) Re-quote and create: the new order opens with its details.
  await form.getByRole('button',{name:'احتساب الملخص'}).click();await sheet.locator('.quote-box').waitFor();
  await submit.click();
  await sheet.getByRole('heading',{name:'الطلب #50'}).waitFor();
  const submitted=(await calls('commerce_admin_submit_direct_order')).pop();
  assert.equal(submitted.p_revision,'direct:300');assert.deepEqual(submitted.p_items,[{product_id:'x1',qty:3}]);
  assert.equal(submitted.p_customer.name,'زبون الاختبار');assert.match(submitted.p_request,/^[0-9a-f-]{36}$/);
  await sheet.getByRole('button',{name:'إغلاق'}).click();

  // 4) On behalf of a marketer: profit is required, shown to the server per line, and a stale price asks for a new quote.
  await page.locator('[data-action="order-new"]').click();await form.waitFor();
  await form.getByText('باسم مسوّقة معتمدة').click();
  await form.locator('[name=member]').selectOption('m1');
  await fill();
  await form.locator('[name=product]').selectOption('x1');await form.locator('[name=qty]').fill('1');
  await form.locator('[name=profit]').fill('');
  await form.getByRole('button',{name:'احتساب الملخص'}).click();
  assert.match(await form.locator('.field:has([name=profit]) .field-error').textContent(),/ربح/,'a blank profit is refused locally');
  await form.locator('[name=profit]').fill('5');
  await form.getByRole('button',{name:'احتساب الملخص'}).click();await sheet.locator('.quote-box').waitFor();
  assert.deepEqual((await calls('commerce_admin_quote_order')).pop(),{p_member:'m1',p_province:'p1',p_area:'a1',p_items:[{product_id:'x1',qty:1,profit:5}]});
  await page.evaluate(()=>{window.failNextSubmit=true;});
  await submit.click();
  await page.waitForFunction(()=>/تغيّر السعر/.test(document.querySelector('#order-form-error').textContent));
  assert.equal(await sheet.locator('.quote-box').count(),0,'a stale price clears the quote');
  assert.equal(await submit.isDisabled(),true);
  await form.getByRole('button',{name:'احتساب الملخص'}).click();await sheet.locator('.quote-box').waitFor();
  await submit.click();
  await sheet.getByRole('heading',{name:'الطلب #50'}).waitFor();
  const memberCalls=await calls('commerce_admin_submit_order');
  assert.equal(memberCalls.length,2);assert.notEqual(memberCalls[0].p_request,memberCalls[1].p_request,'a refreshed quote uses a new request id');
  assert.equal(memberCalls[1].p_member,'m1');
  await sheet.getByRole('button',{name:'إغلاق'}).click();

  // 5) The basket gift (owner, 7 December 2026): what is left to the tier, then a suggestion; a gift is added only when
  //    picked, at 0, never changing the total; removing it leaves the order as it was; a pick the basket no longer
  //    reaches is dropped and said; the order goes with the pick as one {basket_gift} item.
  await page.evaluate(()=>{window.basketTier=true;});
  await page.locator('[data-action="order-new"]').click();await form.waitFor();
  await fill();
  await form.locator('[name=product]').selectOption('x1');await form.locator('[name=qty]').fill('2');
  await form.getByRole('button',{name:'احتساب الملخص'}).click();await sheet.locator('.quote-box').waitFor();
  assert.match(await sheet.locator('.quote-basket-next').textContent(),/بقي .*100.* للحصول على هدية مجانية مميزة/);
  assert.equal(await sheet.locator('.quote-gift').count(),0,'nothing to pick below the tier');
  await form.locator('[name=qty]').fill('3');
  await form.getByRole('button',{name:'احتساب الملخص'}).click();await sheet.locator('.quote-basket').waitFor();
  assert.match(await sheet.locator('.quote-basket h4').textContent(),/قيمة السلة مؤهلة للحصول على هدية مجانية مميزة/);
  assert.equal(await sheet.locator('.quote-gift').count(),2);
  assert.equal(await sheet.locator('.quote-free').count(),0,'no gift is added on its own');
  const totalText=async()=>(await sheet.locator('.quote-box .line-item.total strong').textContent()).trim();
  const plainTotal=await totalText();
  // While the pick is priced again the summary stays where it was, dimmed, and «احتساب الملخص» says it is working.
  await page.evaluate(()=>{window.holdQuote=new Promise(r=>{window.releaseQuote=r;});});
  await sheet.locator('.quote-gift',{hasText:'مرطّب الشفاه'}).click();
  await page.locator('#order-quote.is-loading[aria-busy="true"]').waitFor();
  assert.equal(await sheet.locator('#order-quote .quote-box').count(),1,'the old summary stays in place');
  const quoting=form.locator('[data-action="order-quote"]');
  assert.equal(await quoting.evaluate(b=>b.classList.contains('is-busy')&&b.disabled),true,'the quote button is busy');
  assert.match(await quoting.innerText(),/جارٍ الاحتساب/);
  await page.evaluate(()=>{window.holdQuote=null;window.releaseQuote();});
  await sheet.locator('.quote-free').waitFor();
  assert.equal(await sheet.locator('#order-quote.is-loading').count(),0,'the summary is bright again');
  assert.match(await quoting.innerText(),/احتساب الملخص/);
  assert.deepEqual((await calls('commerce_admin_quote_direct_order')).pop().p_items,[{product_id:'x1',qty:3},{basket_gift:'g2'}],'the pick is priced by the server');
  assert.match(await sheet.locator('.quote-free').textContent(),/مرطّب الشفاه.*هدية/);
  assert.equal(await sheet.locator('.quote-gift',{hasText:'مرطّب الشفاه'}).getAttribute('aria-pressed'),'true');
  assert.equal(await totalText(),plainTotal,'the gift never changes the total');
  assert.equal(await submit.isDisabled(),false);
  await sheet.getByRole('button',{name:'إزالة الهدية'}).click();
  await page.waitForFunction(()=>!document.querySelector('#sheet .quote-free')&&document.querySelector('#sheet .quote-basket'));
  assert.equal(await totalText(),plainTotal,'removing it changes nothing either');
  await sheet.locator('.quote-gift',{hasText:'زيت الأرغان'}).click();await sheet.locator('.quote-free').waitFor();
  // Fewer pieces: the tier is out of reach, the pick is dropped, said, and the order is priced without it.
  await form.locator('[name=qty]').fill('2');
  await form.getByRole('button',{name:'احتساب الملخص'}).click();
  await sheet.getByText('لم تعد الهدية المختارة ضمن هدايا هذه السلة').waitFor();
  assert.deepEqual((await calls('commerce_admin_quote_direct_order')).pop().p_items,[{product_id:'x1',qty:2}]);
  await form.locator('[name=qty]').fill('3');
  await form.getByRole('button',{name:'احتساب الملخص'}).click();await sheet.locator('.quote-basket').waitFor();
  assert.equal(await sheet.locator('.quote-free').count(),0,'a dropped pick stays dropped');
  await sheet.locator('.quote-gift',{hasText:'زيت الأرغان'}).click();await sheet.locator('.quote-free').waitFor();
  // «إنشاء الطلب» says that it works, and pressing it twice creates one order.
  const sent=(await calls('commerce_admin_submit_direct_order')).length;
  await page.evaluate(()=>{window.holdSubmit=new Promise(r=>{window.releaseSubmit=r;});});
  await submit.dblclick();
  await submit.filter({hasText:'جارٍ الإنشاء…'}).waitFor();assert.equal(await submit.isDisabled(),true);
  await page.evaluate(()=>{window.holdSubmit=null;window.releaseSubmit();});
  await sheet.getByRole('heading',{name:'الطلب #50'}).waitFor();
  assert.equal((await calls('commerce_admin_submit_direct_order')).length,sent+1,'one order');
  const withGift=(await calls('commerce_admin_submit_direct_order')).pop();
  assert.deepEqual(withGift.p_items,[{product_id:'x1',qty:3},{basket_gift:'g1'}]);assert.equal(withGift.p_revision,'direct:300:g1');
  assert.equal(errors.length,0,'no page errors: '+errors.join('; '));
  console.log('Console order creation passed: validation, direct quote, stale quote, direct and marketer submission, the basket gift.');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
