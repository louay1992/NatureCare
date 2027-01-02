# مراجعة دفعات N+1 قبل الدمج

أساس الاختبار `cd56d57d45ad007436e5a5c6e9cb8f46862bf43c` بعد #675 و#677. اختُبرت الترحيلات العشرة بالترتيب في PGlite على هذا الأساس، ثم على أساس مضاف إليه ترحيل المتجر 20270101135500 وترحيلات المبيعات 20270101160400 حتى 20270101160700. في الحالتين أعاد [ملف التراجع](nplus1-batch-rollback.sql) تعريفات الدوال السابقة وصلاحياتها وسجل وصول اللوحة إلى الحالة الأصلية. تطابق الملف المطلوب للحالتين حرفياً. يلزم تكرار الفحص على أساس الدمج الفعلي.

أُعيد التحقق بعد دمج #678 عند `6838a1d9b2c4b752ea56a7ae942a50749dbe49d1`. يشغّل `node --test tests/nplus1-rollback.test.cjs` الترحيلات العشرة والتراجع في قاعدة مؤقتة ويقارن التعريفات والمنح وسجل الوصول، ويتحقق من ثبات إعدادات أمان الجداول. يتضمن اختبار التوفر شحنة مسافرة وحجز شحنة ونقل مخزون بين كابتنين ومطالبات مفتوحة بخطوط شحن وتوريد مباشر. تبقى قياسات الزمن أدناه خاصة بعينة السلة المعزولة.

## صلاحيات التنفيذ

تشمل المقارنة أدوار anon وauthenticated وservice_role في قاعدة الاختبار. الشرطة تعني غياب إذن التنفيذ لهذه الأدوار، ولا تحل محل مراجعة المنح الافتراضية في المعاينة. القيمة في عمود المنفّذ تنطبق قبل وبعد لكل دالة موجودة، وبعد الإضافة فقط للدوال الجديدة. ثبّت الفحص تطابق ACL وprosecdef لكل دالة مستبدلة. لا تعديل للجداول أو العروض أو سياسات RLS أو الفهارس. تظل فحوص الهوية والصلاحية داخل الدوال ذات امتيازات المالك ضرورية. توجد ثلاثة أسطر جديدة لسجل أقسام اللوحة في الترحيل الأول.

