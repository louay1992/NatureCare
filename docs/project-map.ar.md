# خريطة مشروع NatureCare

مرجع واحد لما هو **حي** وما هو **خارج التشغيل**. يُحدَّث مع كل تغيير في البنية. الحالة الموثقة: 29 تشرين الثاني 2026.

ما نفّذه كل وكيل (Claude وChatGPT) مؤخراً، وما بقي، في `docs/agent-handoff.ar.md`. يُقرأ قبل البدء ويُحدَّث بعد كل دمج.

## المستودعات

| المستودع | الظهور | المحتوى | الفرع المعتمد |
| --- | --- | --- | --- |
| `louay1992/NatureCare` | عام | الويب (اللوحات)، وتطبيقا الكابتن والمسوّقة (`apps/`)، وقاعدة البيانات، والدوال، والاختبارات | `main` |

المستودع الوحيد المرجع. **كود تطبيق المسوّقة صار علنيًا مع المستودع** (قرار المالك عند النقل). مستودع `louay1992/NatureCare-Marketer` القديم لم يعد المرجع ولا يُعمل فيه؛ يبقى للتاريخ فقط، ولم يُنقل تاريخه (نُقلت لقطة المصدر عند الالتزام `310d818`).

الفروع القصيرة لكل تغيير، وتُحذف بعد الدمج. لا يُعمل على نسخة محلية قديمة: ابدأ دائمًا من `origin/main`.

## البيئات

| البيئة | المعرّف أو العنوان | ملاحظة |
| --- | --- | --- |
| قاعدة التشغيل | Supabase `kppfaheorfkpifihjcpw` (eu-central-1) | تُطابق ترحيلاتها مع ملفات `supabase/migrations/` بعد النشر |
| قاعدة التدريب | Netlify Database عبر `/api/training` | مستقلة تمامًا عن التشغيل |
| الويب | Netlify، مشروع `naturecare-operations` | يبني `dist/` من `main` |
| مشروع Supabase الآخر «الإدارة وكابتن التوصيل» (`jabapvnmfdflysxfxwwf`) | — | **ليس جزءًا من NatureCare ولا يُستخدم. لا يُلمس.** |
| بيئة القبول | — | **غير موجودة بعد.** تنتظر قرار التكلفة |
| النسخ الاحتياطي | Backblaze B2 | يوميًا 05:00 بتوقيت دمشق، وعامل عمليات المالك كل 5 دقائق |

## النطاقات

| النطاق | يفتح |
| --- | --- |
| `dashboard.nature-care.net` | لوحة الإدارة `/console` |
| `captain.nature-care.net` | الكابتن على الويب `/captain` |
| `control.nature-care.net` | لوحة المالك `/owner` |
| `naturecare-operations.netlify.app` | الأصل الافتراضي، ويخدم أيضًا `/downloads` وخدمة التدريب |

## التطبيقات

