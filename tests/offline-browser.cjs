/* Real SDK, IndexedDB and service worker. Synthetic backend only; no production requests. */
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {execFileSync}=require('node:child_process'),{chromium}=require('playwright');
const root=process.cwd(),uid='00000000-0000-0000-0000-000000000001',captainId='00000000-0000-0000-0000-000000000002';
const token=(id,exp=Math.floor(Date.now()/1000)+86400)=>Buffer.from('{}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:id,exp})).toString('base64url')+'.fixture';
const session=id=>({access_token:token(id),refresh_token:'fixture-refresh',expires_at:Math.floor(Date.now()/1000)+86400,expires_in:86400,token_type:'bearer',user:{id,email:'offline@example.test',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{}}});
const captain={id:captainId,auth_user_id:uid,email:'offline@example.test',name:'كابتن محفوظ',active:true,warehouse_id:'warehouse-1'};
const product={id:'product-1',name:'منتج محفوظ',price:50000,cost:25000,active:true};
const order={id:'order-1',order_no:501,fulfillment:'delivery',status:'assigned',captain_id:captainId,customer_name:'عميل محفوظ للاختبار',customer_phone:'0944000000',customer_address:'دمشق',created_at:'2026-11-25T09:00:00Z',total:55000,items_total:50000,delivery_fee:5000,order_items:[{id:'item-1',qty:1,unit_price:50000,products:{name:product.name}}]};
const tables={captains:[captain],orders:[order],settings:[{key:'business_name',value:'متجر محفوظ'},{key:'currency',value:'ل.س'}],warehouses:[{id:'warehouse-1',name:'مستودع محفوظ',is_main:true}],stock:[{warehouse_id:'warehouse-1',product_id:product.id,qty:12,products:{name:product.name}}],captain_balances:[{captain_id:captainId,balance:55000,delivered_count:1}],stock_movements:[{id:'movement-1',qty:2,kind:'invoice',warehouse_id:'warehouse-1',product_id:product.id,created_at:order.created_at,products:{name:product.name}}]};
(async()=>{
 await fs.mkdir(path.join(root,'.tools'),{recursive:true});await fs.mkdir(path.join(root,'test-results'),{recursive:true});
 execFileSync(process.execPath,['scripts/build-web.cjs'],{stdio:'pipe'});
 let shellBroken=false,fakeRelease=false;const server=http.createServer(async(req,res)=>{try{
  let name=new URL(req.url,'http://localhost').pathname;if(name==='/'){res.end('<html><head></head><body>Fixture</body></html>');return;}
  if(['/admin','/captain'].includes(name))name+='.html';const file=path.resolve(root,'dist','.'+name);if(!file.startsWith(path.join(root,'dist')+path.sep))throw Error();
  if(shellBroken&&name==='/mobile.css'){res.writeHead(503);res.end();return;}
  res.setHeader('Cache-Control','no-store');res.setHeader('Service-Worker-Allowed','/');res.setHeader('content-type',name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':name.endsWith('.json')?'application/json':name.endsWith('.png')?'image/png':'text/html');
  let body=await fs.readFile(file);if(fakeRelease&&name==='/offline-shell-manifest.json'){const manifest=JSON.parse(body);for(const role of ['captain'])manifest[role].version='b'.repeat(64);body=JSON.stringify(manifest);}res.end(body);
 }catch(_){res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;let context;
 try{
  for(const role of ['captain']){
   const profile=await fs.mkdtemp(path.join(root,'.tools','offline-profile-'));let calls=0,denied=false,networkOffline=false,slowLoad=false,loseLoad=false,finishLoad=null;const errors=[];
   async function launch(){
    context=await chromium.launchPersistentContext(profile,{headless:true,viewport:{width:390,height:844}});
    await context.routeWebSocket('**/*',socket=>socket.close());
    await context.route('**/*',async route=>{
     const url=new URL(route.request().url());if(url.origin===origin)return route.continue();
     // Fulfilled Playwright routes bypass Chromium's offline emulation. Explicitly
     // disconnect the synthetic backend too, including background token refresh.
     if(networkOffline)return route.abort('internetdisconnected');
     if(url.hostname!=='kppfaheorfkpifihjcpw.supabase.co')return route.abort();
     calls++;if(slowLoad&&/\/rpc\/working_orders$/.test(url.pathname)){await new Promise(resolve=>{finishLoad=resolve;});if(loseLoad)return route.abort('internetdisconnected');}if(url.searchParams.get('limit')==='42')await new Promise(resolve=>setTimeout(resolve,500));let data=[];if(denied)return route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({message:'Access revoked',code:'42501'})});
     if(url.pathname.endsWith('/rpc/captain_reference_settings')){
      const known=route.request().postDataJSON()?.p_known;
      const display=Object.fromEntries(tables.settings.map(({key,value})=>[key,value]));
      data={revision:'r1',live:{},...(known==='r1'?{}:{display})};
     }else if(url.pathname.includes('/rpc/')){const rpc=url.pathname.split('/').pop();data=rpc==='subscription_access'?{schema:1,allowed:true,configured:true,checked_at:new Date().toISOString(),expires_at:new Date(Date.now()+864e5*30).toISOString()}:rpc==='working_orders'?tables.orders:rpc==='my_access'?{role:'full'}:rpc==='admin_products'?[product]:rpc==='dashboard_stats'?{}:[];}
     else {const table=url.pathname.split('/').pop();data=tables[table]||[];if(table==='orders'&&url.searchParams.get('fulfillment')==='eq.shipping')data=[];}
     const offset=Number(url.searchParams.get('offset')||0),limit=Number(url.searchParams.get('limit')||0);
     if(Array.isArray(data)&&limit>0)data=data.slice(offset,offset+limit);
     return route.fulfill({status:200,headers:{'content-type':'application/json','access-control-allow-origin':'*'},body:JSON.stringify(data)});
    });const page=context.pages()[0]||await context.newPage();page.on('pageerror',e=>errors.push(e.message));return page;
   }
   let page=await launch();
   await page.goto(origin+'/');await page.evaluate(({role,session})=>localStorage.setItem('sb-'+role+'-auth',JSON.stringify(session)),{role,session:session(uid)});
   await page.goto(origin+'/'+role);await page.waitForFunction(()=>!!offline.savedAt);
   assert.equal(await page.evaluate(()=>offline.readonly),false);
   const settingsKey=await page.evaluate(async()=> 'query:'+await offline.digest([['rpc',['captain_reference_settings',{p_known:null}]]]));
   assert.ok(!await page.evaluate(key=>offline.get(key),settingsKey),'live settings are never stored as a replayable query');
   const cancellation=await page.evaluate(async()=>{const controller=new AbortController(),start=performance.now(),result=Promise.resolve(sb.from('stock_movements').select('*').limit(42).abortSignal(controller.signal));setTimeout(()=>controller.abort(),30);const response=await result;return {error:!!response.error,elapsed:performance.now()-start,readonly:offline.readonly};});assert.equal(cancellation.error,true);assert.equal(cancellation.readonly,false);assert.ok(cancellation.elapsed<400,'Cancelling navigation must interrupt the live read without switching to offline');
   if(role==='admin'){
    await page.evaluate(()=>go('stats'));await page.waitForFunction(()=>SDATA!==null&&!!document.querySelector('[data-aw-screen="stats"]'));
    await page.evaluate(()=>go('profit'));await page.waitForFunction(()=>PDATA!==null&&!!document.querySelector('[data-aw-screen="profit"]'));
    await page.evaluate(()=>go('home'));
   }
   // Cache a separately loaded page and distinguish it from an unopened page.
   await page.evaluate(async()=>{const r=await sb.from('stock_movements').select('*').range(0,19);if(r.error)throw Error(r.error.message);});
   const cacheKey=await page.evaluate(async()=> 'query:'+await offline.digest([['from',['stock_movements']],['select',['*']],['range',[0,19]]]));
   await page.reload();await page.waitForFunction(()=>!!offline.savedAt);
   assert.ok(await page.evaluate(key=>offline.get(key).then(item=>item?.body instanceof ArrayBuffer&&!item.result),cacheKey),'an unchanged verified role retains encrypted detail rows across online boots');
   assert.ok(await page.evaluate(()=>offline.get('owner').then(item=>item.cryptoKey.extractable===false)));
   // A launch with a copy opens on it at once, read-only and named as a copy, while the full load reads; the new data then
   // replaces it on the screen he moved to.
   order.customer_name='عميل بعد التحديث';slowLoad=true;await page.reload();
   await page.waitForFunction(()=>offline.opening===true&&/عميل محفوظ للاختبار/.test(document.getElementById('main').innerText));
   assert.equal(await page.locator('#app').isVisible(),true);assert.match(await page.locator('#hs').innerText(),/^نسخة .+ · يجري التحديث$/);
   const callsBefore=calls,refused=await page.evaluate(async()=>[await sb.rpc('deliver_order',{p_order:'order-1'}),await sb.from('orders').insert({customer_name:'must not save'})]);
   for(const result of refused)assert.equal(result.error.code,'DATA_OPENING');assert.equal(calls,callsBefore,'nothing is written from a copy');
   await page.evaluate(()=>{manualRefresh();dispatchEvent(new Event('focus'));go('acc');});
   while(!finishLoad)await new Promise(resolve=>setTimeout(resolve,20));slowLoad=false;finishLoad();
   await page.waitForFunction(()=>offline.opening===false&&!!offline.savedAt);
   assert.equal(await page.evaluate(()=>tab),'acc','the load keeps the screen he moved to');assert.doesNotMatch(await page.locator('#hs').innerText(),/يجري التحديث/);
   assert.equal(await page.evaluate(()=>offline.readonly),false);await page.evaluate(()=>go('orders'));assert.match(await page.locator('#main').innerText(),/عميل بعد التحديث/);
   // The lists cannot be read after the copy opened: it stays as the offline copy, read-only, and nothing keeps spinning.
   slowLoad=true;finishLoad=null;await page.reload();await page.waitForFunction(()=>offline.opening===true);
   while(!finishLoad)await new Promise(resolve=>setTimeout(resolve,20));networkOffline=true;loseLoad=true;finishLoad();slowLoad=false;
   await page.waitForFunction(()=>offline.opening===false&&offline.readonly);await page.locator('#delivery-offline-state').waitFor();
   assert.equal(await page.locator('#rf.sp').count(),0);assert.match(await page.locator('#main').innerText(),/عميل بعد التحديث/);assert.doesNotMatch(await page.locator('#hs').innerText(),/يجري التحديث/);
   networkOffline=false;loseLoad=false;await page.evaluate(()=>offline.retry());await page.waitForFunction(()=>!offline.readonly&&!!offline.savedAt);
   // An old copy waits for the server, as on a new phone.
   await page.evaluate(async()=>{const owner=offline.ownerId,record=await offline.unseal(await offline.get('snapshot'),owner);record.savedAt=new Date(Date.now()-25*36e5).toISOString();const stored=await offline.seal('snapshot',owner,record);await offline.tx('readwrite',s=>s.put(stored));});
   slowLoad=true;finishLoad=null;await page.reload();while(!finishLoad)await new Promise(resolve=>setTimeout(resolve,20));
   assert.equal(await page.evaluate(()=>offline.opening),false);assert.equal(await page.locator('#splash.off').count(),0,'an old copy is not shown');
   slowLoad=false;finishLoad();await page.waitForFunction(()=>!!offline.savedAt);order.customer_name='عميل محفوظ للاختبار';await page.reload();await page.waitForFunction(()=>!!offline.savedAt);
   await page.waitForFunction(async()=>{const names=await caches.keys();return names.some(n=>n.startsWith('offline-bundle-'));});
   await page.evaluate(()=>navigator.serviceWorker.ready);
   // A failed package update must keep the previous complete shell intact.
   shellBroken=true;fakeRelease=true;
   const installation=await page.evaluate(async()=>{const registration=await navigator.serviceWorker.ready;return new Promise(resolve=>{const channel=new MessageChannel();channel.port1.onmessage=e=>resolve(e.data);registration.active.postMessage('PREPARE_OFFLINE',[channel.port2]);});});
   assert.equal(installation.ok,false);assert.equal(await page.evaluate(()=>caches.keys().then(keys=>keys.some(k=>k.endsWith('b'.repeat(64))))),false);shellBroken=false;fakeRelease=false;
   await page.close();await context.close();
   // Cold browser process, bounded verified session, no network, same private storage.
   page=await launch();await page.goto(origin+'/');
   networkOffline=true;await context.setOffline(true);await page.goto(origin+'/'+role);await page.waitForFunction(()=>offline.readonly&&!!offline.savedAt);
   await page.locator('#delivery-offline-state').waitFor();await page.locator('#splash').waitFor({state:'hidden'});assert.ok(await page.locator('#main').innerText());
   await page.evaluate(()=>go('stock'));assert.match(await page.locator('#main').innerText(),/منتج محفوظ/);
   if(role==='admin'){
    await page.evaluate(()=>go('stats'));await page.locator('[data-aw-screen="stats"]').waitFor();
    await page.evaluate(()=>go('profit'));await page.locator('[data-aw-screen="profit"]').waitFor();
    await page.evaluate(()=>go('captains'));assert.match(await page.locator('#main').innerText(),/كابتن محفوظ/);
    await page.evaluate(()=>go('home'));
   }else{await page.evaluate(()=>go('acc'));assert.match(await page.locator('#main').innerText(),/55[٬,]?000/);await page.evaluate(()=>go('orders'));}
   const before=calls;
   const results=await page.evaluate(async()=>({
    settings:await sb.rpc('captain_reference_settings',{p_known:null}),
    cached:await sb.from('stock_movements').select('*').range(0,19),
    missing:await sb.from('stock_movements').select('*').range(100,119),
    rpc:await sb.rpc('deliver_order',{p_order:'order-1'}),
    insert:await sb.from('orders').insert({customer_name:'must not save'}),
    auth:await sb.auth.updateUser({password:'must-not-save'})
   }));
   assert.equal(results.settings.error.code,'OFFLINE_NOT_CACHED');
   assert.equal(results.cached.data[0].id,'movement-1');assert.equal(results.missing.error.code,'OFFLINE_NOT_CACHED');
   for(const name of ['rpc','insert','auth'])assert.equal(results[name].error.code,'OFFLINE_READ_ONLY');assert.equal(calls,before);
   assert.equal(await page.evaluate(async()=>{const original=await offline.get('snapshot'),broken=structuredClone(original);new Uint8Array(broken.body)[0]^=1;await offline.tx('readwrite',s=>s.put(broken));const restored=await offline.restore();await offline.tx('readwrite',s=>s.put(original));return restored;}),false);
   await page.evaluate(()=>document.getElementById('toast')?.classList.remove('on'));await page.screenshot({path:path.join(root,'test-results',role+'-offline.png'),fullPage:true,animations:'disabled'});
   // Account mismatch cannot restore the old data, even when a session is present.
   await page.evaluate(({role,s})=>localStorage.setItem('sb-'+role+'-auth',JSON.stringify(s)),{role,s:session('00000000-0000-0000-0000-000000000099')});
   await page.reload();await page.locator('#login').waitFor({state:'visible'});assert.equal(await page.locator('#app').isVisible(),false);
   // Restore the real cached owner, log out offline, and verify physical cache purge.
   await page.evaluate(({role,s})=>localStorage.setItem('sb-'+role+'-auth',JSON.stringify(s)),{role,s:session(uid)});await page.reload();await page.waitForFunction(()=>offline.readonly&&!!offline.savedAt);
   await page.evaluate(()=>{void logout();});await Promise.all([page.waitForNavigation(),page.locator('.dlg #dk').click()]);await page.locator('#login').waitFor({state:'visible'});
   await page.waitForFunction(async()=>!await offline.get('snapshot'));
   assert.equal(await page.evaluate(role=>localStorage.getItem('sb-'+role+'-auth'),role),null);
   // A first launch offline has a working shell but no access to private data.
   await page.reload();await page.locator('#login').waitFor({state:'visible'});assert.equal(await page.locator('#app').isVisible(),false);
   // Reconnect with server-revoked permission must erase an otherwise valid cache.
   networkOffline=false;await context.setOffline(false);await page.goto(origin+'/');await page.evaluate(({role,s})=>{localStorage.removeItem('sb-'+role+'-auth-signed-out');localStorage.setItem('sb-'+role+'-auth',JSON.stringify(s));},{role,s:session(uid)});
   await page.goto(origin+'/'+role);await page.waitForFunction(()=>!!offline.savedAt);
   denied=true;await page.evaluate(()=>offline.lost());await page.evaluate(()=>offline.retry());
   await page.locator('#login').waitFor({state:'visible'});assert.equal(await page.evaluate(()=>offline.ownerId),null);
   // A cold offline start cannot use a snapshot with an expired access token.
   denied=false;await page.reload();await page.waitForFunction(()=>!!offline.savedAt);
   await page.evaluate(({role,session})=>localStorage.setItem('sb-'+role+'-auth',JSON.stringify(session)),{role,session:{...session(uid),access_token:token(uid,1)}});
   networkOffline=true;await context.setOffline(true);await page.reload();await page.locator('#subscription-lock,#login').filter({visible:true}).first().waitFor();
   assert.equal(await page.locator('#app').isVisible(),false);await page.waitForFunction(async()=>!await offline.get('snapshot'));
   networkOffline=false;await context.setOffline(false);await page.goto(origin+'/');await page.evaluate(({role,session})=>localStorage.setItem('sb-'+role+'-auth',JSON.stringify(session)),{role,session:session(uid)});
   // A short remaining subscription expires with the view already open and the device disconnected.
   await page.goto(origin+'/'+role);await page.waitForFunction(()=>!!offline.savedAt);
   await page.clock.install();await page.evaluate(()=>{const state=offline.subscription.state;offline.subscription.accept({...state,expires_at:new Date(Date.now()+500+(Number(state.clock_offset)||0)).toISOString()});});
   networkOffline=true;await context.setOffline(true);await page.clock.fastForward(700);await page.locator('#subscription-lock').waitFor();
   assert.match(await page.locator('#subscription-lock').innerText(),/انتهى اشتراك الشركة/);
   assert.equal(await page.locator('#app').isVisible(),false);await page.waitForFunction(async()=>!await offline.get('snapshot'));
   assert.equal(await page.evaluate(()=>document.getElementById('main').textContent),'');
   assert.deepEqual(errors,[]);await context.close();context=null;
   // Only remove the known generated profile in our test workspace.
   assert.ok(path.resolve(profile).startsWith(path.join(root,'.tools')+path.sep));await fs.rm(profile,{recursive:true,force:true});
   console.log(role+': encrypted cache continuity, a launch on the kept copy, cold offline startup, expired session denial, exact cached queries, blocked writes, account isolation, logout purge, revocation and offline expiry passed');
  }
 }finally{await context?.close();await new Promise(r=>server.close(r));}
})().catch(error=>{console.error(error);process.exitCode=1});
