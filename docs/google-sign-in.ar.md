# الدخول بحساب Google في تطبيق المسوّقة

## كيف يعمل

- **الربط أولاً:** تدخل المسوّقة بحسابها المعتاد، ثم تربط حساب Google من «حسابي». لا يُنشأ حساب جديد بحساب Google أبداً.
- **بعد الربط:** يظهر في شاشة الدخول زر «الدخول بحساب Google»، فتدخل به دون كلمة المرور.
- **فك الربط:** متاح من «حسابي» ما دامت كلمة المرور قائمة.
- **حساب Google غير مربوط:** يرفضه الخادم برسالة تطلب الربط من «حسابي» أولاً، لأن التسجيل العام مغلق.
- **طريقة الدخول:** عبر متصفح النظام، بالتدفق الآمن PKCE. لا يحتاج التطبيق مكتبة Google الأصلية ولا بصمة شهادة التوقيع.

## إعداد المالك (مرة واحدة)

لا يعمل الزر قبل هذه الخطوات. التطبيق يخفيه حتى يجد المزوّد مفعّلاً.

### 1. Google Cloud

1. افتح console.cloud.google.com، وأنشئ مشروعاً أو اختر مشروعاً موجوداً.
2. «APIs & Services» ثم «OAuth consent screen»:
   - النوع: External.
   - الاسم: NatureCare، مع بريد الدعم.
   - النطاقات: email وprofile وopenid فقط.
3. «Credentials» ثم «Create credentials» ثم «OAuth client ID»:
   - النوع: Web application.
   - Authorized redirect URIs: `https://kppfaheorfkpifihjcpw.supabase.co/auth/v1/callback`
4. احتفظ بـ Client ID وClient secret. لا تُرسلهما في المحادثة؛ يُلصقان في Supabase مباشرة.

### 2. Supabase (Authentication)

1. **Providers ← Google:** فعّل المزوّد، والصق Client ID وClient secret.
2. **URL Configuration ← Redirect URLs:** أضف:
   - `naturecare-marketer://auth-callback`
   - `naturecare-marketer-preview://auth-callback` (لنسخ المعاينة).
3. **Settings:**
   - فعّل «Allow manual linking».
   - أوقف «Allow new users to sign up». كل الحسابات تُنشأ من الخادم (`marketer-register` و`staff-create`)، فلا يتأثر التسجيل الذاتي ولا إنشاء الموظفين.

### 3. التحقق

- ادخل بحساب مسوّقة تجريبي، واربط حساب Google من «حسابي».
- اخرج، وادخل بزر Google.
- جرّب حساب Google غير مربوط، ويجب أن يُرفض برسالة الربط.

## للمطورين

- `apps/marketer/src/live/google.ts` (ورسائله في `googleErrors.ts`)، والصف في `screens/GoogleAccount.tsx`:
  - الدخول: `signInWithOAuth` مع `skipBrowserRedirect` و`exchangeCodeForSession`.
  - الربط: `linkIdentity`.
  - فك الربط: `unlinkIdentity`.
- مسار العودة: `naturecare-marketer://auth-callback`.
- المزوّد مفعّل أم لا: يُقرأ من `GET /auth/v1/settings` (`external.google`).
