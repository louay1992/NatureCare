// The console's kept lists in a browser (console-kept.js), against the real SQL on the real migration chain: what is
// downloaded on the next visit and after a change, that the page shows the server's answer of now and nothing before it,
// what the browser stores and when it is erased, and a server without the companions.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const {bootstrap,claims,seedAccount,userId}=require('./database-fixture.cjs');
const SHOTS=process.env.SHOTS;

// The Supabase client's stand-in: the session lives in localStorage as the real one does, the list functions and the
// access check are the database's own, and every other read is an empty list.
const REAL=['my_access','admin_products','commerce_admin_data','admin_catalogue','admin_products_sync','commerce_admin_data_sync','admin_catalogue_sync'];
const SYNCS=REAL.filter(name=>name.endsWith('_sync'));
const fixture=`
const KEY='qa-session',read=()=>JSON.parse(localStorage.getItem(KEY)||'null');
const none=()=>{const q={then:(ok,no)=>Promise.resolve({data:[],error:null}).then(ok,no)};for(const k of ['select','order','limit','range','eq','in','gte','lte','is','not','or'])q[k]=()=>q;return q;};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session:read()},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),startAutoRefresh(){},stopAutoRefresh(){},
  signOut:async()=>{localStorage.removeItem(KEY);return {error:null};}},
 from:none,storage:{from:()=>({getPublicUrl:()=>({data:{publicUrl:''}})})},functions:{invoke:async()=>({data:null,error:{message:'blocked'}})},
 rpc:(name,args={})=>{
  if(name==='subscription_access')return Promise.resolve({data:{schema:1,allowed:true,configured:false},error:null});
  if(name==='commerce_operations_summary')return Promise.resolve({data:{waiting:[],waiting_count:0,reservations:[]},error:null});
  if(!${JSON.stringify(REAL)}.includes(name)){const q=Promise.resolve({data:[],error:null});q.order=()=>q;q.range=()=>q;return q;}
  return fetch('/__rpc/'+name,{method:'POST',body:JSON.stringify({args,email:read()?.user.email})}).then(r=>r.json());
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q,unsubscribe(){}};return q;},removeChannel:async()=>{},removeAllChannels:async()=>{}
})};`;