| الترحيل | الدالة وتوقيعها | قبل | بعد | المنفّذ |
|---|---|---|---|---|
| 20270102100000 | `public.admin_captain_request_statuses(uuid[])` | جديدة | authenticated | المالك |
| 20270102100000 | `public.admin_marketers_by_phone(text[])` | جديدة | authenticated | المالك |
| 20270102100000 | `public.admin_product_history(uuid)` | authenticated | authenticated | المالك |
| 20270102100000 | `public.commerce_team_panels()` | جديدة | authenticated | المالك |
| 20270102100100 | `public.admin_ai_compare_orders(text[])` | جديدة | authenticated | المالك |
| 20270102100100 | `public.ads_meta_candidates(uuid, uuid, text[])` | جديدة | service_role | المالك |
| 20270102100200 | `naturecare_private.availability_checks(jsonb, uuid[], uuid)` | جديدة | — | المستدعي |
| 20270102100200 | `naturecare_private.availability_items(jsonb)` | جديدة | — | المستدعي |
| 20270102100200 | `naturecare_private.availability_places(uuid[], uuid[], uuid)` | جديدة | — | المستدعي |
| 20270102100200 | `naturecare_private.availability_positions(uuid[], uuid[])` | جديدة | — | المستدعي |
| 20270102100200 | `public.marketer_availability_check(uuid, uuid, jsonb)` | authenticated | authenticated | المالك |
| 20270102100200 | `public.marketer_availability_provinces(uuid, integer, uuid[])` | جديدة | authenticated | المالك |
| 20270102100200 | `public.marketer_province_availability(uuid)` | authenticated | authenticated | المالك |
| 20270102100200 | `public.marketer_stock_check(uuid, jsonb)` | authenticated | authenticated | المالك |
| 20270102100300 | `naturecare_private.customer_chat_list(naturecare_private.customer_chat_rooms, text, bigint, bigint, integer)` | — | — | المالك |
| 20270102100300 | `naturecare_private.customer_chat_message_json(naturecare_private.customer_chat_messages, text, jsonb)` | — | — | المالك |
| 20270102100300 | `naturecare_private.customer_chat_message_with_reply(naturecare_private.customer_chat_messages, text, jsonb, naturecare_private.customer_chat_messages)` | جديدة | — | المستدعي |
| 20270102100300 | `naturecare_private.showcase_changes(seller_stores, seller_showcases, jsonb)` | — | — | المستدعي |
| 20270102100300 | `naturecare_private.showcase_changes_from_stock(seller_stores, seller_showcases, jsonb, jsonb)` | جديدة | — | المستدعي |
| 20270102100300 | `naturecare_private.showcase_gift_map(uuid[])` | جديدة | — | المستدعي |
| 20270102100300 | `naturecare_private.showcase_numbers_from_batch(seller_stores, seller_showcases, jsonb, jsonb, jsonb)` | جديدة | — | المستدعي |
| 20270102100300 | `naturecare_private.showcase_offer_checks(jsonb, jsonb)` | — | — | المستدعي |
| 20270102100300 | `naturecare_private.showcase_offer_results(jsonb, jsonb, jsonb)` | جديدة | — | المستدعي |
| 20270102100300 | `public.supervisor_price_impact(uuid, jsonb, text)` | authenticated | authenticated | المالك |
| 20270102100300 | `public.supervisor_team_showcases(uuid)` | authenticated | authenticated | المالك |
| 20270102100400 | `public.captain_pickup_receipts(uuid[])` | جديدة | authenticated | المالك |
| 20270102100500 | `public.marketer_card_events_batch(jsonb, uuid)` | جديدة | authenticated | المالك |
| 20270102100600 | `naturecare_private.catalogue_band_value(numeric, jsonb, boolean)` | جديدة | — | المستدعي |
| 20270102100600 | `public.commerce_catalog_before_club()` | — | — | المالك |
| 20270102100600 | `public.commerce_catalog_before_options()` | — | — | المالك |
| 20270102100600 | `public.supervisor_sale_catalog()` | authenticated | authenticated | المالك |
| 20270102100700 | `naturecare_private.plus_matches_receipt(naturecare_private.marketer_reward_claims, naturecare_private.marketer_reward_fulfilment, integer, jsonb)` | جديدة | — | المستدعي |
| 20270102100700 | `public.supervisor_redemption_results(uuid, jsonb)` | جديدة | authenticated | المالك |
| 20270102100800 | `naturecare_private.combo_parts_parse(jsonb)` | — | — | المالك |
| 20270102100800 | `naturecare_private.personal_offer_normalize(jsonb)` | — | — | المستدعي |
| 20270102100800 | `naturecare_private.plus_validate_draw(jsonb)` | — | — | المستدعي |
| 20270102100800 | `naturecare_private.showcase_hidden_offers(jsonb)` | — | — | المالك |
| 20270102100900 | `public.customer_address_book(uuid, integer, jsonb)` | authenticated | authenticated | المالك |

## الأقفال والتوافق

