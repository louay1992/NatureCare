// The ordinary order list also runs against older servers. Never cache an
// incomplete express response or use it to release a pending order hold.
export function checkExpressSnapshot<T>(value: T): T {
  const s = value as Partial<import("../ui/useExpress").ExpressSnapshot> | null;
  if (!s || typeof s.now !== "string" || !Number.isFinite(Date.parse(s.now)) ||
      !Array.isArray(s.jobs) || !s.jobs.every(job => job?.id && job.response && typeof job.response === "object") ||
      !Array.isArray(s.areas) || !s.areas.every(area => area?.id && typeof area.name === "string") ||
      (s.shift !== null && !Array.isArray(s.shift?.areas))) {
    throw new Error("تعذّر تحديث بيانات التوصيل السريع");
  }
  return value;
}
