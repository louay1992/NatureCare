// Arabic messages for Google sign-in and linking answers (google.ts). Kept free of native imports for tests.
/** Arabic text for what the server or the browser answered. */
export function googleError(message: string) {
  if (/signups? not allowed|signup.*disabled|user not found|not allowed for this instance/i.test(message))
    return "حساب Google هذا غير مربوط بحساب مسوّقة. ادخلي برقمك وكلمة المرور ثم اربطيه من «حسابي».";
  if (/already.*(linked|exists|registered)|identity.*exists/i.test(message))
    return "حساب Google هذا مربوط بحساب آخر.";
  // The server guard (20261202110000) refuses a Google identity for any account that is not an approved marketer.
  if (/google_marketers_only|database error (saving|updating|granting)/i.test(message))
    return "الدخول بحساب Google متاح لحسابات المسوّقات المعتمدة فقط.";
  if (/manual linking/i.test(message)) return "ربط Google غير مفعّل على الخادم بعد. أبلغي الإدارة.";
  if (/network|fetch|timeout/i.test(message)) return "تعذّر الاتصال. تأكدي من الإنترنت وأعيدي المحاولة.";
  return "تعذّر إكمال الدخول بحساب Google. أعيدي المحاولة.";
}
