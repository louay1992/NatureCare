// How a marketer (or her supervisor, manager or deputy) gets the marketer app: the web app for iPhone and any browser,
// and the signed Android APK. One source for the console invitations and the sales sign-in page (staff-access).
// The web origin matches MARKETER_WEB_ORIGIN in supabase/functions/_shared/app-origins.ts and
// scripts/build-marketer-web.cjs (tests/marketer-app-links.test.cjs keeps them equal).
import {escapeHTML as E} from './console-model.js';

export const MARKETER_WEB_ORIGIN='https://web.nature-care.net';
// A stable alias that follows the newest published marketer release (netlify/edge-functions/android-downloads.js).
export const MARKETER_APK_URL='https://dashboard.nature-care.net/downloads/naturecare-marketer.apk';
export const SALES_ROLES=['marketer','supervisor','manager','deputy'];

// The marketer app's own labels, quoted in the steps so a marketer finds exactly what the message names
// (AuthScreen.tsx and RegisterScreen.tsx; tests/marketer-app-links.test.cjs keeps them equal).
export const APP_LABELS=Object.freeze({register:'مسوّقة جديدة؟ أنشئي حسابًا',teamCode:'كود الفريق',forgot:'نسيتِ كلمة المرور؟'});

const IPHONE_HINT='على آيفون: افتحي الرابط في Safari، ثم «مشاركة» ← «إضافة إلى الشاشة الرئيسية»، فيعمل كتطبيق وتصلك إشعاراته.';

// The ready message an admin sends. The password never travels in it: the admin hands it over separately.
// kind: team (join code), account (just created: the admin set its password), password (a temporary password),
// signin (an existing account: she signs in with the password she chose; `status` pending adds the approval step).
export function inviteMessage({kind='team',team='',code='',name='',phone='',status=''}={}){
 const hello=name?`أهلاً ${name}،`:'أهلاً،';
 const intro=kind==='team'?`ندعوكِ للانضمام إلى فريق «${team}» في NatureCare.`
  :kind==='password'?'جهّزنا لكِ كلمة مرور مؤقتة لحسابكِ في NatureCare.'
  :kind==='signin'?'هذه طريقة الدخول إلى حسابكِ في تطبيق مسوّقات NatureCare.'
  :'حسابكِ في تطبيق مسوّقات NatureCare جاهز.';
 const first=`١. افتحي التطبيق وادخلي برقم موبايلكِ${phone?': '+phone:''}.`;
 const steps=kind==='team'
  ?[`١. افتحي التطبيق واضغطي «${APP_LABELS.register}»، أو اختاري «إنشاء حساب جديد» ثم «مسوّقة» على الويب.`,`٢. اكتبي في خانة «${APP_LABELS.teamCode}»: ${code}`,'٣. يُفعَّل حسابكِ بعد موافقة مشرفة الفريق.']
  :kind==='signin'
  ?[first,`٢. ادخلي بكلمة المرور التي اخترتِها. إن نسيتِها فاضغطي «${APP_LABELS.forgot}» واطلبي استعادة الوصول من مشرفتكِ أو الإدارة.`,
    ...(status==='pending'?['٣. يُفعَّل حسابكِ بعد موافقة مشرفة الفريق.']:[])]
  :[first,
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

// The two ways in, as two large targets. `icon` is the caller's icon renderer (console-views.js), or none. `compact`
// shortens the hints for narrow places (the sales sign-in page on a 320 px phone).
export function appWays(icon=()=>'',{compact=false}={}){
 const webHint=compact?'في Safari: «مشاركة» ← «إضافة إلى الشاشة الرئيسية».':'من Safari: «مشاركة» ← «إضافة إلى الشاشة الرئيسية» ليعمل كتطبيق وتصل إشعاراته.';
 const apkHint=compact?'أحدث إصدار موقَّع.':'أحدث إصدار موقَّع. يعمل الرابط الأول على أندرويد أيضاً دون تنزيل.';
 return `<div class="mk-ways${compact?' compact':''}">
  <a class="mk-way" href="${MARKETER_WEB_ORIGIN}" target="_blank" rel="noopener">
   <span class="mk-way-icon" aria-hidden="true">${icon('globe')}</span>
   <span class="mk-way-text"><b>${compact?'آيفون والمتصفح':'آيفون أو أي متصفح'}</b><bdi dir="ltr" class="mk-domain">web.nature-care.net</bdi>
    <small>${webHint}</small></span>
   <span class="mk-way-go" aria-hidden="true">${icon('arrow-up-right')}</span></a>
  <a class="mk-way" href="${MARKETER_APK_URL}" rel="noopener">
   <span class="mk-way-icon android" aria-hidden="true">${icon('device-mobile')}</span>
   <span class="mk-way-text"><b>أندرويد</b><bdi>تنزيل التطبيق (APK)</bdi>
    <small>${apkHint}</small></span>
   <span class="mk-way-go" aria-hidden="true">${icon('download-simple')}</span></a>
 </div>`;
}

// Who may be sent the sign-in message from her account sheet: an account with a sign-in that is not rejected or
// suspended (a pending or teamless marketer can sign in and sees her state in the app).
export function signinInvitable(d){
 return !!d?.user_id&&d.status!=='rejected'&&d.status!=='suspended'&&!d.suspended;
}

// The invitation sheet body and its footer. kind: team (join code), account (just created), password (temporary),
// signin (an existing account).
export function inviteSheet(icon,{kind='team',team='',code='',name='',phone='',status='',share=false}={}){
 const text=inviteMessage({kind,team,code,name,phone,status});
 const title=kind==='team'?'ادعُ مسوّقة إلى الفريق':kind==='password'||kind==='signin'?'أرسل طريقة الدخول':'الحساب جاهز، أرسل الدعوة';
 const lead=kind==='team'?'أرسل الرسالة لمن تريد الانضمام: تُنشئ حسابها بنفسها بكود الفريق، ثم توافق المشرفة.'
  :kind==='password'?'سلّم الكلمة المؤقتة وحدها، وأرسل هذه الرسالة لتعرف صاحبة الحساب أين تدخل.'
  :kind==='signin'?'رسالة تذكّر صاحبة الحساب أين تدخل وبأي رقم. تدخل بكلمة المرور التي اختارتها، ولا تحمل الرسالة أي كلمة مرور.'
  :'أرسل هذه الرسالة لصاحبة الحساب، وسلّم كلمة المرور وحدها.';
 const fact=kind==='team'
  ?`<div class="mk-code"><span>كود الفريق</span><bdi dir="ltr" data-mk-code>${E(code)}</bdi></div>`
  :phone?`<div class="mk-code"><span>رقم الدخول</span><bdi dir="ltr">${E(phone)}</bdi></div>`:'';
 return `<div class="sheet-body mk-invite" data-mk-invite data-mk-kind="${E(kind)}">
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
