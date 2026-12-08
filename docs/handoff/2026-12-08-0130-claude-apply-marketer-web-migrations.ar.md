# 2026-12-08 · Claude · #261 · ترحيلا تطبيق المسوّقة على الويب ودوال الخادم على المعاينة والإنتاج

**ما تغيّر:**
- **الدمج:** #261 في `main` بالدمج المضغوط `7a0159bbf879cce17dadd4c7a4d71c052c27d512`، بعد نجاح كل الفحوص وبلا تعارض.
- **التطبيق:** على المعاينة (`hhlxiiflagorbnodmhed`) ثم الإنتاج (`kppfaheorfkpifihjcpw`):
  - `20261207160000_marketer_web_push`، وبصمته `85159d92bca262dbf1b5fd95f109de19`.
  - `20261207170000_marketer_web_installations`، وبصمته `999e8ede1d17d7448a72e9472e770219`.
  - نص الملف من `main` حرفياً، مع صف السجل في `supabase_migrations.schema_migrations` وحارس md5 في المعاملة نفسها.
  - البصمتان المسجّلتان تطابقان `main` في القاعدتين.
  - تحققتُ قبل التطبيق من أن لا نسخة احتياطية تعمل، ومن أن كل اشتراك إشعار قائم له مالك واحد، فيقبله القيد الجديد.
- **التحقق بعد التطبيق، في القاعدتين:**
  - عمودا `app_scope` و`binding_id` في `push_subscriptions`، وعمودا `platform` و`source_commit` في
    `naturecare_private.marketer_installations`.
  - الدوال الأربع موجودة: `save_marketer_push_subscription` و`remove_marketer_push_subscription` و`marketer_web_push_targets`
    و`marketer_has_push_target`.
  - صيغتا `marketer_report_installation`: الخماسية الجديدة، والثلاثية التي تبقى لتطبيقات أندرويد المنشورة.
  - في الإنتاج اشتراكان قائمان أخذا نطاقيهما (`captain` و`admin`). لا اشتراك بلا نطاق.
- **الموقع:** نشر Netlify من `main`:
  - `https://web.nature-care.net/` يخدم تطبيق المسوّقة.
  - `/marketer/manifest.webmanifest` بنوع `application/manifest+json`.
  - `dashboard.nature-care.net/marketer/*` يحوّل بـ301 إلى `https://web.nature-care.net/`.

**ما مسّ الإنتاج:**
- الترحيلان أعلاه على الإنتاج والمعاينة. لم تُنشأ بيانات ولم تُحذف.
- **دوال الخادم، بموافقة المالك («نعم موافق، انشر الدوال»):** اثنتا عشرة دالة من `main` `7a0159bb` على الإنتاج عبر
  Supabase CLI (`functions deploy --use-api`):
  - الإصدارات بعد النشر: `admin-set-password` v13، و`ads-partner-invite` v5، و`app-diagnostics` v7،
    و`marketer-change-phone` v7، و`marketer-register` v8، و`native-device` v12، و`owner-invite-admin` v14،
    و`owner-manage-admin` v12، و`send-push` v17، و`staff-create` v8، و`staff-recover-access` v7، و`webpage-text` v11.
  - `verify_jwt` كما كان: معطّل في الاثنتي عشرة.
  - أُعيد تنزيل كل دالة بعد النشر: ملفاتها الثمانية والعشرون مطابقة لـ`main` بايتاً ببايت.
  - `node scripts/verify-production.mjs`: الأربعة ناجحة.
  - `send-push` بـ`GET` يعيد مفتاح Web Push العام.
  - `OPTIONS` من `web.nature-care.net`:
    - يُقبل في دوال المسوّقة: `marketer-register` و`marketer-change-phone` و`app-diagnostics` و`native-device`
      و`send-push`.
    - يُرفض (403) في دوال اللوحة: `admin-set-password` و`staff-create` و`staff-recover-access` و`owner-invite-admin`
      و`owner-manage-admin` و`ads-partner-invite` و`webpage-text`. تطبيق المسوّقة لا يستدعي أياً منها.
  - `OPTIONS` من `dashboard.nature-care.net` يُقبل في الاثنتي عشرة، ومن `captain.nature-care.net` يُرفض فيها كلها إلا
    `send-push`، كما كان.
  - `POST` بلا دخول إلى `marketer-change-phone` يعيد 401.
- `admin-ai` لم تُنشر ولم تتغير.
- **دخول Google على الويب، من المالك:**
  - أضاف المالك `https://web.nature-care.net/` إلى عناوين التحويل في Supabase Auth للإنتاج. الشرطة الأخيرة تطابق
    `redirectTarget` في `apps/marketer/src/live/googleWeb.ts`.
  - ضبط `NATURECARE_MARKETER_GOOGLE_WEB=1` لبناء الإنتاج في Netlify، وأعاد نشر `main`.
  - تحققتُ:
    - العنوان في `uri_allow_list` ومزوّد Google مفعّل.
    - زر «الدخول بحساب Google المربوط» ظاهر على `web.nature-care.net` بمقاسَي iPhone وAndroid.
    - الضغط عليه ينقل إلى `accounts.google.com`، وعنوان العودة `…supabase.co/auth/v1/callback`.
    - لم أكمل دخولاً بحساب حقيقي.

**ما بقي:**
- `ads-meta-connect` لا تُنشر الآن: نسخة `main` فيها الدخول بتطبيق فيسبوك، المحجوز مع ترحيله حتى موافقة Meta. فربط
  فيسبوك من «إعلاناتي» على الويب يبقى مرفوضاً في CORS حتى ذلك الحين.
- التجربة على iPhone وجهاز Android حقيقيين: دخول Google حتى العودة إلى التطبيق، والتثبيت من الدعوة، والإشعارات، ولوحة المفاتيح، والرجوع في Chrome قبل أي لمسة.

**اقتراحات:**
- لا جديد.
