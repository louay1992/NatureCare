# 2026-12-15 · Claude · تطبيق ترحيل تثبيت المنتجات وصور المعرض (#393) على الإنتاج

**ما تغيّر:**
- لا تغيير في الشيفرة. هذا المدخل يسجّل تطبيق ترحيل #393 على الإنتاج بعد دمجه في `main` (`49fe8a1f`) بطلب لؤي.
- اتُّفق أولاً أن تطبّقه جلسة #393 نفسها. ولما لم يُطبَّق بعد الدمج طلبه لؤي من هذه الجلسة، فأُبلغت تلك الجلسة قبل التطبيق وبعده حتى لا يُطبَّق مرتين.

**ما مسّ الإنتاج:**
- طُبّق `20261215210000_showcase_pins_photos` على المشروع `kppfaheorfkpifihjcpw` في معاملة واحدة محروسة ببصمة النص. ترفض المعاملة التنفيذ إن كان الترحيل مسجّلاً من قبل.
  - البصمة المسجّلة في `supabase_migrations.schema_migrations` هي `76f4386b173847f47ce50d220fbef8ff`، وتطابق الملف في `main`.
  - أُضيف العمود `seller_stores.cover_path`.
  - أُنشئت `showcase_photo` و`showcase_pins`، ونسخة `showcase_clean` ذات الوسائط الثلاثة. سُحبت صلاحية تنفيذها من `public` و`anon` و`authenticated`.
  - استُبدلت `showcase_save` و`showcase_changes` و`showcase_state` و`showcase_publish` و`showcase_default_draft`.
  - صار في كل مسودة مفتاح `pins`.
  - أُنشئت الحاوية الخاصة `showcase-photos`، وحدّها 2 ميغابايت لصور `image/jpeg` فقط. لها السياسات `seller_pictures_read` و`seller_pictures_upload` و`seller_pictures_delete`.

**ما بقي:**
- لم يُطبّق الترحيل على المعاينة `hhlxiiflagorbnodmhed` لأنها غير متاحة من هذه الجلسة.
- تظهر الميزات الجديدة في تطبيق المسوِّقة على الهاتف مع البناء القادم، حين يطلبه لؤي. أما نسخة الويب فتُنشر من `main`.
