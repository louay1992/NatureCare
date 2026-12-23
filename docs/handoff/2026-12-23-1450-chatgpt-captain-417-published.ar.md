# 2026-12-23 · ChatGPT · #544 · نشر تطبيق الكابتن 4.1.7 (40107)

**ما تغيّر:**

- نُشر [إصدار الكابتن 4.1.7](https://github.com/louay1992/NatureCare/releases/tag/captain-v4.1.7) من [الدمج](https://github.com/louay1992/NatureCare/commit/b7216efc8e0aa4b1c2c8312b2c43114d92a82d75) في 14:49:40 UTC. نجحت الفحوص الـ72 على نسخة الدمج في [التجارة](https://github.com/louay1992/NatureCare/actions/runs/51343443009) و[الإشعارات](https://github.com/louay1992/NatureCare/actions/runs/51343442843).
- معرّف الحزمة `net.naturecare.delivery.captain`. تحقّق توقيعا v2 وv3 بشهادة الإصدار ذات بصمة SHA-256 `a4e18905a53de6c77fa238cfbbc238589655928694e51614102b81ad67ad6b62`. طابقت محتويات الحزمة البالغ عددها 1532 محتويات المرشّح غير الموقّع. تطابق معرّف التطبيق والصلاحيات المعلنة مع 4.1.6.
- نجح تثبيت البناء 40106 ثم تحديثه إلى 40107 ثم إلغاء التثبيت على المحاكي وتثبيت 40107 من الصفر. نتائج [أندرويد 11](https://github.com/louay1992/NatureCare/actions/runs/51344024301/job/158622361139) و[12](https://github.com/louay1992/NatureCare/actions/runs/51344024301/job/158622361322) و[13](https://github.com/louay1992/NatureCare/actions/runs/51357244121/job/158667884146) و[14](https://github.com/louay1992/NatureCare/actions/runs/51344024301/job/158622360762) و[15](https://github.com/louay1992/NatureCare/actions/runs/51344024301/job/158622361201). كان [الإخفاق الأول على 13](https://github.com/louay1992/NatureCare/actions/runs/51344024301/job/158622361092) في تثبيت 4.1.6 على محاكي لا يدعم ARM. نجح الاختبار على صورة Android 13 API 33 Extension 4 الرسمية الداعمة لـARM64، بالحزمتين الموقّعتين نفسيهما.

**ما مسّ الإنتاج:**

نشر [مسار الإصدار](https://github.com/louay1992/NatureCare/actions/runs/51359069701) ملفات الكابتن فقط وأعاد تنزيلها وقارنها. يشير الوسم `captain-v4.1.7` إلى `b7216efc8e0aa4b1c2c8312b2c43114d92a82d75`. بقيت روابط التنزيل وإعدادات التحديث العام والحماية والبيانات كما هي.

- [الحزمة الموقّعة](https://github.com/louay1992/NatureCare/releases/download/captain-v4.1.7/Delivery-Captain-4.1.7.apk) بحجم 69,003,102 بايت وبصمة SHA-256 `893aa5324bacf9e045c89b3adb1203dc86fac71af6b6afb3a3ad7d1a103e1051`.
- [أرشيف المصدر](https://github.com/louay1992/NatureCare/releases/download/captain-v4.1.7/NatureCare-Captain-4.1.7-source.zip) بحجم 111,837,180 بايت وبصمة SHA-256 `eacbd37684bc5e3c8be14e25700b5d87d298708c3ea87ffd7a012bb79190bbce`. تحقّقت مطابقة 5356 ملفاً للشجرة، وتطابق الأرشيف المحلي بتوقيت UTC مع أرشيف GitHub بايتاً ببايت.

**ما بقي:**

اختبارات الترقية والتثبيت على محاكيات. لم يُختبر هاتف فعلي ولم تُعتمد مطابقة بكسلية للمعاينات.

**اقتراح للمراجعة**

اعتماد صورة Android 13 API 33 Extension 4 في الفحوص القادمة لحزم ARM، مع فحص المعماريات التي يعلنها المحاكي قبل التثبيت.
