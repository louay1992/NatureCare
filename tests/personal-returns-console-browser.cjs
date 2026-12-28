// Real console module + synthetic responses; PostgreSQL financial/stock behavior is exercised separately.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fixture=`
const session={user:{id:'admin-return-qa',email:'qa@example.test'},access_token:'fixture'};
const initial={revision:0,refund:0,drop:true,posts:[],receipts:[],items:[{id:'i1',name:'Rose',qty:2,unit_price:110,returned_qty:0},{id:'i2',name:'Second',qty:3,unit_price:55,returned_qty:0}]};
const read=()=>JSON.parse(sessionStorage.getItem('qa.return-server')||JSON.stringify(initial));
const write=s=>sessionStorage.setItem('qa.return-server',JSON.stringify(s));
const summary=s=>({refunded:s.refund,net_products:385-s.refund,fee_retained:7,partial:s.refund>0&&s.refund<385,history:s.receipts.map(r=>({id:r.id,at:'2026-12-01T12:00:00Z',amount:r.amount,note:r.packet.p_note,restock:r.packet.p_restock,items:r.packet.p_items.map(x=>({...x,name:s.items.find(i=>i.id===x.item_id).name}))}))});
const order=s=>({id:'o1',order_no:501,customer_name:'صاحبة الطلب',customer_phone:'0911111111',customer_address:'عنوان',captain_id:'c1',total:392,items_total:385,delivery_fee:7,created_at:'2026-12-01T11:00:00Z',status:s.refund===385?'returned':'delivered',order_source:'personal_wallet',buyer_name:'صاحبة الطلب',buyer_role:'marketer'});
const ctx=s=>({order_id:'o1',order_no:501,eligible:s.refund<385,revision:'r'+s.revision,returns:summary(s),items:s.items.map(i=>({...i,item_id:i.id,remaining_qty:i.qty-i.returned_qty}))});
const answer=data=>Promise.resolve({data,error:null});
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const q={then:(ok,err)=>Promise.resolve({data:table==='captains'?[{id:'c1',name:'كابتن',active:true}]:[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 rpc:(name,args)=>{
  const s=read(),o=order(s);
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='working_orders')return answer([o]);
  if(name==='admin_order_directory')return answer({total:1,amount:392,offset:0,limit:50,rows:[o],facets:{all:1}});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[]});
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_order_details')return answer({...o,breakdown:{},items:s.items.map(i=>({...i,line_total:i.qty*i.unit_price,remaining_qty:i.qty-i.returned_qty})),returns:summary(s),return_context:ctx(s)});
  if(name==='personal_return_context')return answer(ctx(s));
  if(name==='personal_return_submit'){
   s.posts.push(args);const previous=s.receipts.find(r=>r.packet.p_request===args.p_request);
   if(previous){write(s);return answer({id:previous.id,amount:previous.amount,replayed:true});}
   if(args.p_revision!=='r'+s.revision)return Promise.resolve({data:null,error:{code:'P0001',message:'تغيّرت كميات المرتجع؛ حدّث المعاينة'},status:400});
   const amount=args.p_items.reduce((n,x)=>{const i=s.items.find(i=>i.id===x.item_id);i.returned_qty+=x.qty;return n+x.qty*i.unit_price;},0);
   const receipt={id:'receipt-'+(s.receipts.length+1),amount,packet:args};s.receipts.push(receipt);s.refund+=amount;s.revision++;
   const drop=s.drop;s.drop=false;write(s);if(drop)return Promise.reject(Error('انقطع الرد بعد وصول المرتجع'));
   return answer({id:receipt.id,amount,replayed:false});
  }
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;
(async()=>{
 const root=path.resolve('dist'),out='/tmp/naturecare-partial-return-ui';await fs.mkdir(out,{recursive:true});
 const server=http.createServer(async(req,res)=>{const name=new URL(req.url,'http://localhost').pathname;try{const file=path.join(root,name==='/console'?'console.html':name);const b=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':'text/html; charset=utf-8');res.end(b);}catch{res.statusCode=404;res.end('missing');}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});const origin='http://127.0.0.1:'+server.address().port;
  for(const viewport of [{width:1280,height:900},{width:375,height:812},{width:740,height:410}]){
   const context=await browser.newContext({viewport,serviceWorkers:'block',reducedMotion:viewport.width===375?'reduce':'no-preference'});
   await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const dialog=page.locator('#confirm'),sheet=page.locator('#sheet');
   // The order that was open is open again after a reload (console-links.js): `resume` goes on from there.
   const open=async()=>{await page.locator('[data-action="order"][data-value="o1"]').first().click();await resume();},resume=async()=>{await sheet.getByRole('button',{name:'تسجيل مرتجع',exact:true}).click();await dialog.getByText('المنتجات المرتجعة',{exact:true}).waitFor();await dialog.getByLabel('كمية إرجاع Rose',{exact:true}).waitFor();};
   await page.goto(origin+'/console#orders');
   if(viewport.width===1280){
    // A corrupt saved attempt does not block returns: the administrator ignores it and reads the server quantities.
    await page.evaluate(()=>sessionStorage.setItem('naturecare-personal-return:admin-return-qa:o1','{corrupt'));
    await page.locator('[data-action="order"][data-value="o1"]').first().click();await sheet.getByRole('button',{name:'تسجيل مرتجع',exact:true}).click();
    await dialog.getByText(/تعذّر قراءة محاولة مرتجع محفوظة/).waitFor();assert.equal(await dialog.getByLabel('كمية إرجاع Rose',{exact:true}).count(),0);
    await dialog.getByRole('button',{name:'تجاهل المحاولة المحفوظة',exact:true}).waitFor();await page.waitForTimeout(400);await page.screenshot({path:path.join(out,'corrupt-attempt.png')});
    await dialog.getByRole('button',{name:'تجاهل المحاولة المحفوظة',exact:true}).click();
    await dialog.getByLabel('كمية إرجاع Rose',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('naturecare-personal-return:admin-return-qa:o1')),null);
   }else await open();
   await dialog.getByLabel('كمية إرجاع Rose',{exact:true}).fill('1');await dialog.getByLabel('كمية إرجاع Second',{exact:true}).fill('1');
   await dialog.getByRole('button',{name:'مراجعة المرتجع',exact:true}).click();assert.match(await dialog.locator('#return-error').textContent(),/سبب/);
   await dialog.locator('#return-reason').fill('قطعتان مرتجعتان <img src=x>');
   // Closing the window, or the page, keeps what was chosen and typed for this order until it is sent.
   for(const again of [async()=>{await dialog.getByRole('button',{name:'إغلاق',exact:true}).click();await sheet.getByRole('button',{name:'تسجيل مرتجع',exact:true}).click();},async()=>{await page.reload();await resume();}]){
    await again();await dialog.locator('#return-reason').waitFor();
    assert.deepEqual([await dialog.locator('#return-reason').inputValue(),await dialog.getByLabel('كمية إرجاع Second',{exact:true}).inputValue()],['قطعتان مرتجعتان <img src=x>','1']);
   }
   await dialog.getByRole('button',{name:'مراجعة المرتجع',exact:true}).click();
   await dialog.getByText('راجِع أثر المرتجع',{exact:true}).waitFor();assert.equal(await dialog.locator('img').count(),0);await page.screenshot({path:path.join(out,viewport.width+'-review.png')});
   await dialog.getByRole('button',{name:'تأكيد المرتجع وإعادة المبلغ',exact:true}).click();await dialog.getByRole('button',{name:'التحقق من المحاولة السابقة',exact:true}).waitFor();
   assert.match(await dialog.textContent(),/انقطع الرد/);await dialog.getByRole('button',{name:'إغلاق',exact:true}).click();
   await page.reload();await sheet.getByRole('button',{name:'تسجيل مرتجع',exact:true}).click();
   await dialog.getByRole('button',{name:'التحقق من المحاولة السابقة',exact:true}).click();await dialog.getByText('سُجّل المرتجع',{exact:true}).waitFor();
   let serverState=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('qa.return-server')));assert.equal(serverState.receipts.length,1);assert.equal(serverState.refund,165);assert.deepEqual(serverState.posts[0],serverState.posts[1]);
   await dialog.getByRole('button',{name:'العودة إلى الطلب',exact:true}).click();await sheet.getByText('مرتجعات الطلب الشخصي',{exact:true}).waitFor();
   assert.match(await sheet.textContent(),/قطعتان مرتجعتان <img src=x>/);assert.equal(await sheet.locator('.return-history img').count(),0);
   await sheet.getByRole('button',{name:'تسجيل مرتجع',exact:true}).click();await dialog.getByLabel('كمية إرجاع Rose',{exact:true}).fill('2');await dialog.locator('#return-reason').fill('زيادة غير مسموحة');await dialog.getByRole('button',{name:'مراجعة المرتجع',exact:true}).click();assert.match(await dialog.locator('#return-error').textContent(),/الكميات/);
   await dialog.getByRole('button',{name:'إرجاع كل المتبقي',exact:true}).click();await dialog.locator('#return-restock').uncheck();await dialog.getByRole('button',{name:'مراجعة المرتجع',exact:true}).click();await dialog.getByRole('button',{name:'تأكيد المرتجع وإعادة المبلغ',exact:true}).click();await dialog.getByText('سُجّل المرتجع',{exact:true}).waitFor();
   serverState=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('qa.return-server')));assert.equal(serverState.refund,385);assert.equal(serverState.receipts.length,2);assert.equal(serverState.receipts[1].packet.p_restock,false);
   assert.deepEqual(await page.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('naturecare-personal-return'))),[]);
   await page.screenshot({path:path.join(out,viewport.width+'-receipt.png')});assert.deepEqual(errors,[]);await context.close();console.log(viewport.width+': '+(viewport.width===1280?'ignored corrupt saved attempt, ':'')+'partial selection, reason, review, lost reply/reload/exact retry, history and full remaining return passed');
  }
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
