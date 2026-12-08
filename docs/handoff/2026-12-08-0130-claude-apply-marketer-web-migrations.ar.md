# 2026-12-08 · Claude · #261 · تطبيق ترحيلَي تطبيق المسوّقة على الويب على المعاينة والإنتاج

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

**ما بقي:**
- **نشر دوال الخادم على الإنتاج: ينتظر موافقة المالك.** اثنتا عشرة دالة من `main` `7a0159bb`:
  - `marketer-register` و`marketer-change-phone` و`ads-partner-invite` و`staff-create` و`staff-recover-access`.
  - `admin-set-password` و`owner-invite-admin` و`owner-manage-admin` و`webpage-text` و`app-diagnostics` و`native-device`
    و`send-push`.
  - حتى تُنشر:
    - `OPTIONS` من `https://web.nature-care.net` يُرفض بـ403 في `marketer-register`، فالتسجيل وتغيير الرقم وتشخيص التطبيق
      لا تعمل من الويب.
    - `send-push` لا يرسل بعد إلى متصفح المسوّقة.
- `ads-meta-connect` لا تُنشر الآن: نسخة `main` فيها الدخول بتطبيق فيسبوك، المحجوز مع ترحيله حتى موافقة Meta. فربط
  فيسبوك من «إعلاناتي» على الويب يبقى مرفوضاً في CORS حتى ذلك الحين.
- **على المالك:**
  - إضافة `https://web.nature-care.net` إلى عناوين التحويل في Supabase Auth.
  - ثم ضبط `NATURECARE_MARKETER_GOOGLE_WEB=1` في Netlify لتفعيل دخول Google على الويب.
- التجربة على iPhone وجهاز Android حقيقيين: التثبيت من الدعوة، والإشعارات، ولوحة المفاتيح، والرجوع في Chrome قبل أي لمسة.

**اقتراحات:**
- لا جديد.
