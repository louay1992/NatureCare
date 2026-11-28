# مسوّقة NatureCare للأندرويد

نسخة التشغيل 1.0.2 تتصل بحسابات وطلبات لوحة الشركة. [دليل البناء والتشغيل](README.ar.md)

## أرشيف المعاينة 0.2.0

# NatureCare — تطبيق المسوّقة

نسخة المعاينة **0.2.0** مطوّرة بـ TypeScript وReact Native وExpo. تشمل الكتالوج والوسائط والسلة والطلبات وعرض الأهداف والنقاط والاستثمار ببيانات توضيحية. توفر شاشة مستقلة لاختبار الدخول ودورة الطلب عبر خدمة التدريب.

| Android | القيمة |
| --- | --- |
| معرّف الحزمة | `net.naturecare.marketer.preview` |
| رقم البناء | `2` |
| اسم ملف المعاينة | `NatureCare-Marketer-Preview-0.2.0.apk` |

## التشغيل والتحقق

استخدم Node.js 24.

```bash
npm ci
npm run typecheck
npm run lint
npm test
npm run web
```

يُنشئ مسار [Build connected marketer APK](../../.github/workflows/marketer-apk.yml) مرشح APK ويحفظه ضمن مخرجات GitHub Actions مع بصمة SHA-256 ومرجع المصدر، ويوقَّع بشهادة الإصدار خارج المستودع. يولّد `npm run export:android` ملفات JavaScript وموارد Android.

التفاصيل في [دليل التطبيق العربي](README.ar.md). ربط الكتالوج والسلة بحسابات وطلبات التشغيل الفعلية جزء من مرحلة التكامل مع الخادم.