- لا بناء فهارس أو إعادة كتابة جداول. سجّل وقت انتظار أقفال تعريف الدوال وكتابة سجل اللوحة في المعاينة. اضبط حد انتظار الجلسة على ثلاث ثوانٍ وتوقف عند أول إخفاق. تجنّب النشر المتزامن.
- تسجيل البطاقات يكتب دفعة بالمعرّفات الأصلية. استعلام استلام الجوائز يحافظ على قفلي المعاملة 61372 و61374 للحساب. حفظ العناوين يحافظ على قفل الصف واختبار النسخة. يقرأ تدريب الفرق أدوار الحسابات بقفل مشاركة مرتب. لا تغيير لمسار حجز مخزون الطلب أو فصل العمليات المالية عن معاملاتها.
- بقيت تواقيع الدوال السابقة متاحة للتطبيقات المنشورة. اختُبرت صلاحيات الاستدعاء وتكافؤ النتائج محلياً. قبل نشر الويب تحقق على المعاينة من استدعاءات النسخة السابقة والحالية بحسابات معزولة ومن منع الوصول بين الأدوار. لا يحتاج التحديث إلى توزيع نسخة هاتف.
- أعد مطابقة البصمات والمنح الفعلية، وطبّق الترحيلات تصاعدياً على المعاينة أولاً. تحقق من تحديث مخطط PostgREST واختبر القراءة قبل تكرار الترتيب على الإنتاج. انشر admin-ai وads-meta-connect بعد جاهزية الترحيلات. في الفترة القصيرة بين نشر الويب وتحديث مخطط الخادم تستخدم صفحة الفرق واستيراد الطلبات وحالات دفعات المساء القراءات السابقة حصراً عند PGRST202. اختبر المسارين، وتحقّق أن خطأ الشبكة أو رفض الوصول لا يشغّل البديل. تحقق من النشر الفعلي وسجلي الترحيلات ومن عدم تكرار أي خطوة.
- عند الحاجة للرجوع أعد عملاء الويب والخدمات المعتمدة على الدوال الجديدة أولاً. لا تستخدم الملف إلا بعد تطبيق العشرة كاملة وتحقق عدم وجود تغييرات أحدث على التعاريف أو الحقوق أو الاعتمادات. يتوقف الحارس عند غياب دالة أو اختلاف جسمها أو نمط الأمان أو التقلب. التراجع ذري بلا CASCADE ولا حذف لبيانات التشغيل أو سجل الترحيلات. عند التطبيق الجزئي أو اختلاف لاحق جهّز تصحيحاً مخصصاً بعد المراجعة.

## قياس محلي على بيانات اختبار معزولة

تُشغّل مقارنة السلة عبر `NC_BATCH_TIMINGS=1 node --test tests/nplus1-availability.test.cjs`. الوسيط لعشرة تكرارات لكل مسار بالتناوب في المعاملة نفسها، مع مقارنة كل جواب. العدّ للدوال الداخلية وفق pg_stat_xact_user_functions. يبقى طلب توفّر السلة الخارجي واحداً. لا تشمل الأزمنة شبكة الإنتاج.

| منتجات مميزة | قبل | بعد | الزمن السابق بالمللي ثانية | الزمن الجديد بالمللي ثانية |
|---|---|---|---:|---:|
| 1 | 1 مباشر | 1 مباشر | 2.49 | 2.58 |
| 2 | 2 | دفعة واحدة | 2.96 | 5.71 |
| 10 | 10 | دفعة واحدة | 8.63 | 6.06 |
| 100 | 100 | دفعة واحدة | 75.30 | 10.63 |

زادت كلفة الدفعة الصغيرة عند منتجين في هذا القياس. أُبقي مسار المنتج الواحد مباشراً بعد رصد كلفة تخطيط الربط. راقب توزيع أحجام السلات وأزمنة المعاينة قبل تعميم نسب التحسن.

| نطاق العدّ | قبل بحسب المسار السابق | بعد في الاختبار |
|---|---|---|
| ملف المشرفة مع N فريقاً | 1 + N | 2 عند وجود فرق، وإلا 1 |
| قراءة أرقام 501 مسوّقة مختلفة عند الاستيراد | 501 | 2 بحد 500 للدفعة، مع إبقاء إنشاء الطلبات مستقلاً |
| مقارنة طلبين أو ثلاثة للمالك | 2 أو 3 | 1 |
| حفظ فريق تدريب مع نائبة بما فيه الكتابة والقراءة اللاحقة | 5 | 3 |
| إشارات N طلبات كابتن ظاهرة ضمن دفعة | 2 × N | 2 للطلبات وعلاماتها معاً |
| استدعاءات customer_band_rate في عينة الكتالوج | 457 | 0 مع قراءة الشرائح بالجملة |

