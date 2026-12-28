// Owner-only inbox. Provider credentials and reconciliation logic stay on the server.
import {number,amount,dateTime} from './console-format.js';
import {working} from './console-feedback.js';
import {icon,noRows} from './console-views.js';
import {resultMark} from './console-results.js';
const kinds={deposit:'إيداع رصيد',captain:'دفعة الكابتن',sale:'طلب بيع'};
const states={review:'للمراجعة',pending:'بانتظار الحوالة',paid:'مُعتمدة',expired:'منتهية',cancelled:'ملغاة'};
const why={verify:'تحتاج إلى تحقق مستقل',sender:'محفظة المرسل غير موثّقة',other_tx:'رقم مختلف عن المبلّغ عنه',target:'تغيّر الطلب أو المتاح للتسديد',no_code:'تعذّرت مطابقة الرمز',not_found:'لم تظهر الحوالة في السجل',amount:'اختلاف المبلغ أو العملة',time:'خارج مدة الطلب',conflict:'تعارض بيانات العملية',additional:'حوالة إضافية لطلب مغلق',unknown_code:'رمز غير معروف',ambiguous:'أكثر من طلب محتمل',rejected:'رفضتها الإدارة'};
const paths={check:'M5 12l5 5L20 6',refresh:'M20 6v5h-5M20 11a8 8 0 1 0-1.6 6',next:'M15 5l-7 7 7 7',more:'M5 9l7 7 7-7',deposit:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',sale:'M4 7h16l1 14H3L4 7Zm4 2V6a4 4 0 0 1 8 0v3',captain:'M2 5h12v12H9m-4 0H2V5m12 4h4l4 4v4h-1m-4 0h-3M9 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0m12 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0',control:'M3 7h5m4 0h9M3 17h9m4 0h5M8 5h4v4H8zM12 15h4v4h-4z'};
export const glyph=name=>`<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
const safe=v=>String(v??'').replace(/[<>"'&]/g,x=>'&#'+x.charCodeAt(0)+';');
const money=(n,c='SYP')=>amount(n,c==='SYP'?'ل.س':c);
const date=v=>v?dateTime(v):'لا توجد قراءة';
const normalize=s=>s.trim().replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)%16));
const options=(o,v)=>Object.entries(o).map(([k,t])=>`<option value="${k}" ${k===v?'selected':''}>${t}</option>`).join('');
const reason=`<label class="tr-wide">سبب القرار ومرجع التحقّق المستقل<input name="reason" minlength="8" maxlength="350" placeholder="دوّن نتيجة مراجعة كشف شام كاش" required></label>`;
const actions={verify_wallet:'توثيق المحفظة الأساسية',decline_wallet:'رفض الربط',approve:'اعتماد الحوالة',reject:'رفض الطلب',sender:'توثيق العنوان',revoke:'سحب الإذن',reconcile:'إنهاء مراجعة الفترة',configure:'حفظ الإعدادات'};
function decision(a,fields='',extra=''){
 return `<form data-tr="${a}" class="tr-form" data-unsaved>${fields}${a==='configure'?'':reason}
 <label class="tr-wide tr-line"><input type="checkbox" required>${extra||'تحقّقت من الدليل خارج النظام وراجعت الأثر المالي'}</label>
 <button class="${a==='reject'||a==='revoke'?'tr-stop':'tr-primary'}">${actions[a]}</button></form>`;
}
function evidence(i){
 const matches=i.matches.map(m=>{
  const different=Number(m.amount)!==Number(i.amount);
  const known=m.blank&&i.senders.some(a=>a.personal&&a.sender===m.sender)&&(i.kind==='deposit'||i.source==='personal');
  const usable=!m.used&&m.currency==='SYP'&&m.reason!=='conflict'&&(different?
    i.kind!=='sale'&&(m.exact||known)&&(!i.claim||i.claim===m.tx):(m.exact||m.blank));
  return `<section class="tr-proof">
  <div class="tr-line"><b>${money(m.amount,m.currency)}</b><span>${date(m.happened_at)}</span><bdi>#${safe(m.tx)}</bdi>
  <span>${m.used?'محتسبة':m.exact?'الرمز مطابق':m.blank?'دون رمز':'رمز مختلف'}</span></div>
  <small>المرسل <bdi dir="ltr">${safe(m.sender)}</bdi></small>
  ${different&&m.currency==='SYP'?`<p>المبلغ المطلوب ${money(i.amount)} · المبلغ المستلم ${money(m.amount)} · الفرق ${money(Math.abs(Math.round(i.amount*100)-Math.round(m.amount*100))/100)}${i.kind==='sale'?' · لم يتطابق المبلغ مع كامل مستحق الطلب':''}</p>`:''}
  ${usable&&['review','pending'].includes(i.status)?`<details><summary>التحقق والاعتماد</summary>${decision('approve',`<input type="hidden" name="tx" value="${safe(m.tx)}">`,different?'راجعت الفرق وأؤكد اعتماد المبلغ المستلم فعليًا '+money(m.amount):'')}</details>`:''}</section>`;
 }).join('');
 const addresses=i.kind==='sale'?'':`<details><summary>المحفظة الشخصية · ${i.senders.length}</summary>
 ${i.senders.map(a=>`<details><summary><bdi>${safe(a.sender)}</bdi> · شخصية موثّقة</summary>
 ${decision('revoke',`<input name="sender" type="hidden" value="${safe(a.sender)}"><input name="personal" type="hidden" value="${a.personal}">`,'أؤكد إلغاء الإذن لهذا العنوان')}</details>`).join('')}
 ${i.kind==='deposit'?decision('sender',`<label>عنوان المحفظة الشخصية<input dir="ltr" name="sender" required></label><input type="hidden" name="personal" value="true">`,'تحقّقت من هوية صاحبة الإيداع وملكية العنوان') : ''}</details>`;
 return `<div class="tr-expanded"><div class="tr-line">${i.source==='personal'?'من المحفظة الأساسية':'رمز الدفع'} <bdi>${safe(i.code)}</bdi>
 ${i.tx||i.claim?`<span>${i.tx?'العملية':'الرقم المُبلّغ عنه'} <bdi>${safe(i.tx||i.claim)}</bdi></span>`:''}
 ${i.kind==='captain'?i.scope==='shipping'?'عهدة الشحن':'عهدة التوصيل':''}</div>
 <small>${i.paid_at?'الاعتماد '+date(i.paid_at):'نهاية المهلة '+date(i.expires_at)}</small>
 ${matches||'<p>لا توجد حوالة مطابقة بعد. صورة الإيصال وحدها لا تكفي للاعتماد.</p>'}
 ${addresses}
 ${['pending','review'].includes(i.status)?`<details><summary>رفض الطلب وتحرير الحجز</summary>${decision('reject','','راجعت أي مبالغ واردة. الرفض لا يردّ الأموال تلقائيًا.')}</details>`:''}</div>`;
}
function row(i){
 const label=i.kind==='deposit'?(i.deposit_role==='supervisor'?'إيداع المشرفة':'إيداع المسوّقة'):kinds[i.kind];
 return `<details class="tr-row" data-id="${safe(i.id)}"><summary>
 <span class="tr-icon">${glyph(i.kind)}</span>
 <span class="tr-person"><b>${safe(i.party||label)}</b><small>${label} ${i.ref?' · #'+safe(i.ref):''}</small></span>
 <b class="tr-amount">${money(i.status==='paid'?i.receipt?.amount??i.amount:i.amount)}</b><span class="tr-status"><em class="tr-${safe(i.status)}">${states[i.status]}</em><small>${why[i.reason]||date(i.created_at)}</small></span>${glyph('more')}</summary>
 ${evidence(i)}</details>`;
}
// The section says what it is from the first moment: while the list is read, and when it could not be.
const TITLE='<h1>حوالات شام كاش</h1>';
function screen(d,q){
 const issues=d.unmatched;
 return `<div class="tr-head"><div class="tr-line">${TITLE}<span class="tr-signal ${d.ready?'ok':''}">${d.ready?'متصل':d.enabled?'التحقق متوقّف':'غير مفعّل'}</span></div>
 <div class="tr-line"><button data-task="sync">${glyph('refresh')} قراءة الوارد</button><button data-task="settings">${glyph('control')} الإعدادات</button></div></div>
 <div class="tr-stats"><div><small>المعتمد اليوم</small><strong>${money(d.paid)}</strong></div>
 <button data-filter="review"><small>للمراجعة</small><strong>${number(d.review)}</strong></button>
 <button data-filter="pending"><small>بانتظار الحوالة</small><strong>${number(d.pending)}</strong></button></div>
 ${(d.links||[]).map(l=>`<details class="tr-box" data-link><summary>طلب ربط محفظة الكابتن · ${safe(l.name)} · ${date(l.requested_at)}</summary>
 <bdi dir="ltr">${safe(l.sender)}</bdi><p>يلزم التحقق من الهوية وملكية هذا العنوان بدليل مستقل. تشابه الأسماء أو صورة الحوالة لا يكفي.</p>
 ${['verify_wallet','decline_wallet'].map(a=>decision(a,`<input type="hidden" name="link" value="${safe(l.request_id)}">`,'راجعت الهوية وملكية العنوان ودوّنت النتيجة')).join('')}</details>`).join('')}
 <div class="tr-time">آخر قراءة بتوقيت دمشق · ${date(d.last_ok)} ${d.error?' · '+({limited:'بانتظار مهلة المزوّد',config:'مراجعة إعدادات الخادم',shape:'تعذّر التحقق من البيانات',timeout:'انتهت مهلة الاتصال'}[d.error]||'تعذّر الاتصال'):''}</div>
 <section class="tr-box" data-config hidden><b>محفظة الإدارة</b> <bdi>${d.wallet?'••••'+safe(d.wallet.slice(-6)):'غير مهيّأة'}</b>
 <p>يتطلّب ما يتجاوز الحد موافقة المالك. الصفر يحوّل كل الدفعات للمراجعة. يلزم اختيار سقف للعمليات غير الحرجة فقط.</p>
 ${decision('configure',`<label>حد الاعتماد التلقائي بالليرة<input inputmode="decimal" dir="ltr" required name="auto_limit" value="${safe(d.auto_limit)}"></label><label class="tr-line"><input type="checkbox" name="enabled" ${d.enabled?'checked':''}>متابعة الحوالات</label>`,'راجعت الحد ووجهة الاستلام')}</section>
 ${d.gap?`<details class="tr-box"><summary>انقطع تسلسل السجل منذ ${date(d.gap)} · الاعتماد التلقائي متوقف</summary>${decision('reconcile','','طابقت كشف الفترة كاملًا وراجعت الاستثناءات')}</details>`:''}
 ${issues.length?`<details class="tr-box"><summary>حوالات تحتاج إلى تتبّع · أحدث ${issues.length}</summary>${issues.map(m=>`<div class="tr-line"><bdi>#${safe(m.tx)}</bdi><b>${money(m.amount,m.currency)}</b>${date(m.happened_at)} · ${why[m.reason]||'مراجعة'}</div>`).join('')}</details>`:''}
 <form data-tr="list" class="tr-search"><input type="search" aria-label="رقم العملية أو الطلب أو رمز الدفع" name="search" value="${safe(q.search)}" placeholder="العملية، الطلب أو رمز الدفع">
 <select name="kind" aria-label="المسار"><option value="">كل المسارات</option>${options(kinds,q.kind)}</select>
 <select name="status" aria-label="الحالة"><option value="">كل الحالات</option>${options(states,q.status)}</select>
 <button class="tr-primary">بحث</button></form>
 <div class="tr-list">${!q.page&&d.items.length<=20?resultMark(d.items.length,'دفعة'):''}${d.items.slice(0,20).map(row).join('')||noRows({level:2,filtered:!!(q.search||q.kind||q.status),clear:`<button type="button" class="button secondary" data-task="reset">${icon('x')}<span>مسح البحث والفلاتر</span></button>`,off:d.enabled?'':'متابعة الحوالات متوقفة. تُفعَّل من إعداد المحفظة أعلاه.',
  title:'لا دفعات بعد',text:'تظهر هنا كل حوالة تصل إلى محفظة الشركة.',icon:'wallet'})}</div>
 <div class="tr-line"><button data-task="prev" ${!q.page?'disabled':''}>السابق</button><span>الصفحة ${q.page+1}</span><button data-task="next" ${d.items.length<=20?'disabled':''}>التالي</button><button data-task="reset">عرض الكل</button></div>`;
}

// refused(form, field, text) says a problem of the form under its field; without it (the preview page) the note at the top does.
export function createTsa({backend,verifyOwner,refused,leaveGuard={ask:async()=>true},kept={},links=false}){
 const root=document.createElement('section');
 root.className='tr';root.dir='rtl';
 root.innerHTML='<div class="tr-note" role="status" hidden></div><div class="tr-body"><div class="tr-head">'+TITLE+'</div></div>';
 const [notice,body]=root.children;
 let alive=true,busy=false,query={...kept,page:0},asked,timer;
 const message=(s,err=false)=>{
  notice.dataset.failure=String(err);notice.hidden=!s;notice.textContent=s;
  if(s)notice.scrollIntoView({block:'nearest'});
 };
 // The list drawn again takes a half-written decision with it.
 const list=async next=>{if(!busy&&await leaveGuard.ask(root))await run('list',{},next);};
 const wrong=refused||((form,field,text)=>message(text,true));
 async function run(action='list',payload={},next=query,control=null){
  if(!alive||busy)return;
  const free=working(control);
  busy=true;body.inert=true;root.setAttribute('aria-busy','true');
  message(action==='list'?'جارٍ تحديث الكشف…':'جارٍ التحقق من القرار…');
  try{
   if(!await verifyOwner())throw Error('يلزم تأكيد هوية المالك للمتابعة');
   if(!alive)return;
   const data=await backend.rpc('owner_tsa',{p_action:action,p_input:{...next,...payload}});
   if(!alive)return;
   if(!data||!Array.isArray(data.items))throw Error();
   body.innerHTML=screen(data,next);query=next;
   // The home page counted the requests to link a wallet: the first of them opens, once.
   if(links){links=false;const first=body.querySelector('[data-link]');if(first){first.open=true;first.scrollIntoView({block:'center',behavior:'instant'});first.querySelector('summary').focus({preventScroll:true});}}
   if(payload.id){
    const target=[...root.querySelectorAll('[data-id]')].find(x=>x.dataset.id===payload.id);
    if(target){target.open=true;target.querySelector('summary').focus({preventScroll:true});}
   }
   message(action==='list'?'':action==='refresh'?'أُرسل طلب القراءة. سنحدّث الكشف بعد قليل.':action==='approve'?'اعتُمدت الحوالة وسُجّل أثرها المالي.':'حُفظ القرار وحُدّث الكشف.');
   if(action==='refresh'){clearTimeout(timer);timer=setTimeout(()=>{if(!root.querySelector('details[open],:focus,[data-config]:not([hidden])'))void run();},12000);}
  }catch(e){
   if(!alive)return;
   const msg=String(e?.message||'');
   message(/^[\u0600-\u06ff]/u.test(msg)?msg.slice(0,200):'لم نتمكّن من تأكيد النتيجة. يلزم تحديث الكشف قبل إعادة الإجراء.',true);
   if(body.children.length<2&&!body.querySelector('[data-task]'))body.insertAdjacentHTML('beforeend','<button data-task="retry">إعادة المحاولة</button>');
  }finally{free();busy=false;body.inert=false;root.setAttribute('aria-busy','false');}
 }
 root.addEventListener('submit',e=>{
  const f=e.target;if(!f.dataset.tr)return;
  e.preventDefault();e.stopPropagation();
  const a=f.dataset.tr,p=Object.fromEntries(new FormData(f));
  if(a==='list')return void list({...p,search:normalize(p.search).toUpperCase().replace(/^[A-F0-9-]{36}$/,s=>s.toLowerCase()),page:0});
  if(p.reason&&p.reason.trim().length<8)return wrong(f,f.elements.reason,'سبب من ثمانية أحرف على الأقل.');
  if(a==='configure'){
   p.enabled=!!p.enabled;p.auto_limit=normalize(p.auto_limit).replace('٫','.');
   if(!/^\d{1,10}(\.\d{1,2})?$/.test(p.auto_limit))return wrong(f,f.elements.auto_limit,'مبلغ من 10 خانات على الأكثر، وبمنزلتين عشريتين.');
  }
  if(p.personal)p.personal=p.personal==='true';
  const id=f.closest('[data-id]')?.dataset.id;
  void run(a,{...p,id},query,e.submitter||f.querySelector('[type=submit],button:not([type])'));
 });
 root.addEventListener('change',e=>{if(e.target.matches('.tr-search select'))e.target.form.requestSubmit();});
 root.addEventListener('click',e=>{
  const button=e.target.closest('button');
  if(!button||busy)return;
  const {task,filter}=button.dataset;
  if(task==='settings'){const box=root.querySelector('[data-config]');box.hidden=!box.hidden;if(!box.hidden)box.querySelector('input').focus();return;}
  if(filter)return void list({status:filter,page:0});
  if(task==='sync')return void leaveGuard.ask(root).then(yes=>{if(yes)void run('refresh');});
  if(task==='reset'||task==='retry')return void list({page:0});
  if(task==='prev'||task==='next')void list({...query,page:query.page+(task==='prev'?-1:1)});
 });
 // The filters of its list, for the keeper of every list's filters (console-filters.js).
 const listFilters={name:()=>'transfers',get:()=>query,put:next=>{asked={...query,...next,page:0};},show:()=>run('list',{},asked),ask:()=>leaveGuard.ask(root)};
 // Its page, for the update of the console (console-version.js).
 const spot={at:()=>query.page?{page:query.page}:null,go({page}){if(busy||!body.children.length)return false;void run('list',{},{...query,page});return true;}};
 return {root,listFilters,spot,reload:()=>run(),destroy(){alive=false;clearTimeout(timer);root.replaceChildren();}};
}
