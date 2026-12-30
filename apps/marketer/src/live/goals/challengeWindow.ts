import { challengeMoments, damascusMoment, type Challenge } from "./challenge.ts";
import { scheduleProblem, scheduleFrom } from "./challengeSchedule.ts";

/** Project only forward across a boundary while the screen is open. Never grant a server-denied action,
 * mark a payout, or assume a refreshed membership from the local clock. */
export function atChallengeTime(c: Challenge, now: number): Challenge {
  if (c.state !== "open") return c;
  const closed = now >= Date.parse(c.join_closes_at),
    ended = now >= Date.parse(c.ends_at);
  if (!closed && !ended) return c;
  const phase =
    ended || c.phase === "closing" ? "closing" : c.phase === "running" || now >= Date.parse(c.starts_at) ? "running" : "waiting";
  return { ...c, phase, can_join: false, can_leave: false };
}

export function nextBoundary(list: Challenge[], now: number) {
  let nearest = now + 60000;
  for (const c of list) {
    if (c.state !== "open" && c.state !== "draft") continue;
    for (const iso of [c.starts_at, c.join_closes_at, c.ends_at]) {
      const t = Date.parse(iso);
      if (t > now && t < nearest) nearest = t;
    }
  }
  return nearest;
}

export function reviewSchedule(c: Challenge, now: number, days: number) {
  const start = Date.parse(c.starts_at),
    join = Date.parse(c.join_closes_at),
    end = Date.parse(c.ends_at);
  if (![start, join, end].every(Number.isFinite)) return "راجعي المواعيد الثلاثة قبل الإعلان";
  return scheduleProblem(scheduleFrom(start, join, end), now, days);
}

export function calendarRows(c: Challenge, now: number) {
  const [join, run, settlement] = challengeMoments(c, now);
  const start = {
    key: "start",
    label: "بداية الاحتساب",
    value: damascusMoment(c.starts_at),
    tag: run.state === "current" ? "بدأ الاحتساب" : "",
  };
  const enrollment = {
    key: "join",
    label: "يُغلق الانضمام",
    value: join.value,
    tag:
      join.state === "current"
        ? "الانضمام مفتوح"
        : join.state === "done"
          ? "مغلق"
          : Date.parse(c.join_closes_at) < Date.parse(c.starts_at)
            ? "تسجيل مسبق"
            : "",
  };
  const finish = { key: "end", label: "نهاية التحدّي", value: damascusMoment(c.ends_at), tag: "" };
  const first = Date.parse(c.join_closes_at) < Date.parse(c.starts_at) ? [enrollment, start] : [start, enrollment];
  return { rows: [...first, finish], early: run.detail, settlement };
}