هذه أعداد للمسارات المحددة فقط. تغطيها اختبارات nplus1 في مجلد tests واختبار live-rows للكابتن. تعديلات #675 باقية، ويستخدم الكابتن order_marks المحسنة مرة واحدة للدفعة. لا إعادة لإنشاء فهارس #675. يثبت اختبار catalogue-read-cost التكافؤ السابق واختبار nplus1-catalogue-bands تكافؤ إجابات الكتالوج بعد تجميع الشرائح. تغيّرت بصمة الاعتماد مع ثبات schema_epoch.

### ترشيح الكتالوج حسب المحافظة

بتشغيل `NC_PROVINCE_BENCH=1 node --test tests/nplus1-availability.test.cjs` أُضيف 5,200 منتج إلى بيانات الاختبار ووُفّر مخزون لألف منها. تطابق الجواب كاملاً في المعاملة نفسها. سجّل تشغيل واحد في PGlite زمن 8,661.30 مللي ثانية قبل التجميع و232.72 بعده. سجّل PostgreSQL عدد 15,606 استدعاءات داخلية لدالة availability_line بما فيها الاستدعاءات الفرعية، وبعد التعديل لم تُستدعَ هذه الدالة ونُفّذت دفعة واحدة لحساب مواقع المخزون. يبقى طلب الشبكة واحداً في الحالتين. لا يُستنتج زمن الإنتاج من تشغيل واحد. يلزم قياس هذه القراءة على المعاينة.

## أعداد النداءات في سيناريوهات التدقيق

قيم مرجعية من تدقيق 30 كانون الأول قبل إعادة الدمج. كل صف لنطاق محدد في عمود العينة ولا تجمع الصفوف المتداخلة. بعض الأرقام تخص طلبات الويب أو واجهة RPC وبعضها يخص استعلامات قاعدة البيانات. هذه المقارنة للخادم بعد اكتمال الترحيلات. تظل عمليات التسعير والحفظ المستقلة كما هي.

| الموضع | العينة | قبل | بعد | طريقة العدّ |
|---|---|---:|---:|---|
| المشرفة على صفحة المبيعات | 20 فريقاً مع طلب الملف الشخصي | 21 | 2 | مقارنة محلية |
| الكابتن على الويب | تحديث 10 طلبات عبر قائمة التغييرات | 12 | 3 | مقارنة محلية |
| الكابتن على الويب | 10 إشارات متقاربة لطلبات مختلفة | 20 | 2 | مقارنة محلية |
| تطبيق الكابتن | تفاصيل 10 طلبات ظاهرة وعلامات التكرار | 20 | 2 | اختبار النقل |
| تحديث الكابتن | 10 إشعارات أو طلبات سعر من النوع نفسه | 10 | 1 | اختبار وعقد |
| دفعات الكابتن | 10 إشارات دفع متقاربة على الويب مع الرصيد | 20 | 2 | من الكود |
| نهاية اليوم | فحص 20 دفعة خرجت من أول صفحة | 20 | 1 | مقارنة محلية |
| إيصالات التسليم | 10 معلّقة، أول إيصال مطابق في الموضع التاسع | 9 | 1 | اختبار النقل |
| طلب من ملف Excel | البحث عن 100 رقم مسوّقة مختلف | 100 | 1 | مقارنة محلية |
| الاستيراد الكامل | 100 طلب صالح و100 رقم مختلف | 300 | 201 | مقارنة محلية |
| سجل المنتج | تتبّع خمسة أسماء متعاقبة | 11 | 2 | مقارنة محلية |
| توفّر منتج واحد | 14 محافظة مخدومة | 14 | 1 | PostgreSQL |
| مقارنة Nature AI | أربعة حسابات بالوجهة نفسها | 20 | 11 | اختبار النقل |
| أحداث بطاقات الرئيسية | إرسال 100 حدث صالح محفوظ محلياً | 100 | 1 | اختبار النقل |
| مقارنة الإدارة الذكية | 3 طلبات | 3 | 1 | مقارنة محلية |
| ربط Meta | قراءة أصلين مختارين | 2 | 1 | مقارنة محلية |
| فريق التدريب | التحقق من 3 حسابات تدريبية | 3 | 1 | مقارنة محلية |
| معاينات التنزيل | 30 ملفاً فريداً، من المتصفح إلى الخادم | 30 | 1 | مقارنة محلية |
| صلاحيات المعاينات | نفس الملفات، من الخادم إلى قاعدة البيانات | 60 | 2 | مقارنة محلية |
| نقاط المشرفة | الاستعلام عن 3 طلبات استبدال بعد استثناء الرابع | 3 | 1 | اختبار النقل |

