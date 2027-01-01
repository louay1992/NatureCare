// The same clock runs in the sales and captain apps. Only mounted foreground views set a timer.
const TEN_MINUTES = 10 * 60_000;
type Occasion = { logo?: { endsAt: number | null } | null; icon?: { endsAt: number | null } | null };

export function brandDeadline(at: number, current?: Occasion, next?: unknown) {
  const startsAt = typeof next === "string" ? Date.parse(next) : NaN;
  return Math.min(at + TEN_MINUTES, ...[current?.logo?.endsAt, current?.icon?.endsAt, startsAt]
    .filter((time): time is number => typeof time === "number" && time > at));
}

export function brandClock(visible: () => boolean, redraw: () => void, current: () => Occasion | undefined,
  load: () => Promise<{ next?: unknown } | undefined>) {
  let timer: ReturnType<typeof setTimeout>;
  let flight = false, confirmed = false, until = 0;
  function pause() { clearTimeout(timer); }
  function schedule() {
    pause();
    if (visible()) timer = setTimeout(refresh, Math.max(100, until - Date.now()));
  }
  function refresh() {
    if (!visible() || flight) return;
    const at = Date.now();
    if (confirmed && at < until && until - at <= TEN_MINUTES) { schedule(); return; }
    // A cached logo must disappear at its end even if the request hangs or the network is down.
    if (until) redraw();
    flight = true;
    void load().catch(() => undefined).then((answer) => {
      flight = false;
      confirmed = answer !== undefined; // a failed attempt never suppresses a retry on return
      until = brandDeadline(at, current(), answer?.next);
      schedule();
    });
  }
  return { refresh, pause };
}
