// Damascus time helpers shared by the club centre, the goal wizard and the home cards editor. The club itself lives in
// console-club-centre.js (the «نادي NatureCare» page); this file used to hold its modal.
const localDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Damascus", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});
export function damascusInput(value) {
  return value && Number.isFinite(Date.parse(value)) ? localDate.format(new Date(value)).replace(" ", "T") : "";
}
export function damascusTime(value) {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw Error("أدخل تاريخاً ووقتاً صالحين.");
  const asUtc = new Date(value + ":00Z");
  const offset = Date.parse(damascusInput(asUtc.toISOString()) + ":00Z") - asUtc.getTime();
  const date = new Date(asUtc.getTime() - offset);
  if (damascusInput(date.toISOString()) !== value) throw Error("التوقيت المحدد غير متاح في دمشق.");
  return date.toISOString();
}
