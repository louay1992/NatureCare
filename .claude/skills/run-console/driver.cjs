#!/usr/bin/env node
/* Runs and drives the NatureCare console in this container: the real console build, on the repository's whole
 * migration chain in an in-process PostgreSQL (scripts/invest-preview.cjs), with made-up accounts and rows.
 * Loopback only: it never opens production, the preview or any other address.
 *
 *   node driver.cjs up [--plain]     build, start the server in the background, wait until it answers
 *   node driver.cjs down             stop the server that `up` started
 *   node driver.cjs status           what is running, and whether dist/ is older than the sources
 *   node driver.cjs smoke            home, orders, one record and back, on desktop and phone; exit 1 on any fault
 *   node driver.cjs tour [phone]     open every section; one line each, with its faults
 *   node driver.cjs                  read commands from stdin, one per line (`help` lists them)
 */
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),readline=require('node:readline');
const {spawn,spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../../..'),OUT=path.resolve(process.env.RUN_CONSOLE_OUT||path.join(root,'artifacts/run-console'));
const BASE='http://127.0.0.1:8103/console',PID=path.join(OUT,'server.pid'),LOG=path.join(OUT,'server.log');
const PORTS=[8101,8102,8103,54321],PASSWORD='preview-fixture';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
fs.mkdirSync(OUT,{recursive:true});

// ---- the server
const answers=()=>new Promise(r=>{const q=http.get(BASE,x=>{x.resume();r(x.statusCode===200);});q.on('error',()=>r(false));q.setTimeout(2000,()=>{q.destroy();r(false);});});
const ours=()=>{try{const pid=Number(fs.readFileSync(PID,'utf8'));return fs.readFileSync(`/proc/${pid}/cmdline`,'utf8').split('\0').join(' ').includes('run-console/driver.cjs serve')?pid:0;}catch{return 0;}};
// The server reads dist/ on every request, so a rebuild shows on the next load without a restart.
const stale=()=>{
 let built;try{built=fs.statSync(path.join(root,'dist/console.html')).mtimeMs;}catch{return 'dist/ is missing';}
 const newer=['.','console-assets','vendor'].flatMap(d=>fs.readdirSync(path.join(root,d)).map(f=>path.join(d,f))).filter(f=>/\.(js|css|html|svg|json|woff2)$/.test(f)&&fs.statSync(path.join(root,f)).mtimeMs>built);
 return newer.length?`${newer.length} source file(s) newer than dist/: ${newer.slice(0,3).join(', ')}`:'';
};
const build=()=>{const r=spawnSync(process.execPath,[path.join(root,'scripts/build-web.cjs')],{cwd:root,encoding:'utf8'});if(r.status!==0)throw Error('build failed:\n'+r.stdout+r.stderr);};

// 80 orders with their lines, 60 products and 40 teams beside the seeded ones, so lists scroll, page and wrap. Of every ten
// orders two wait for a captain and one is with the captain of the other area, so assigning them does, refuses and asks.
async function dense(s){
 const {db}=s,P=n=>`(array[${n.map(x=>`'${x}'`).join(',')}])`;
 const columns=async t=>(await db.query("select column_name c from information_schema.columns where table_schema='public' and table_name=$1 and is_generated='NEVER' and is_identity='NO' order by ordinal_position",[t])).rows.map(r=>r.c);
 const copy=async(t,over,from)=>{const c=await columns(t);await db.query(`insert into public.${t}(${c.map(x=>`"${x}"`)}) select ${c.map(x=>over[x]??`o."${x}"`)} from ${from}`);};
 // Rows are copies written past the triggers; order numbers are an identity column and count on by themselves.
 await db.exec('begin;set local session_replication_role=replica');
 try{
  const captain=n=>`(select id from public.captains order by phone offset ${n} limit 1)`,mine=(waits,other)=>`case when g%10 in(3,9) then ${waits} when g%10=7 then ${other} else `;
  const status=mine("'new'","'assigned'")+`${P(['new','assigned','in_delivery','delivered','no_answer','delivered'])}[1+g%6] end`,made="now()-g*interval '5 hours'";
  await copy('orders',{id:"md5('order'||g)::uuid",customer_name:P(['سمر الحلبي','مؤسسة الياسمين الدمشقي للعناية الطبيعية','نور الخطيب','هبة قاسم','رنا عيسى','لينا مراد'])+'[1+g%6]',
   customer_phone:"'0933'||lpad(g::text,6,'0')",status,captain_id:mine('null',captain(1))+captain(0)+' end',created_at:made,status_at:made+"+interval '3 hours'",delivered_at:`case when ${status}='delivered' then ${made}+interval '3 hours' end`},
   '(select * from orders order by order_no limit 1) o,generate_series(1,80) g');
  await copy('order_items',{id:"md5('item'||g||o.id)::uuid",order_id:"md5('order'||g)::uuid"},'order_items o,generate_series(1,80) g where o.order_id=(select id from orders order by order_no limit 1)');
  // Postponed: tomorrow (agreed, then only proposed), missed yesterday, in three days, in ten, and over two days.
  await db.exec(`insert into naturecare_private.order_followups(order_id,captain_id,kind,due_at,deliver_from,deliver_to,confirmed,reason,postpone_count)
   select o.id,coalesce(o.captain_id,(select id from public.captains limit 1)),'postpone',t.f-interval '1 hour',t.f,t.u,p.ok,p.why,p.n
   from (values(2,1,14,1,17,true,'customer_request',1),(4,1,18,1,21,false,'no_answer',2),(8,-1,14,-1,17,true,'not_available',1),(10,3,10,3,12,true,'customer_request',3),(14,10,14,10,17,false,'unreachable',1),(16,1,14,3,17,true,'other',1)) p(g,d1,h1,d2,h2,ok,why,n)
   join public.orders o on o.id=md5('order'||p.g)::uuid
   cross join lateral (select date_trunc('day',now() at time zone 'Asia/Damascus') as day) x
   cross join lateral (select (x.day+make_interval(days=>p.d1,hours=>p.h1)) at time zone 'Asia/Damascus' as f,(x.day+make_interval(days=>p.d2,hours=>p.h2)) at time zone 'Asia/Damascus' as u) t`);
  await copy('products',{id:"md5('product'||g)::uuid",name:P(['كريم الورد الدمشقي','زيت الأرغان المغربي للشعر والبشرة','سيروم فيتامين سي','شامبو الغار الحلبي','غسول الشاي الأخضر','كبسولات الكولاجين 60 كبسولة'])+"[1+g%6]||' '||g",price:'g*1000+500'},
   '(select * from products order by id limit 1) o,generate_series(1,60) g');
  await copy('sales_teams',{id:"md5('team'||g)::uuid",team_no:'100+g',name:"'فريق '||"+P(['الياسمين','الورد','الغوطة','بردى','قاسيون','الميدان'])+"[1+g%6]||' '||g",join_code:"'TEAM'||lpad(g::text,4,'0')",code:"'TEAM'||lpad(g::text,4,'0')"},
   '(select * from sales_teams order by team_no limit 1) o,generate_series(1,40) g');
  await db.exec('commit');
 }catch(e){await db.exec('rollback');throw Error('dense rows: '+e.message);}
}
async function serve(plain){
 const s=await require(path.join(root,'scripts/invest-preview.cjs')).start({log:true});
 await s.exclusive(async()=>{
  await s.superuser();
  // The first administrator is also the system's owner, so owner-only screens and functions answer; admin2 is not.
  await s.db.query('insert into subscription_owners(user_id,active) values($1,true) on conflict do nothing',[s.world.uid('admin')]);
  if(!plain)await dense(s);
 });
 console.log('ready '+BASE);
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>s.close().finally(()=>process.exit(0)));
}
async function up(plain){
 if(await answers()){console.log((ours()?'already up: ':'already up (started by someone else, left as it is): ')+BASE);return;}
 if(stale())build();
 const log=fs.openSync(LOG,'w'),child=spawn(process.execPath,[__filename,'serve',...(plain?['--plain']:[])],{cwd:root,detached:true,stdio:['ignore',log,log]});
 fs.writeFileSync(PID,String(child.pid));child.unref();let gone=false;child.once('exit',()=>{gone=true;});
 for(const until=Date.now()+90000;Date.now()<until;await sleep(250)){
  const said=fs.readFileSync(LOG,'utf8');
  if(/^ready /m.test(said)){console.log('up: '+BASE+'  pid '+child.pid+'  log '+LOG);return;}
  if(gone)throw Error(`the server stopped while starting (ports ${PORTS.join(', ')} must be free):\n`+said.trim().split('\n').slice(-6).join('\n'));
 }
 throw Error('the server did not answer in 90 s, see '+LOG);
}
async function down(){
 const pid=ours();
 if(!pid){console.log(await answers()?'a server is up, but this driver did not start it: left alone':'nothing to stop');return;}
 process.kill(pid,'SIGTERM');for(let n=0;n<40&&ours();n++)await sleep(100);
 if(ours())throw Error('pid '+pid+' is still running');
 fs.rmSync(PID,{force:true});console.log('stopped pid '+pid);
}

