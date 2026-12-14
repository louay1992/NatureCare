# 2026-12-14 · Claude · نشر #367 على الإنتاج

**ما تغيّر:**
- لا تغيير في الكود. هذا المدخل يسجّل نشر طلب ChatGPT ‏#367 (إدارة موبايل الموظفين ورموز الإحالة) على الإنتاج بعد أن دمجه المالك.

**ما مسّ الإنتاج:**
- طُبّق الترحيلان `20261215160000_staff_contact_and_referrals.sql` و`20261215160100_staff_supervisor_phone_compat.sql` على `kppfaheorfkpifihjcpw` بنصّهما كما في `main`. سُجّلا في `supabase_migrations.schema_migrations` بالرقمين نفسيهما والاسمين `staff_contact_and_referrals` و`staff_supervisor_phone_compat`.
- تحقّقتُ بعد التطبيق: الدوال `admin_user_referrals` و`admin_rotate_referral` و`admin_prepare_staff_phone` و`staff_referral_preview` و`check_staff_phone` و`sync_admin_staff_phone` موجودة. للدالة `staff_prepare` توقيع واحد يقبل رمز الإحالة ونسخته، والمشغّل `admin_staff_phone_sync` قائم على `auth.users`، وشرط الخدمة الذاتية للمشرفة (`supervisor_self`) موجود.
- نُشرت الخدمة `staff-create` (الإصدار 10) والخدمة الجديدة `staff-change-phone` (الإصدار 1)، وكلتاهما بلا تحقق JWT على البوابة، كما في `supabase/config.toml`.
- المعاينة `hhlxiiflagorbnodmhed` لا تصل إليها هذه الجلسة، فلم يُطبَّق عليها شيء.

**ما بقي:**
- تطبيق الترحيلين ونشر الخدمتين على المعاينة.
- تجربة تغيير موبايل حساب ونسخ رمز إحالة من اللوحة على الإنتاج، بحساب اختبار ومن دون حذف بيانات.
