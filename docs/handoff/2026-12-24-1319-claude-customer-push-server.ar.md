# 2026-12-24 · Claude · إشعارات الزبون في المتصفح، جهة الخادم (المرحلة 4.3أ)

**ما تغيّر:**
- الترحيلة `20261224050000_customer_push.sql` (md5 `61826f0f1343d19f2703264a61a39153`) تضيف كائنات جديدة فقط. لا تغيّر جدولاً
  أو سياسة أو صلاحية أو دالة قائمة، ولا تمسّ إشعارات الموظفين: `push_subscriptions` و`push_config` و`send-push` كما هي.
- **إعدادات** `naturecare_private.customer_push_settings`، صف واحد:
  - `enabled=false`؛
  - ساعات الهدوء من 22:00 إلى 08:00 بتوقيت `Asia/Damascus`؛
  - `function_url=null`.
- **الاشتراك** `customer_push_subscriptions`:
  - يُحفظ بموافقة الزبون، ويُحفظ معها إصدار نص الموافقة ووقتها.
  - المتصفح لآخر زبون دخل منه: حفظ رابط اشتراك يملكه زبون آخر ينقله، ولا يبقى عند الاثنين.
  - يُحذف عند الخروج.
  - الدوال: `customer_save_push_subscription` و`customer_remove_push_subscription` و`customer_push_status`، للزبون وحده.
- **طابور الإرسال** `customer_push_outbox`، تملؤه مشغّلات على `orders` و`order_followups` لطلبات تطبيق الزبون وحدها:
  - في الطريق؛
  - تعذّر الوصول إليك (`no_answer` أو `closed`)؛
  - ملاحظة الكابتن؛
  - موعد اقترحه الكابتن أو أكّده أو غيّره؛
  - تم التسليم؛
  - أُلغي؛
  - مرتجع.
- **متى يُرسل:**
  - لا يُوضع شيء في الطابور والميزة متوقفة، أو حين لا يكون للزبون اشتراك.
  - في ساعات الهدوء لا يُرسل فوراً إلا «تعذّر الوصول إليك». الباقي ينتظر الساعة 08:00.
  - الأحدث للطلب نفسه يحلّ محلّ الأقدم المنتظر.
- **عند الإرسال (`customer_push_claim`) يُتحقق من جديد:**
  - من صاحب الطلب الآن، ومن أن الطلب لم يتجاوز ما يقوله الإشعار. بعد التسليم أو الإلغاء أو الإرجاع لا يُرسل إلا الإشعار الأخير.
  - من أن للزبون اشتراكاً.
- **نص شاشة القفل:** «NatureCare · تحديث على طلبك» دائماً، بلا رقم طلب. الوسم قيمة مبهمة من حروف فقط. الطلب في الرابط وحده، داخل
  الرسالة المشفّرة.
- **التشغيلان المتداخلان:** لا يرسلان مرتين، لأن الصفوف تُحجز بـ`skip locked` قبل الإرسال. والدقيقة الفارغة فحص واحد لفهرس جزئي.
- **الفشل:** يُعاد بعد 2 و4 و8 و16 دقيقة، ويُترك بعد الخامس.
- **خطأ في هذا المسار لا يُفشل كتابة الطلب:** يُسجَّل في `customer_push_errors` وتمضي الكتابة.
- **الدالة الطرفية الجديدة `customer-push`:**
  - تأخذ الإشعارات المستحقة وترسلها ثم تبلّغ النتيجة.
  - تستعمل `push_secret` ومفاتيح VAPID الموجودة في `push_config`، ولا تُنشئ مفاتيح.
  - المنطق في `_shared/customer-push.ts`.
- **الاختبارات:** رأيت كل واحد منها يفشل أولاً.
  - `tests/customer-push-subscriptions.test.cjs`؛
  - `tests/customer-push-queue.test.cjs`؛
  - `tests/customer-push-claim.test.cjs`؛
  - `tests/customer-push-delivery.test.cjs`؛
  - `tests/customer-push-rollback.test.cjs`.
- التراجع في `docs/verification/20261224050000-rollback.sql`.
- لم يُضف «يلزم ردّك» في هذه النسخة: لا يوجد في تطبيق الزبون الآن مسار يطلب منه رداً على تغيّر السعر أو الشروط.

**ما مسّ الإنتاج:**
- لا شيء.
- الترحيلة تنتظر `/apply-migrations`.
- الميزة متوقفة بعد التطبيق، ولا شيء يصل إلى الزبائن قبل أن يشتركوا من تطبيق الويب (المرحلة 4.3ب).

**ما بقي:**
- التشغيل، بموافقة المالك وحده، بالترتيب:
  1. تطبيق الترحيلة على المعاينة ثم الإنتاج.
  2. نشر الدالة `customer-push`: `supabase functions deploy customer-push` (فيها `verify_jwt = false`، وتتحقق من
     `x-push-secret`).
  3. `update naturecare_private.customer_push_settings set function_url = 'https://<المشروع>.supabase.co/functions/v1/customer-push';`
  4. `update naturecare_private.customer_push_settings set enabled = true;`
  5. `select naturecare_private.customer_push_schedule(true);`، مهمة كل دقيقة باسم `naturecare-customer-push`.
- تغيير ساعات الهدوء:
  `update naturecare_private.customer_push_settings set quiet_from = '22:00', quiet_to = '08:00';`
  تساوي الساعتين يلغي ساعات الهدوء.
- الإيقاف:
  - `select naturecare_private.customer_push_schedule(false);`
  - ثم `update naturecare_private.customer_push_settings set enabled = false;`
  - لإزالة كل شيء: ملف التراجع، وإزالة نشر `customer-push`.
- المرحلة 4.3ب: ملف التطبيق ومشغّل الخدمة في تطبيق الويب، وطلب الموافقة، والإعدادات، وخطوات iPhone.
