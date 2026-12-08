# 2026-12-08 · Claude · نظام التصميم وفق Expo Native UI وحركة Apple (الحزمة P0)

**ما تغيّر:**
- **فيزياء الإفلات المشتركة** في `packages/naturecare-ui/src/physics.ts` (مُصدَّرة من `@naturecare/ui`):
  - `rubberband` و`rubberClamp`: مقاومة Apple خلف الحدود.
  - `project` و`DECELERATION`: إسقاط الإفلات بسرعته (0.998 للصفحة، 0.99 للنوافذ).
  - `isFlick` و`grabOrigin`: الرمية، والإمساك بلا قفزة.
  - `releaseSpring`: نابض حرج (1)، أو 0.8 بعد رمية، وسرعة الإصبع بالبكسل في الثانية.
  - في التطبيق: `springRelease` في `design/motion.ts`، و`pressFeedback` و`pressTint` في `design/press.ts`.
- **الظلال كلها `boxShadow`:**
  - `shadow.card` و`raised` بالقيم نفسها، وجديد: `weight` و`knob` و`none`.
  - ظلال الطقم المشترك في `kitShadow` (`packages/naturecare-ui/src/shadow.ts`): Toast وCardGallery وChangesBar وCelebration وMoney وPreferences وBrand.
  - بطاقة الطقم في الثيم الليلي بظل أعمق محايد.
- **رموز جديدة:** `tabular` و`continuous` و`rounded(r)` في `design/tokens.ts`.
- **الطقم (`design/kit.tsx`):**
  - `Txt numeric` للأرقام المتغيرة.
  - `Row selectable numeric`.
  - `Banner`: رسالته `Txt` تتبع حجم خط التطبيق، وقابلة للنسخ في الخطر والتحذير، و`alert` في الخطر.
  - `Skeleton` صار `SkeletonBlock` (لمعة من اليمين إلى اليسار، وتتوقف مع تقليل الحركة) بزوايا المستخدمة.
  - `Empty` صار `StatePanel`، مع `icon` اختيارية.
  - زوايا متصلة على Card وField والأزرار غير الكبسولية وBanner والإيصال وToast وStatePanel وSkeletonCard.
- **الإيصال:** رقمه وصفوفه قابلة للنسخ وبأرقام جدولية.
- **حركة مخفّفة حيّة:** المكونات الستة (RollingAmount وValuePulse وStateReveal وCartMark وBrandMark وBrandLoading) تقرأ `useReducedMotionSetting()`. RollingAmount بأرقام جدولية، ويقفز إلى القيمة الأخيرة إن فُعّل التقليل أثناء العدّ.
- **قرارات المالك المطبّقة افتراضياً** (له أن يغيّرها):
  - O-1: كل مفتاح FlexSwitch معكوس للعربية: «مفعّل» على اليسار. ثابت واحد `MIRROR_SWITCHES`.
  - O-2: لا اهتزاز على الويب (`webHaptics = "none"`). على الهاتف لا ينقر الزر إلا في الإرسال والزر الذهبي والحذف، وChip يبقى كما هو.
  - O-5: `boxShadow` فقط بلا بديل elevation تحت API 28.
- **خارج ملفات الحزمة:** `GoalVouchers.tsx` سطر واحد (`boxShadow: "none"` للقسيمة المنتهية) حتى لا يعود ظلها مع الرمز الجديد.
- **اختبارات:**
  - جديد: `tests/kit-physics.test.ts`، وأُضيف إلى `tests/design.test.ts`.
  - رحلة الويب `REVIEW_UI_KIT=1` في `tests/e2e/review-ui.cjs`.
  - `tests/e2e/apple-matrix.cjs` يشغّل أي رحلة على WebKit وChromium بعدة مقاسات.
- **ما جُرّب على بناء الويب الإنتاجي** (`dist/marketer` مع CSP الموقع، والخادم مُحاكى بالكامل):
  - رحلة الطقم نجحت في WebKit (390×844 و375×667) وChromium (412×915 و360×800 و320×568 و1280×800) بخط «أكبر».
  - ونجحت مع تقليل الحركة (WebKit 390 وChromium 360، بالخط العادي)، وفي الثيم الليلي (WebKit 375 وChromium 412).
  - رسالة الخطأ قابلة للتحديد ودورها `alert`، والتحذير يتبع حجم الخط (17 بكسل مع «أكبر»).
  - الهيكل يلمع من اليمين إلى اليسار أثناء التحميل البطيء ويقف مع تقليل الحركة، والحالة الفارغة بطاقة StatePanel.
  - المفتاح ينتقل إلى اليسار بخطوات بلا قفزة، ولا اهتزاز ولا عنصر مخفي على الويب.
  - ظل البطاقة على الويب بالقيم نفسها: react-native-web كان يحوّل الخصائص القديمة إلى box-shadow بالأرقام ذاتها.
- **لم يُجرَّب هنا:** رحلة `web-journey.cjs` الافتراضية على البناء الإنتاجي تتعثر من خطوتها الأولى. دعوة التثبيت (موجودة قبل هذه الحزمة) تغطي رابط «مسوّقة جديدة؟»، ولا علاقة لها بهذا التغيير.
- **DS-01** (التوست تحت شريط الحالة) كان مُصلَحًا في الأساس: `KitBridge` يقرأ `useSafeAreaInsets()` بنفسه.

**ما مسّ الإنتاج:**
- لا شيء. يدخل الويب مع الدمج، والتطبيق في أول بناء يطلبه المالك.

**ما بقي:**
- على هاتف Android فعلي:
  - الظلال على API 28 فما فوق، وغيابها على API 24 إلى 27.
  - التوست تحت شريط الحالة.
  - نقرة الاهتزاز في الإرسال والذهبي والحذف فقط.
  - المفتاح المعكوس.
- تطبيق الكابتن: ظل CardGallery وCelebration الجديد.
- الحزم P1 إلى P8 تستورد هذه الواجهة وتنقل نقاط الاستدعاء:
  - أيقونات Empty.
  - النسخ والأرقام الجدولية في الصفوف.
  - ثوابت `tabular` المحلية الثلاثة.
  - ظلال BalanceCard وPlusPortal وWizard.