(async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 let server,browser;
 try{
  await bootstrap(db);
  const [ADMIN,SECOND,STAFF]=['admin@example.test','second@example.test','staff@example.test'];
  for(const [email,perms] of [[ADMIN,null],[SECOND,null],[STAFF,['console:catalogue:read']]]){
   await seedAccount(db,email);
   await db.query('insert into public.admins(email,auth_user_id,perms) values($1,$2,$3)',[email,userId(email),perms]);
  }
  await db.exec(`insert into public.products(id,name,price,active,app_published,summary)
   select md5('p'||i)::uuid,'منتج '||lpad(i::text,4,'0'),100+i,true,true,'ملخص' from generate_series(1,400) i`);
  let legacy=false,hold=null,queue=Promise.resolve();
  const calls=[];
  const answer=async(name,{args,email})=>{
   const sync=name.endsWith('_sync');
   if(legacy&&sync)return {data:null,error:{code:'PGRST202',message:'Could not find the function public.'+name+' in the schema cache'}};
   await db.exec('reset role');
   await db.query("select set_config('request.path',$1,false),set_config('request.method','POST',false),set_config('request.jwt.claims',$2,false)",['/rpc/'+name,claims(email,userId(email))]);
   await db.exec('set role authenticated');
   try{
    const sql=name==='admin_products'?"select coalesce(json_agg(p),'[]') r from admin_products() p":`select ${name}(${sync?'$1':''}) r`;
    return {data:(await db.query(sql,sync?[args.p_known==null?null:JSON.stringify(args.p_known)]:[])).rows[0].r,error:null};
   }catch(error){return {data:null,error:{code:error.code,message:error.message}};}
   finally{await db.exec('reset role');}
  };
  const root=path.resolve('dist'),types={'.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.html':'text/html; charset=utf-8'};
  server=http.createServer(async(req,res)=>{
   const pathname=new URL(req.url,'http://localhost').pathname;
   if(pathname.startsWith('/__rpc/')){
    let body='';for await(const chunk of req)body+=chunk;
    const name=pathname.slice(7),asked=JSON.parse(body);
    if(hold&&name.endsWith('_sync'))await hold;
    // One connection: one read at a time, as whoever asks.
    const text=JSON.stringify(await(queue=queue.then(()=>answer(name,asked))));
    calls.push({name,held:asked.args.p_known!=null,bytes:text.length});
    res.setHeader('content-type','application/json');return res.end(text);
   }
   if(pathname==='/blank'){res.setHeader('content-type','text/html');return res.end('<!doctype html>');}
   const file=path.join(root,pathname==='/console'?'/console.html':pathname);
   try{const bytes=await fs.readFile(file);res.setHeader('content-type',types[path.extname(file)]||'application/octet-stream');res.end(bytes);}
   catch{res.statusCode=404;res.end('not found');}
  });
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:900}}),errors=[];
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  const rows=page.locator('#page tr[data-row-product]');
  const loaded=()=>page.waitForFunction(()=>/آخر تحديث/.test(document.getElementById('sync-label')?.textContent||''));
  const taken=()=>Object.fromEntries(calls.splice(0).filter(c=>c.name!=='my_access').map(c=>[c.name,c]));
  // What the browser stores, read from another page of the origin while the console is closed or open.
  const stored=()=>page.evaluate(async()=>{
   if(!(await indexedDB.databases()).some(d=>d.name==='naturecare-console'))return [];
   const db=await new Promise((ok,no)=>{const r=indexedDB.open('naturecare-console');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
   const all=await new Promise((ok,no)=>{const r=db.transaction('kept').objectStore('kept').getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
   db.close();
   return all.map(e=>({key:e.key,owner:e.owner,extractable:e.cryptoKey?.extractable,fields:Object.keys(e).sort().join(),
    readable:e.body?/products|marks|texts/.test(new TextDecoder('latin1').decode(e.body)):null}));
  });
  const until=async(what,check)=>{for(let i=0;i<60;i++){if(check(await stored()))return;await page.waitForTimeout(200);}assert.fail(what);};
  const keptAll=()=>until('the lists are kept',all=>all.length===4);
  const open=async email=>{
   await page.goto(origin+'/blank');
   await page.evaluate(email=>localStorage.setItem('qa-session',JSON.stringify({user:{id:'user-'+email,email},access_token:email})),email);
   await page.goto(origin+'/console#catalogue');
  };

  // First visit: each list whole, then kept, encrypted under this account.
  await open(ADMIN);await rows.first().waitFor();await loaded();
  let seen=taken();
  for(const name of SYNCS)assert.equal(seen[name]?.held,false,name);
  assert.deepEqual(Object.keys(seen).filter(n=>!n.endsWith('_sync')),[],'no whole read beside them');
  const whole=seen.admin_catalogue_sync.bytes;
  assert.ok(whole>100000);
  await keptAll();
  const disk=await stored();
  assert.deepEqual(disk.map(e=>e.key).sort(),['catalogue','commerce','owner','products']);
  assert.equal(disk.find(e=>e.key==='owner').extractable,false,'the key cannot be read out of the browser');
  assert.ok(disk.filter(e=>e.key!=='owner').every(e=>e.readable===false&&e.fields==='body,iv,key'),JSON.stringify(disk));

  // The next visit: nothing on the page before the server has answered, then the same lists from a few bytes.
  let release;hold=new Promise(done=>{release=done;});
  await open(ADMIN);await page.locator('#page').waitFor();await page.waitForTimeout(900);
  assert.equal(await rows.count(),0,'what is kept is not shown by itself');
  release();hold=null;
  await rows.first().waitFor();await loaded();
  seen=taken();
  for(const name of SYNCS){assert.equal(seen[name].held,true,name);assert.ok(seen[name].bytes<900,name+' '+seen[name].bytes);}
  if(SHOTS)await page.screenshot({path:path.join(SHOTS,'console-catalogue.png')});

  // A change made elsewhere is there after a refresh, in its place, and only its part travelled.
  await db.exec(`reset role;update public.products set price=98765 where name='منتج 0001';
   insert into public.products(name,price,active,app_published) values('منتج 0000 جديد',55,true,true);delete from public.products where name='منتج 0003'`);
  await page.locator('[data-action="refresh"]:visible').first().click();
  await rows.filter({hasText:'منتج 0000 جديد'}).waitFor();
  assert.match(await rows.first().innerText(),/منتج 0000 جديد/,'in the server\'s order');
  assert.match(await rows.filter({hasText:'منتج 0001'}).first().innerText(),/98,?765|٩٨٬?٧٦٥/);
  assert.equal(await rows.filter({hasText:'منتج 0003'}).count(),0);
  await loaded();
  seen=taken();
  assert.ok(seen.admin_catalogue_sync.held&&seen.admin_catalogue_sync.bytes<whole/8,JSON.stringify(seen));

  // Signing out erases what was kept; the next administrator starts from nothing.
  await keptAll();
  await page.evaluate(()=>{const b=document.createElement('button');b.dataset.action='logout';document.getElementById('page').append(b);b.click();});
  // The console opens its sign-in page anew once the session is closed.
  await Promise.all([page.waitForEvent('load'),page.locator('#confirm').getByRole('button',{name:'تسجيل الخروج'}).click()]);
  await page.locator('#login-form').waitFor();
  await until('signing out erases',all=>all.length===0);
  taken();await page.evaluate(()=>localStorage.clear());
  await open(SECOND);await rows.first().waitFor();await loaded();
  assert.equal(taken().admin_catalogue_sync.held,false);
  await keptAll();
  assert.equal((await stored()).find(e=>e.key==='owner').owner,'user-'+SECOND);

  // That session ends without a sign-out and a telecom broker signs in, whom the server refuses even the access check
  // (the check the API runs before any request, asked here as it is): the administrator's lists and their key are gone.
  const BROKER='broker@example.test';
  await seedAccount(db,BROKER);
  await db.query(`insert into naturecare_private.telecom_members(provider_id,user_id,email,name,status,invited_by,expires_at)
   select id,$1,$2,'وسيط الاختبار','active',$3,now()+interval '1 day' from naturecare_private.telecom_providers limit 1`,[userId(BROKER),BROKER,userId(ADMIN)]);
  await db.query("select set_config('request.path','/rpc/my_access',false),set_config('request.jwt.claims',$1,false)",[claims(BROKER,userId(BROKER))]);
  await db.exec('set role authenticated');
  const refusal=await db.query('select enforce_subscription_request()').then(()=>null,e=>({code:e.code,message:e.message}));
  await db.exec('reset role');
  assert.equal(refusal?.message,'TELECOM_SCOPE');
  const refuse=route=>route.fulfill({json:{data:null,error:refusal}});
  await context.route('**/__rpc/my_access',refuse);
  await open(BROKER);await page.locator('#login-form').waitFor();
  await until('another account signed in',all=>all.length===0);
  await context.unroute('**/__rpc/my_access',refuse);
  await open(SECOND);await rows.first().waitFor();await loaded();await keptAll();taken();

  // An account that is one section's staff: erased, and read whole by the name its access is bound to.
  await open(STAFF);await rows.first().waitFor();
  assert.deepEqual(Object.keys(taken()),['admin_catalogue']);
  await until('no longer a full administrator',all=>all.length===0);

  // A server that does not have the companions yet: whole, as before.
  legacy=true;await open(ADMIN);await rows.first().waitFor();await loaded();
  seen=taken();
  for(const name of ['admin_catalogue','admin_products','commerce_admin_data'])assert.ok(seen[name]?.bytes>300,name);
  assert.deepEqual(errors,[]);
  console.log('PASS console kept lists: a whole first visit, a few bytes on the next, nothing shown before the server, a change on refresh in its place, encrypted and erased on sign-out, another account and section staff, an older server');
 }finally{await browser?.close();server?.close();await db.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
