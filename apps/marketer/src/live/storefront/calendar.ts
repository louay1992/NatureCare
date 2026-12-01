export function dateKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}
export function parseDay(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + "T12:00:00Z");
  return Number.isFinite(date.getTime()) && dateKey(date) === value ? date : null;
}
export function damascusDay(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Damascus", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function monthDays(month: string): { key: string; day: number; current: boolean }[] {
  const date = parseDay(month + "-01");
  if (!date) return [];
  const offset = (date.getUTCDay() + 1) % 7;
  return Array.from({ length: 42 }, (_, index) => {
    const day = new Date(date); day.setUTCDate(1 - offset + index);
    return { key: dateKey(day), day: day.getUTCDate(), current: day.getUTCMonth() === date.getUTCMonth() };
  });
}
export function moveMonth(month: string, by: number): string {
  const day = parseDay(month + "-01");
  if (!day) return month;
  day.setUTCMonth(day.getUTCMonth() + by);
  return dateKey(day).slice(0, 7);
}
export function recentDays(days: number, now: Date = new Date()): { from: string; until: string } {
  const until = damascusDay(now), from = parseDay(until)!;
  from.setUTCDate(from.getUTCDate() - Math.max(0, days - 1));
  return { from: dateKey(from), until };
}
