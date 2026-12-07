// How a marketer (or her supervisor, manager or deputy) gets the marketer app: the web app for iPhone and any browser,
// and the signed Android APK. One source for the console invitations and the sales sign-in page (staff-access).
// The web origin matches MARKETER_WEB_ORIGIN in supabase/functions/_shared/app-origins.ts and
// scripts/build-marketer-web.cjs (tests/marketer-app-links.test.cjs keeps them equal).
import {escapeHTML as E} from './console-model.js';

export const MARKETER_WEB_ORIGIN='https://web.nature-care.net';
// A stable alias that follows the newest published marketer release (netlify/edge-functions/android-downloads.js).
export const MARKETER_APK_URL='https://dashboard.nature-care.net/downloads/naturecare-marketer.apk';
export const SALES_ROLES=['marketer','supervisor','manager','deputy'];

const IPHONE_HINT='على آيفون: افتحي الرابط في Safari، ثم «مشاركة» ← «إضافة إلى الشاشة الرئيسية»، فيعمل كتطبيق وتصلك إشعاراته.';

// The ready message an admin sends. The password never travels in it: the admin hands it over separately.
export function inviteMessage({kind='team',team='',code='',name='',phone=''}={}){
 const hello=name?`أهلاً ${name}،`:'أهلاً،';
 const intro=kind==='team'?`ندعوكِ للانضمام إلى فريق «${team}» في NatureCare.`
  :kind==='password'?'جهّزنا لكِ كلمة مرور مؤقتة لحسابكِ في NatureCare.'
  :'حسابكِ في تطبيق مسوّقات NatureCare جاهز.';
 const steps=kind==='team'
  ?['١. افتحي التطبيق واختاري «انضمام».',`٢. أدخلي كود الفريق: ${code}`,'٣. يُفعَّل حسابكِ بعد موافقة مشرفة الفريق.']
  :[`١. افتحي التطبيق وادخلي برقم موبايلكِ${phone?': '+phone:''}.`,
    kind==='password'?'٢. استخدمي كلمة المرور المؤقتة التي تصلكِ منّا في رسالة منفصلة، ثم اختاري كلمة جديدة.':'٢. استخدمي كلمة المرور التي تصلكِ منّا في رسالة منفصلة.'];
 return [hello,intro,'',
  'آيفون أو أي متصفح:',MARKETER_WEB_ORIGIN,
  'أندرويد (تنزيل التطبيق):',MARKETER_APK_URL,'',
  ...steps,'',IPHONE_HINT].join('\n');
}

// WhatsApp with the message prefilled, addressed to a Syrian mobile number when one is known.
export function whatsappLink(text,phone=''){
 const local=String(phone||'').replace(/\D/g,'');
 const number=/^09\d{8}$/.test(local)?'963'+local.slice(1):/^9639\d{8}$/.test(local)?local:'';
 return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

// The two ways in, as two large targets. `icon` is the caller's icon renderer (console-views.js), or none.
export function appWays(icon=()=>'',{compact=false}={}){
 return `<div class="mk-ways${compact?' compact':''}">
  <a class="mk-way" href="${MARKETER_WEB_ORIGIN}" target="_blank" rel="noopener">
   <span class="mk-way-icon" aria-hidden="true">${icon('globe')}</span>
   <span class="mk-way-text"><b>آيفون أو أي متصفح</b><bdi dir="ltr">web.nature-care.net</bdi>
    <small>من Safari: «مشاركة» ← «إضافة إلى الشاشة الرئيسية» ليعمل كتطبيق وتصل إشعاراته.</small></span>
   <span class="mk-way-go" aria-hidden="true">${icon('arrow-up-right')}</span></a>
  <a class="mk-way" href="${MARKETER_APK_URL}" rel="noopener">
   <span class="mk-way-icon android" aria-hidden="true">${icon('device-mobile')}</span>
   <span class="mk-way-text"><b>أندرويد</b><bdi>تنزيل التطبيق (APK)</bdi>
    <small>أحدث إصدار موقَّع. يعمل الرابط الأول على أندرويد أيضاً دون تنزيل.</small></span>
   <span class="mk-way-go" aria-hidden="true">${icon('download-simple')}</span></a>
 </div>`;
}

// The invitation sheet body and its footer. kind: team (join code), account (new account), password (temporary).
export function inviteSheet(icon,{kind='team',team='',code='',name='',phone='',share=false}={}){
 const text=inviteMessage({kind,team,code,name,phone});
 const title=kind==='team'?'ادعُ مسوّقة إلى الفريق':kind==='password'?'أرسل طريقة الدخول':'الحساب جاهز، أرسل الدعوة';
 const lead=kind==='team'?'أرسل الرسالة لمن تريد الانضمام: تُنشئ حسابها بنفسها بكود الفريق، ثم توافق المشرفة.'
  :kind==='password'?'سلّم الكلمة المؤقتة وحدها، وأرسل هذه الرسالة لتعرف صاحبة الحساب أين تدخل.'
  :'أرسل هذه الرسالة لصاحبة الحساب، وسلّم كلمة المرور وحدها.';
 const fact=kind==='team'
  ?`<div class="mk-code"><span>كود الفريق</span><bdi dir="ltr" data-mk-code>${E(code)}</bdi></div>`
  :phone?`<div class="mk-code"><span>رقم الدخول</span><bdi dir="ltr">${E(phone)}</bdi></div>`:'';
 return `<div class="sheet-body mk-invite" data-mk-invite>
  <div class="mk-invite-hero"><span class="mk-invite-mark" aria-hidden="true">${icon('leaf')}</span>
   <div><h3>${E(title)}</h3><p>${E(lead)}</p></div></div>
  ${fact}
  ${appWays(icon)}
  <label class="field mk-message"><span>الرسالة الجاهزة</span><textarea readonly rows="9" dir="rtl" data-mk-message>${E(text)}</textarea></label>
  <p class="sr-only" role="status" aria-live="polite" data-mk-live></p>
 </div>
 <footer class="sheet-footer mk-invite-actions">
  ${share?`<button type="button" class="button secondary" data-action="mk-share">${icon('share-network')}<span>مشاركة</span></button>`:''}
  <a class="button secondary mk-whatsapp" href="${E(whatsappLink(text,kind==='team'?'':phone))}" target="_blank" rel="noopener">${icon('chat-circle')}<span>واتساب</span></a>
  <button type="button" class="button primary" data-action="mk-copy">${icon('copy')}<span>نسخ الرسالة</span></button>
 </footer>`;
}
