// Arabic messages for Google sign-in and linking answers (google.ts). Kept free of native imports for tests.
import { supervisorApp } from "./variant.ts";

/** Arabic text for what the server or the browser answered; the supervisor app speaks of her own account (NC355-GOOGLE-01). */
export function googleError(message: string, supervisor: boolean | "web" = supervisorApp) {
  if (/signups? not allowed|signup.*disabled|user not found|not allowed for this instance/i.test(message))
    return supervisor === "web"
      ? "حساب Google هذا غير مربوط بحساب NatureCare. ادخلي برقمكِ وكلمة المرور ثم اربطيه من «حسابي»."
      : supervisor
      ? "حساب Google هذا غير مربوط بحساب مشرفة. ادخلي برقمك وكلمة المرور ثم اربطيه من «حسابي»."
      : "حساب Google هذا غير مربوط بحساب مسوّقة. ادخلي برقمك وكلمة المرور ثم اربطيه من «حسابي».";
  if (/already.*(linked|exists|registered)|identity.*exists/i.test(message))
    return "حساب Google هذا مربوط بحساب آخر.";
  if (/google_link_session_changed/i.test(message))
    return "تغيّرت جلسة الدخول. ادخلي لحسابك برقم الموبايل وكلمة المرور ثم أعيدي الربط.";
  if (/google_marketers_only|database error (saving|updating|granting)/i.test(message))
    return supervisor === "web"
      ? "تعذّر ربط Google. ادخلي برقمكِ وكلمة المرور. إذا كنتِ مشرفة، يمكنكِ الربط بعد تفعيل فريقكِ."
      : supervisor
      ? "ربط Google متاح لمشرفات الفرق الفعّالة. إن كان فريقكِ ينتظر موافقة الإدارة فادخلي برقمك وكلمة المرور حتى يُفعَّل."
      : "ربط Google متاح لحسابات المسوّقات المعتمدات أو لمن اختارت Google عند التسجيل وطلبها قيد المراجعة.";
  if (/google_storage_blocked/i.test(message))
    return "هذا المتصفح يمنع حفظ البيانات، فلا يكتمل الدخول بحساب Google فيه. ادخلي برقمك وكلمة المرور، أو اسمحي بحفظ البيانات من إعدادات المتصفح.";
  if (/manual linking/i.test(message)) return "ربط Google غير مفعّل على الخادم بعد. أبلغي الإدارة.";
  if (/network|fetch|timeout|load failed|offline/i.test(message)) return "تعذّر الاتصال. تأكدي من الإنترنت وأعيدي المحاولة.";
  // The browser came back from Google's page without a choice (Back, or «إلغاء» on Google's screen).
  if (/access_denied|cancel/i.test(message)) return "أُلغي الدخول بحساب Google قبل اكتماله. يمكنك المحاولة مجدداً.";
  if (/google_return_expired/i.test(message)) return "انتهت مهلة العودة من Google. أعيدي المحاولة.";
  return "تعذّر إكمال الدخول بحساب Google. أعيدي المحاولة.";
}
