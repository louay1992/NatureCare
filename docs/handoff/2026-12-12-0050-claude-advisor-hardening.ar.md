# 2026-12-12 · Claude · سد ثلاث ملاحظات أمنية في قاعدة الإنتاج

**ما تغيّر:** أظهر فحص الأمان في Supabase لقاعدة الإنتاج `kppfaheorfkpifihjcpw` (قراءة 12 كانون الأول 00:23 UTC) ثلاث ملاحظات يمكن إصلاحها بالكود: الدالتان `public.norm_phone` و`public.status_ar` تعملان بمسار بحث قابل للتغيير، ودالة الزناد `public.trg_customer` (SECURITY DEFINER) قابلة للتنفيذ من كل الأدوار ومنها anon. الترحيل `20261212010000_advisor_hardening.sql` يثبت مسار البحث للدالتين (تستخدمان دوال pg_catalog فقط فلا تتغير نتائجهما)، ويسحب صلاحية التنفيذ على `trg_customer` من public وanon وauthenticated وservice_role. الزناد على orders باقٍ ويعمل، لأن إطلاق الزناد لا يتحقق من EXECUTE.

**الاختبارات:** `tests/database-advisor-hardening.test.cjs` كُتب أولًا وفشل على main (3 من 4)، ثم نجح بعد الترحيل. اختبارات `syrian-mobile-validation` و`captain-private-sales` (تُطلق الزناد فعليًا) و`migration-numbers` و`preview-migration-chain` و`schema-baseline` و`staff-perms-grant` و`full-system` ناجحة محليًا.

**ما مسّ الإنتاج:** دُمج #337 في 12 كانون الأول 04:07 UTC (`bb5e488`)، وطُبّق الترحيل حرفيًا على الإنتاج `kppfaheorfkpifihjcpw` في 04:07 UTC، ثم صُحّح سجله في `supabase_migrations.schema_migrations` إلى الرقم `20261212010000` بنص الملف نفسه (بصمة md5 `c4fae38f…` تطابق الملف)، لأن أداة التطبيق سجّلته أولًا برقم وقت التطبيق. تحقق بعده: الدالتان بمسار بحث فارغ وتعطيان النتائج نفسها، ولا تنفيذ لـ anon أو authenticated على `trg_customer`، والزناد على orders مفعّل. فحص الأمان بعدها: اختفت ملاحظة مسار البحث، وبقيت ثلاث دوال لـ anon فقط (المقصودة). غير تدميري: لا جداول ولا صفوف ولا أزناد تغيرت.

**ما بقي:** ملاحظة «حماية كلمات المرور المسرّبة» إعداد في Supabase Auth يُفعَّل من لوحة Supabase، لا من الكود. الدوال الثلاث الأخرى المتاحة لـ anon (`app_brand_logo` و`marketer_google_signup_status` و`marketer_register_provinces`) تخدم شاشات ما قبل الدخول وتُركت عمدًا. قاعدة المعاينة `hhlxiiflagorbnodmhed` في منظمة أخرى لا تصل إليها هذه الجلسة.

**اقتراحات:** مراجعة دورية لفحص الأمان في التقرير اليومي، والتمييز بين ما هو مقصود (دوال ما قبل الدخول) وما هو ثغرة.
