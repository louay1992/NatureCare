// Only the shared, indicative labels are throttled. Live destination checks
// in the cart and checkout never pass through this scheduler.
export const labelLifetime = 120_000;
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
