// The notices of this phone («إشعارات على هذا الهاتف»), inside the notification centre (console-notices.js):
//  · the bar at the foot of the centre that turns them on, and the gear that opens their settings;
//  · the settings: the switch of this device, the kinds and the quiet hours of the account, and what the lock screen shows;
//  · the four steps of an iPhone, which has them only for a console opened from its icon;
//  · the way from a pressed notice to its record or its list (open).
// The switch of the device is the browser's own subscription, on the worker of the console alone (console-push-sw.js). It is said
// to be on only once the server took it. A server without the function shows none of this. Nothing here holds a name or a number.
import {escapeHTML as E} from './console-model.js';
import {button,icon,sheetHead} from './console-views.js';
import {missingFunction,working} from './console-feedback.js';
import {phone,calm} from './console-shell.js';
import {wayTo} from './console-way.js';

const SCOPE='/console',WAIT=15000,OUT=200;
// What this device was told: «on:account» or «later:account». Another account of the same browser starts from the beginning.
const KEPT='naturecare-console-push';
const FOREIGN=/مرتبط بحساب أو جلسة أخرى/,ENDED=/^(PGRST30[0-3]|401)$/;
const kept={get(){try{return localStorage.getItem(KEPT)||'';}catch{return '';}},set(value){try{if(value)localStorage.setItem(KEPT,value);else localStorage.removeItem(KEPT);}catch{/* a browser that keeps nothing asks again */}}};

/* ---------- the address of a pressed notice ---------- */
const NAME=/^[A-Za-z0-9_-]{1,64}$/;
// Where a target of the server stands for one of two things, its notice says which (console-way.js). A pressed one names its section only.
const KIND={teams:'team_request',points:'info'};
/** «/console?open=decisions&id=…» → {target, kind}, or null for an address that is not one. Only identifiers and names of pages are read. */
export function readPush(address){
 let at;try{at=new URL(address,'https://console.invalid');}catch{return null;}
 if(!/^\/console(\.html)?$/.test(at.pathname))return null;
 const target={},said=at.searchParams;
 for(const [from,to] of [['open','route'],['id','id'],['order_id','order_id'],['page','page']])if(NAME.test(said.get(from)??''))target[to]=said.get(from);
 return target.route?{target,kind:KIND[target.route]||''}:null;
}

/* ---------- this browser ---------- */
const apple=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
const installed=()=>navigator.standalone===true||matchMedia('(display-mode:standalone)').matches;
const able=()=>'serviceWorker' in navigator&&'PushManager' in globalThis&&'Notification' in globalThis;
const allowed=()=>able()&&Notification.permission==='granted';
const device=()=>matchMedia('(pointer:coarse)').matches?'هذا الهاتف':'هذا الجهاز';
const whereAllowed=()=>apple()?'السماح من إعدادات iPhone، ضمن إشعارات NatureCare.':installed()?'السماح من إعدادات الجهاز، ضمن إشعارات NatureCare.':'السماح من إعدادات الموقع بجانب عنوان الصفحة.';
const said=words=>Object.assign(Error(words),{own:true});
function bounded(promise,words){
 let timer;return Promise.race([promise,new Promise((_,no)=>{timer=setTimeout(()=>no(said(words)),WAIT);})]).finally(()=>clearTimeout(timer));
}
/** The key of the server as the browser wants it. */
export function keyBytes(key){
 if(typeof key!=='string'||!/^[A-Za-z0-9_-]{20,200}$/.test(key))throw said('مفتاح الإشعارات غير صالح.');
 return Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-key.length%4)%4)),c=>c.charCodeAt(0));
}
const sameKey=(sub,bytes)=>{const own=sub.options?.applicationServerKey;return !own||String(new Uint8Array(own))===String(bytes);};

