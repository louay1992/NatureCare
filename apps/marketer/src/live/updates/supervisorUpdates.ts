import type { UseUpdatesReturnType } from "expo-updates";

// The native channel is baked into the binary. A JavaScript flag alone cannot turn on
// the panel in old APKs, in the marketer app, or with another environment's update.
export function automaticSupervisorUpdates(
  variant: string, production: boolean, enabled: boolean, channel: string | null, requested?: string,
) {
  return enabled && variant === "supervisor" && channel === requested &&
    channel === (production ? "supervisor-production" : "supervisor-preview");
}

type Snapshot = Partial<Pick<UseUpdatesReturnType, "checkError" | "downloadError" | "isChecking" |
  "isDownloading" | "downloadProgress" | "isUpdatePending" | "lastCheckForUpdateTimeSinceRestart">>;

export function supervisorUpdateStatus(s: Snapshot, emergency: boolean, rollback: boolean) {
  if (s.isUpdatePending) return { phase: "ready", text: rollback
    ? "تعود الواجهة المضمّنة في التطبيق عند التشغيل التالي."
    : "التحديث جاهز. سيظهر عند تشغيل التطبيق من جديد بعد إنهاء عملكِ." };
  if (s.isDownloading) {
    const progress = Number.isFinite(s.downloadProgress) ? Math.min(1, Math.max(0, s.downloadProgress!)) : undefined;
    return { phase: "downloading", text: "جارٍ تنزيل الواجهة في الخلفية. يمكنكِ متابعة عملكِ.", progress };
  }
  if (s.isChecking) return { phase: "checking", text: "جارٍ فحص تحديثات الواجهة…" };
  if (emergency) return { phase: "fallback", text: "استُعيدت الواجهة المضمّنة في التطبيق لتتمكني من متابعة العمل." };
  if (s.checkError || s.downloadError) return { phase: "error", text: "تعذّر تحديث الواجهة. يمكنكِ متابعة العمل وسنعيد المحاولة عند التشغيل التالي." };
  if (s.lastCheckForUpdateTimeSinceRestart) return { phase: "current", text: "الواجهة محدّثة." };
  return { phase: "idle", text: "نفحص تحديثات الواجهة تلقائياً عند التشغيل ونطبّقها في التشغيل التالي." };
}
