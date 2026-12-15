# 2026-12-15 · Claude · تطبيق ترحيل عروض المسوّقة (#405) على الإنتاج

**ما تغيّر:**
- لا تغيير في الشيفرة. دُمج #405 في `main` (`955ffe7e`) بعد نجاح كل الفحوص، وهذا المدخل يسجّل تطبيق ترحيله.

**ما مسّ الإنتاج:**
- طُبّق `20261216000000_showcase_offers` على المشروع `kppfaheorfkpifihjcpw` في معاملة واحدة. ترفض المعاملة التنفيذ إن كان الترحيل مسجّلاً من قبل، أو إن لم تطابق بصمة النص الملف في `main`.
  - البصمة المسجّلة في `supabase_migrations.schema_migrations` هي `5b53fbb9c04674a6b107eb362c7944ba`.
  - أُضيف العمود `product_offers.everywhere` والدالة `admin_offer_everywhere`. صلاحية تنفيذها لـ`authenticated` فقط، وتتحقق داخلها من أن المستخدم من الإدارة.
  - أُنشئت `showcase_company_offers` و`showcase_hidden_offers` و`showcase_offers` و`showcase_offer_checks` و`showcase_cut` و`showcase_publishable`، وسُحبت صلاحية تنفيذها من `public` و`anon` و`authenticated`.
  - استُبدلت `showcase_clean` ذات الوسائط الثلاثة و`showcase_changes` و`showcase_state` و`showcase_publish` و`showcase_default_draft`.
  - صار في كل مسودة ونسخة منشورة المفتاحان `offers` و`hidden_offers`.

**ما بقي:**
- لم يُطبّق على المعاينة `hhlxiiflagorbnodmhed` لأنها غير متاحة من هذه الجلسة.
- تظهر «عروضي» في تطبيق المسوّقة على الهاتف مع البناء القادم حين يطلبه لؤي. ومفتاح «يظهر عند كل المسوّقات» في اللوحة يُنشر من `main`.
- تطبيق العتبات (ق17) والنقاط (ق19) ورفض القطعة المجانية عند الطلب (ق20) يأتي مع طلب الزبون من المعرض.

**اقتراحات:**
- لا شيء جديد.
