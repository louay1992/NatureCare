# 2026-12-15 · Claude · تطبيق ترحيل لوحة الاتصالات ونشر `telecom-worker` على الإنتاج

**ما تغيّر:**
- لا تغيير في الشيفرة. هذا المدخل يسجّل ما طُبّق على الإنتاج بعد دمج #400 في `main` (`fc37a2f0`) بطلب لؤي.

**ما مسّ الإنتاج:**
- طُبّق الترحيل `20261215220000_telecom_console_controls` على المشروع `kppfaheorfkpifihjcpw` في معاملة واحدة محروسة ببصمة النص.
  - البصمة المسجّلة في `supabase_migrations.schema_migrations` هي `7c51d94b601cd71773f20d292c7a0e78`، وتطابق الملف في `main`.
  - أُنشئت `telecom_save_units` و`telecom_set_live`، وصلاحية تنفيذهما للمستخدمين المسجّلين فقط، والدالتان تتحققان من المالك مع MFA.
  - أُنشئت `telecom_worker_key`، وصلاحية تنفيذها لـ `service_role` وحده.
  - صارت `telecom_pricing_panel` تعرض `dispatch` و`units`.
  - بقي الموصل `PRIMARY` غير مفعّل (`live=false`)، ولم تُضف أي وحدة.
- نُشرت `telecom-worker` (الإصدار 2، بلا تحقق JWT) من ملفات `main`.
  - طلب POST بلا رؤوس 403، و OPTIONS من اللوحة 204، ومن أصل غريب 403.
  - مفتاح عشوائي صالح الشكل في `x-telecom-key` يُرفض بـ 403.
- لم يُنشأ أي سرّ في Vault، ولم يُشغّل `scripts/telecom-schedule.sql`، ولم يُضبط أي إعداد للدوال.

**ما بقي:**
- قبل أن يبدأ الشحن من اللوحة، بقرار لؤي:
  - تُنشأ أسرار Vault (`telecom_worker_secret` عشوائياً داخل القاعدة، و`telecom_project_url`) ويُشغّل `scripts/telecom-schedule.sql`، كما في الخطوة 6 من `docs/telecom-operations.ar.md`.
  - ثم يثبت لؤي الوحدات ويعتمد التسعير ويشغّل الشحن من «اتصالات» في اللوحة.
- لم يُطبّق الترحيل على المعاينة `hhlxiiflagorbnodmhed` لأنها غير متاحة من هذه الجلسة.
