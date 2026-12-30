// Challenge dates are calendar values in Damascus, never a browser-local date. The server still receives UTC instants.
import { parseDay } from "../storefront/calendar.ts";

const HOUR = 3600000, DAY = 24 * HOUR, DAMASCUS = 3 * HOUR;
const WEEK = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const MONTHS = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
const two = (n: number) => String(n).padStart(2, "0");

export function clockText(hour: number, minute = 0) {
  const period = hour === 0 && !minute ? "منتصف الليل" : hour === 12 ? "ظهراً" : hour < 12 ? "صباحاً" : hour <= 16 ? "بعد الظهر" : "ليلاً";
  return `${hour % 12 || 12}:${two(minute)} ${period}`;
}
export function dayText(day: string, year = true) {
  const d = parseDay(day);
  return d ? `${WEEK[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${year ? " " + d.getUTCFullYear() : ""}` : "";
}
export function damascusMoment(iso: string) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const d = new Date(t + DAMASCUS);
  return `${dayText(d.toISOString().slice(0, 10), false)} · ${clockText(d.getUTCHours(), d.getUTCMinutes())}`;
}
export function damascusInstant(day: string, hour: number, remainder = 0) {
  const date = parseDay(day);
  if (!date || !Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(remainder) || remainder < 0 || remainder >= HOUR) return "";
  return new Date(date.setUTCHours(hour, 0, 0, remainder) - DAMASCUS).toISOString();
}
export function damascusDayOf(iso: string) {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t + DAMASCUS).toISOString().slice(0, 10) : "";
}
export function damascusHourOf(iso: string) {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t + DAMASCUS).getUTCHours() : 0;
}

export type DateSlot = "start" | "join" | "end";
export type Schedule = {
  startDay: string; startHour: number; joinDay: string; joinHour: number; endDay: string; endHour: number;
  // Older drafts can have minutes. Retain them until this exact appointment is explicitly changed.
  startRest?: number; joinRest?: number; endRest?: number;
};

export function appointment(d: Schedule, slot: DateSlot) {
  return damascusInstant(d[`${slot}Day`], d[`${slot}Hour`], d[`${slot}Rest`]);
}
const instant = (d: Schedule, slot: DateSlot) => Date.parse(appointment(d, slot));
function parts(t: number) {
  const d = new Date(t + DAMASCUS);
  return { day: Number.isFinite(t) ? d.toISOString().slice(0, 10) : "", hour: d.getUTCHours(), rest: t % HOUR };
}
export function scheduleFrom(start: number, join: number, end: number): Schedule {
  const a = parts(start), b = parts(join), c = parts(end);
  return { startDay: a.day, startHour: a.hour, startRest: a.rest, joinDay: b.day, joinHour: b.hour, joinRest: b.rest, endDay: c.day, endHour: c.hour, endRest: c.rest };
}

const lengthLimit = (days: number) => Math.min(92, Math.max(1, Math.trunc(days))) * DAY;
export function defaultSchedule(now: number, maxDays: number) {
  const tomorrow = damascusDayOf(new Date(now + DAY).toISOString());
  const start = Date.parse(damascusInstant(tomorrow, 18));
  const duration = Math.min(7 * DAY, lengthLimit(maxDays));
  return scheduleFrom(start, start + Math.min(3 * DAY, duration / 2), start + duration);
}

export function scheduleProblem(d: Schedule, now: number, maxDays: number): string | null {
  const start = instant(d, "start"), join = instant(d, "join"), end = instant(d, "end");
  if (![start, join, end, now].every(Number.isFinite)) return "اختاري المواعيد الثلاثة";
  if (start <= now) return "مضى موعد بداية الاحتساب. اختاري بداية جديدة لتحديث المواعيد.";
  if (join <= now) return "موعد إغلاق الانضمام يجب أن يكون في المستقبل";
  if (end <= start) return "نهاية التحدّي بعد بدايته";
  if (join > start + (end - start) / 2) return "يُغلق الانضمام عند منتصف مدة التحدّي أو قبله";
  if (end - start > lengthLimit(maxDays)) return `مدة التحدّي ${maxDays} يوماً على الأكثر`;
  return null;
}

export type HourWindow = { first: number; last: number };
const hourFloor = (t: number) => Math.floor(t / HOUR) * HOUR;
const nextHour = (t: number) => hourFloor(t) + HOUR;
/** Restrictions for the calendar AND hour buttons. Only whole hours are offered; the actual midpoint can be :30. */
export function hourWindow(d: Schedule, slot: DateSlot, now: number, maxDays: number): HourWindow | null {
  const start = instant(d, "start"), end = instant(d, "end");
  const first = nextHour(now);
  if (slot === "start") return { first, last: Date.parse("9999-12-31T20:00:00Z") - lengthLimit(maxDays) };
  if (!(start > now)) return null;
  if (slot === "end") {
    // A legacy start at e.g. 12:45 can be less than an hour away. An end at 13:00 is possible only
    // if the existing close is still valid at the midpoint. Otherwise leave room for a whole-hour close.
    const join = instant(d, "join");
    const earliestClose = join > now ? Math.min(join, first) : first;
    const earliestEnd = Math.ceil((2 * earliestClose - start) / HOUR) * HOUR;
    return { first: Math.max(nextHour(start), earliestEnd), last: hourFloor(start + lengthLimit(maxDays)) };
  }
  if (!(end > start) || end - start > lengthLimit(maxDays)) return null;
  const last = hourFloor(start + (end - start) / 2);
  return last < first ? null : { first, last };
}

export function hoursOn(day: string, range: HourWindow) {
  const midnight = Date.parse(damascusInstant(day, 0));
  const first = Math.max(0, Math.ceil((range.first - midnight) / HOUR));
  const last = Math.min(23, Math.floor((range.last - midnight) / HOUR));
  return first <= last ? Array.from({ length: last - first + 1 }, (_, i) => first + i) : [];
}

/** Preview and apply the same atomic edit. Moving the start moves the run as a whole; shortening it can pull joining
 * back to the last available hour. A future close before the start is allowed (advance registration, terms v2). */
export function chooseAppointment(d: Schedule, slot: DateSlot, day: string, hour: number, now: number, maxDays: number) {
  const range = hourWindow(d, slot, now, maxDays);
  if (!range || !hoursOn(day, range).includes(hour)) return null;
  const picked = Date.parse(damascusInstant(day, hour));
  const prevStart = instant(d, "start"), prevEnd = instant(d, "end"), prevJoin = instant(d, "join");
  const start = slot === "start" ? picked : prevStart;
  let end = slot === "end" ? picked : prevEnd;
  let join = slot === "join" ? picked : prevJoin;
  if (slot === "start") {
    const duration = prevEnd - prevStart;
    end = start + Math.min(duration > 0 ? duration : 7 * DAY, lengthLimit(maxDays));
    join += start - prevStart;
  }
  if (slot !== "join") {
    const midpoint = start + (end - start) / 2;
    if (!(join > now)) join = nextHour(now);
    if (join > midpoint) join = hourFloor(midpoint);
  }
  const next = scheduleFrom(start, join, end);
  return scheduleProblem(next, now, maxDays) ? null : next;
}
