import {escapeHTML as E} from './console-model.js';
import {autoPrice,priceRule} from './console-telecom-pricing.js';
import {services,btn,columns,cells,detail,detailBar,filterForm,formBody,frame,preview,readiness,results,spinner,summary,tabs,previewPrice} from './console-telecom-views.js';
import {noAnswer,rawText,serviceError} from './console-errors.js';
import {createLeaveGuard,working} from './console-feedback.js';
import {onPhone} from './console-phone-lists.js';

const limit=30;
const offsets={orders:'offset',entries:'entries_offset',audit:'audit_offset'};
const errors={TELECOM_QUANTITY:'تغيّرت حدود الكمية. يلزم جلب أسعار المزوّد ثم مراجعة الكميات.',TELECOM_CURRENCY:'تغيّرت عملة الخصم. يلزم جلب أسعار المزوّد ثم إعادة المحاولة.',TELECOM_INPUT:'يلزم مراجعة القيم المُدخلة.',TELECOM_SCOPE:'تغيّرت صلاحيات الحساب. يمكن إعادة تسجيل الدخول.',TELECOM_STALE:'تغيّرت البيانات. يلزم إغلاق النافذة وتحديث السجل.',TELECOM_PAYMENT:'تعذّر تسجيل الدفعة. يلزم التحقق من المبلغ والمرجع.',TELECOM_PROVIDER:'تعذّر العثور على الوسيط.',TELECOM_NOT_READY:'لا يمكن تشغيل الشحن بعد. يلزم تفعيل الوسيط، وإثبات وحدة خدمة واحدة على الأقل واعتماد تسعيرها.',OWNER_MFA_REQUIRED:'يلزم تأكيد هوية المالك ثم إعادة المحاولة.'};
const failure=error=>Object.hasOwn(errors,rawText(error))?errors[rawText(error)]:/^[\u0600-\u06ff]/.test(error?.message||'')?error.message.slice(0,240):'تعذّر تأكيد العملية. يلزم مراجعة الاتصال وتحديث الحساب قبل إعادة المحاولة.';
const readForm=form=>Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,String(v).trim()]));
const assert=(ok,message)=>{if(!ok)throw Error(message);};
const right=(d,broker,action)=>!broker||Boolean(action==='payment'&&d.allow_payments===true||action==='reveal'&&d.allow_phone===true);
const flag=(f,k)=>f[k]==='on';
const latin=v=>String(v??'').replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16));
const done={units:'حُفظ إثبات الوحدة. يلزم مراجعة تسعير الخدمة واعتماده ليظهر للبيع.',revokeUnits:'سُحب الإثبات وتوقفت باقات الخدمة.',invite:'أُرسلت الدعوة. يتابع صاحب البريد تفعيل حسابه.',payment:'سُجّلت الدفعة في كشف الوسيط.'};

