// Arabic messages for Google sign-in and linking answers (google.ts). Kept free of native imports for tests.
/** Arabic text for what the server or the browser answered. */
export function googleError(message: string) {
  if (/signups? not allowed|signup.*disabled|user not found|not allowed for this instance/i.test(message))
    return "حساب Google هذا غير مربوط بحساب مسوّقة. ادخلي برقمك وكلمة المرور ثم اربطيه من «حسابي».";
  if (/already.*(linked|exists|registered)|identity.*exists/i.test(message))
    return "حساب Google هذا مربوط بحساب آخر.";
  if (/google_link_session_changed/i.test(message))
    return "تغيّرت جلسة الدخول. ادخلي لحسابك برقم الموبايل وكلمة المرور ثم أعيدي الربط.";
  if (/google_marketers_only|database error (saving|updating|granting)/i.test(message))
    return "ربط Google متاح لحسابات المسوّقات المعتمدات أو لمن اختارت Google عند التسجيل وطلبها قيد المراجعة.";
  if (/manual linking/i.test(message)) return "ربط Google غير مفعّل على الخادم بعد. أبلغي الإدارة.";
  if (/network|fetch|timeout/i.test(message)) return "تعذّر الاتصال. تأكدي من الإنترنت وأعيدي المحاولة.";
  return "تعذّر إكمال الدخول بحساب Google. أعيدي المحاولة.";
}
