// Back on the web: the browser's Back button, the Android back gesture (Chrome tab and installed app) and the iOS edge
// swipe close the topmost layer first (a sheet, the gallery, a product or order, the composer, an inner screen), and
// only then leave the app, exactly like the phone's Back (BackHandler) on Android.
//
// react-native-web's BackHandler does nothing and a Modal's onRequestClose only answers Escape, so the app keeps one
// history entry of its own (the guard) above the page's entry while something can close. Back takes the browser to the
// page's entry; the app hears it (popstate), runs the newest handler, and puts the guard back if something is still
// open. When everything closes by the app's own buttons, the guard is taken off again (one quiet history.back()), so
// the history never fills with entries and Back from the home screen leaves the app at once.
//
// - Handlers run newest first. A handler that returns false passes Back to the one below it (BackHandler's rule);
//   anything else means it handled it, even when it chose to stay open (busy, or asking about unsaved changes).
// - No guard is added before she has touched the page: Chrome skips entries added without a user gesture, so Back
//   would leave anyway (a restored screen gets its guard at her first tap). A layer that opens by itself (the install
//   invitation, `beforeGesture`) is the exception: its entry is added at once, so Safari's Back and a script's
//   history.back() close it instead of leaving the site. Chrome's own Back before any gesture may still skip that entry
//   and leave; that needs a real Android phone (docs/marketer-web-back-device-checks.ar.md).
// - A reload on the guard keeps it: the restored screen (web/routes.ts) still closes with Back.
// - The address of the screen she is on is written on whichever entry is current (setUrl), and again after a Back.
// - lastBack(), read by a handler while it runs, tells the shell when the browser already animated the move (the iOS
//   edge swipe), so it does not animate the same move a second time.
//
// Pure: no React Native, so tests/web-history.test.ts drives it with a fake browser.
import { useEffect, useRef } from "react";

export type WebBackWindow = {
  location: Pick<Location, "href">;
  history: Pick<History, "state" | "pushState" | "replaceState" | "back">;
  navigator?: { userActivation?: { hasBeenActive: boolean }; userAgent?: string; maxTouchPoints?: number; platform?: string };
  addEventListener: (type: string, listener: (event: never) => void, options?: AddEventListenerOptions | boolean) => void;
  removeEventListener: (type: string, listener: (event: never) => void, options?: EventListenerOptions | boolean) => void;
};
export type BackRegistration = { setActive: (active: boolean) => void; setRun: (run: () => boolean | void) => void; remove: () => void };
type Entry = { seq: number; active: boolean; legacy: boolean; early: boolean; run: () => boolean | void };
export type BackReport = { at: number; visual: boolean };

const GUARD = "guard";
const BASE = "base";
/** A report is only read while the handlers of that Back run; this bounds it if a handler throws. */
const REPORT_FOR = 1500;

const stateOf = (value: unknown) => (value && typeof value === "object" ? value as Record<string, unknown> : {});

