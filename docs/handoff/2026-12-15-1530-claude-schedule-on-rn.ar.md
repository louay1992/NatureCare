# 2026-12-15 · Claude · `scheduleOnRN` بدل `runOnJS` المهجور، ومراجعة `Easing.in` (Expo Animation)

**ما تغيّر:**
- **`runOnJS` إلى `scheduleOnRN`:** نُقلت كل استدعاءاته الأحد عشر في خمسة ملفات إلى `scheduleOnRN` من `react-native-worklets`، فـ`runOnJS` مهجور في Reanimated 4. الملفات:
  - في المسوّقة: `AuthPages`، و`storefront/controls` (إغلاق الورقة ورجوعها بعد السحب)، و`CartFly`؛
  - في الكابتن: `BasketBubble`، و`OrderLens`.
- **السلوك:** لا يتغير. الدالة نفسها تُستدعى في اللحظة نفسها عند انتهاء الحركة.
- **مراجعة `Easing.in` (13 استعمالاً في 10 ملفات): لم يتغير شيء.** كل استعمال منها واحد من نوعين:
  - **سقوط بالجاذبية:** `GardenPlant`، والسقوط في `PlusPortal`، ونزول البطاقة على الحبل في `BalanceCard`، والتسارع فيها صحيح فيزيائياً.
  - **خروج يتسارع مبتعداً:** كما يعرّفه رمز `ease.in` في `packages/naturecare-ui/src/motion.ts` («Exits: accelerate away»).

**ما مسّ الإنتاج:** لا شيء.

**ما بقي:**
- **قرار لؤي:** قاعدتان متعارضتان في المستودع لمنحنى الخروج:
  - الحزمة المشتركة: «الخروج يتسارع» (`ease.in`)؛
  - ملفا Reanimated في التطبيقين (`apps/marketer/src/design/motion.ts` و`apps/captain/src/ui/easing.ts`) ومهارة Expo Animation: «ease-out للدخول والخروج».
  - يُوحَّد المنحنى بعد قرار لؤي.
- **لم يُجرَّب على جهاز حقيقي:** إغلاق الورقة والسحب وفقاعة السلة.