export function command(a,f,r,d,id){
 const p=d.providers.find(v=>v.id===d.provider_id);
 const rights={allow_payments:flag(f,'allow_payments'),allow_phone:flag(f,'allow_phone')};
 switch(a){
  case 'limits':{
   const warn=latin(f.warn).replace('٫','.'),reserve=latin(f.reserve).replace('٫','.');
   assert([warn,reserve].every(x=>/^\d{1,12}(?:\.\d{1,2})?$/.test(x))&&+warn>+reserve,'يلزم إدخال حدّ تنبيه أعلى من الاحتياطي، بمنزلتين عشريتين على الأكثر.');
   return {warn,reserve,revision:r.revision};
  }
  case 'pricing':return autoPrice(f,r).payload;
  case 'pausePricing':return {service:r.service,version:r.rule.version,enabled:false};
  case 'units':{
   const face=latin(f.face);
   assert(['USD','SYP'].includes(f.currency),'يلزم اختيار عملة الخصم.');
   assert(/^[1-9]\d{0,6}$/.test(face)&&+face<=1000000,'يلزم إدخال قيمة شحن صحيحة بين 1 و1,000,000 ليرة لكل وحدة.');
   assert(f.evidence.length>=8&&f.evidence.length<=500,'يلزم كتابة مرجع الإثبات بثمانية أحرف على الأقل.');
   const valid_until=f.until+'T23:59:59+03:00';
   assert(/^\d{4}-\d{2}-\d{2}$/.test(f.until)&&Date.parse(valid_until)>Date.now(),'يلزم اختيار تاريخ قادم لانتهاء الإثبات.');
   return {service:r.service,product_name:r.product.name,currency:f.currency,face_per_unit:+face,evidence:f.evidence,valid_until,enabled:true};
  }
  case 'revokeUnits':return {service:r.service,enabled:false};
  case 'live':
   assert(d.pricing.live||readiness(d).every(c=>c.ok),'يلزم إكمال خطوات الجاهزية قبل تشغيل الشحن.');
   return {live:!d.pricing.live};
  case 'payment':{
   const amount=Number(f.amount);
   assert(/^\d{1,12}(?:\.\d{1,2})?$/.test(f.amount)&&amount>0&&(p.mode==='prepaid'||amount<=d.summary.due),'يلزم إدخال دفعة موجبة ضمن المستحق.');
   return {request_id:id,amount,note:f.note||null};
  }
  case 'invite':{
   const name=r?.name||f.name;
   assert(name&&name.length>=2,'يلزم إدخال الاسم الكامل.');
   return {telecom_email:r?.email||f.email,name,provider_id:p.id,can_pay:rights.allow_payments,can_reveal:rights.allow_phone};
  }
  case 'permissions':return {id:r.id,revision:r.revision,...rights};
  case 'disable':return {id:r.id,revision:r.revision};
  case 'provider':
   assert(f.name,'يلزم إدخال اسم الوسيط.');
   return {name:f.name,enabled:flag(f,'enabled'),mode:r?.mode||f.mode,opening:r?.opening??+f.opening};
  case 'tariff':{
   const cost=+f.cost,bps=Math.round(100*f.rate),step=+f.step;
   assert(previewPrice(cost,bps,step,r?.service||f.service),'يلزم التحقق من السعر والربح بعد التقريب.');
   const expires_at=f.expires+':00+03:00';
   assert(Number.isFinite(Date.parse(expires_at))&&(!f.enabled||Date.parse(expires_at)>Date.now()),'يلزم تحديد انتهاء صالح للتسعيرة.');
   return {service:r?.service||f.service,amount:r?.amount??+f.amount,provider_id:f.provider_id,cost,bps,step,enabled:flag(f,'enabled'),expires_at,version:r?.version??null};
  }
  case 'reverse_payment':case 'refund':case 'match_credit':
   assert(f.note,'يلزم إدخال السبب أو مرجع الإثبات.');
   return {...a==='reverse_payment'?{id:r.id}:{key:r.key},note:f.note};
  default:throw Error('هذا الإجراء غير متاح.');
 }
}

