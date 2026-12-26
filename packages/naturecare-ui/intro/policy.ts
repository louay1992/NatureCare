export type App = "marketer" | "supervisor" | "captain";
export type Film = {
  digest: string;
  bytes: number;
  duration: number;
  until: number;
  frequency: "always" | "daily" | "film" | "install";
  sound: boolean;
  skippable: boolean;
  trial: boolean;
};
export type Seen = { day?: string; films?: string[]; installed?: boolean };
export type Metric =
  "download" | "download_failed" | "completed" | "skipped" | "play_failed";

export function film(value: unknown, now = Date.now()): Film | null {
  const v = value as Film;
  if (
    !v ||
    typeof v.digest !== "string" ||
    !/^[a-f0-9]{64}$/.test(v.digest) ||
    !Number.isSafeInteger(v.bytes) ||
    v.bytes < 1024 ||
    v.bytes > 41943040 ||
    !Number.isSafeInteger(v.duration) ||
    v.duration < 200 ||
    v.duration > 60000 ||
    !Number.isFinite(v.until) ||
    v.until <= now ||
    !["always", "daily", "film", "install"].includes(v.frequency) ||
    typeof v.sound !== "boolean" ||
    typeof v.skippable !== "boolean" ||
    typeof v.trial !== "boolean"
  )
    return null;
  return v;
}
const day = (now: number) =>
  new Date(now + 10800000).toISOString().slice(0, 10);
export function shouldShow(item: Film, seen: Seen, now = Date.now()) {
  if (item.until <= now) return false;
  if (item.trial) return true;
  switch (item.frequency) {
    case "install":
      return !seen.installed;
    case "daily":
      return seen.day !== day(now) || !seen.films?.includes(item.digest);
    case "film":
      return !seen.films?.includes(item.digest);
    case "always":
      return true;
  }
}
export function displayed(item: Film, seen: Seen, now = Date.now()): Seen {
  if (item.trial) return seen;
  return {
    installed: true,
    day: day(now),
    films: Array.from(new Set([item.digest, ...(seen.films ?? [])])),
  };
}
export function percentage(fraction: number, verified = false) {
  return verified
    ? 100
    : Math.max(
        0,
        Math.min(
          99,
          Math.floor((Number.isFinite(fraction) ? fraction : 0) * 100),
        ),
      );
}
// Inverse of the approved renderer's monotone cubic curve, in seconds.
export function bloomTime(fraction: number) {
  const at = [0.33, 1.1, 2.4, 3.9, 5.2, 5.77, 5.95],
    value = [0, 10, 35, 65, 90, 99, 100],
    speed = [0, 16, 19, 21, 17, 5, 0];
  const p = Math.min(100, Math.max(0, 100 * fraction));
  if (p >= 100) return at[6];
  const i = Math.max(
      1,
      value.findIndex((v) => v >= p),
    ),
    dt = at[i] - at[i - 1];
  let lo = 0,
    hi = 1;
  for (let j = 0; j < 14; j++) {
    const u = (lo + hi) / 2;
    const v =
      value[i - 1] +
      (value[i] - value[i - 1]) * u * u * (3 - 2 * u) +
      dt * u * (1 - u) * ((1 - u) * speed[i - 1] - u * speed[i]);
    if (v < p) lo = u;
    else hi = u;
  }
  return at[i - 1] + dt * lo;
}
