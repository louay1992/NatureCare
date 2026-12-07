# 2026-12-07 · Claude · #231 · فك ربط النطاق captain.nature-care.net من NatureCare

**ما تغيّر:**
- قال المالك إن `captain.nature-care.net` تابع لمشروع آخر وليس لـ NatureCare، وطلب تصحيح الوثائق وحذف التحويل وربط النطاق
  بمشروعنا فقط (دون حذف صفحة `captain.html`).
- `netlify.toml`: حُذف تحويل `https://captain.nature-care.net/` إلى `/captain`. بقي المسار `/captain` على أصل النشر.
- `supabase/functions/_shared/app-origins.ts`: أُزيل النطاق من `BUSINESS_APP_ORIGINS`، فلا تقبل خدمات الخادم طلبات المتصفح منه.
  اختباران أولاً: `tests/admin-set-password.test.cjs` يعدّه أصلاً أجنبياً، و`tests/owner-domain.test.cjs` يتوقع 403 منه.
- `README.md` و`docs/project-map.ar.md`: حُذف صفّا «الكابتن على الويب» بهذا النطاق، وأُضيفت ملاحظة أنه لمشروع آخر.
- ملفات `docs/verification/*.json` ومدخلات الأرشيف سجلات تاريخية، تُركت كما هي.

**ما مسّ الإنتاج:**
- تُنشر اللوحة من `main` تلقائياً، فيتوقف تحويل النطاق إلى `/captain` مع الدمج.
- لم تُعد خدمات Supabase نشرها: الخدمات المنشورة ما زالت تقبل النطاق في CORS حتى تُنشر من `main`. الخطر منخفض لأن الخدمات
  تطلب رمز دخول لا تملكه صفحة من أصل آخر.

**ما بقي:**
- قرار المالك: يبقى النطاق مضافاً إلى مشروع Netlify `naturecare-operations` كما هو، فيعرض الصفحة الرئيسية لهذا النشر بدل
  التحويل. سيُعدّ المالك نطاقاً جديداً خاصاً بـ NatureCare؛ عندها يُضاف إلى `netlify.toml` و`BUSINESS_APP_ORIGINS` والوثائق.
- إعادة نشر الخدمات التي تستورد `app-origins.ts` مع أول نشر للخدمات من `main`، بقرار المالك.
