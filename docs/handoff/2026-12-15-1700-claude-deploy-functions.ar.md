# 2026-12-15 · Claude · نشر أربع دوال حافة وجدول مزامنة الكتالوج على الإنتاج

**ما تغيّر:**
- لا تغيير في الشيفرة. هذا المدخل يسجّل نشر أربع دوال من `main` (`348dd658`) على الإنتاج بطلب لؤي.
- قبل النشر قارنتُ ملفات `main` بأوقات النشر. ثلاث دوال كانت أقدم من الشيفرة، وواحدة لم تُنشر قط.

**ما مسّ الإنتاج:**
- نُشرت على المشروع الأساسي `kppfaheorfkpifihjcpw`، وكلها بلا تحقق JWT كما في `supabase/config.toml`:
  - `marketer-register` (الإصدار 14).
  - `owner-invite-admin` (الإصدار 17).
  - `owner-manage-admin` (الإصدار 15).
  - `telecom-worker` (الإصدار 1، أول نشر).
- اختبار بعد النشر، بلا أي أثر في البيانات:
  - `marketer-register`: ‏OPTIONS ‏200، وطلب فارغ 400 «أكملي كل الحقول.»، وأصل غريب 403.
  - `owner-invite-admin` و`owner-manage-admin`: ‏OPTIONS ‏200، وطلب بلا جلسة 401، وأصل غريب 403.
  - `telecom-worker`: طلب POST بلا رؤوس ولا تذكرة 403، و OPTIONS من اللوحة 204، ومن أصل غريب 403.
- يبقى إرسال `telecom-worker` معطّلاً ما دام `TELECOM_SEND_ENABLED` لا يساوي `1`. لم يُضبط أي سرّ ولم يُغيَّر أي إعداد.
- بطلب لؤي شُغّل `scripts/telecom-catalog-schedule.sql` كما هو في `main`، فأُنشئ جدول pg_cron `naturecare-telecom-catalog-v1` (الرقم 21) كل دقيقة. لم يكن قبله جدول اتصالات.
  - أول تشغيل في 09:02 UTC أصدر تذكرة، وردّت `telecom-worker` بـ 204.
  - حدّث الموصل `PRIMARY` كتالوجه بالمنتجات الأربعة (`syriatel` و`mtn` و`syriatel_cash` و`mtn_cash`). يبقى الموصل غير مفعّل (`live=false`).
  - التشغيل التالي لم يُصدر تذكرة، وهذا متوقع لأن الكتالوج لم يتجاوز عمره 90 ثانية.

**ما بقي:**
- لا تشغّل `scripts/telecom-schedule.sql` (طابور التحويلات) في هذه المرحلة، ولا تفعّل `TELECOM_SEND_ENABLED` قبل قرار لؤي.
- تبقى `ads-meta-connect` على نسختها القديمة عمداً مع ترحيلها المؤجّل `20261205040000_ads_meta_app_connect` حتى موافقة Meta.
- لم تُمسّ دالتا الفحص `rasel-probe` و`nc-mahata-telecom-check` الموجودتان في الإنتاج وحده.
- لم تُنشر الدوال على المعاينة `hhlxiiflagorbnodmhed` لأنها غير متاحة من هذه الجلسة.
