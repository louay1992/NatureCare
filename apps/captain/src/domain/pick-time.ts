// A moment he chooses for a customer: a day, an hour and minutes by fives, always in Damascus, and how it is said. Pure.
import { clock, damascus, damascusDay, dayLabel, fromDamascus, shiftDay } from "./operations34.ts";

/** Days from today, and the wall clock of Damascus. */
export type Pick = { day: number; hour: number; minute: number };

const HOUR = 3600_000, dayOf = (day: string) => Date.parse(day + "T00:00:00Z") / 86_400_000;
export const dayOffset = (at: Date | string | number, now: number = Date.now()) => dayOf(damascusDay(at)) - dayOf(damascusDay(now));

/** The time it already has, or the next whole hour. A day that has gone is not offered again. */
export function startPick(now: number = Date.now(), at?: Date | string | number | null): Pick {
  if (at == null) { const next = now + HOUR; return { day: dayOffset(next, now), hour: damascus(next).h, minute: 0 }; }
  const near = Math.round(new Date(at).getTime() / 300_000) * 300_000, p = damascus(near);
  return { day: Math.max(0, dayOffset(near, now)), hour: p.h, minute: p.min };
}
export function pickAt(p: Pick, now: number = Date.now()) {
  const [y, m, d] = shiftDay(damascusDay(now), p.day).split("-").map(Number);
  return fromDamascus(y, m, d, p.hour, p.minute);
}
export const turnHour = (p: Pick, by: number): Pick => ({ ...p, hour: (p.hour + by + 24) % 24 });
export const turnMinute = (p: Pick, by: number): Pick => ({ ...p, minute: (p.minute + by * 5 + 60) % 60 });
export const otherHalf = (p: Pick): Pick => ({ ...p, hour: (p.hour + 12) % 24 });

const label = (day: number, now: number) => {
  const at = pickAt({ day, hour: 12, minute: 0 }, now);
  return day < 2 ? dayLabel(at, now) : `${dayLabel(at, now).split(" ")[0]} ${damascus(at).d}`;
};
export const dayChips = (now: number, count: number) => Array.from({ length: count }, (_, day) => ({ day, label: label(day, now) }));

/** «اليوم 4:45 م»، «السبت 2/1 9:00 ص». */
export const sayTime = (at: Date | string | number, now: number = Date.now()) => `${dayLabel(at, now)} ${clock(at)}`;
/** «غداً، من 9:00 ص إلى 12:00 م». */
export const windowSay = (from: Date, to: Date, now: number = Date.now()) => `${dayLabel(from, now)}، من ${clock(from)} إلى ${clock(to)}`;

const MONTHS = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
/** A month from this one, for a day further than the strip shows. The week begins on Saturday. */
export function monthOf(now: number, ahead: number, most: number) {
  const today = damascus(now), first = new Date(Date.UTC(today.y, today.m - 1 + ahead, 1)), y = first.getUTCFullYear(), m = first.getUTCMonth();
  const count = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), start = first.getTime() / 86_400_000 - dayOf(damascusDay(now));
  const days = Array.from({ length: count }, (_, i) => ({ n: i + 1, day: start + i, off: start + i < 0 || start + i > most }));
  return { title: `${MONTHS[m]} ${y}`, blanks: (first.getUTCDay() + 1) % 7, days, less: ahead > 0, more: start + count - 1 < most };
}
