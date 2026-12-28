// Real console, synthetic owner session, no cloud traffic.
const {chromium}=require('playwright')
const {generateKeyPairSync}=require('node:crypto')
const assert=require('node:assert/strict')
const http=require('node:http'), fs=require('node:fs'),path=require('node:path')
const jwk=generateKeyPairSync('rsa',{modulusLength:3072}).publicKey.export({format:'jwk'})
const server=http.createServer((req,res)=>{
 const file=path.resolve('.',new URL(req.url,'http://localhost').pathname.slice(1))
 const type={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.ttf':'font/ttf','.webp':'image/webp','.png':'image/png'}[path.extname(file)]
 if(!file.startsWith(process.cwd()+path.sep)||!type||!fs.existsSync(file)){res.writeHead(404);res.end();return}
 res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});res.end(fs.readFileSync(file))
})
function setup(jwk){
 const now=new Date().toISOString(),key='naturecare-production/2026/12/18/20261218T020000Z-0123456789abcdef0123456789abcdef.tar.gz.age'
 const base={object_key:key,created_at:now,last_seen_at:now,state:'verified',verified:true,files:3504,buckets:8,size_bytes:714562111,sha256:'f'.repeat(64),origin:'schedule'}
 const files=[base,{...base,state:'missing',verified:false,files:null,previous_count:1,previous_bytes:714562111,origin:'historical',object_key:'<img src=x onerror=alert(1)>'}]
 const jobs=[{id:'one',action:'download',origin:'owner',status:'succeeded',created_at:now,download:{url:'https://example.test/invalid',expires_at:'2099-12-01'}},
 {id:'two',action:'verify',origin:'owner',status:'queued',created_at:now,cancellable:true}]
 window.calls=[];window.strong=true
 const answer=data=>Promise.resolve({data,error:null})
 window.supabase={createClient:()=>({
  auth:{getSession:()=>answer({session:{user:{id:'user',email:'owner@example.test'},access_token:'fixture'}}),onAuthStateChange(){},stopAutoRefresh(){},mfa:{listFactors:()=>answer({totp:[{id:'a',status:'verified'}]})}},
  from:()=>{const q={then:(ok,err)=>answer([]).then(ok,err)};for(const k of ['select','order','limit','range','eq','in','is','neq','not'])q[k]=()=>q;return q},
  rpc:(name,args)=>{
   window.calls.push({name,args})
   if(name==='my_access')return answer({role:'full',is_owner:!location.search,perms:[]})
   if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false})
   if(name==='owner_has_strong_session')return answer(window.strong)
   if(name==='commerce_admin_data')return answer({categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}})
   if(name==='owner_backup_dashboard')return answer(window.broken?null:{summary:{verified:1,bytes:base.size_bytes,latest:now,missing:1},
    plan:{every_hours:24,at_minute:300,next_due:now,revision:0},worker:{last_seen_at:now,last_success_at:now},transport_key:{id:'transport',jwk},
    checked_at:now,pending:1,page_size:20,...(window.olderSearch&&/[٠-٩]/.test(args.p_query)?{total:0,rows:[]}:{total:2,rows:args.p_tab==='files'?files:jobs})})
   if(name.startsWith('owner_'))return answer({id:'job'})
   return answer([])
  }
 })}
}
;(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const origin='http://127.0.0.1:'+server.address().port
 const browser=await chromium.launch({executablePath:process.env.NC_CHROMIUM||undefined})
 try{
  const p=await browser.newPage({serviceWorkers:'block'}), errors=[]
  p.setDefaultTimeout(6000)
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/*',r=>!r.request().url().startsWith(origin+'/')?r.abort():r.request().url().endsWith('/vendor/supabase.js')?
    r.fulfill({contentType:'text/javascript',body:'('+setup+')('+JSON.stringify(jwk)+')'}):r.continue())
  const act=(name,i=0)=>p.locator('[data-bc="'+name+'"]').nth(i).click()
  const submit=()=>p.locator('.bc dialog form button').click()
  const waitWrite=action=>p.waitForFunction(a=>window.calls.some(c=>c.args?.p_action===a),action)
  await p.goto(origin+'/console.html#backups')
  await p.locator('.bc table').waitFor()
  assert.equal(await p.locator('a.nav-item[href$="#backups"]').count(),1)
  await p.evaluate(()=>document.fonts.ready)
  const shot=async label=>{if(process.env.NC_SHOTS)await p.screenshot({path:process.env.NC_SHOTS+'/'+label+'.png',animations:'disabled'})}
  for(const width of [1440,1024,768,390,320]){
   await p.setViewportSize({width,height:930})
   for(const style of ['modern','minimal','dark','glass'])for(const density of ['comfortable','compact']){
    await p.evaluate(([s,d])=>{document.documentElement.dataset.ncStyle=s;document.documentElement.dataset.ncDensity=d;
      document.querySelector('.workspace').classList.toggle('compact',d==='compact')},[style,density])
    const fit=()=>p.evaluate(()=>[...document.querySelectorAll('.bc,.bc-panel,.bc-results,.bc dialog[open]')].every(e=>e.scrollWidth<=e.clientWidth+1)&&document.documentElement.scrollWidth<=innerWidth)
    assert.ok(await fit(),'overflow '+width+' '+style+' '+density)
    if(density==='comfortable'&&style==='modern'){await p.evaluate(()=>window.scrollTo(0,0));await shot('archive-'+width)}
    await act('detail');assert.ok(await fit(),'dialog '+width)
    if(style==='dark'&&density==='comfortable')await shot('detail-'+width)
    await p.keyboard.press('Escape')
   }
  }
  await act('detail',1)
  assert.equal(await p.locator('.bc dialog img,.bc [data-bc=restore]').count(),0)
  await act('previous');await submit();await waitWrite('previous')
  await act('files')
  await p.fill('.bc input[type=search]','٢٠٢٦')
  // The server reads the digits as they were typed; an older one that finds nothing is asked once more in Latin digits.
  const asked=()=>p.evaluate(()=>window.calls.filter(c=>c.args?.p_query).map(c=>c.args.p_query))
  await p.waitForFunction(()=>window.calls.some(c=>c.args?.p_query==='٢٠٢٦'))
  await p.locator('.bc-results [data-bc=detail]').first().waitFor();assert.deepEqual(await asked(),['٢٠٢٦'])
  await act('clear');await p.evaluate(()=>{window.olderSearch=true;window.calls=[]})
  await p.fill('.bc input[type=search]','٢٠٢٦')
  await p.waitForFunction(()=>window.calls.some(c=>c.args?.p_query==='2026'))
  await p.locator('.bc-results [data-bc=detail]').first().waitFor();assert.deepEqual(await asked(),['٢٠٢٦','2026'])
  await p.evaluate(()=>{window.olderSearch=false})
  await act('clear')
  await act('detail');await act('history')
  await p.waitForFunction(()=>window.calls.some(c=>c.args?.p_file?.startsWith('naturecare-production')))
  // The way to the health of the system is the only link: a file is given by its own button, never by an address on the page.
  assert.deepEqual(await p.locator('.bc a').evaluateAll(all=>all.map(a=>a.getAttribute('href'))),['/owner#owner-health'])
  await act('detail',1);await act('cancel');await submit();await waitWrite('cancel')
  await p.evaluate(()=>window.strong=false)
  await act('create');await submit();await p.locator('#owner-mfa-dialog').waitFor()
  assert.equal(await p.evaluate(()=>window.calls.some(c=>c.args?.p_action==='create')),false)
  await p.click('#owner-mfa-cancel');await act('close');await p.evaluate(()=>window.strong=true)
  await act('plan');await p.selectOption('.bc [name=hours]','12');await submit();await waitWrite('schedule')
  await act('detail');await act('verify');await submit();await waitWrite('verify')
  await act('files');await act('detail');await act('restore')
  await p.setInputFiles('.bc input[type=file]',{name:'sample.age',mimeType:'text/plain',buffer:Buffer.from('AGE-SECRET-KEY-1'+'A'.repeat(58))})
  await p.fill('.bc input[name=word]','استعادة');await submit();await waitWrite('restore')
  const call=await p.evaluate(()=>window.calls.find(c=>c.args?.p_action==='restore'))
  assert.ok(call.args.p_encrypted_identity.length>300&&!JSON.stringify(call).includes('AGE-SECRET'))
  await p.evaluate(()=>window.broken=true);await act('reload');await p.locator('.bc [role=alert]').first().waitFor()
  assert.equal(await p.locator('.bc table').count(),0)
  await p.goto(origin+'/console.html?staff#backups');await p.locator('.workspace').waitFor()
  assert.equal(await p.locator('.bc,a.nav-item[href$="#backups"]').count(),0)
  assert.ok(!await p.evaluate(()=>window.calls.some(c=>c.name==='owner_backup_dashboard')))
  assert.deepEqual(errors,[])
  console.log('Backup center passed at 5 widths, 4 styles, 2 densities, including role isolation, MFA, key encryption and recovery from read failure.')
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>server.close())