// ---- the browser
// The one console error the local server always causes: it has no Realtime socket, and the console falls back to timers.
const NOISE=/WebSocket connection to 'ws:\/\/127\.0\.0\.1:54321\/realtime/;
class Console{
 constructor(from){if(from)Object.assign(this,{browser:from.browser,session:from.session});this.role='owner';this.view={w:1440,h:900,phone:false};this.reduced=false;this.cpu=1;this.faults=[];this.missing=new Set();this.absent=new Set();this.shots=0;}
 async context(){
  await this.ctx?.close();this.page=null;
  if(!this.browser){
   const {chromium}=require('playwright'),fixed='/opt/pw-browsers/chromium';
   // Nothing but this machine resolves, so a screen can never reach production, the preview or any other address.
   this.browser=await chromium.launch({...(fs.existsSync(fixed)?{executablePath:fixed}:{}),args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  }
  const {w,h,phone}=this.view;
  this.ctx=await this.browser.newContext({viewport:{width:w,height:h},locale:'ar',serviceWorkers:'block',isMobile:phone,hasTouch:phone,reducedMotion:this.reduced?'reduce':'no-preference',storageState:this.session});
  await this.ctx.addInitScript(()=>{
   const seen=globalThis.__motion=[];
   for(const type of ['animationstart','transitionrun'])document.addEventListener(type,e=>{
    const a=e.target.getAnimations?.({subtree:true}).find(x=>(x.animationName||x.transitionProperty)===(e.animationName||e.propertyName)),t=a?.effect?.getTiming();
    seen.push({name:e.animationName||e.propertyName,on:e.target.tagName.toLowerCase()+(e.target.id?'#'+e.target.id:'')+'.'+String(e.target.className?.baseVal??e.target.className).trim().split(/\s+/)[0]+(e.pseudoElement||''),ms:t?t.delay+'+'+t.duration:'?'});
   },{capture:true});
  });
  const page=this.page=await this.ctx.newPage();page.setDefaultTimeout(10000);
  // `without`: what the database answers for a function whose migration it does not have.
  if(this.absent.size)await page.route(url=>this.absent.has(url.pathname.split('/rpc/')[1]),r=>r.fulfill({status:404,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({code:'PGRST202',message:'Could not find the function in the schema cache'})}));
  const flying=this.flying=new Set();this.quiet=Date.now();
  // A new document drops the old one's requests. The report a page sends as it closes (keepalive, to a function the local
  // server does not have) never reports its end, so Edge Functions are not counted.
  page.on('request',q=>{if(q.isNavigationRequest())flying.clear();if(!q.url().includes('/functions/v1/'))flying.add(q);});for(const over of ['requestfinished','requestfailed'])page.on(over,q=>{flying.delete(q);this.quiet=Date.now();});
  page.on('pageerror',e=>this.faults.push('page error: '+e.message));
  page.on('console',m=>{if(m.type()==='error'&&!NOISE.test(m.text())&&!/^Failed to load resource/.test(m.text()))this.faults.push('console: '+m.text().slice(0,300));});
  page.on('response',r=>{const {pathname}=new URL(r.url());
   // The local server has no Edge Functions, and an /api route gets the site's HTML with a 200, so the screens that need
   // one show their own failure state. That is this server's limit, not the console's fault.
   if(pathname.startsWith('/functions/v1/')||pathname.startsWith('/api/')&&/html/.test(r.headers()['content-type']))this.missing.add(pathname.replace('/functions/v1/',''));else if(r.status()>=400&&!this.absent.has(pathname.split('/rpc/')[1]))this.faults.push(`HTTP ${r.status()} ${pathname}`);});
  if(this.cpu>1){const c=await this.ctx.newCDPSession(page);await c.send('Emulation.setCPUThrottlingRate',{rate:this.cpu});}
 }
 async open(route='home',{reload=true}={}){
  if(!await answers())throw Error('no server: run `up` first');
  const old=stale();if(old){build();console.log('rebuilt dist/ ('+old+')');}
  if(!this.page)await this.context();
  if(!this.session)await this.signIn();
  // A new hash alone keeps the document (and the last section's state), so an open page is reloaded to start clean.
  const fresh=!this.page.url().startsWith(BASE);
  await this.page.goto(BASE+'#'+route);if(!fresh&&reload)await this.page.reload();await this.settled();
 }
 async signIn(){
  const p=this.page;await p.goto(BASE);await p.locator('form input').first().waitFor();
  await p.locator('form input').nth(0).fill((this.role==='owner'?'admin':'admin2')+'@example.test');await p.locator('form input').nth(1).fill(PASSWORD);
  await p.locator('form button[type=submit]').first().click();await p.waitForSelector('#page>*',{timeout:30000});
  this.session=await this.ctx.storageState();await this.context();
 }
 // Drawn, nothing requested for 400 ms, and no skeleton left (Playwright's networkidle answers at once after the first
 // load, so requests are counted here). A dialog that opened by itself is a settled state too.
 async settled(){
  await this.page.waitForSelector('#page>*',{timeout:30000});await sleep(150);
  const busy=()=>this.page.evaluate(()=>!document.querySelector('dialog[open]')&&[...document.querySelectorAll('#page [class*=skeleton],#page [aria-busy=true]')].some(e=>e.getClientRects().length));
  for(const until=Date.now()+12000;this.flying.size||Date.now()-this.quiet<400||await busy();await sleep(50))
   if(Date.now()>until){this.faults.push('still loading after 12 s'+(this.flying.size?': '+[...this.flying].slice(0,3).map(q=>new URL(q.url()).pathname).join(', '):''));return;}
  await sleep(300);
 }
 at(selector){return this.page.locator(selector).locator('visible=true').first();}
 async shot(name,selector){
  const file=path.join(OUT,(name||'shot-'+(++this.shots))+'.png');
  if(selector==='full')await this.page.screenshot({path:file,fullPage:true});else if(selector)await this.at(selector).screenshot({path:file});else await this.page.screenshot({path:file});
  return file;
 }
 // What sticks out of the page, or out of an open dialog, without a scroller of its own around it. It measures against
 // clientWidth: on a phone innerWidth grows with the content, so a page that is too wide would look right.
 overflow(){return this.page.evaluate(()=>{
  const wide=document.documentElement.clientWidth,name=e=>e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+[...e.classList].slice(0,2).map(c=>'.'+c).join(''),said=[];
  for(const scope of [document.querySelector('#main'),...document.querySelectorAll('dialog[open]')].filter(Boolean)){
   const dialog=scope.matches('dialog'),box=dialog?scope.getBoundingClientRect():{left:0,right:wide},out=[];let most=0;
   for(const e of [scope,...scope.querySelectorAll('*')]){
    if(e.closest('dialog')!==(dialog?scope:null)||!e.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue;
    const b=e.getBoundingClientRect(),by=Math.max(b.right-box.right,box.left-b.left,dialog&&e===scope?Math.max(b.right-wide,-b.left):0);
    if(b.width<2||b.height<2||by<=1)continue;
    let up=e,inside=false;while(up!==scope&&(up=up.parentElement)&&up!==scope)if(getComputedStyle(up).overflowX!=='visible'){inside=true;break;}
    if(inside)continue;
    most=Math.max(most,by);if(out.length<3&&!out.some(x=>x.e.contains(e)))out.push({e,by});
   }
   if(out.length)said.push(`${Math.round(most)}px wider than ${dialog?name(scope):'the screen'} (${out.map(x=>name(x.e)).join(', ')})`);
  }
  return said.join('; ');
 });}
 alerts(){return this.page.evaluate(()=>[...document.querySelectorAll('#page :is([role=alert],.page-failure)')].filter(e=>e.getClientRects().length).map(e=>e.innerText.trim().replace(/\s+/g,' ').slice(0,90)).filter(Boolean)).catch(()=>[]);}
 routes(){return this.page.evaluate(()=>[...new Set([...document.querySelectorAll('#sidebar a.nav-item')].filter(a=>!a.hidden).flatMap(a=>a.dataset.routes?.split(' ')||[a.hash.slice(1)]))]);}
 take(){const f=[...new Set(this.faults)];this.faults=[];return f;}
 takeMissing(){const m=[...this.missing];this.missing.clear();return m;}
 async close(){await this.browser?.close();}
}

// ---- commands, one per line
const c=new Console();
const need=()=>{if(!c.page)throw Error('open a section first');return c.page;};
const again=async()=>{if(!c.page)return;const at=new URL(c.page.url()).hash.slice(1);await c.context();await c.open(at||'home');};
const COMMANDS={
 open:['<route>','load a section (home, orders, catalogue…) and wait until it has settled',async a=>{await c.open(a||'home');return c.page.title();}],
 sections:['','the routes this account can open',async()=>{if(!c.page)await c.open('home');return (await c.routes()).join(' ');}],
 desktop:['[w] [h]','desktop view, 1440 × 900 by default',async a=>{const [w,h]=a.split(/\s+/).map(Number);c.view={w:w||1440,h:h||900,phone:false};await again();}],
 phone:['[w] [h]','touch phone view, 390 × 844 by default',async a=>{const [w,h]=a.split(/\s+/).map(Number);c.view={w:w||390,h:h||844,phone:true};await again();}],
 as:['owner|admin','who signs in: the system owner (default) or another administrator',async a=>{if(!['owner','admin'].includes(a))throw Error('owner or admin');c.role=a;c.session=undefined;await again();}],
 reduced:['on|off','the system\'s reduced-motion setting',async a=>{c.reduced=a==='on';await again();}],
 without:['<function…>|none','the server without these functions, as before their migration',async a=>{c.absent=new Set(a==='none'?[]:a.split(/\s+/).filter(Boolean));await again();}],
 slow:['<n>','slow the processor n times, 1 = normal',async a=>{c.cpu=Number(a)||1;await again();}],
 click:['<selector>','first visible match; Playwright selectors, so text=طلب جديد works',async a=>{need();await c.at(a).click();await sleep(300);}],
 hover:['<selector>','move the pointer over it',async a=>{need();await c.at(a).hover();await sleep(300);}],
 fill:['<selector> => <text>','replace a field\'s text',async a=>{need();const [s,...t]=a.split(' => ');if(!t.length)throw Error('fill <selector> => <text>');await c.at(s).fill(t.join(' => '));await sleep(300);}],
 press:['<key>','Escape, Control+k, Tab…',async a=>{await need().keyboard.press(a);await sleep(300);}],
 type:['<text>','type into the focused field',async a=>{await need().keyboard.type(a,{delay:30});await sleep(300);}],
 wait:['<selector>','until it is visible, 10 s',async a=>{need();await c.at(a).waitFor();}],
 settle:['','until requests and skeletons are done',async()=>{need();await c.settled();}],
 back:['','the browser\'s Back',async()=>{await need().goBack();await c.settled();}],
 text:['[selector]','its text, or the page\'s',async a=>{need();return (await c.at(a||'#main').innerText()).replace(/\n{2,}/g,'\n');}],
 count:['<selector>','how many visible matches',async a=>{need();return c.page.locator(a).locator('visible=true').count();}],
 eval:['<js>','an expression in the page, printed as JSON',async a=>JSON.stringify(await need().evaluate(a))],
 shot:['[name] [selector|full]','screenshot of the screen, one element, or the full page',async a=>{need();const [n,...s]=a.split(/\s+/);return c.shot(n,s.join(' '));}],
 overflow:['','what is wider than the screen',async()=>{need();return await c.overflow()||'none';}],
 motion:['','animations and transitions started since the last `motion`',async()=>{const m=await need().evaluate(()=>globalThis.__motion.splice(0));const n=new Map();for(const x of m){const k=`${x.name}  ${x.ms} ms  ${x.on}`;n.set(k,(n.get(k)||0)+1);}return [...n].map(([k,v])=>k+(v>1?'  ×'+v:'')).join('\n')||'none';}],
 faults:['','page errors, console errors and failed requests since the last `faults`',async()=>[...c.take(),...c.takeMissing().map(x=>'(not in the local server: '+x+')')].join('\n')||'none'],
 help:['','this list',async()=>Object.entries(COMMANDS).map(([k,[a,d]])=>'  '+(k+' '+a).padEnd(32)+d).join('\n')],
};
async function repl(){
 const tty=process.stdin.isTTY;let failed=false;
 const rl=readline.createInterface({input:process.stdin,output:process.stdout,terminal:!!tty,prompt:'console> '});
 if(tty){console.log('`help` lists the commands, `quit` ends');rl.prompt();}
 for await(const raw of rl){
  const line=raw.trim();if(!line||line.startsWith('#')){if(tty)rl.prompt();continue;}
  if(line==='quit')break;
  const cut=line.search(/\s/),name=cut<0?line:line.slice(0,cut),rest=cut<0?'':line.slice(cut).trim();
  if(!tty)console.log('> '+line);
  try{const f=COMMANDS[name];if(!f)throw Error('unknown command, try help');const out=await f[2](rest);if(out!==undefined&&out!=='')console.log(out);else if(tty)console.log('ok');}
  catch(e){console.log('FAILED '+e.message.split('\n')[0]);
   // A piped script stops at its first failure, with a picture of the moment.
   if(!tty){failed=true;if(c.page)console.log(await c.shot('failed').catch(()=>''));break;}}
  if(tty)rl.prompt();
 }
 const left=c.take();if(left.length)console.log('faults:\n'+left.join('\n'));
 await c.close();process.exitCode=failed?1:0;
}

// ---- checks
const report=(name,faults)=>{console.log((faults.length?'FAIL ':'ok   ')+name+(faults.length?'\n       '+faults.join('\n       '):''));return faults.length;};
// The console's main journey (the brief in CLAUDE.md): home, orders, one record, back to the same place.
async function journey(phone){
 const d=new Console(),tag=phone?'phone':'desktop';if(phone)d.view={w:390,h:844,phone:true};let bad=0;
 const step=async(name,run)=>{let said=[];try{await run();}catch(e){said=[e.message.split('\n')[0]];}
  const over=d.page&&await d.overflow().catch(()=>'');said.push(...d.take(),...(over?[over]:[]));
  if(d.page)await d.shot(`smoke-${tag}-${name}`);bad+=report(`${tag} ${name}`,said);return !said.length;};
 const row=phone?'#page button.order-card':'#page tbody tr';
 if(await step('1-home',()=>d.open('home'))&&await step('2-orders',async()=>{await d.open('orders');await d.at(row).waitFor();}))
  if(await step('3-record',async()=>{await d.page.locator(row).locator('visible=true').nth(6).click();await d.at('#sheet[open] .sheet-body').waitFor();await d.settled();}))
   await step('4-back',async()=>{await d.page.goBack();await d.page.waitForFunction(()=>!document.querySelector('#sheet[open]'));await d.at(row).waitFor();});
 await d.close();return bad;
}
async function smoke(){
 if(!await answers())throw Error('no server: run `up` first');
 const bad=(await Promise.all([journey(false),journey(true)])).reduce((a,b)=>a+b);
 console.log(bad?bad+' fault(s)':'all good','  screenshots '+OUT+'/smoke-*.png');process.exitCode=bad?1:0;
}
// Every section the sidebar lists, three pages at a time (the database behind them answers one request at a time).
async function tour(phone){
 const first=new Console();if(phone)first.view={w:390,h:844,phone:true};
 await first.open('home');const list=await first.routes(),left=[...list];let bad=0;
 const walk=async d=>{for(let route;(route=left.shift());){
  let said=[];d.take();d.takeMissing();const from=Date.now();
  try{await d.open(route,{reload:false});}catch(e){said=[e.message.split('\n')[0]];}
  const over=await d.overflow().catch(()=>'');said.push(...d.take(),...(over?[over]:[]));const missing=d.takeMissing(),alerts=await d.alerts();
  await d.shot(`tour-${phone?'phone':'desktop'}-${route}`).catch(()=>{});
  bad+=report(`${route}  ${((Date.now()-from)/1000).toFixed(1)}s`+(alerts.length?'  says: '+alerts.join(' | '):'')+(missing.length?'  (not in the local server: '+missing.join(', ')+')':''),said);}};
 const more=[1,2].map(()=>Object.assign(new Console(first),{view:first.view}));
 await Promise.all([first,...more].map(walk));
 await first.close();
 console.log(`${list.length} sections, ${bad} fault(s)  screenshots ${OUT}/tour-*.png`);process.exitCode=bad?1:0;
}

module.exports={Console,up,down,answers,BASE,OUT};
if(require.main===module)(async()=>{
 const [cmd,arg]=process.argv.slice(2);
 if(cmd==='serve')return serve(arg==='--plain');
 if(cmd==='up')return up(arg==='--plain');
 if(cmd==='down')return down();
 if(cmd==='status'){console.log(await answers()?`up: ${BASE}${ours()?'  pid '+ours():'  (not started by this driver)'}`:'down');console.log(stale()||'dist/ is up to date');return;}
 if(cmd==='smoke')return smoke();
 if(cmd==='tour')return tour(arg==='phone');
 if(!cmd)return repl();
 throw Error('unknown: '+cmd+' (up, down, status, smoke, tour, or no argument for commands on stdin)');
})().catch(e=>{console.error(e.message);process.exit(1);});
