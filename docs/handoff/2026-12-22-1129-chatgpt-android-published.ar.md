# 2026-12-22 · ChatGPT · #530 · اعتماد تطبيقات أندرويد بعد نشر #527

**ما تغيّر:**

- جمع [#527](https://github.com/louay1992/NatureCare/pull/527) عشرة طلبات بما فيها #510 وتحسينات معاينة كلود في #528. نجح 19 مساراً ومعاينة Netlify. دُمجت إصدارات التطبيقات في [#530](https://github.com/louay1992/NatureCare/pull/530) بعد نجاح 17 مساراً ومعاينة Netlify.
- مصدر الحزم الثلاث هو [`aac5bf996ae9bb3efce0beff5d315803af6ffcf4`](https://github.com/louay1992/NatureCare/commit/aac5bf996ae9bb3efce0beff5d315803af6ffcf4). طابقت شجرته النسخة المفحوصة. التغييران في حزمة تشغيل الويب منذ `afc2a496` هما رقم الإصدار ومعرّف المصدر.
- الكابتن يتلقّى تغيّرات الطلبات والمدفوعات والإشعارات على قنوات خاصة. تتحدّث محادثة الفريق وإيصالات إكسبرس لدى المسوّقة والمشرفة عبر قنوات خاصة أيضاً. يأخذ الكتالوج التغييرات دون بثّ عام.

**ما مسّ الإنتاج:**

### المسوّقة 1.9.4 · 10904

- [تحميل الحزمة الموقّعة](https://github.com/louay1992/NatureCare/releases/download/marketer-v1.9.4/NatureCare-Marketer-1.9.4.apk) · [أرشيف المصدر المطابق](https://github.com/louay1992/NatureCare/releases/download/marketer-v1.9.4/NatureCare-Marketer-1.9.4-source.zip) · [صفحة الإصدار](https://github.com/louay1992/NatureCare/releases/tag/marketer-v1.9.4)
- معرّف التطبيق `net.naturecare.marketer`، وحجم الملف 95,810,506 بايت.
- بصمة الملف SHA-256 هي `02084942f07708dc93eb6fdbc971b82378fe7334b9cc92bf8feb0e6f7223b884`.
- بصمة الشهادة SHA-256 هي `f719c7c445aa07dd4845fc074eb197abb93e8bf527aebcc2b092ff41774f5b66`.
- [البناء](https://github.com/louay1992/NatureCare/actions/runs/51037892130) · [اختبار التثبيت](https://github.com/louay1992/NatureCare/actions/runs/51043202624) · [النشر](https://github.com/louay1992/NatureCare/actions/runs/51044052992). ثبتت النسخة المرشحة وفُتحت شاشة الدخول على محاكيَي أندرويد 11 و15، واجتازت النسخة الموقّعة الترقية من 1.9.3 على محاكي أندرويد 15.

### المشرفة 1.1.3 · 10103

- [تحميل الحزمة الموقّعة](https://github.com/louay1992/NatureCare/releases/download/supervisor-v1.1.3/NatureCare-Supervisor-1.1.3.apk) · [أرشيف المصدر المطابق](https://github.com/louay1992/NatureCare/releases/download/supervisor-v1.1.3/NatureCare-Supervisor-1.1.3-source.zip) · [صفحة الإصدار](https://github.com/louay1992/NatureCare/releases/tag/supervisor-v1.1.3)
- معرّف التطبيق `net.naturecare.supervisor`، وحجم الملف 95,466,506 بايت.
- بصمة الملف SHA-256 هي `79afd2c9a575a85bc7cf6befcd6ab14b0a35a8b241c44d872e9f4c58774a48c1`.
- بصمة الشهادة SHA-256 هي `949e144dfc1db432e2a8658234bf8b3a1d2cd9be78f43ff23e76b53c9f6be1bd`.
- [البناء](https://github.com/louay1992/NatureCare/actions/runs/51038118393) · [اختبار التثبيت](https://github.com/louay1992/NatureCare/actions/runs/51043214735) · [النشر](https://github.com/louay1992/NatureCare/actions/runs/51044047810). نجحت الترقية من 1.1.2 والتثبيت من الصفر بالحزمة الموقّعة على محاكيَي أندرويد 11 و15.

### الكابتن 4.1.5 · 40105

- [تحميل الحزمة الموقّعة](https://github.com/louay1992/NatureCare/releases/download/captain-v4.1.5/Delivery-Captain-4.1.5.apk) · [أرشيف المصدر المطابق](https://github.com/louay1992/NatureCare/releases/download/captain-v4.1.5/NatureCare-Captain-4.1.5-source.zip) · [صفحة الإصدار](https://github.com/louay1992/NatureCare/releases/tag/captain-v4.1.5)
- معرّف التطبيق `net.naturecare.delivery.captain`، وحجم الملف 68,473,920 بايت.
- بصمة الملف SHA-256 هي `96823966efacf64bd30374f4373318d6a1d0c38a9d5a228f909031a486d7ba18`.
- بصمة الشهادة SHA-256 هي `a4e18905a53de6c77fa238cfbbc238589655928694e51614102b81ad67ad6b62`.
- [البناء](https://github.com/louay1992/NatureCare/actions/runs/51038123798) · [اختبار التثبيت](https://github.com/louay1992/NatureCare/actions/runs/51043042420) · [النشر](https://github.com/louay1992/NatureCare/actions/runs/51044033030). نجحت الترقية من 4.1.4 والتثبيت من الصفر بالحزمة الموقّعة على محاكيَي أندرويد 11 و15.

### تحقق الروابط والإصدارات

- نُزّلت الحزم الموقّعة من GitHub بعد النشر. طابقنا هوية كل تطبيق وشهادته وتوقيعَي v2 وv3 ومحتويات الحزمة مع المرشّح المختبَر. طابق كل أرشيف مصدر 5243 ملفاً من شجرة الإصدار.
- اجتاز الكابتن التحقق من إعداد الإنتاج وFirebase. طابق كل من [رابط الكابتن](https://naturecare-operations.netlify.app/downloads/delivery-captain.apk) ورابط الإصدار المثبّت [في سجل التحديث](https://naturecare-operations.netlify.app/downloads/latest.json) الملف المنشور. وطابق [رابط دعوة المسوّقة](https://naturecare-operations.netlify.app/downloads/naturecare-marketer.apk) الملف الموقّع.
- شغّلنا اعتماد التنزيل يدوياً بعد نشر [المشرفة](https://github.com/louay1992/NatureCare/actions/runs/51044384454) و[المسوّقة](https://github.com/louay1992/NatureCare/actions/runs/51045755361). تحققنا من [السجل العام](https://raw.githubusercontent.com/louay1992/NatureCare/approved-downloads/downloads.json) بعد انتهاء التخزين المؤقت ومن قبول شفرة [صفحة التنزيل](https://downloads.nature-care.net/) للإصدارين. نجح اختيار الحزمة المطابقة للحساب في اختبار متصفح معزول بالملفات المنشورة على عرضَي 320 و390 بكسل.
- أعاد فحص المشرفة على أندرويد 11 نتيجة سلبية أول مرة لأنه طلب كلمة المرور أثناء ظهور الدخول الذكي. نجحت الإعادة، وتحقق فحص الترقية الموقّعة على النظامين من الانتقال الفعلي من «عندي كلمة مرور» إلى حقلي الدخول في تطبيق المشرفة، دون تغيير إعدادات الدخول.
- تعثر اختباران محليان مرتبطان بانتهاء العروض أثناء التشغيل التسلسلي الإضافي. نجحت إعادة مجموعتي العروض والصلاحيات دون تعديل (7 و10 اختبارات) كما نجحت مسارات GitHub. أُعيد فحص بداية الحملة ونهايتها بفترات تكفي لإتمام قراءات الحسابات الأربعة وطابقت المزامنة القراءة الكاملة. أُوقف التكرار المحلي الطويل بعد اجتياز الفحوص الموزّعة.

**ما بقي:**

- التثبيت والترقية اختُبرا على محاكيات. لم تُجرَ تجربة على هاتف مادي أو عملية طلب حقيقية لقياس زمن وصولها للكابتن. يلزم مرور أول دورة ليلية لقياسها فعلياً. لم تتغيّر صلاحيات المساعدة الخاصة أو سقف الإنفاق.

**اقتراحات:**

- تضمين اختبار الانتقال من الدخول الذكي إلى كلمة المرور في فحص المشرفة الدائم، واستخدام ساعة اختبار مضبوطة لاختبارات نوافذ العروض. قياس وصول الطلب على هاتف كابتن بعد العودة من الخلفية.
