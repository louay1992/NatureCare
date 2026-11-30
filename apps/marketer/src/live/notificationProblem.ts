// Native exception details belong in diagnostics, not in the account screen.
export function notificationProblem(problem: unknown): string {
  const message = problem instanceof Error ? problem.message : "";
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