/* ---------- words and marks ---------- */
// The share mark of an iPhone: an open tray with an arrow out of it. The icons of the console have none.
const SHARE='<svg class="icon push-share" viewBox="0 0 256 256" fill="none" stroke="currentColor" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M88 104H56a8 8 0 0 0-8 8v96a8 8 0 0 0 8 8h144a8 8 0 0 0 8-8v-96a8 8 0 0 0-8-8h-32M128 144V32M92 68l36-36 36 36"/></svg>';
const NEVER='يبقى كل عمل ظاهرًا في المركز وفي الرئيسية.';
const HOURS=Array.from({length:48},(_,i)=>String(i>>1).padStart(2,'0')+(i%2?':30':':00'));
const toggle=(name,label,help='')=>`<label class="offer-toggle push-toggle" data-push-row="${E(name)}"><input type="checkbox" role="switch" data-push="${E(name)}"><span class="offer-toggle-text"><b>${E(label)}</b>${help?`<small>${E(help)}</small>`:''}</span><span class="offer-toggle-track" aria-hidden="true"><i></i></span></label>`;
const failure=part=>`<div class="push-box push-failed" data-push-failed="${part}" role="alert" hidden></div>`;
const box=(title,text,control)=>`${icon('warning-circle')}<p><b>${E(title)}</b><span>${E(text)}</span></p>${control}`;
const again=value=>button('إعادة المحاولة','push-again',value,'secondary','arrows-clockwise');
const hour=(name,label,value)=>`<label class="push-hour"><span>${label}</span><span class="push-select"><select data-push="${name}" aria-label="${name==='from'?'بداية ساعات الهدوء':'نهاية ساعات الهدوء'}">${[...new Set([...HOURS,value])].sort().map(x=>`<option value="${E(x)}">${E(x)}</option>`).join('')}</select>${icon('caret-down')}</span></label>`;
const LOCK=`<figure class="push-lock"><figcaption>هكذا يظهر على شاشة القفل</figcaption>${[['4 طلبات قرار بانتظارك','الآن'],['طلب قبض بانتظارك','منذ ساعة']].map(([line,when])=>`<div class="push-line"><img src="/icons/admin-192.png" alt="" width="36" height="36"><p><b dir="ltr">NatureCare</b><span>${line}</span></p><small>${when}</small></div>`).join('')}
 <p class="push-help">السطر الواحد يفتح سجله. وإن جمع عدة أعمال يفتح قائمتها. القرارات والجولات تبدأ بالأقدم.</p></figure>`;
const STEPS=[['زر المشاركة','في Safari، أو ضمن النقاط الثلاث',SHARE],['إضافة إلى الشاشة الرئيسية','من القائمة التي تفتح','plus'],['فتح NatureCare من الأيقونة','وتسجيل الدخول فيها من جديد','device-mobile'],['«تشغيل»','من مركز الإشعارات','bell']];

const blank=()=>({served:null,settings:null,on:false,busy:'',pressed:false,open:null,wants:new Map(),failed:{},reading:null});

/**
 * rpc(name, args): the console's own call, whose failure is an Error in Arabic · keyUrl, apiKey: the public key of the server ·
 * openSheet(html, {inside}) · user(), session() · failure(error, fallback) · recheck(): the session may have ended ·
 * occupied(): something is typed, ticked or being saved · clear(): closes what is open, after its own question → free ·
 * notices: the centre · openTarget, openOrders, navigate, canRead and state: the ways of console-app.js.
 */
