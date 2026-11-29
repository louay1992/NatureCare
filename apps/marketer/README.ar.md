# تطبيق مسوّقة NatureCare

الإصدار 1.1.0 (رقم البناء 10100) · حزمة Android `net.naturecare.marketer` · Expo SDK 58، React Native 0.88، TypeScript.

يتصل التطبيق بخادم NatureCare (Supabase) بالمفتاح العام وجلسة المسوّقة فقط. الخادم هو المرجع للأسعار والحدود وأجرة التوصيل والعضوية والمخزون.

## ما يفعله

- **الدخول** برقم الموبايل وكلمة المرور (يقبل `09…` و`+963…` والأرقام العربية)، وجلسة مشفّرة لكل حساب على الجهاز.
- **إنشاء حساب** بكود الفريق، والعضوية تبقى «بانتظار موافقة المشرفة» دون أي صلاحية بيع حتى الموافقة. الحالات المرفوضة والموقوفة لها شاشاتها.
- **استعادة الوصول** بمساعدة الإدارة: كلمة مؤقتة لمرة واحدة، ثم يفرض التطبيق اختيار كلمة جديدة.
- **الرئيسية**: بدء طلب، طلبات تحتاج متابعة، وطلبات اليوم وربحها المتوقع.
- **المنتجات**: بحث يتجاهل التشكيل، أصناف، ترتيب، شبكة أو قائمة، ومفضلة.
- **المنتج**: الصور والفيديو، الكمية، ربح القطعة ضمن السقف، ومعاينة سعر الزبون والربح.
- **السلة والطلب**: تعديل الكمية والربح، الإزالة مع تراجع، وثلاث خطوات (الزبون، العنوان، مراجعة السعر من الخادم). كل إرسال له معرّف ثابت يُحفظ قبل الإرسال: انقطاع الاتصال لا ينشئ طلباً ثانياً، والنجاح يُعرض من رد الخادم فقط.
- **طلباتي**: فلاتر بعدّاداتها، وبحث، وتفاصيل الطلب مع مراحله الزمنية وخصومات الربح المعتمدة.
- **حسابي**: الربح المتوقع (ليس رصيداً قابلاً للسحب)، إشعارات الطلبات، إخفاء المبالغ، والخروج.
- **الإشعارات**: تغيّر حالة الطلب يصل لصاحبته فقط، وفيه رقم الطلب وحالته دون بيانات الزبون. تحتاج ملف Firebase (انظر أدناه).

## البنية

```
index.ts                مدخل التطبيق
src/design/             رموز التصميم والمكوّنات المشتركة والتنسيق والحركة
src/live/App.tsx        الجلسة والدخول والتسجيل وحالة العضوية
src/live/Shell.tsx      التنقل (الرئيسية، المنتجات، طلباتي، حسابي) والسلة الظاهرة
src/live/screens/       الشاشات
src/live/sales.ts       مسودة الطلب والإرسال الآمن
src/live/api.ts         استدعاءات الخادم
src/live/push.ts        إشعارات الجهاز
src/live/vault.ts       تخزين محلي مشفّر لكل حساب
tests/                  اختبارات الوحدة ورحلة المتصفح (tests/e2e)
docs/                   المراجعة والتصميم والقرارات
```

## التشغيل والفحص

```sh
npm ci
npm run typecheck && npm run lint && npm test
npm run e2e          # التطبيق المُصدَّر في متصفح مقابل خادم وهمي، مع لقطات في out/shots
npm start            # تطوير
```

## بناء Android

يبني [مسار البناء](../../.github/workflows/marketer-apk.yml) مرشح APK عند كل دمج في `main`، موقّعاً بمفتاح التصحيح. يعيد [فحص التثبيت](../../.github/workflows/marketer-android-install.yml) تثبيته على Android 11 و15. التوقيع بشهادة الإصدار يتم خارج المستودع، ثم `apksigner verify` وتسجيل البصمة.

يدوياً: Node 24 وJava 21، ثم `npx expo prebuild --platform android --no-install` و`./gradlew :app:assembleRelease` داخل `android/`.

**الإشعارات:** سجّل تطبيق Android باسم `net.naturecare.marketer` في مشروع Firebase الحالي (`naturecare-a7173`)، واحفظ ملف `google-services.json` باسم `firebase-client.public.json` بجانب `app.config.js`. الملف لا يحوي سراً. دونه يبني التطبيق ويعمل، وتظهر الإشعارات «غير مهيأة».

## القبول المعزول

[مسار القبول](../../.github/workflows/marketer-acceptance.yml) يشغّل خادماً معزولاً من هذا المستودع (Supabase CLI: PostgreSQL بكل الترحيلات، Auth، PostgREST، Edge Functions)، ثم:

1. `tests/acceptance/journey.mjs`: الرحلة المشتركة عبر HTTP (تسجيل، موافقة، كتالوج، إرسال واحد، اللوحة، الكابتن، حجز، تسليم، تحصيل، إشعار، استعادة).
2. نسخة قبول موسومة (`EXPO_PUBLIC_ACCEPTANCE_LOCAL=1`) تتصل بالخادم عبر `10.0.2.2`، وتُختبر على محاكي Android 15 عبر `tests/acceptance/android_journey.py`، مع لقطات شاشة.

نسخة القبول لا تُوزَّع: هي وحدها تسمح بـHTTP غير المشفّر، وفقط نحو مضيف المحاكي.

محلياً (مع Docker):

```sh
npx supabase@2.122.1 start -x studio,imgproxy,realtime,storage-api,logflare,vector,supavisor,mailpit,postgres-meta
# ضع API_URL وPUBLISHABLE_KEY وSERVICE_KEY وDB_URL من `npx supabase status -o env`
node tests/acceptance/journey.mjs acceptance-report
```

## الوثائق

- [المراجعة والتصميم والحالة](docs/design-and-status.ar.md)
- [قرارات الأرباح المطلوبة](../../docs/marketer-financial-decisions.ar.md)
- [خيارات التحقق والاستعادة](../../docs/access-recovery-options.ar.md)
- [أرشيف معاينة 0.2.0](docs/archive/README.md)