export function createWebBack(win: WebBackWindow) {
  const entries: Entry[] = [];
  let seq = 0;
  /** Slots freed in this tick: a listener removed and added again in the same commit keeps its place. */
  let vacated: number[] = [];
  let guard = stateOf(win.history.state).nc === GUARD;
  let dropping = false;
  let leaving = false;
  let scheduled = false;
  let registered = false;
  let waiting = false;
  let url: string | null = null;
  let report: BackReport | null = null;

  const appleTouch = () => {
    const nav = win.navigator;
    const agent = nav?.userAgent ?? "";
    return /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && (nav?.maxTouchPoints ?? 0) > 1);
  };
  const activated = () => win.navigator?.userActivation ? win.navigator.userActivation.hasBeenActive : true;
  const canGoBack = () => entries.some((entry) => entry.active);
  const here = () => url ?? win.location.href;
  const write = (nc: string) => {
    try { win.history.replaceState({ ...stateOf(win.history.state), nc }, "", here()); } catch { /* the address stays */ }
  };

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => { scheduled = false; vacated = []; sync(); });
  }
  function onActivation() {
    if (!activated()) return;
    stopWaiting();
    sync();
  }
  function stopWaiting() {
    if (!waiting) return;
    waiting = false;
    for (const type of ["pointerup", "keydown", "click", "touchend"]) win.removeEventListener(type, onActivation as never, true);
  }
  function sync() {
    if (dropping || leaving) return;
    // Already on the app's own entry (Forward onto it, its popstate not handled yet): nothing to add.
    if (stateOf(win.history.state).nc === GUARD) guard = true;
    const want = canGoBack();
    if (want && !guard) {
      // A layer that opened by itself before any touch (the install invitation) gets its entry at once: WebKit and a
      // script's history.back() honour it, and Chrome's own Back is no worse off than without it.
      if (!activated() && !entries.some((entry) => entry.active && entry.early)) {
        if (!waiting) {
          waiting = true;
          for (const type of ["pointerup", "keydown", "click", "touchend"]) win.addEventListener(type, onActivation as never, true);
        }
        return;
      }
      try {
        win.history.pushState({ ...stateOf(win.history.state), nc: GUARD }, "", here());
        guard = true;
      } catch { /* history refused (rate limit): Back stays the browser's */ }
    } else if (!want && guard && registered) {
      // Everything closed by the app's own buttons: take the guard off, quietly.
      dropping = true;
      win.history.back();
    }
  }
  function run() {
    const order = [...entries].sort((a, b) => b.seq - a.seq);
    for (const entry of order) {
      if (!entry.active) continue;
      let handled: boolean | void;
      try { handled = entry.run(); } catch (problem) { setTimeout(() => { throw problem; }); handled = true; }
      if (handled !== false) return true;
    }
    return false;
  }
  let disposed = false;
  // Handled a moment later (a microtask), so the page's other popstate listeners read the address the browser landed on
  // before the screen's own address is written over it (push.ts reads a push link reached that way).
  function onPopState(event: PopStateEvent & { hasUAVisualTransition?: boolean }) {
    queueMicrotask(() => { if (!disposed) landed(event); });
  }
  function landed(event: PopStateEvent & { hasUAVisualTransition?: boolean }) {
    // The entry the browser is on decides (event.state is the same for a real traversal, and empty for a popstate the
    // page dispatched itself, which moved nowhere).
    const nc = stateOf(win.history.state).nc;
    if (dropping) {
      dropping = false;
      guard = nc === GUARD;
      write(guard ? GUARD : BASE);
      schedule();
      return;
    }
    if (nc === GUARD) {
      // Forward onto the app's own entry: keep it if something can close, else step off it again.
      guard = true;
      write(GUARD);
      schedule();
      return;
    }
    if (!guard) return;
    guard = false;
    const visual = typeof event.hasUAVisualTransition === "boolean" ? event.hasUAVisualTransition : appleTouch();
    report = { at: Date.now(), visual };
    const handled = run();
    // The report is for the moves the handlers just made, never for a later one.
    report = null;
    write(BASE);
    if (handled) { schedule(); return; }
    // Nothing was open after all: Back goes on out of the app, as she asked.
    leaving = true;
    win.history.back();
  }

  win.addEventListener("popstate", onPopState as never);
  if (!guard) write(BASE);

  return {
    register({ active, run: handler, legacy = false, beforeGesture = false }: { active: boolean; run: () => boolean | void; legacy?: boolean; beforeGesture?: boolean }): BackRegistration {
      const entry: Entry = { seq: legacy && vacated.length ? vacated.pop()! : ++seq, active, legacy, early: beforeGesture, run: handler };
      entries.push(entry);
      registered = true;
      leaving = false;
      schedule();
      return {
        setActive(next) { if (entry.active !== next) { entry.active = next; leaving = false; schedule(); } },
        setRun(next) { entry.run = next; },
        remove() {
          const index = entries.indexOf(entry);
          if (index < 0) return;
          entries.splice(index, 1);
          if (entry.legacy) vacated.push(entry.seq);
          schedule();
        },
      };
    },
    /** The address of the screen on screen (path, search and hash), written on the current entry. */
    setUrl(next: string) {
      if (next === url) return;
      url = next;
      try { win.history.replaceState(win.history.state, "", next); } catch { /* the address stays */ }
    },
    /** How the Back being handled came (read by a handler while it runs; null at any other time). */
    lastBack(now = Date.now()): BackReport | null {
      return report && now - report.at < REPORT_FOR ? report : null;
    },
    dispose() {
      disposed = true;
      stopWaiting();
      win.removeEventListener("popstate", onPopState as never);
    },
  };
}
export type WebBack = ReturnType<typeof createWebBack>;

let shared: WebBack | null | undefined;
/** The page's Back, or null outside a browser (the phone, tests without a window). */
export function webBack(): WebBack | null {
  if (shared !== undefined) return shared;
  const win = typeof document !== "undefined" && typeof window !== "undefined" ? window : undefined;
  shared = win?.history ? createWebBack(win as unknown as WebBackWindow) : null;
  return shared;
}

/**
 * Closes a layer with the browser's Back (and the Android back gesture, and the iOS edge swipe) while `active`. The
 * newest active layer answers first. `onBack` returning false passes Back on to the layer below; anything else counts as
 * handled (staying open while busy is fine). Does nothing on the phone: Android's Back keeps its BackHandler.
 */
export function useWebBack(active: boolean, onBack: () => boolean | void, { beforeGesture = false }: { beforeGesture?: boolean } = {}) {
  const handler = useRef(onBack);
  useEffect(() => { handler.current = onBack; });
  const registration = useRef<BackRegistration | null>(null);
  // Registered once, at mount, so it keeps its place under the layers opened after it; the next effect of the same
  // commit sets whether it is active (the history is only touched after both, in one microtask).
  useEffect(() => {
    const back = webBack();
    if (!back) return;
    registration.current = back.register({ active: false, beforeGesture, run: () => handler.current() });
    return () => { registration.current?.remove(); registration.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { registration.current?.setActive(active); }, [active]);
}

type BackHandlerLike = { addEventListener: unknown };
type Listener = () => boolean | null | undefined;
/**
 * Makes React Native's BackHandler work in the browser: every `hardwareBackPress` listener (registered only while its
 * layer is open: the notification centre, the investment section, the pickup composer, registration, the ads section)
 * joins the same stack as useWebBack. Called once, on the web only.
 */
export function installBackHandlerBridge(handler: BackHandlerLike) {
  const back = webBack();
  if (!back || (handler as { __naturecareWeb?: boolean }).__naturecareWeb) return;
  (handler as { __naturecareWeb?: boolean }).__naturecareWeb = true;
  handler.addEventListener = (event: string, listener: Listener) => {
    if (event !== "hardwareBackPress") return { remove() {} };
    const registration = back.register({ active: true, legacy: true, run: () => listener() === true });
    return { remove: () => registration.remove() };
  };
}
