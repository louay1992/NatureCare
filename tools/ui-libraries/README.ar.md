# مكتبات واجهات NatureCare

بيئة تطوير مستقلة لتجربة مكوّنات React على الويب قبل اختيار ما يدخل في تطبيقات NatureCare.
يراجع المطوّر [قرار اعتماد 10.7](../../docs/ui-ux-reference-adoption.ar.md#naturecare-107) قبل نقل أي تفاعل.
لا يستورد التطبيق أو الخادم أو حزم البناء هذا المجلد. تبقى نسخة React وReact DOM هنا مطابقة لنسخة تطبيق المسوّقة والمشرفة وقت التجهيز.

## تجهيز نسخة نظيفة

من جذر المستودع وعلى Node.js 24، نفّذ الأوامر التالية.

```sh
cd tools/ui-libraries
npm ci --include=dev --ignore-scripts
npm run components
npm test
```

يقرأ npm الإصدارات من `package-lock.json`. ينزّل الأمر الثاني ملفات المكوّنات وتراخيصها من النسخ المحددة في [قفل المكوّنات](components.lock.json) إلى `.components/`.
يتحقق من بصمة SHA-256 لكل ملف قبل حفظه، ويرفض استبدال ملف معدّل. بعد ذلك يعمل الفحص محلياً من دون تنزيل.
يشمل الفحص مطابقة البصمات، وTypeScript، وتجميع المكتبات وتوليد أنماط Tailwind في الذاكرة.

للاختبار التفاعلي شغّل `npm run test:browser` مع Chromium الخاص بـ Playwright أو اضبط `CHROMIUM_PATH` على ملف Chromium المحلي.
تختبر العيّنة اتجاه العربية، والنقر، وتغيّر الرقم المقروء، والمفتاح والسحب بإعدادَي الحركة.
تُحظر طلبات الشبكة في صفحة الاختبار. لا يتصل الاختبار ببيانات المشروع.

## الحزم الخمس

| المكتبة | الاستيراد | موضع الاستخدام |
| --- | --- | --- |
| [NumberFlow](https://github.com/barvian/number-flow) | `@number-flow/react` | عدّاد السلة والكمية مع فحص تنسيق العربية |
| [Liquid Glass React](https://github.com/rdev/liquid-glass-react) | `liquid-glass-react` | حافة زجاجية صغيرة مع بديل واضح عند غياب دعم المتصفّح |
| [dnd kit](https://github.com/clauderic/dnd-kit) | `@dnd-kit/react` | سحب منظّم بمقبض وبديل بلوحة المفاتيح، منفصل عن رمي بلاس |
| [Bézier Easing](https://github.com/gre/bezier-easing) | `bezier-easing` | توقيت الحركة من دون تغيير القيم أو مدة العمليات |
| [Motion](https://github.com/motiondivision/motion) | `motion/react` | انتقالات الموضع والضغط مع تقليل الحركة |

## مكتبات المكوّنات الأربع

يسجّل [إعداد shadcn](components.json) مصادر المكتبات الأربع للتوسّع لاحقاً. يتضمن التثبيت المكوّنات المجانية التالية وتبعياتها.

| المكتبة | المكوّن المثبّت | الاستخدام |
| --- | --- | --- |
| [affectUI](https://github.com/flohoeller/affectui) | `Button` | ضغط الزر وحالة الانتظار |
| [Magic UI](https://github.com/magicuidesign/magicui) | `AnimatedCircularProgressBar` | نسبة الإنجاز الفعلية |
| [React Bits](https://github.com/DavidHDev/react-bits) | `ClickSpark` | استجابة قصيرة للنقر |
| [Animate UI](https://github.com/imskyleen/animate-ui) | `Switch` | التبديل في التفضيلات |

تُظهر [عيّنة الفحص](smoke.tsx) الاستيرادات الفعلية. عند إضافة مكوّن، راجع مصدره واعتمادياته وترخيصه، وثبّت نسخة محدّدة وبصمتها وأضف اختبارها.
تُحفظ ملفات المكوّنات المستوردة محلياً خارج Git. اترك إشعارات الحقوق مع المكوّنات المستعملة في المنتج وراجع خصوصاً شروط React Bits وAnimate UI قبل أي توزيع.
لا تحتاج هذه المجموعة مفتاح اشتراك.

## عند تنفيذ التصميم

استخدم في الويب المكوّن المطلوب فقط. في تطبيقات Expo الأصلية، تنفّذ الحركة بالأدوات الأصلية المناسبة مثل Reanimated مع احترام صلاحيات الدور والثيم وإعداد تقليل الحركة. تبقى المبالغ المخفية محجوبة، وتعبّر النسب والعدّادات عن الحالة الفعلية. تبقى أدوات التجربة وبياناتها خارج التطبيق.
