// Only the shared, indicative labels are throttled. Live destination checks
// in the cart and checkout never pass through this scheduler.
export const labelLifetime = 120_000;
/** The banner «قد يكون التوفّر تغيّر» waits longer than the longest cycle that reads the labels again: the safety cycle
 *  backed off to 30 minutes ±20% (workspaceSync.ts SYNC_INTERVAL; written here, not imported, since workspaceSync imports
 *  this file; a test ties the two). At 120 s it stood about 13 minutes out of every 15. */
export const labelNoticeAfter = 36 * 60_000;
/** Whether the banner says the labels may be out of date: never read, or older than labelNoticeAfter. */
export function labelsLookStale(at: number, now: number) {
  return !at || now - at >= labelNoticeAfter;
}
export function retryDelay(failures: number) {
  return [5, 15, 30, 60][Math.min(3, Math.max(0, failures - 1))] * 1000;
}
export function availabilityAge(timestamp: string | undefined, now: number) {
  const ms = timestamp ? Date.parse(timestamp) : NaN;
  if (!Number.isFinite(ms)) return null;
  const minutes = Math.floor(Math.max(0, now - ms) / 60_000);
  return minutes < 1 ? "منذ أقل من دقيقة" : minutes < 60 ? "منذ " + minutes + " د" :
    new Date(ms).toLocaleString("ar", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}