export function createPush({sheet,rpc,keyUrl,apiKey,openSheet,notify,user,session,failure:words,recheck,occupied,clear,notices,openTarget,openOrders,navigate,canRead,state}){
 let m=blank();
 const live=what=>sheet.open?sheet.querySelector(what):null;
 const centre=()=>live('.notice-centre'),settings=()=>live('.push-settings');
 const kinds=main=>(m.settings?.kinds||[]).filter(k=>!!k.main===main);
 // What this device can do now: on, off, blocked by the browser, an iPhone before its icon, or nothing.
 const place=()=>!able()?apple()&&!installed()?'iphone':'none':Notification.permission==='denied'?'blocked':m.on?'on':'off';
 const reason=(error,fallback)=>{
  if(ENDED.test(String(error?.code||''))||error?.status===401)void recheck();
  return error?.own?error.message:words(error,fallback);
 };

 /* ---------- the subscription ---------- */
 async function registration(){
  const reg=await bounded(navigator.serviceWorker.register(new URL('./console-push-sw.js',import.meta.url),{scope:SCOPE,updateViaCache:'none'}),'لم تبدأ خدمة الإشعارات. يلزم التحقق من الاتصال.');
  if(reg.active)return reg;
  const worker=reg.installing||reg.waiting;if(!worker)throw said('لم تبدأ خدمة الإشعارات.');
  await bounded(new Promise((yes,no)=>{
   const look=()=>{if(reg.active||worker.state==='activated')yes();else if(worker.state==='redundant')no(said('لم تبدأ خدمة الإشعارات.'));};
   worker.addEventListener('statechange',look);look();
  }),'لم تبدأ خدمة الإشعارات. يلزم التحقق من الاتصال.');
  return reg;
 }
 async function current(){
  if(!able())return null;
  const reg=await navigator.serviceWorker.getRegistration(SCOPE);
  return reg?.scope===new URL(SCOPE,location.origin).href?reg.pushManager.getSubscription():null;
 }
 async function serverKey(){
  const answer=await bounded(fetch(keyUrl,{headers:{apikey:apiKey}}),'لم يصل رد من خدمة الإشعارات. يلزم التحقق من الاتصال.');
  if(!answer.ok)throw said('خدمة الإشعارات غير متاحة الآن.');
  return keyBytes((await answer.json())?.key);
 }
 async function subscription(){
  const reg=await registration(),was=await reg.pushManager.getSubscription();
  // Without an answer about the key, the subscription that is here goes on as it is.
  const key=await serverKey().catch(error=>{if(was)return null;throw error;});
  if(was&&(!key||sameKey(was,key)))return was;
  await was?.unsubscribe();
  return bounded(reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key}),'لم تستجب خدمة الإشعارات في المتصفح.')
   .catch(error=>{throw error.own?error:said('لم تستجب خدمة الإشعارات في المتصفح. يلزم التحقق من الاتصال.');});
 }
 async function save(){
  const put=sub=>{const {endpoint,keys}=sub.toJSON();if(!endpoint||!keys?.p256dh||!keys.auth)throw said('بيانات الاشتراك من المتصفح غير مكتملة.');
   return rpc('save_admin_push_subscription',{p_endpoint:endpoint,p_p256dh:keys.p256dh,p_auth:keys.auth});};
  const sub=await subscription();
  try{await put(sub);}catch(error){
   // Another account or an ended session holds this address: a new one takes its place, once.
   if(!FOREIGN.test(error?.message||''))throw error;
   await sub.unsubscribe();await put(await subscription());
  }
 }
 // One change of the device at a time. It leaves nothing behind when the account changed meanwhile.
 async function change(doing,run,fallback){
  if(m.busy)return false;
  const mine=m;mine.busy=doing;mine.failed.device='';paint();
  try{await run(mine);return mine===m;}
  catch(error){mine.failed.device=reason(error,fallback);return false;}
  finally{mine.busy='';if(mine===m)paint();}
 }
 async function turnOn(){
  if(m.busy)return;
  if(place()==='iphone')return showSteps();
  if(!able())return;
  m.pressed=true;let refused='';
  const done=await change('on',async mine=>{
   // The browser asks only here, after a press.
   refused=await Notification.requestPermission();if(refused!=='granted')return;
   refused='';await save();if(mine!==m)return;
   mine.on=true;kept.set('on:'+user());
  },'لم يُحفظ التشغيل. يمكن إعادة المحاولة.');
  if(done&&m.on)notify(`الإشعارات مشغّلة على ${device()}.`,{key:'push'});
  // The bar of the centre says it itself.
  else if(refused==='denied'&&settings())notify('المتصفح يمنع الإشعارات. '+whereAllowed(),{kind:'info',key:'push'});
  else if(refused==='default')notify('لم يُسمح بالإشعارات بعد. يسأل المتصفح من جديد عند «تشغيل».',{kind:'info',key:'push'});
 }
 async function turnOff(){
  const done=await change('off',async mine=>{
   const sub=await current();
   if(sub){await rpc('remove_push_subscription',{p_endpoint:sub.endpoint});await sub.unsubscribe();}
   mine.on=false;kept.set('later:'+user());
  },'لم يُحفظ الإيقاف. يمكن إعادة المحاولة.');
  if(done)notify(`الإشعارات متوقفة على ${device()}.`,{key:'push'});
 }

 /* ---------- the settings of the account ---------- */
 function read(){
  return m.reading??=(async mine=>{
   try{const answer=await rpc('admin_push_settings',{});if(mine!==m||!Array.isArray(answer?.kinds))return;mine.served=true;if(!mine.wants.size)mine.settings=answer;}
   // A server without the function, or an account without a section: none of this is there.
   catch(error){if(mine===m&&(missingFunction(error)||error?.code==='PT403'))mine.served=false;}
   finally{mine.reading=null;}
  })(m);
 }
 const valueOf=name=>name.startsWith('kind:')?!!m.settings.kinds.find(k=>'kind:'+k.id===name)?.on:m.settings.quiet[name];
 const partOf=name=>name.startsWith('kind:')?'kinds':'quiet';
 let sending=false;
 // What was pressed waits in `wants` until the server answers, and its switch says so. Only what changed is sent.
 function want(name,value){
  m.wants.set(name,value);m.failed[partOf(name)]='';paint();void send();
 }
 async function send(){
  if(sending)return;sending=true;const mine=m;
  try{
   while(mine===m&&mine.wants.size){
    const part=partOf([...mine.wants.keys()][0]),now=[...mine.wants].filter(([name])=>partOf(name)===part);
    try{
     const picked=Object.fromEntries(now.map(([name,value])=>[name.replace('kind:',''),value]));
     const answer=await rpc('admin_push_settings_save',part==='kinds'?{p_kinds:picked}:{p_quiet:picked});
     if(mine!==m)return;if(!Array.isArray(answer?.kinds))throw Error('');
     mine.settings=answer;for(const [name,value] of now)if(mine.wants.get(name)===value)mine.wants.delete(name);
    }catch(error){
     if(mine!==m)return;
     for(const [name] of now)mine.wants.delete(name);
     mine.failed[part]=reason(error,'لم يُحفظ التغيير. يمكن إعادة المحاولة.');
     // What the server refuses is refused again: there is nothing to send once more.
     mine.failed[part+':retry']=/^PT4/.test(String(error?.code||''))?null:now;
     if(error?.code==='PT403'){await read();if(mine!==m)return;if(mine.served)draw();}
    }
    paint();
   }
  }finally{sending=false;if(m!==mine&&m.wants.size)void send();}
 }

 /* ---------- the bar and the gear of the centre ---------- */
 function bar(){
  const at=place(),failed=m.failed.device;
  if(failed)return {icon:'warning-circle',tone:'amber',title:'تعذّر الحفظ',text:failed,go:'إعادة المحاولة',mark:'arrows-clockwise'};
  if(at==='blocked')return {icon:'warning-circle',tone:'amber',title:'المتصفح يمنع الإشعارات هنا',text:whereAllowed(),go:'إعادة المحاولة',mark:'arrows-clockwise'};
  return {icon:matchMedia('(pointer:coarse)').matches?'device-mobile':'bell',tone:'green',title:`إشعارات على ${device()}`,text:'يصل العمل الجديد والشاشة مقفلة، دون اسم أو مبلغ أو رقم طلب.',go:'تشغيل',mark:'bell'};
 }
 const offered=()=>{const at=place();return m.served&&m.settings.kinds.length>0&&kept.get()!=='later:'+user()&&m.busy!=='again'&&(at==='off'&&(!m.again||m.pressed)||at==='iphone'||at==='blocked'&&m.pressed);};
 function drawBar(){
  const x=bar(),html=`<span class="round-icon ${x.tone}">${icon(x.icon)}</span><p${x.tone==='amber'?' role="alert"':''}><b>${E(x.title)}</b><small>${E(x.text)}</small></p><div>${button('ليس الآن','push-later','','text')}${button(x.go,'push-on','','primary',x.mark)}</div>`;
  let foot=sheet.querySelector(':scope>.push-bar');
  if(!foot){sheet.insertAdjacentHTML('beforeend','<footer class="sheet-footer push-bar is-new"></footer>');foot=sheet.lastElementChild;setTimeout(()=>foot.classList.remove('is-new'),320);}
  if(foot.classList.contains('is-going'))return;
  if(foot.drawn!==x.title+x.text){const held=foot.contains(document.activeElement);foot.free?.();foot.free=null;foot.innerHTML=html;foot.drawn=x.title+x.text;if(held)foot.querySelector('.primary').focus({preventScroll:true});}
  if(m.busy&&!foot.free)foot.free=working(foot.querySelector('.primary'),'جارٍ التشغيل…');else if(!m.busy&&foot.free){foot.free();foot.free=null;}
  foot.querySelector('[data-action="push-later"]').disabled=!!m.busy;
 }
 function dropBar(){
  const foot=sheet.querySelector(':scope>.push-bar');if(!foot||foot.classList.contains('is-going'))return;
  if(foot.contains(document.activeElement))sheet.querySelector('[data-action="push-settings"]')?.focus({preventScroll:true});
  if(calm()){foot.remove();return;}
  foot.classList.add('is-going');foot.inert=true;setTimeout(()=>foot.remove(),OUT);
 }
 function paintCentre(){
  if(m.served===null)return;
  const head=sheet.querySelector(':scope>.sheet-head');
  if(!m.served){head?.querySelector('[data-action="push-settings"]')?.remove();dropBar();return;}
  if(head&&!head.querySelector('[data-action="push-settings"]')){
   const gear=document.createElement('template');gear.innerHTML=button('إعدادات الإشعارات','push-settings','','icon-button push-gear','gear-six');
   head.insertBefore(gear.content.firstElementChild,head.querySelector(':scope>[data-action="close"]'));
  }
  if(offered())drawBar();else dropBar();
 }

 /* ---------- the settings ---------- */
 function card(){
  const at=place(),what=device();
  if(!m.settings.kinds.length&&at!=='on')return '';
  if(at==='blocked')return `<div class="push-box">${box('المتصفح يمنع الإشعارات هنا',whereAllowed(),button('إعادة المحاولة','push-on','','secondary','arrows-clockwise'))}</div>`;
  if(at==='iphone')return `<div class="push-box is-plain">${icon('device-mobile')}<p><b>إشعارات على هذا الهاتف</b><span>يلزم فتح اللوحة من أيقونتها على الشاشة الرئيسية.</span></p>${button('طريقة التشغيل','push-on','','secondary')}</div>`;
  if(at==='none')return `<div class="push-box is-plain">${icon('info')}<p><b>لا يدعم هذا المتصفح الإشعارات</b><span>${apple()?'يلزم نظام iPhone بإصدار 16.4 أو أحدث. ':''}${NEVER}</span></p></div>`;
  return `<div class="push-list push-main">${toggle('device',`إشعارات على ${what}`,`ل${what} وحده`)}</div>`;
 }
 function body(){
  const main=kinds(true),others=kinds(false),open=m.open??=!phone(),{quiet}=m.settings,row=k=>toggle('kind:'+k.id,k.label);
  if(!m.settings.kinds.length)return `<div data-push-slot></div>${failure('device')}<p class="push-none">${icon('bell')}<span>لا إشعارات لأقسام هذا الحساب الآن. تظهر أنواعها هنا بعد إضافة قسم له إشعارات.</span></p>`;
  const list=main.map(row).join('')+(!others.length?'':!main.length?others.map(row).join(''):
   `<button type="button" class="push-more" data-action="push-others" aria-expanded="${open}" aria-controls="push-others"><span>أنواع أخرى</span><b data-push-others></b>${icon('caret-down')}</button><div class="push-fold${open?' is-open':''}" id="push-others"><div class="push-others">${others.map(row).join('')}</div></div>`);
  return `<div data-push-slot></div>${failure('device')}
   <section class="push-set"><h3>ما الذي يصل <small>للحساب كله، على كل أجهزته</small></h3><div class="push-list">${list}</div>${failure('kinds')}</section>
   <section class="push-set"><h3>ساعات الهدوء</h3><div class="push-list">${toggle('on','دون إشعارات ليلًا','يبقى العمل في مركز الإشعارات.')}<div class="push-hours">${hour('from','من',quiet.from)}${hour('to','إلى',quiet.to)}</div></div>${failure('quiet')}</section>${LOCK}`;
 }
 function draw(){const at=settings();if(!at)return;at.innerHTML=body();paintSettings();}
 // The words and the switches as they are now, in place: the focus and the scroll stay. What is written is written as attributes
 // too, because Back brings a window again from its text.
 function paintSettings(){
  const at=settings();if(!at)return;
  // A step back brought the window as it was written: it is drawn from what is known now.
  if(!m.settings)return;
  const slot=at.querySelector('[data-push-slot]'),html=card();
  if(slot.drawn!==html){const held=slot.contains(document.activeElement);slot.innerHTML=html;slot.drawn=html;if(held)slot.querySelector('input,button')?.focus({preventScroll:true});}
  const shown=place();at.querySelector('.push-lock')?.toggleAttribute('hidden',shown==='blocked'||shown==='none');
  for(const row of at.querySelectorAll('[data-push-row]')){
   const name=row.dataset.pushRow,input=row.querySelector('input'),own=name==='device',waits=own?!!m.busy:m.wants.has(name);
   const value=own?m.on:!!valueOf(name);
   input.checked=value;input.toggleAttribute('checked',value);input.setAttribute('aria-busy',String(waits));input.setAttribute('aria-disabled',String(waits));
   row.classList.toggle('is-waiting',waits);
  }
  for(const select of at.querySelectorAll('select')){
   const name=select.dataset.push,value=m.wants.get(name)??m.settings.quiet[name];
   if(![...select.options].some(o=>o.value===value))select.add(new Option(value,value));
   for(const o of select.options)o.toggleAttribute('selected',o.value===value);
   select.value=value;select.disabled=!m.settings.quiet.on;select.setAttribute('aria-busy',String(m.wants.has(name)));
  }
  const others=kinds(false),on=others.filter(k=>k.on).length,count=at.querySelector('[data-push-others]');
  if(count)count.textContent=!on?'متوقفة':on===others.length?'مشغّلة':`${on} من ${others.length} مشغّلة`;
  for(const line of at.querySelectorAll('[data-push-failed]')){
   const part=line.dataset.pushFailed,text=m.failed[part]||'',retry=part==='device'||m.failed[part+':retry'],now=text+!!retry;
   if((line.drawn||'')===(text?now:''))continue;
   line.drawn=text?now:'';line.hidden=!text;line.innerHTML=text?box('تعذّر الحفظ',text,retry?again(part):''):'';
  }
 }
 const paint=()=>{if(centre())paintCentre();else paintSettings();};
 function showSettings(){
  if(!m.settings)return;
  m.failed={};m.open=null;
  openSheet(sheetHead('إعدادات الإشعارات')+'<div class="sheet-body push-settings"></div>',{inside:true});draw();
  // Another device of the account may have changed them since.
  const was=JSON.stringify(m.settings.kinds.map(k=>k.id));
  void read().then(()=>{if(m.settings&&JSON.stringify(m.settings.kinds.map(k=>k.id))!==was)draw();else paintSettings();});
 }
 function showSteps(){
  openSheet(sheetHead('تشغيل الإشعارات على iPhone')+`<div class="sheet-body push-steps"><div class="push-steps-top"><img src="/icons/admin-192.png" alt="" width="72" height="72"><h3>اللوحة على الشاشة الرئيسية أولًا</h3><p>لا يسمح iPhone بالإشعارات إلا للوحة تُفتح من أيقونتها. مرة واحدة فقط.</p></div>
   <ol>${STEPS.map(([title,text,mark],i)=>`<li><b class="push-step" aria-hidden="true">${i+1}</b><p><b>${E(title)}</b><span>${E(text)}</span></p>${mark===SHARE?SHARE:icon(mark)}</li>`).join('')}</ol>
   <p class="push-note">يلزم نظام iPhone بإصدار 16.4 أو أحدث. في الأقدم، ${NEVER}</p></div><footer class="sheet-footer">${button('العودة إلى الإشعارات','record-back','','primary')}</footer>`,{inside:true});
 }

 /* ---------- a pressed notice ---------- */
 // Several of one kind open their list as the work that waits in it stands, from its first page.
 const LISTS={
  decisions:()=>Object.assign(state.captainOps.decisions,{status:'open',offset:0,result:null}),
  followups:()=>Object.assign(state.captainOps.followups,{filter:'postponed',offset:0,result:null}),
  rounds:()=>Object.assign(state.captainOps.rounds,{status:'submitted',captain:'',offset:0,result:null}),
  'captain-requests':()=>Object.assign(state.captainRequests,{status:'pending',kind:'',method:'',captain:'',q:'',offset:0,result:null}),
 };
 function toList(target,kind){
  if(target.route==='orders'&&target.page==='pricing')return openOrders({statuses:['pricing'],sort:'oldest'});
  return LISTS[target.route]?navigate(target.route,{},{ready:LISTS[target.route]}):openTarget(target,{kind});
 }
 async function open(address,{asked=false}={}){
  const said=readPush(address);if(!said)return;
  // Nothing typed is ever left for a notice: it waits in a message until she says so.
  if(!asked&&occupied()){
   notify('فُتحت اللوحة من إشعار الهاتف. ما هو مفتوح هنا باقٍ كما هو.',{kind:'info',key:'push-open',stay:Infinity,action:{label:'فتح الإشعار',run:()=>open(address,{asked:true})}});return;
  }
  const opened=session();if(!await clear()||opened!==session())return;
  const {target,kind}=said,way=wayTo(target,{kind,canRead});
  // One record opens over the centre, and Back finds it there. A list is a section: Back from it brings the centre too.
  if(!way||!way.place)notices.show();
  if(way)await notices.led(()=>way.place&&!target.id?toList(target,kind):openTarget(target,{kind,inside:!way.place}));
 }

 sheet.addEventListener('change',e=>{
  const name=e.target.dataset?.push;if(!name||!settings())return;
  const value=e.target.type==='checkbox'?e.target.checked:e.target.value;
  if(e.target.getAttribute('aria-disabled')==='true'){paintSettings();return;}
  if(name==='device'){paintSettings();void(value?turnOn():turnOff());return;}
  want(name,value);
 });
 // Allowed, or no longer, in the settings of the browser: seen on the way back.
 addEventListener('focus',()=>{if(m.served&&!m.busy)paint();});

 return {
  /** The centre is on the screen, now or again after a step back; or the settings are. */
  async shown(){if(!centre())return paint();if(m.served===null)await read();paint();},
  press(action,value,control){
   if(action==='push-settings')return showSettings();
   if(action==='push-on')return void turnOn();
   if(action==='push-later'){kept.set('later:'+user());m.pressed=false;m.failed.device='';paint();notify('يمكن التشغيل لاحقًا من إعدادات الإشعارات.',{kind:'info',key:'push'});return;}
   if(action==='push-others'){
    m.open=!m.open;control.setAttribute('aria-expanded',String(m.open));settings()?.querySelector('.push-fold')?.classList.toggle('is-open',m.open);return;
   }
   if(action==='push-again'){
    if(value==='device')return void(m.on?turnOff():turnOn());
    const change=m.failed[value+':retry']||[];m.failed[value]='';for(const [name,wanted] of change)m.wants.set(name,wanted);paint();void send();
   }
  },
  open,
  /** At each opening: where this account turned them on, the subscription is saved again, on the worker of this release. */
  async resume(){
   if(!allowed())return;const mark=kept.get();
   if(mark!=='on:'+user()){
    // Another account had them here: its lines stop with it.
    if(mark.startsWith('on:')){kept.set('');await current().then(sub=>sub?.unsubscribe()).catch(()=>{});}
    return;
   }
   m.again=true;
   await change('again',async mine=>{await save();if(mine===m)mine.on=true;},'لم يؤكد الخادم أن الإشعارات مشغّلة هنا.');
  },
  /** Beside the sign-out, which never waits for it: this browser gets no more lines, whatever the server answers. */
  async leave(){
   kept.set('');const sub=await current();if(!sub)return;
   await Promise.allSettled([rpc('remove_push_subscription',{p_endpoint:sub.endpoint}),sub.unsubscribe()]);
  },
  reset(){m=blank();}
 };
}
