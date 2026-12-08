// What the points history reads from the clock, as one key. «السجل» uses the time only for its day labels («اليوم»,
// «أمس») and for the lots that have expired by now, so the screen's minute tick must not rebuild its days (and render
// every row again) while neither changes: the key moves when the Damascus day turns or another lot passes its expiry.
import type { Programme } from "../programme.ts";
import { damascusDay } from "../storefront/calendar.ts";

export function historyClockKey(data: Programme | null | undefined, now: number): string {
  const day = damascusDay(new Date(now));
  if (!data) return day;
  let expired = 0;
  for (const lot of data.lots) {
    if (!lot.reversed_at && lot.expires_at && Date.parse(lot.expires_at) <= now && lot.remaining > 0) expired++;
  }
  for (const a of data.point_adjustments ?? []) {
    if (a.points > 0 && a.expires_at && Date.parse(a.expires_at) <= now && Number(a.remaining) > 0) expired++;
  }
  return `${day}|${expired}`;
}
