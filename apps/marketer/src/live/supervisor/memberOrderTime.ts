import { formatDate } from "../../design/format.ts";

// Compare calendar days in Damascus, even when the phone is set to another time zone.
export function recentOrderTime(iso?: string | null, periodCount = 0, now = Date.now()) {
  const stamp = iso ? formatDate(iso) : "";
  if (!stamp) return iso || periodCount ? "تاريخ آخر طلب غير متاح" : "لم تطلب بعد";
  const [day, time] = stamp.split(" · ");
  const today = formatDate(new Date(now).toISOString()).split(" · ")[0];
  const yesterday = formatDate(new Date(now - 86_400_000).toISOString()).split(" · ")[0];
  return "آخر طلب " + (day === today ? "اليوم" : day === yesterday ? "أمس" : day) + " · " + time;
}
