// The page and the device around it: whether she is looking, and what another tab changed meanwhile. The tabs of one
// browser share the device's storage, so a tab left open follows it instead of writing its older copy back.
import { AppState, Platform } from "react-native";

const web = Platform.OS === "web" && typeof document !== "undefined";

/** Calls `fn` whenever the page or the app comes back to the front. Returns how to stop. */
export function onReturn(fn: () => void) {
  if (web) {
    const onVisible = () => { if (document.visibilityState === "visible") fn(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", fn);
    return () => { document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("focus", fn); };
  }
  const sub = AppState.addEventListener("change", (s) => { if (s === "active") fn(); });
  return () => sub.remove();
}

/** Calls `fn` when the browser is back online (a phone's return to the app covers it there). */
export function onOnline(fn: () => void) {
  if (!web) return () => undefined;
  window.addEventListener("online", fn);
  return () => window.removeEventListener("online", fn);
}

/** Once she is looking at the page: now, or when she comes back to it. */
export function looking() {
  if (web ? document.visibilityState === "visible" : AppState.currentState === "active") return Promise.resolve();
  return new Promise<void>((resolve) => { const stop = onReturn(() => { stop(); resolve(); }); });
}

/** Calls `fn(true)` when another tab changed this key of the storage, and `fn(false)` on every return (a sleeping tab may
 *  have missed it). */
export function onOtherTab(key: string, fn: (changed: boolean) => void) {
  if (!web) return () => undefined;
  const onStorage = (e: StorageEvent) => { if (e.key === key || e.key === null) fn(true); };
  window.addEventListener("storage", onStorage);
  const stop = onReturn(() => fn(false));
  return () => { window.removeEventListener("storage", onStorage); stop(); };
}

/** Whether the page or the app is in front of her now. */
export const visible = () => (web ? document.visibilityState === "visible" : AppState.currentState === "active");
