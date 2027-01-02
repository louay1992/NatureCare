# مراجعة دفعات N+1 قبل الدمج

أساس الاختبار `cd56d57d45ad007436e5a5c6e9cb8f46862bf43c` بعد #675 و#677. اختُبرت الترحيلات العشرة بالترتيب في PGlite على هذا الأساس، ثم على أساس مضاف إليه ترحيل المتجر 20270101135500 وترحيلات المبيعات 20270101160400 حتى 20270101160700. في الحالتين أعاد [ملف التراجع](nplus1-batch-rollback.sql) تعريفات الدوال السابقة وصلاحياتها وسجل وصول اللوحة إلى الحالة الأصلية. تطابق الملف المطلوب للحالتين حرفياً. يلزم تكرار الفحص على أساس الدمج الفعلي.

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

- لا بناء فهارس أو إعادة كتابة جداول. سجّل وقت انتظار أقفال تعريف الدوال وكتابة سجل اللوحة في المعاينة. اضبط حد انتظار الجلسة على خمس ثوانٍ وتوقف عند أول إخفاق. تجنّب النشر المتزامن.
- تسجيل البطاقات يكتب دفعة بالمعرّفات الأصلية. استعلام استلام الجوائز يحافظ على قفلي المعاملة 61372 و61374 للحساب. حفظ العناوين يحافظ على قفل الصف واختبار النسخة. يقرأ تدريب الفرق أدوار الحسابات بقفل مشاركة مرتب. لا تغيير لمسار حجز مخزون الطلب أو فصل العمليات المالية عن معاملاتها.
- بقيت تواقيع الدوال السابقة متاحة للتطبيقات المنشورة. اختُبرت صلاحيات الاستدعاء وتكافؤ النتائج محلياً. قبل نشر الويب تحقق على المعاينة من استدعاءات النسخة السابقة والحالية بحسابات معزولة ومن منع الوصول بين الأدوار. لا يحتاج التحديث إلى توزيع نسخة هاتف.
- أعد مطابقة البصمات والمنح الفعلية، وطبّق الترحيلات تصاعدياً على المعاينة أولاً. تحقق من تحديث مخطط PostgREST واختبر القراءة قبل تكرار الترتيب على الإنتاج. نسّق نشر admin-ai وads-meta-connect وخدمات Netlify والويب مع جاهزية قاعدة البيانات. تحقق من النشر الفعلي وسجلي الترحيلات ومن عدم تكرار أي خطوة.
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
