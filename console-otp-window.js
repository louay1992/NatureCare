import {escapeHTML as E} from './console-model.js';

const clock=new Intl.DateTimeFormat('ar-SY',{timeZone:'Asia/Damascus',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const digits=value=>value.trim().replace(/[٠-٩]/g,n=>'٠١٢٣٤٥٦٧٨٩'.indexOf(n)).replace(/[۰-۹]/g,n=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(n));

export function readWindow(form){
 const tag=form.elements.device.value.replace(/[\s-]/g,'').toLowerCase();
 const pin=digits(form.elements.code.value),minutes=Number(form.elements.minutes.value);
 if(!/^[a-f0-9]{20}$/.test(tag))return {field:'device',message:'انسخ معرّف الجهاز كاملاً من شاشة الدخول. يتكوّن من 20 خانة.'};
 if(!/^\d{6}$/.test(pin))return {field:'code',message:'أدخل رمزاً من 6 أرقام.'};
 if(![5,15,30].includes(minutes))return {field:'minutes',message:'اختر مدة الاختبار.'};
 return {p_minutes:minutes,p_device_tag:tag,p_pin:pin};
}

export function otpWindowCard(s,icon){
 if(s.isOwner!==true||s.scoped)return '';
 const {data,error,notice}=s.otpWindow||{};
 const active=!!data?.ends_at;
 const normal=data?.provider==='fixed'?'رمز المعاينة':data?.provider==='sms'?'راسل · SMS':'راسل · واتساب';
 const status=!data?(error?'الحالة غير مؤكدة':'جارٍ التحقق…'):active?'الاختبار مفعّل':normal;
 return `<section class="panel otp-mode${active?' otp-on':''}" aria-labelledby="otp-heading" data-otp-mode>
  <div class="otp-info">
   <div class="otp-title"><span class="round-icon ${active?'amber':'green'}">${icon('shield-check')}</span>
    <h2 id="otp-heading">راسل ورمز التحقق</h2><strong role="status">${E(status)}</strong></div>
   <p>اختبر التسجيل والدخول لكل الحسابات على جهاز واحد. تبقى كلمة المرور مطلوبة للدخول، ولا يتغيّر مسار استعادتها أو التحقق على الأجهزة الأخرى.</p>
   ${data&&!active?'<p>اضغط مطوّلاً على اسم NatureCare أعلى شاشة الدخول، وانسخ معرّف الجهاز هنا. بعد التفعيل اختر «استخدام رمز الاختبار» على جهازك.</p>':''}
   ${active?`<p>تنتهي صلاحية الاختبار الساعة <bdi>${E(clock.format(new Date(data.ends_at)))}</bdi> بتوقيت دمشق. عند الإيقاف يلزم التحقق من جديد للجلسات التجريبية.</p>`:''}
   ${notice?`<p role="status">${E(notice)}</p>`:''}
   <p class="form-error" data-otp-error role="alert" tabindex="-1">${E(error||'')}</p>
  </div>
  ${!data?'<button type="button" class="button secondary" data-action="otp-window-refresh" '+(error?'':'disabled')+'>تحديث الحالة</button>':
   active?`<div class="otp-live"><span>الوقت المتبقي</span><strong dir="ltr" data-otp-left role="timer">…</strong>
    <button type="button" class="button primary" data-action="otp-window-stop">${icon('shield-check')}إيقاف الاختبار الآن</button></div>`:
   `<form id="owner-otp-window" autocomplete="off" novalidate>
    <label class="field"><span>معرّف جهاز الاختبار</span><input name="device" dir="ltr" required maxlength="32" autocapitalize="off" spellcheck="false" autocomplete="off" aria-describedby="otp-note"></label>
    <label class="field"><span>الرمز الثابت</span><input name="code" dir="ltr" type="password" inputmode="numeric" placeholder="6 أرقام" autocomplete="new-password" required></label>
    <label class="field"><span>المدة</span><select name="minutes"><option value="5">5 دقائق</option><option value="15" selected>15 دقيقة</option><option value="30">30 دقيقة</option></select></label>
    <small id="otp-note">لن يظهر الرمز بعد الحفظ. تنتهي المهلة تلقائياً حتى لو أغلقت اللوحة.</small>
    <button class="button primary" type="submit">${icon('clock-counter-clockwise')}تفعيل الاختبار مؤقتاً</button>
   </form>`}
 </section>`;
}

export function otpWindowController({state,backend,render,confirm,verifyAccess,verifyOwner}){
 let serial=0,timer,saving=false;
 const visible=()=>state.user&&state.isOwner===true&&!state.scoped&&state.route==='settings';
 const current=id=>id===serial&&visible();
 function reset(){
  ++serial;clearInterval(timer);saving=false;state.otpWindow=null;
 }
 function show(result,notice=''){
  if(!Number.isInteger(result?.revision)||!Number.isFinite(Date.parse(result.checked_at))||
     !['sms','whatsapp','fixed'].includes(result.provider)||
     (result.ends_at!==null&&!Number.isFinite(Date.parse(result.ends_at))))throw Error('invalid status');
  const end=Date.parse(result.ends_at)-Date.parse(result.checked_at)+Date.now();
  state.otpWindow={data:result,notice};
  render();
  if(!result.ends_at)return;
  const tick=()=>{
   if(!visible()||state.otpWindow?.data!==result){clearInterval(timer);return;}
   const left=Math.ceil((end-Date.now())/1000);
   if(left<=0){clearInterval(timer);if(!saving)void load();return;}
   const label=document.querySelector('[data-otp-left]');
   if(label)label.textContent=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0');
  };
  clearInterval(timer);timer=setInterval(tick,1000);tick();
 }
 function problem(message){
  const node=document.querySelector('[data-otp-error]');
  if(node){node.textContent=message;node.focus();}
 }
 async function load(){
  if(!visible()||saving)return;
  const id=++serial;clearInterval(timer);
  state.otpWindow=null;render();
  try{
   const result=await backend.rpc('owner_otp_window');
   if(current(id))show(result);
  }catch{
   if(current(id)){state.otpWindow={error:'تعذّر التحقق من الحالة. حدّثها قبل إجراء أي تغيير.'};render();}
  }
 }
 async function change(form){
  if(!visible()||saving||!state.otpWindow?.data)return;
  const data=state.otpWindow.data;
  if(Boolean(form)===Boolean(data.ends_at))return;
  const args=form?readWindow(form):{p_minutes:0,p_device_tag:null,p_pin:null};
  if(args.field){problem(args.message);form.elements[args.field].focus();return;}
  const id=++serial;
  saving=true;
  const btn=document.querySelector('[data-otp-mode] button');
  if(btn)btn.disabled=true;
  try{
   if(form&&!await confirm('تفعيل رمز الاختبار؟',`سيسري على كل الحسابات في جهاز الاختبار لمدة ${args.p_minutes} دقيقة. الحسابات التي تُنشئها والعمليات التي تنفّذها ستبقى في النظام بعد الإيقاف.`,'تأكيد التفعيل'))return;
   if(!current(id)||!await verifyAccess()||!current(id))return;
   if(!await verifyOwner(problem)||!current(id))return;
   if(form)form.elements.code.value='';
   const result=await backend.rpc('owner_set_otp_window',{p_revision:data.revision,...args});
   if(!current(id))return;
   clearInterval(timer);
   show(result,form?'تم اعتماد الجهاز. افتح شاشة الدخول عليه لبدء الاختبار.':'توقّف الاختبار. اختر العودة لراسل على الجهاز.');
  }catch{
   if(current(id)){
    clearInterval(timer);
    state.otpWindow={error:'تعذّر تأكيد حالة الاختبار. حدّث الحالة للتحقق من النتيجة.'};render();
   }
  }finally{
   args.p_pin=null;
   if(id===serial){saving=false;if(btn)btn.disabled=false;}
  }
 }
 return {reset,load,change};
}
