# 2026-12-07 · Claude · تثبيت expo-media-library في تطبيق المسوّقة

**ما تغيّر:**
- **طلب المالك في 7 كانون الأول 2026:** تثبيت `expo-media-library`.
- أُضيفت `expo-media-library@~58.0.14` إلى `apps/marketer` عبر `npx expo install`، وهو الإصدار المتوافق مع Expo 58.
- **إعداد الإضافة في `app.json`:**
  - الغرض: حفظ بطاقة البيع في معرض الصور (زر «حفظ الصورة» في `ProductShare`، البند M047)، حفظاً فقط دون قراءة.
  - `granularPermissions: []`: لا تضيف الإضافة `READ_MEDIA_IMAGES` ولا `READ_MEDIA_VIDEO` ولا `READ_MEDIA_AUDIO`.
  - أُضيف `READ_MEDIA_VISUAL_USER_SELECTED` إلى `blockedPermissions`، فالمكتبة تعلنه في ملفها. وبقي حظر `READ_EXTERNAL_STORAGE` و`WRITE_EXTERNAL_STORAGE`.
  - التحقق: `expo config --type introspect` لا يُظهر أي إذن وسائط جديد في الملف النهائي.
  - نصوص إذن iOS بالعربية.
- لم تُغيَّر شاشة ولا منطق: «حفظ الصورة» ما زال يطلب اختيار مجلد عبر `Directory.pickDirectoryAsync`.

**ما مسّ الإنتاج:**
- لا شيء. تدخل الحزمة في أول بناء يطلبه المالك.

**ما بقي:**
- ربط «حفظ الصورة» بـ`MediaLibrary.saveToLibraryAsync` مع `requestPermissionsAsync(true)`. الحفظ دون إذن قراءة يعمل على Android 10 فما فوق، وما قبله يحتاج `WRITE_EXTERNAL_STORAGE` المحظور.
- فحص الحفظ والإذن المرفوض على هاتف فعلي.
