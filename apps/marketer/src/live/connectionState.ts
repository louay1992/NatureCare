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

/** Whether a NetInfo reading means online (true), offline (false) or not known yet (null). Android's
 *  `isInternetReachable` is the system's validation of the network and counts. On iOS, with NetInfo's probe off, NetInfo
 *  reports it as false whenever the system gives no answer, so only `isConnected` counts there. */
export function readingOnline(state: Reading, platform: string): boolean | null {
  if (state.isConnected === false) return false;
  if (platform === "android" && state.isInternetReachable === false) return false;
  return state.isConnected === true ? true : null;
}

export type ConnectionChange = "lost" | "regained";

/** The event between the last known state and a new one: losing it, getting it back, or nothing. The first reading is
 *  an event only when it is offline (the app opened without a connection). */
export function connectionChange(previous: boolean | undefined, next: boolean): ConnectionChange | null {
  if (previous === next) return null;
  if (!next) return "lost";
  return previous === false ? "regained" : null;
}

/** Feeds readings in order and reports only the changes; unknown readings (null) are skipped, so switching from wifi to
 *  mobile data, or a reading NetInfo has not settled yet, is no event. */
export function createConnectionWatch(onChange: (change: ConnectionChange) => void) {
  let known: boolean | undefined;
  return (online: boolean | null) => {
    if (online === null) return;
    const change = connectionChange(known, online);
    known = online;
    if (change) onChange(change);
  };
}
