# 2026-12-15 · Claude · `scheduleOnRN` بدل `runOnJS` المهجور، وخروج يبطئ في النهاية مثل الدخول في كل مكان

**ما تغيّر:**
- **`runOnJS` إلى `scheduleOnRN`:** نُقلت كل استدعاءاته الأحد عشر في خمسة ملفات إلى `scheduleOnRN` من `react-native-worklets`، فـ`runOnJS` مهجور في Reanimated 4. الملفات:
  - في المسوّقة: `AuthPages`، و`storefront/controls` (إغلاق الورقة ورجوعها بعد السحب)، و`CartFly`؛
  - في الكابتن: `BasketBubble`، و`OrderLens`.
  - السلوك لا يتغير: الدالة نفسها تُستدعى في اللحظة نفسها عند انتهاء الحركة.
- **منحنى الخروج، بقرار لؤي (15 ديسمبر 2026: «الخروج يبطئ في النهاية مثل الدخول، وحّده في كل مكان»):** كل خروج صار على منحنى ease-out نفسه الذي يدخل به.
  - **الحزمة المشتركة:** حُذف رمز `ease.in` من `packages/naturecare-ui/src/motion.ts`، وكُتب القرار في رأسه. تنتقل إلى `ease.out` مكوّنات:
    - `ChoiceField` و`Tooltip` و`Money` و`ChannelLink` و`Choice`؛
    - `AvailabilityBadge` و`AnimatedLogo` و`PackPair`.
  - **الكابتن:** يستعمل `ease.out` أو `EASE_OUT` في:
    - `primitives` و`ShippingSheet` و`ShippingBadge`؛
    - `Withdrawals` و`OrderLens` و`PeerMotion`؛
    - `PrivateSale` و`BasketBubble`.
  - **المسوّقة:**
    - خروج الشاشات في `Shell` (`EXIT_EASE = EASE_OUT`)؛
    - الستار في `OrdersToolbar`، والغطاء في `AmbienceLayer`؛
    - وصف `layerMotion`.
  - **اللوحة والمعاينات:**
    - حُذف رمز `--ease-in` من `console.css`، وصار كل خروج فيه على `--ease-out`: إخفاء الشريط السفلي، وخروج السجل، وخروج الأجواء؛
    - صار `--club-out` منحنى ease-out؛
    - تغيّر منحنى الخروج أيضاً في `console-leadership.css` و`notification-center.css` و`console-catalogue.js` و`preview/marketer-sounds.html`.
  - **بقي على قصد:** التسارع بالجاذبية، لأنه سقوط وليس خروجاً: قطرة `GardenPlant`، والسقوط في `PlusPortal`، ونزول البطاقة على الحبل في `BalanceCard`.
  - **التداخل بين الشاشات:** ما زال صحيحاً. تبدأ الشاشة الداخلة بعد أربعة أخماس الخروج، وفي تلك اللحظة لم يبق من الشاشة الخارجة على ease-out شيء تقريباً.

**ما مسّ الإنتاج:** لا شيء قبل الدمج. اللوحة تُنشر من `main`، فيصلها المنحنى الجديد مع الدمج.

**ما بقي:**
- **لم يُجرَّب على جهاز حقيقي:** إغلاق الورقة والسحب وفقاعة السلة، وإحساس الخروج الجديد.
- **ما فُحص:**
  - tsc وeslint في التطبيقين؛
  - اختبارات المسوّقة (1673) والكابتن (307)؛
  - اختبارات المستودع التي تقرأ اللوحة أو الحركة (474)؛
  - رحلة المعرض على الويب بعرض 375.
