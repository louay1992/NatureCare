// Native exception details belong in diagnostics, not in the account screen.
// `place` (web/pushSupport.ts pushPlace): in the home-screen app and the installed app the permission is the device's,
// not a browser's.
export function notificationProblem(problem: unknown, place?: { here: string; asker: string }): string {
  const message = problem instanceof Error ? problem.message : "";
  const tab = !place || place.asker === "المتصفح";
  // The web app (web/webPush.ts): the browser's permission, the home screen, the browser itself.
  if (/رفض المتصفح إذن الإشعارات/.test(message))
    return tab ? "إذن الإشعارات مرفوض في هذا المتصفح. اسمحي بها من إعدادات المتصفح بالخطوات الظاهرة ثم أعيدي الفحص."
      : `إذن الإشعارات مرفوض على ${place.here}. اسمحي بها من الإعدادات بالخطوات الظاهرة ثم أعيدي الفحص.`;
  if (/لم يُمنح إذن الإشعارات/.test(message))
    return `لم يكتمل السماح بالإشعارات. اضغطي «السماح بالإشعارات» ثم اختاري «سماح» في سؤال ${tab ? "المتصفح" : place.asker}.`;
  if (/الشاشة الرئيسية/.test(message))
    return "على iPhone تصل الإشعارات بعد إضافة NatureCare إلى الشاشة الرئيسية وفتحه منها.";
  if (/لا يدعم الإشعارات/.test(message))
    return "هذا المتصفح لا يدعم الإشعارات. افتحي NatureCare في Safari على iPhone أو Chrome على Android.";
  if (/تجهيز الإشعارات في هذا المتصفح/.test(message))
    return "تعذّر تجهيز الإشعارات في هذا المتصفح. أعيدي تحميل التطبيق ثم حاولي مجدداً.";
  if (/مرتبط بحساب آخر/.test(message))
    return "إشعارات هذا المتصفح مرتبطة بحساب آخر. أعيدي المحاولة، وإن تكرر ذلك فأغلقي التطبيق وافتحيه من جديد.";
  if (/permission|not.?granted|denied|فعّلي إشعارات التطبيق/.test(message))
    return "فعّلي إشعارات التطبيق من إعدادات الهاتف ثم حاولي مجدداً.";
  if (/network|fetch|timeout|اتصال|إنترنت/i.test(message))
    return "تعذّر الاتصال لتحديث الإشعارات. تحققي من الإنترنت ثم حاولي مجدداً.";
  if (/الإشعارات غير مهيأة/.test(message))
    return "الإشعارات غير مهيأة في هذا الإصدار من التطبيق.";
  if (/سجّلي الدخول|تغيّر الحساب/.test(message))
    return "أعيدي تسجيل الدخول لتحديث إشعارات هذا الهاتف.";
  return "تعذّر تحديث إشعارات الطلبات. حاولي مجدداً.";
}