// While the account is read, and when it could not be, the section still says what it is.
const NAME='<h1 class="sr-only">خدمات الاتصالات</h1>';
// `place`: {provider, waiting} of what the home page counted; it takes the place of the kept filters, once.
// `waits`: whether this server can narrow the list to what waits.
export function createTelecom({backend,broker,onLogout,verifyOwner,leaveGuard=createLeaveGuard(),kept=()=>({}),place=null,waits=()=>false}){
 const root=document.createElement(broker?'main':'section');
 root.className='tc-portal';
 if(broker){root.id='main';root.tabIndex=-1;root.classList.add('tc-isolated');}
 root.innerHTML=(broker?'<div class="tc-line"><b class="tc-brand" dir="ltr"><img src="/icons/admin-192.png" width="36" height="36" alt=""> NatureCare</b>'+btn('logout','تسجيل الخروج','sign-out')+'</div>':'')+
  '<div class="tc-message" role="status"></div><div data-content></div><dialog aria-labelledby="tc-title"></dialog>';
 const $=s=>root.querySelector(s), content=$('[data-content]'),modal=$('dialog'),notice=$('.tc-message');
 let visibleRows='',dead=false,d=null,provider=place?.provider||null,tab='orders',offset=0,filters=place?.waiting?{waiting:place.waiting}:keptOf(),revision=0,timer,busy=false,exporting=false;
 const active=()=>!dead&&root.isConnected;
 // Every tab has its own filters: they are there again on the way back to it.
 function keptOf(){return Object.fromEntries(Object.entries(kept(tab)).filter(([,v])=>v));}
 const query=(start=offset,count=limit)=>({p_provider:broker?null:provider,p_filters:{...filters,[offsets[tab]||'offset']:start,limit:count}});
 async function read(args){
  const data=await backend.rpc('telecom_panel',args);
  assert(data?.owner===!broker&&(!broker||data.provider_id&&data.providers.length===1&&data.providers[0].id===data.provider_id),'لم يعد الوصول إلى هذا الحساب متاحًا.');
  assert(!args.p_provider||data.provider_id===args.p_provider,'تغيّر حساب الوسيط. يلزم تحديث الصفحة.');
  return data;
 }
 function close(){
  if(modal.open)modal.close();
  modal.replaceChildren();
  modal.onsubmit=modal.oninput=modal.onclick=null;
 }
 function deny(error){
  close();d=null;notice.textContent='';
  content.innerHTML=NAME+'<p class="tc-empty" role="alert">'+E(failure(error))+'</p>'+btn('reload','إعادة المحاولة','arrows-clockwise');
 }
 function schedule(){
  clearTimeout(timer);
  if(active()&&!document.hidden)timer=setTimeout(()=>void load(true),tab==='orders'?8000:20000);
 }
 function paint(soft){
  if(!soft||!$('.tc-results'))content.innerHTML=frame(d,tab,filters,broker,waits());
  const sums=$('[data-summary]'),slid=sums.querySelector('.tc-summary')?.scrollLeft;
  sums.innerHTML=summary(d,broker);if(slid)sums.querySelector('.tc-summary').scrollLeft=slid;
  const area=$('.tc-results');
  const html=results(d,tab,broker,offset,limit,filters);
  if(!soft||!area.firstChild||visibleRows!==html){
   const x=area.querySelector('.tc-scroll')?.scrollLeft;
   area.innerHTML=html;
   if(x&&area.querySelector('.tc-scroll'))area.querySelector('.tc-scroll').scrollLeft=x;
  }
  visibleRows=html;
 }
 async function load(soft=false){
  if(!active()||busy||exporting)return;
  if(soft&&document.hidden)return;
  const n=++revision;
  clearTimeout(timer);
  if(!soft){close();content.innerHTML=NAME+spinner();}
  try{
   if(!broker&&!soft){
    const ok=await verifyOwner();
    assert(ok,'يلزم تأكيد هوية المالك لمراجعة حسابات الاتصالات.');
   }
   if(n!==revision||!active())return;
   const data=await read(query());
   if(n!==revision||!active())return;
   const changed=soft&&(!d||d.provider_id!==data.provider_id||d.allow_phone!==data.allow_phone||
    d.allow_payments!==data.allow_payments||JSON.stringify(d.providers)!==JSON.stringify(data.providers));
   // What is being typed stays open; the server still decides when it is saved.
   if(changed&&!leaveGuard.dirty(modal))close();
   d=data;provider=data.provider_id;
   paint(soft&&!changed);
  // A quiet read that found no connection is tried again; it does not take a half-written form away.
  }catch(e){if(n===revision&&active()&&!(soft&&noAnswer(e)&&leaveGuard.dirty(modal)))deny(e);}
  finally{if(n===revision&&d)schedule();}
 }
 const reload=()=>load(false);
 function open(title,body,submit,foot=''){
  modal.innerHTML=`<div class="tc-line tc-modal-title"><h2 id="tc-title">${E(title)}</h2>${btn('close','إغلاق','x')}</div>
   <form class="tc-editor" data-unsaved><div class="tc-fields">${body}<div tabindex="-1" role="alert"></div></div>${submit?`<button class="tc-btn tc-primary" type="submit">${E(submit)}</button>`:''}</form>${foot}`;
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
 }
 const leave=leaveGuard.window(modal,{close,busy:()=>busy});
 modal.addEventListener('close',()=>{if(!modal.open)close();});
 async function fundsAction(subscribe){
  if(broker||!d?.pricing?.funds||busy||exporting)return;
  clearTimeout(timer);busy=true;
  const n=++revision,account=provider,key=d.pricing.funds.key;
  try{
   if(subscribe){
    assert(key&&navigator.serviceWorker&&window.PushManager&&window.Notification,'إشعارات المتصفح غير متاحة على هذا الجهاز.');
    assert(await Notification.requestPermission()==='granted','السماح بالإشعارات مطلوب لتفعيل التنبيه على هذا الجهاز.');
   }
   assert(await verifyOwner(),'يلزم تأكيد هوية المالك لإتمام الإجراء.');
   if(!active()||n!==revision)return;
   if(subscribe){
    const reg=await navigator.serviceWorker.register(new URL('./console-telecom-sw.js',import.meta.url),{scope:'/telecom-alerts/'});
    const worker=reg.installing||reg.waiting||reg.active;
    if(worker&&worker.state!=='activated')await new Promise((resolve,reject)=>{
     const timeout=setTimeout(()=>reject(Error('تعذّر تفعيل الإشعارات. يمكن إعادة المحاولة.')),10000);
     worker.addEventListener('statechange',()=>{if(worker.state==='activated'){clearTimeout(timeout);resolve();}});
    });
    const data=(await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key})).toJSON();
    if(!active()||n!==revision)return;
    await backend.rpc('telecom_owner_subscribe',{p_endpoint:data.endpoint,p_key:data.keys.p256dh,p_auth:data.keys.auth});
    notice.textContent='تم تفعيل تنبيه المالك على هذا الجهاز.';
   }
   if(active()&&n===revision)await backend.rpc('telecom_save_limits',{p_provider:account,p_data:null});
  }catch(e){if(active()&&n===revision)notice.textContent=failure(e);}
  finally{busy=false;if(active()&&n===revision)await reload();}
 }
 async function refreshCatalog(){
  if(!active()||!d?.pricing?.alias||broker||busy||exporting)return;
  clearTimeout(timer);busy=true;
  const n=++revision,account=provider;
  content.innerHTML=spinner('جارٍ جلب أسعار الوحدات وحدود الكمية…');
  try{
   assert(await verifyOwner(),'يلزم تأكيد هوية المالك لتحديث الأسعار.');
   if(!active()||n!==revision)return;
   const {data,error}=await backend.client.functions.invoke('telecom-worker',{body:{action:'catalog',provider_id:account}});
   if(!active()||n!==revision)return;
   assert(!error&&data?.ok===true,'تعذّر جلب الأسعار. يلزم مراجعة آخر تحديث ثم إعادة المحاولة.');
   notice.textContent='تحدّثت أسعار المزوّد وحدود الكمية.';
  }catch(e){if(active()&&n===revision)notice.textContent=failure(e);}
  finally{busy=false;if(active()&&n===revision)await reload();}
 }
 async function manage(a,data,account){
  if(a==='pricing'||a==='pausePricing')return backend.rpc('telecom_save_pricing',{p_provider:account,p_data:data});
  if(a==='units'||a==='revokeUnits')return backend.rpc('telecom_save_units',{p_provider:account,p_data:data});
  if(a==='limits')return backend.rpc('telecom_save_limits',{p_provider:account,p_data:data});
  if(a==='live')return backend.rpc('telecom_set_live',{p_provider:account,p_data:data});
  if(a==='invite'){
   const {data:response,error}=await backend.client.functions.invoke('owner-invite-admin',{body:data});
   if(error)throw Error(await serviceError(error,'تعذّر تأكيد الإرسال. يلزم مراجعة سجل المستخدمين.'));
   assert(response?.ok,response?.error||'تعذّر إرسال الدعوة.');
   return response;
  }
  return backend.rpc('telecom_manage',{p_provider:account,p_action:a,p_data:data});
 }
 async function execute(a,payload,account,button,onDone){
  if(busy||!active()||!d||!right(d,broker,a))return;
  clearTimeout(timer);busy=true;const n=++revision;
  const free=working(button,a==='reveal'?'جارٍ العرض…':'جارٍ الحفظ…'),fields=[...modal.querySelectorAll('input,select,button')];
  fields.forEach(el=>el.disabled=true);
  const err=modal.querySelector('[role=alert]');
  err.textContent='';
  try{
   if(!broker)assert(await verifyOwner(),'يلزم تأكيد هوية المالك لإتمام الإجراء.');
   if(!active()||n!==revision||!modal.open)return;
   const response=await manage(a,payload,account);
   if(!active()||n!==revision||!modal.open)return;
   assert(response&&(response.ok===true||a==='reveal'&&response.phone),'تعذّر تأكيد النتيجة.');
   onDone(response);
  }catch(e){
   if(active()&&n===revision){
    err.textContent=a==='pricing'&&rawText(e)==='TELECOM_STALE'?'تغيّرت بيانات التسعير أو مضت أربع دقائق على آخر تحديث. يلزم إغلاق النافذة وجلب أسعار المزوّد مجددًا.':failure(e);
    err.focus();
   }
  }finally{
   busy=false;
   fields.forEach(el=>el.disabled=false);free();
   if(active()&&n===revision){
    if(!modal.open)await reload();
    else schedule();
   }
  }
 }
 function edit(a,r){
  if(!right(d,broker,a))return;
  const providerAtOpen=provider,nonce=crypto.randomUUID();
  const [title,body,submit]=formBody(a,d,r);
  open(title,body,submit);
  const form=modal.querySelector('form');
  const out=form.querySelector('output');
  modal.oninput=()=>{
   form.querySelector('[role=alert]').textContent='';
   if(out)out.innerHTML=preview(a,readForm(form),d,r);
  };
  modal.oninput();
  if(a==='live'&&!d.pricing.live&&!readiness(d).every(c=>c.ok))form.querySelector('[type=submit]').disabled=true;
  modal.onsubmit=e=>{
   e.preventDefault();
   try{
    const payload=command(a,readForm(form),r,d,nonce);
    const target=a==='provider'&&!r?null:a==='tariff'?payload.provider_id:providerAtOpen;
    if(a==='tariff')delete payload.provider_id;
    void execute(a,payload,target,form.querySelector('[type=submit]'),res=>{
     close();notice.textContent=a==='live'?(res.live?'بدأ الشحن. تظهر الباقات المعتمدة للمسوّقات الآن.':'توقف الشحن. لن يُرسل أي طلب جديد.'):done[a]||'حُفظ التغيير في السجل.';
     if(a==='provider'&&!r)provider=res.id;
     if(a==='payment'){tab='entries';filters={};offset=0;}
    });
   }catch(e){const err=form.querySelector('[role=alert]');err.textContent=failure(e);err.focus();}
  };
 }
 function view(r){
  open('تفاصيل التحويل',detail(r,d,broker),'',detailBar(r,broker));
  modal.onsubmit=e=>e.preventDefault();
  modal.onclick=e=>{
   const b=e.target.closest('[data-tc]');if(!b||busy)return;
   const a=b.dataset.tc;
   if(a==='reveal'){
    e.stopPropagation();void execute(a,{key:r.key},provider,b,res=>{
     const el=modal.querySelector('[data-phone]');
     el.textContent=res.phone;b.remove();
     setTimeout(()=>{if(modal.contains(el)){el.textContent='••••••'+String(r.phone).slice(-4);el.parentElement.after(b);}},30000);
    });
   }
   if(!broker&&['refund','match_credit'].includes(a)){e.stopPropagation();modal.onclick=null;edit(a,r);}
  };
 }
 async function download(){
  if(exporting||broker||!['orders','entries'].includes(tab))return;
  const n=++revision,t=tab,expected=d[t+'_total'];exporting=true;
  const controls=[...content.querySelectorAll('button,input,select')].filter(el=>!el.disabled);controls.forEach(el=>el.disabled=true);
  notice.textContent='جارٍ تجهيز الكشف…';
  try{
   assert(expected>0&&expected<=5000,'يلزم اختيار فترة فيها من حركة واحدة إلى 5000 حركة.');
   const rows=[],seen=new Set();
   while(rows.length<expected){
    const page=await read(query(rows.length,100));
    if(n!==revision||!active())return;
    assert(page[t+'_total']===expected&&page[t].length,'تغيّر السجل أثناء التصدير. يلزم تحديث الصفحة وإعادة المحاولة.');
    for(const r of page[t]){
     const key=r.key||r.id;
     assert(!seen.has(key),'تغيّر ترتيب السجل. يمكن إعادة التصدير.');
     seen.add(key);
     const row=cells(r,t,false);
     if(t==='orders')row.push(r.quoted_cost??r.cost,r.vendor_quote??'',r.vendor_total??'',r.vendor_currency??'',r.cost_changed?'نعم':'');
     rows.push(row);
    }
   }
   const headers=columns(t,false);
   if(t==='orders')headers.push('الكلفة المقدّرة بالليرة','تقدير المزوّد','إجمالي المزوّد','عملة المزوّد','اختلاف الكلفة');
   // Up to 5,000 rows: the workbook is built in the Excel worker, off the page.
   const {excelReport}=await import('./console-excel.js');
   const bytes=await excelReport('telecom',{title:tabs[t][0],headers,rows});
   if(n!==revision||!active())return;
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([bytes]));a.download='NatureCare-'+t+'.xlsx';a.click();
   setTimeout(()=>URL.revokeObjectURL(a.href),30000);notice.textContent='جُهّز الكشف المصفّى بالليرة السورية.';
  }catch(e){if(n===revision&&active())notice.textContent=failure(e);}
  finally{controls.forEach(el=>el.disabled=false);exporting=false;schedule();}
 }
 root.onclick=e=>{
  const b=e.target.closest('[data-tc]');if(!b||dead)return;
  const a=b.dataset.tc,i=b.dataset.i;
  if(a==='logout')return onLogout?.();
  if(busy||exporting||!b.isConnected)return;
  if(a==='close')return void leave();
  if(a==='reload')return void reload();
  if(!d||modal.contains(b)&&!modal.querySelector('.tc-filters'))return;
  notice.textContent='';
  if(a==='filters'&&onPhone()){
   modal.innerHTML='<div class="tc-line tc-modal-title"><h2 id="tc-title">الفلاتر</h2>'+btn('close','إغلاق','x')+'</div>'+filterForm(filters,tab,broker,waits());
   modal.showModal();return;
  }
  if(a==='export')close();
  if(a==='filters')return b.setAttribute('aria-expanded',String(b.getAttribute('aria-expanded')!=='true'));
  if(a==='tab'){
   if(!Object.hasOwn(tabs,i)||broker&&!['orders','entries'].includes(i))return;
   tab=i;filters=keptOf();offset=0;return void reload();
  }
  if(a==='export')return void download();
  if(a==='clear'){filters={};offset=0;return void reload();}
  if(a==='prev'||a==='next'){offset=Math.max(0,offset+(a==='next'?limit:-limit));return void reload();}
  if(a==='view')return view(d.orders[i]);
  if(a==='payment')return edit(a);
  if(broker)return;
  if(a==='limits'&&d.pricing?.funds)return edit(a,d.pricing.funds);
  if(a==='readFunds'||a==='subscribeFunds')return void fundsAction(a==='subscribeFunds');
  if(a==='editProvider')return edit('provider',d.providers.find(p=>p.id===provider));
  if(a==='provider')return edit('provider');
  if(a==='catalog')return void refreshCatalog();
  if(a==='live'&&d.pricing?.alias)return edit('live');
  if((a==='units'||a==='revokeUnits')&&d.pricing?.alias&&Object.hasOwn(services,i)){
   const r=priceRule(d,i);
   if(a==='units'?r.product:r.unit)return edit(a,r);
  }
  if((a==='pricing'||a==='pausePricing')&&d.pricing?.alias&&Object.hasOwn(services,i)){
   const r=priceRule(d,i);
   if(a==='pricing'?r.product:r.rule?.enabled)return edit(a,r);
  }
  if(a==='tariff'&&!d.tariffs[i]?.auto)return edit(a,d.tariffs[i]);
  if(a==='reverse_payment')return edit(a,d.entries[i]);
  if(['disable','invite','permissions'].includes(a))edit(a,d.members[i]);
 };
 root.onchange=e=>{
  if(e.target.name!=='provider'||broker||busy||exporting)return;
  provider=e.target.value;offset=0;notice.textContent='';void reload();
 };
 root.onsubmit=e=>{
  e.preventDefault();e.stopPropagation();
  if(!e.target.matches('.tc-filters')||busy||exporting)return;
  const f=readForm(e.target);
  if(f.from&&f.to&&f.from>f.to){
   const wrong='تاريخ البداية بعد النهاية.';
   // On a phone the filters are a window over the page: the message stands in it, beside the dates.
   if(modal.contains(e.target)){
    let line=e.target.querySelector('.tc-filters-error');
    if(!line){line=Object.assign(document.createElement('p'),{className:'tc-message tc-filters-error'});line.setAttribute('role','alert');e.target.querySelector('.tc-actions').before(line);}
    line.textContent=wrong;e.target.elements.from.focus();
   }else notice.textContent=wrong;
   return;
  }
  filters=Object.fromEntries(Object.entries(f).filter(([,v])=>v));offset=0;notice.textContent='';void reload();
 };
 function visible(){
  if(document.hidden){if(modal.querySelector('[data-phone]')||broker&&!busy&&!leaveGuard.dirty(modal))close();return;}
  void load(true);
 }
 document.addEventListener('visibilitychange',visible);
 // The records are cards on a phone and a table on a desktop: what is read already is drawn again as the width crosses.
 const narrow=typeof matchMedia==='function'?matchMedia('(max-width:760px)'):null,redraw=()=>{if(d&&active())paint();};
 narrow?.addEventListener('change',redraw);
 // The filters of its list, for the keeper of every list's filters (console-filters.js).
 const listFilters={name:()=>tab,get:()=>filters,put:next=>{filters=Object.fromEntries(Object.entries({...filters,...next}).filter(([,v])=>v));},show(){offset=0;return reload();}};
 // The account and the page, for the update of the console (console-version.js).
 const spot={at:()=>({provider:provider||'',offset}),go(at){if(!d||!$('.tc-results')||busy)return false;if(at.provider===provider&&at.offset===offset)return true;provider=at.provider||provider;offset=at.offset;void reload();return true;}};
 return {root,listFilters,spot,reload,destroy(){dead=true;++revision;clearTimeout(timer);document.removeEventListener('visibilitychange',visible);narrow?.removeEventListener('change',redraw);close();d=null;root.replaceChildren();}};
}
