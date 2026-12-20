// Connection lost and regained, as events (owner decision, 19 December 2026: NetInfo in the marketer app, with no hidden
// periodic connectivity check). Pure, so the tests drive it; connection.ts wires NetInfo on the phone and the browser's
// own `online`/`offline` events on the web.

/** NetInfo's settings for this app. NetInfo can send its own HTTP request (to Google's generate_204) every few seconds to
 *  learn whether the internet is reachable; that probe stays off. On Android the answer comes from the system's own
 *  network validation (`useNativeReachability`), which the app does not trigger and which costs no request from it. */
export const NETINFO_CONFIG = {
  reachabilityShouldRun: (): boolean => false,
  useNativeReachability: true,
  shouldFetchWiFiSSID: false,
};

type Reading = { isConnected: boolean | null; isInternetReachable?: boolean | null };
/** Online, offline, or connected to a network the system has not validated (Android only). */
export type Online = boolean | "unverified";

/** Whether a NetInfo reading means online (true), offline (false), not known yet (null), or connected to a network that
 *  Android's own validation has not passed ("unverified": a captive portal, a network that blocks the system's check, or
 *  the moment between wifi and mobile data). That is not taken as lost: the app checks once with a real sync (review of
 *  19 December 2026; it showed the offline banner until the next cycle, up to 15 minutes). On iOS, with NetInfo's probe
 *  off, NetInfo reports reachability as false whenever the system gives no answer, so only `isConnected` counts there. */
export function readingOnline(state: Reading, platform: string): Online | null {
  if (state.isConnected === false) return false;
  if (platform === "android" && state.isInternetReachable === false) return state.isConnected === true ? "unverified" : false;
  return state.isConnected === true ? true : null;
}

export type ConnectionChange = "lost" | "regained" | "doubt";

/** The event between the last known state and a new one: losing it, getting it back, a network not validated yet
 *  ("doubt": check once), or nothing. The first reading is an event only when it is not plainly online. */
export function connectionChange(previous: Online | undefined, next: Online): ConnectionChange | null {
  if (previous === next) return null;
  if (next === false) return "lost";
  if (next === "unverified") return "doubt";
  return previous === false || previous === "unverified" ? "regained" : null;
}

/** Feeds readings in order and reports only the changes; unknown readings (null) are skipped, so switching from wifi to
 *  mobile data, or a reading NetInfo has not settled yet, is no event. */
export function createConnectionWatch(onChange: (change: ConnectionChange) => void) {
  let known: Online | undefined;
  return (online: Online | null) => {
    if (online === null) return;
    const change = connectionChange(known, online);
    known = online;
    if (change) onChange(change);
  };
}