| التطبيق | المكان | الحزمة والإصدار |
| --- | --- | --- |
| لوحة الإدارة | `console.html` و`console-*.js` | ويب |
| لوحة المالك | `owner.html` و`owner-*.js` | ويب |
| دخول الموظفات | `staff-access.html` | ويب |
| الكابتن (أصلي) | `apps/captain/` | `net.naturecare.delivery.captain`، [2.1.5](https://github.com/louay1992/NatureCare/releases/tag/captain-v2.1.5) (بناء 20105) |
| الكابتن (ويب) | `captain.html` و`captain-app.js` | ويب، وجسر التطبيق القديم (`native-push.js` و`app-updates.js`) باقٍ لتثبيتات 1.x إن وُجدت |
| المسوّقة | `apps/marketer/` | `net.naturecare.marketer`، [الإصدار المنشور 1.1.0](https://github.com/louay1992/NatureCare/releases/tag/marketer-v1.1.0) (بناء 10100) |

## الخادم

- قاعدة PostgreSQL مع أمان الصفوف (RLS) ودوال RPC: كل منطق الأسعار والحجز والتسليم والتحصيل والصلاحيات هنا. العميل لا يقرر شيئًا.
- أرصدة فريق المبيعات: كشف حساب غير قابل للتعديل لكل شخص (`naturecare_private.ledger_entries`). الاستحقاق عند التسليم من الحصص المحفوظة، والمرتجع يعكسها، والسحب والمكافآت والحسومات بمفاتيح فريدة. القواعد في `docs/marketer-financial-decisions.ar.md`.
- إدارة المستخدمين (`console-users.js`، `admin_user_directory`/`admin_user_details`/`admin_user_update`): قائمة مضغوطة لكل نوع مستخدم تُحمَّل من الخادم صفحة صفحة (50) مع بحث على الخادم، وتفاصيل كاملة لكل شخص.
- الفرق (`console-teams.js`، `admin_team_directory`/`admin_team_filters`/`admin_team_details`، العمود `sales_teams.team_no`): قائمة فرق مرقّمة تُحمَّل صفحة صفحة مع فلاتر المشرفة ومديرة المبيعات والنائبة.
- الطلبات (`console-orders.js`، `admin_order_directory`/`admin_order_details`/`admin_order_change_marketer`/`admin_order_reassign`/`admin_order_export`، العمود `orders.cancelled_by`): قائمة من الخادم بفلاتر متكاملة وعدّادات، تفاصيل كاملة، تعديل وتغيير مسوّقة وإسناد قبل التسليم، وتصدير واستيراد Excel. القواعد في `docs/orders-management.ar.md`.
- مركز الكتالوج (`console-catalogue.js`، `admin_catalogue`/`admin_products_bulk`/`admin_save_collection`/`admin_product_history`، جداول `product_collections`/`product_collection_items`/`product_relations`): مجموعات تسويقية، وسوم، محتوى منظم، أدوار الوسائط ومصغراتها، جاهزية، إجراءات جماعية، ومعاينة هاتف.
- الرئيسية والبحث والسجل وتتبع الأثر (`console-home.js`، `admin_attention`/`admin_search`/`admin_audit`/`admin_order_trace`). التفاصيل في `docs/catalogue-and-operations.ar.md`.
- Edge Functions في `supabase/functions/`: `admin-set-password`, `native-device` (أجهزة الكابتن والإدارة والمسوّقة)، `owner-invite-admin`, `owner-manage-admin`, `marketer-register` (تسجيل مسوّقة ذاتياً من التطبيق، عام بلا جلسة), `send-push`, `staff-create`, `staff-recover-access` (استعادة وصول بمساعدة الإدارة بكلمة مؤقتة لمرة واحدة), `webpage-text`.

### المستودعات وفواتير المنتجات

يعرض `console-stock.js` المخزون بالفلاتر والصفحات من الخادم وسجل الحركات المرتبط بالفاتورة. تدير اللوحة اعتماد الفواتير، ويرسل تطبيق الكابتن الفواتير من «جرد المستودع». يوضح [دليل المستودعات](inventory-operations.ar.md) الفواتير والجرد. تعرض اللوحة «مناقلات المستودعات»، ويؤكد الكابتن الدفعات ضمن «المناقلات الواردة» في جرد المستودع. يشرح [دليل المناقلات](warehouse-transfers.ar.md) الحجز والشحن والاستلام وتسوية الفروقات.

## مرشح المسوّقة

مرشح `1.2.4` في [#46](https://github.com/louay1992/NatureCare/pull/46). الشاشات المشتركة في `apps/marketer/src/workspace/surfaces.ts`، ونطاق فرق أدوار المبيعات من `sales_workspace_scope`. ترحيلا صندوق الإشعارات والمتابعة وبرامج المبيعات هما `20261130002000` و`20261130002100`. يظهر قسم برامج المسوّقات في الكتالوج عند توفّر مخططه على الخادم.

يطوّر طلب الدمج الخاص بالمسوّقة مرشح 1.2.1 (بناء 10201). يشمل الملف الشخصي وأرباح المنتجات المحفوظة وسجل الطلبات والإعلانات. تُدار بطاقات الإعلانات من اللوحة ويقرأها التطبيق من قاعدة التشغيل نفسها بعد النشر. يشرح [دليل الإعلانات](marketer-home-campaigns.ar.md) موضع الإدارة وخطة التوسعة. ويشرح [دليل شعارات التطبيقات](app-branding.ar.md) تغيير الشعار داخل التطبيقات واختيار أيقونة الهاتف من أيقونات المناسبات المضمّنة وجدولتها من اللوحة دون إصدار جديد.

يضيف المرشح دالة `marketer-change-phone` لتعديل رقم الدخول المرتبط بالحساب بعد التحقق من كلمة المرور الحالية، ومخزن صور الملف الشخصي الخاص `marketer-avatars`.

## مسارات التحقق (CI)

| المسار | يفحص |
| --- | --- |
| `notifications.yml` | `npm run check`، واختبارات Node، واختبار قاعدة PostgreSQL الحقيقي، واختبارات المتصفح للوحات وإنشاء الحسابات |
| `commerce-validation.yml` | `check` والاختبارات والبناء، واختبار معاملات متزامنة حقيقية على قاعدة اختبار فارغة |
| `captain-native.yml` | تطبيق الكابتن: lint وأنواع واختبارات وبناء |
| `captain-transfer-acceptance.yml` | استلام المناقلات على Android 15 بقاعدة معزولة |
| `marketer-check.yml` | عند أي طلب دمج يمس تطبيق المسوّقة: أنواع وlint واختبارات وتجميع أندرويد |
| `marketer-apk.yml` | عند الدمج في `main` بتغيير في التطبيق: بناء مرشح الـAPK (يوقَّع خارج الاتصال)، ويُلغى البناء الأقدم عند وصول أحدث |
| `marketer-android-install.yml` | بعد نجاح البناء: تثبيت المرشح على Android 11 و15 والتحقق من رقم البناء وظهور شاشة الدخول |
| `marketer-release.yml` | التوقيع بعد مطابقة بصمة المرشح مع نتيجتي التثبيت، ثم اختبار الترقية فوق الإصدار المنشور |
| `backup.yml`, `owner-operations.yml` | النسخ الاحتياطي وعمليات المالك |
| `verify-subscription-production.yml` | عند الدمج في `main`: يطابق قاعدة الإنتاج المنشورة مع مصدر GitHub (إنفاذ الاشتراك) |

## خارج التشغيل (لا يُبنى عليه)

- لوحة الإدارة القديمة `admin.html` ومحاولة التوحيد: حُذفتا. وثائقهما في `docs/archive/`.
- مضيف Android WebView (الإصدارات 1.x): سُحب مصدره ومسار بنائه. وثائقه في `docs/archive/`.
- `schema.sql`: مرجع تاريخي فقط. المصدر المعتمد هو `supabase/migrations/`.

## قرارات معلّقة (تنتظر المالك)

- قيمة نسبة حصة مديرة المبيعات والنائبة (الأساس معتمد: سعر المنتج قبل الإضافات؛ القيمة 0% حتى يحددها الإداري).
- قواعد طلبات القبض للكابتن (العمود محجوز في قائمة الكباتن).
- متى تُسحب صفحة الكابتن على الويب وجسرها القديم.

## المرجع الموحّد للتصميم

[المرجع الموحّد لتصميم التطبيقات وتطويرها](naturecare-apps-design-reference.ar.md) (النسخة 1.0، 29 تشرين الثاني 2026) يجمع خطة التطوير وأفكار التصميم لكل التطبيقات والأدوار. أفكاره الخاصة بالكابتن مقارنة بما هو موجود في [أفكار الكابتن من المرجع](captain-ideas-from-design-reference.ar.md)، وأفكار المسوّقة في [أفكار المسوّقة من المرجع](marketer-ideas-from-design-reference.ar.md). مراجعة مراجع التصميم لكل التطبيقات ومواصفات مكوّناتها في [اعتماد مراجع التصميم](ui-ux-reference-adoption.ar.md)، وتصميم [برنامج الأهداف والجوائز](goals-and-challenges.ar.md) بانتظار اعتماد المالك. [خطة التطوير، النسخة 7](naturecare-development-plan.ar.md) هي خطة المالك، و[خطة العمل الشاملة](master-work-plan.ar.md) ترتّب التصميم والإصلاحات والتطوير للتطبيقين واللوحة. مهارة UI UX Pro Max مثبّتة في `.claude/skills/ui-ux-pro-max` وتُستعمل لكل عمل واجهات.
