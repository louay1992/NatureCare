export type PreviewPhase = "idle" | "checking" | "downloading" | "current" | "ready" | "restarting" | "error";
export type PreviewState = { phase: PreviewPhase; message: string };
export type PreviewDriver = {
  enabled(): boolean;
  check(): Promise<{ isAvailable: boolean; isRollBackToEmbedded?: boolean }>;
  fetch(): Promise<{ isNew: boolean; isRollBackToEmbedded?: boolean }>;
  reload(): Promise<void>;
};

// Checking/downloading cannot restart the app. A separate explicit confirmation calls restart().
export class PreviewController {
  private value: PreviewState = { phase: "idle", message: "التحديثات السريعة جاهزة؛ اجلبِي آخر تعديل" };
  private listeners = new Set<() => void>();
  private driver: PreviewDriver;
  constructor(driver: PreviewDriver) { this.driver = driver; }
  snapshot = () => this.value;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private set(phase: PreviewPhase, message: string) {
    this.value = { phase, message };
    this.listeners.forEach((listener) => listener());
  }
  async check() {
    if (["checking", "downloading", "ready", "restarting"].includes(this.value.phase)) return;
    if (!this.driver.enabled()) { this.set("error", "الفحص متاح داخل APK المعاينة المهيأة فقط"); return; }
    this.set("checking", "جارٍ فحص التعديلات المتوافقة…");
    try {
      const result = await this.driver.check();
      if (!result.isAvailable && !result.isRollBackToEmbedded) { this.set("current", "هذه أحدث معاينة متوافقة مع نسختك"); return; }
      this.set("downloading", "جارٍ تنزيل المعاينة… يمكنكِ متابعة العمل");
      const fetched = await this.driver.fetch();
      if (!fetched.isNew && !fetched.isRollBackToEmbedded) throw Error("No update downloaded");
      this.set("ready", "المعاينة جاهزة؛ احفظي عملك قبل تطبيقها");
    } catch { this.set("error", "تعذّر جلب المعاينة؛ تحققي من الإنترنت وأعيدي المحاولة"); }
  }
  async restart() {
    if (this.value.phase !== "ready") return;
    this.set("restarting", "جارٍ فتح المعاينة الجديدة…");
    try { await this.driver.reload(); }
    catch { this.set("ready", "تعذّر إعادة الفتح؛ احفظي عملك وحاولي تطبيق المعاينة مجدداً"); }
  }
}
