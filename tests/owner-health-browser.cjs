// Exercise the actual owner page and scripts with synthetic sources only.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const origin='https://owner.test';
const stamp=Date.now();
const time=(minutes=0)=>new Date(stamp-minutes*60000).toISOString();
const subscription={schema:1,configured:true,starts_on:'2026-11-26',valid_until:'2027-11-30',renewal_amount:1000,currency:'USD',revision:1,checked_on:'2026-11-27',duration_days:370,days_remaining:368,status:'active',updated_at:time()};
const snapshot={
  checkedAt:time(),database:{connections:18,maxConnections:60,active:5,waiting:2,blocked:1,sizeBytes:636000000,
    slowQueries:[{id:'174763958147',meanMs:440,maxMs:2005,calls:520}]},
  jobs:['tsa-incoming','telecom-v1','plus-draw','catalogue-nightly','unknown-<img src=x onerror=alert(1)>'].map((task,i)=>({
    name:'naturecare-'+task,schedule:'*/5 * * * *',enabled:i!==2,lastRun:time(4),durationMs:1624,nextRun:time(-1),
    lastSuccess:time(9),lastFailure:i===1?time(4):null,lastStatus:i===1?'failed':'succeeded',late:i===2,
    errorCode:i===1?'timeout':null,consecutiveFailures:i===1?2:0,
  })),
  services:['telecom','tsa','otp','push','ai'].map((id,i)=>({id,state:i===2?'unknown':'ok',lastOk:time(4),pending:i})),
  diagnostics:[{app:'captain',version:'4.1.8',platform:'android',errors:2,fatal:0,lastAt:time(5)}],
};
const timings={checkedAt:time(),rows:['marketer','supervisor','captain','customer','console'].map((app,i)=>({
  app,version:'1.2.0',platform:i===2?'android':'web',operation:'open',p95Ms:880,avgMs:500,samples:200,failures:1,lastAt:time(3),
}))};
const sdk=`
window.session={user:{id:'owner'},access_token:'local-owner'};
window.strong=false;window.calls=[];
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:fn=>window.authEvent=fn,stopAutoRefresh(){},signOut:async()=>({error:null})},
 async rpc(key) {
   calls.push(key);
   if(key==='owner_system_health' && window.pause) await new Promise(resolve=>window.release=resolve);
   return {data:({owner_subscription:{subscription:${JSON.stringify(subscription)},changes:[]},is_subscription_owner:true,
     owner_has_strong_session:strong,owner_admin_invites:[],owner_system_health:window.partial?null:${JSON.stringify(snapshot)},
     owner_app_timings:${JSON.stringify(timings)}})[key]??null,error:null};
 }
})};`;
(async()=>{
 const browser=await chromium.launch({headless:true});
 const errors=[],probes=[];
 try{
  const p=await browser.newPage({viewport:{width:1280,height:980},reducedMotion:'reduce',serviceWorkers:'block'});
  p.setDefaultTimeout(8000);
  p.on('pageerror',e=>errors.push(e.message));
  let deny=false,reading=0;
  await p.route('**/*',async route=>{
    const request=route.request(), url=new URL(request.url());
    if(url.origin!==origin) return route.abort();
    if(url.pathname==='/vendor/supabase.js') return route.fulfill({contentType:'application/javascript',body:sdk});
    if(url.pathname.startsWith('/api/')) {
      probes.push([url.pathname,request.headers().authorization]);
      if(url.pathname==='/api/health') return route.fulfill({json:{ok:true,parts:['database','accounts','files','functions','jobs'].map(name=>
        ({name,ms:260,state:name==='files'?'down':'ok'}))}});
      if(deny) return route.fulfill({status:403,body:'denied'});
      const i=reading++;
      return route.fulfill({json:{metrics:{state:'ready',checkedAt:time(1-i),cpu:{idle:20+i*30,total:40+i*40},transmitted:10485760+i*31457280,
        ram:{size:2147483648,available:1035400000},disk:{size:8589934592,available:5690000000}},
        watch:{state:'ready',checkedAt:time(),incidents:[{component:'database',state:'resolved',startedAt:time(20),endedAt:time(10),observations:2}],
          components:['site','web','shop','downloads','owner'].map(name=>({name,state:'ok',ms:100}))}}});
    }
    const file=url.pathname.slice(1);
    if(!/^[a-zA-Z0-9-]+\.(?:js|css|html)$/.test(file))return route.abort();
    return route.fulfill({path:file});
  });
  await p.goto(origin+'/owner.html');
  const refresh=p.locator('#oh-refresh'), view=p.locator('#oh-content');
  await p.locator('#oh-refresh:enabled').waitFor();
  assert.equal(probes.length,0);
  await p.locator('[href="#owner-health"]').click();
  await p.locator('#oh-status').filter({hasText:'التحقق بخطوتين'}).waitFor();
  assert.equal(probes.length,0);
  assert.ok(!await p.evaluate(()=>calls.includes('owner_system_health')));
  await p.evaluate(()=>window.strong=true);
  await refresh.click(); await view.waitFor();
  assert.match(await view.innerText(),/تحتاج قراءتين/);
  assert.match(await view.innerText(),/تخزين الملفات · تعذّر الوصول/);
  assert.ok(probes.some(([path,h])=>path==='/api/owner-health' && h==='Bearer local-owner'));
  assert.ok(probes.some(([path,h])=>path==='/api/health' && h===undefined));
  await refresh.click(); await view.waitFor();
  assert.ok(!/تحتاج قراءتين/.test(await view.innerText()));
  const tab=key=>p.locator('[data-oh="'+key+'"]').click();
  const dir='test-results/owner-health';
  await fs.mkdir(dir,{recursive:true});
  for (const width of [1280,768,390,320]) {
    await p.setViewportSize({width,height:980});
    for (const panel of ['overview','services','jobs','apps','incidents']) {
      await tab(panel);
      if(panel==='jobs'){
        assert.equal(await view.locator('img').count(),0);
        await view.locator('summary').first().click();
        assert.match(await view.innerText(),/انتهت المهلة/);
      }
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),panel+' at '+width);
      if([390,1280].includes(width)) await p.locator('#owner-health').screenshot({path:dir+'/'+panel+'-'+width+'.png'});
    }
  }
  assert.match(await view.innerText(),/تعافى/);
  await tab('jobs');
  await p.locator('#oh-filter').selectOption('issue');
  assert.equal(await view.locator('summary').count(),1);
  await p.locator('#oh-query').fill('الشحن');
  assert.equal(await view.locator('summary').count(),1);
  await p.locator('#oh-query').fill('بلاس');
  assert.equal(await view.locator('summary').count(),0);
  await tab('apps'); await p.locator('#oh-app').selectOption('web');
  assert.equal(await view.getByText('فتح مساحة العمل').count(),2);
  await tab('overview'); await p.evaluate(()=>window.partial=true);
  await refresh.click(); await view.waitFor();
  assert.match(await view.innerText(),/تعذّر الحصول على لقطة/);
  assert.doesNotMatch(await view.innerText(),/174763958147/);
  deny=true; await refresh.click();
  await p.locator('#oh-status').filter({hasText:'تعذّر التحقق'}).waitFor();
  assert.equal(await view.innerHTML(),'');
  deny=false;await p.evaluate(()=>{window.partial=false;window.pause=true;});
  await refresh.click();await p.waitForFunction(()=>!!window.release);
  await p.evaluate(()=>{window.authEvent('SIGNED_OUT',null);window.release();});
  await p.waitForLoadState('networkidle');
  assert.equal(await view.innerHTML(),'');assert.ok(await refresh.isDisabled());
  assert.deepEqual(errors,[]);
  console.log('Owner health browser checks passed with isolated fixtures');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