## ملفات الفرع مقابل main بعد #678

يشمل الجرد 69 ملفاً. الأعداد في جداول السيناريوهات تخص مسار التنفيذ بأكمله. ملفات الاختبار والتوثيق لا تنفّذ استعلامات عند فتح التطبيق.

| الملف | الغرض |
|---|---|
| `apps/captain/src/domain/pickupReceipt.ts` | استرجاع إيصالات التسليم |
| `apps/captain/src/services/api.ts` | تحديث الكابتن بالمعرّفات المجمّعة |
| `apps/captain/src/services/liveRows.ts` | تحديث الكابتن بالمعرّفات المجمّعة |
| `apps/captain/src/services/useCaptain.ts` | تحديث الكابتن بالمعرّفات المجمّعة |
| `apps/captain/src/ui/Withdrawals.tsx` | استرجاع إيصالات التسليم |
| `apps/captain/tests/live-rows.test.ts` | اختبار أو بيانات اختبار |
| `apps/captain/tests/pickupReceipt.test.ts` | اختبار أو بيانات اختبار |
| `apps/marketer/src/live/cardEvents.ts` | تجميع أحداث البطاقات |
| `apps/marketer/src/live/natureAi/OfferBench.tsx` | مشاركة القراءات في مقارنة العروض |
| `apps/marketer/src/live/natureAi/ProductDesk.tsx` | مشاركة القراءات في مقارنة العروض |
| `apps/marketer/src/live/natureAi/saleService.ts` | مشاركة القراءات في مقارنة العروض |
| `apps/marketer/src/live/programme.ts` | تجميع أحداث البطاقات |
| `apps/marketer/src/live/storefront/ProvinceInquiry.tsx` | السؤال عن المنتج في عدة محافظات |
| `apps/marketer/src/live/storefront/availabilityService.ts` | السؤال عن المنتج في عدة محافظات |
| `apps/marketer/src/live/storefront/provinceInquiry.ts` | السؤال عن المنتج في عدة محافظات |
| `apps/marketer/src/live/supervisor/PointsScreen.tsx` | استرجاع إيصالات استبدال نقاط المشرفة |
| `apps/marketer/src/live/supervisor/client.ts` | استرجاع إيصالات استبدال نقاط المشرفة |
| `apps/marketer/src/live/supervisor/redeemQueue.ts` | استرجاع إيصالات استبدال نقاط المشرفة |
| `apps/marketer/tests/availability.test.ts` | اختبار أو بيانات اختبار |
| `apps/marketer/tests/card-events.test.ts` | اختبار أو بيانات اختبار |
| `apps/marketer/tests/comparison-reads.test.ts` | اختبار أو بيانات اختبار |
| `apps/marketer/tests/e2e/review-product-details.cjs` | اختبار أو بيانات اختبار |
| `apps/marketer/tests/supervisor-points.test.ts` | اختبار أو بيانات اختبار |
| `apps/marketer/tests/supervisor-redeem-queue.test.ts` | اختبار أو بيانات اختبار |
| `captain-app.js` | تحديث الكابتن بالمعرّفات المجمّعة |
| `captain-live.d.ts` | تحديث الكابتن بالمعرّفات المجمّعة |
| `captain-live.js` | تحديث الكابتن بالمعرّفات المجمّعة |
| `console-app.js` | البحث عبر أرقام الهواتف في الاستيراد |
| `console-audit.js` | سجل المنتج بمعرّفات التغييرات |
| `console-downloads-feed.js` | توقيع روابط المعاينة على دفعة واحدة |
| `console-downloads.js` | توقيع روابط المعاينة على دفعة واحدة |
| `console-evening-page.js` | حالة الدفعات المعلّقة |
| `docs/handoff/2027-01-02-1130-chatgpt-nplus1.ar.md` | تسليم للمراجعة |
| `docs/verification/nplus1-batch-functions.ar.md` | نتائج القياس والتوافق |
| `docs/verification/nplus1-batch-rollback.sql` | تراجع مشروط |
| `netlify/downloads/media.mjs` | توقيع روابط المعاينة على دفعة واحدة |
| `netlify/downloads/service.mjs` | توقيع روابط المعاينة على دفعة واحدة |
| `netlify/training/accounts.mjs` | أدوار التدريب |
| `scripts/production-ads-plan.cjs` | ترتيب ترحيلات الخادم |
| `staff-access.js` | ربط الفرق بالطلبات الظاهرة |
| `supabase/functions/admin-ai/consultation.js` | مقارنة الطلبات |
| `supabase/functions/ads-meta-connect/app.test.ts` | اختبار أو بيانات اختبار |
| `supabase/functions/ads-meta-connect/handler.ts` | قراءة أصول Meta |
| `supabase/migrations/20270102100000_batch_console_reads.sql` | ترحيل قاعدة البيانات |
| `supabase/migrations/20270102100100_batch_api_reads.sql` | ترحيل قاعدة البيانات |
| `supabase/migrations/20270102100200_availability_batches.sql` | ترحيل قاعدة البيانات |
| `supabase/migrations/20270102100300_showcase_chat_batches.sql` | ترحيل قاعدة البيانات |
| `supabase/migrations/20270102100400_pickup_receipts_batch.sql` | ترحيل قاعدة البيانات |
| `supabase/migrations/20270102100500_batch_card_events.sql` | ترحيل قاعدة البيانات |
| `supabase/migrations/20270102100600_catalogue_band_batch.sql` | ترحيل قاعدة البيانات |
| `supabase/migrations/20270102100700_redemption_receipts_batch.sql` | ترحيل قاعدة البيانات |
| `supabase/migrations/20270102100800_batch_input_validation.sql` | ترحيل قاعدة البيانات |
| `supabase/migrations/20270102100900_address_book_batch.sql` | ترحيل قاعدة البيانات |
| `tests/console-catalogue-browser.cjs` | اختبار أو بيانات اختبار |
| `tests/console-evening-browser.cjs` | اختبار أو بيانات اختبار |
| `tests/console-orders-browser.cjs` | اختبار أو بيانات اختبار |
| `tests/customer-address-book.test.cjs` | اختبار أو بيانات اختبار |
| `tests/download-page-api.test.cjs` | اختبار أو بيانات اختبار |
| `tests/fixtures/catalogue-closure.json` | تثبيت تبعيات الكتالوج بعد فحص التطابق |
| `tests/nplus1-api.test.cjs` | اختبار أو بيانات اختبار |
| `tests/nplus1-availability.test.cjs` | اختبار أو بيانات اختبار |
| `tests/nplus1-catalogue-bands.test.cjs` | اختبار أو بيانات اختبار |
| `tests/nplus1-console.test.cjs` | اختبار أو بيانات اختبار |
| `tests/nplus1-input-validation.test.cjs` | اختبار أو بيانات اختبار |
| `tests/nplus1-rollback.test.cjs` | اختبار التراجع وصلاحيات الدوال |
| `tests/nplus1-showcase-chat.test.cjs` | اختبار أو بيانات اختبار |
| `tests/supervisor-points-redeem.test.cjs` | اختبار أو بيانات اختبار |
| `tests/supervisor-storefront-plus.test.cjs` | اختبار أو بيانات اختبار |
| `tests/withdrawal-delivery.test.cjs` | اختبار أو بيانات اختبار |
