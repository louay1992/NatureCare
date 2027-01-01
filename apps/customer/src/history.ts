// The address bar as the app's router on the web: every screen is a real address, so a pasted link, a QR code, a reload
// of a deep page and the browser's back button all land where the customer expects. Off the web (the installed app
// later), the same routes are kept in memory.
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { depthOf, parseRoute, routePath, stepOf, type Route, type Step } from "./route";

// Sheets over a screen (the filters, an option, the area): the browser's Back closes the top one and leaves the screen as
// it is. Each holds one history entry with the screen's own address. A real move from an open sheet takes its entry.
type Layer = { close: () => void; leaving?: boolean };
const layers: Layer[] = [];
let closing = 0, shownRoute: Route | null = null;
const afterClosing: (() => void)[] = [];

const web = Platform.OS === "web" && typeof window !== "undefined";

function current(): Route {
  return web ? parseRoute(window.location.pathname, window.location.search) : { kind: "home" };
}

export type Navigate = (route: Route, how?: "push" | "replace") => void;

/** While `open`, Back runs `close` instead of leaving the screen. */
export function useLayer(open: boolean, close: () => void) {
  const latest = useRef(close);
  useEffect(() => { latest.current = close; });
  useEffect(() => {
    if (!web || !open) return;
    const layer: Layer = { close: () => latest.current() };
    writeLate();
    // An action sheet can open a comparison during the same React commit.
    // Reuse the slot: calling history.back() immediately would race the new push.
    const top = layers.length - 1;
    if (layers[top]?.leaving) layers[top] = layer;
    else {
      layers.push(layer);
      window.history.pushState({ depth: depthNow() + 1 }, "", window.location.href);
    }
    // A standalone preview mounts the layers without a route controller.
    const depth = depthNow();
    const previewBack = () => {
      if (shownRoute || layers[layers.length - 1] !== layer || depthNow() >= depth) return;
      layers.pop();
      layer.close();
    };
    if (!shownRoute) window.addEventListener("popstate", previewBack);
    return () => {
      window.removeEventListener("popstate", previewBack);
      if (!layers.includes(layer)) return; // Back closed it, or a move took its entry.
      layer.leaving = true;
      queueMicrotask(() => {
        const at = layers.indexOf(layer);
        if (at < 0) return; // Another layer took its place.
        layers.splice(at, 1);
        if (shownRoute) closing++;
        window.history.back();
      });
    };
  }, [open]);
}
const depthNow = () => (window.history.state?.depth as number | undefined) ?? 0;

/** Safari refuses more than a hundred address changes in half a minute, and a search changes it with every letter: the
 *  replacements that follow each other quickly are written once, and always before the next real move. */
const QUIET_MS = 400;
let written = 0, late: { path: string; state: unknown; timer: ReturnType<typeof setTimeout> } | null = null;
function writeLate() {
  if (!late) return;
  const { path, state, timer } = late;
  clearTimeout(timer);
  late = null;
  written = Date.now();
  window.history.replaceState(state, "", path);
}
function replaceAddress(state: unknown, path: string) {
  if (late) { clearTimeout(late.timer); late = null; }
  if (Date.now() - written >= QUIET_MS) { written = Date.now(); window.history.replaceState(state, "", path); return; }
  late = { path, state, timer: setTimeout(writeLate, QUIET_MS) };
}

/** The route, and which way the last move went: a push goes forward; the browser's Back and Forward go the way their
 *  history entry lies (its depth); a replace compares the two routes' depths (the cart's «متابعة الطلب» is a step in, a
 *  page opened from a link and closed to the store a step back). */
export function useRoute(): { route: Route; step: Step; from: Route | null; go: Navigate; back: (fallback: Route) => void } {
  const [state, setState] = useState<{ route: Route; step: Step; from: Route | null }>(() => ({ route: current(), step: "none", from: null }));
  // The depth of the history entry on screen, to tell the browser's Back from its Forward.
  const here = useRef(web ? depthNow() : 0);
  useEffect(() => {
    if (!web) return;
    const onPop = () => {
      if (late) { clearTimeout(late.timer); late = null; }
      const depth = depthNow();
      const sheet = closing > 0 ? null : depth < here.current + layers.length ? layers.pop() : null;
      if (closing > 0 || sheet) {
        // The screen under the sheet is still on screen; what the sheet changed (a filter) goes in its address.
        if (closing > 0) closing--;
        if (shownRoute) window.history.replaceState({ depth }, "", routePath(shownRoute));
        sheet?.close();
        if (!closing) afterClosing.splice(0).forEach((fn) => fn());
        return;
      }
      const step = stepOf(here.current, depth);
      here.current = depth;
      setState((s) => ({ route: current(), step, from: s.route }));
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("pagehide", writeLate);
    return () => { window.removeEventListener("popstate", onPop); window.removeEventListener("pagehide", writeLate); };
  }, []);
  useEffect(() => { shownRoute = state.route; }, [state.route]);
  const go = useCallback<Navigate>(function move(next, how = "push") {
    if (web && closing) { afterClosing.push(() => move(next, how)); return; }
    if (web) {
      if (how === "push") writeLate();
      const path = routePath(next);
      const at = late?.path ?? window.location.pathname + window.location.search;
      if (path !== at) {
        // The entry of an open sheet becomes the new screen's own.
        const over = how === "push" ? layers.splice(0) : [];
        const depth = depthNow() + (how === "push" && !over.length ? 1 : 0);
        if (over.length) window.history.replaceState({ depth }, "", path);
        else if (how === "push") window.history.pushState({ depth }, "", path);
        else replaceAddress({ depth }, path);
        here.current = depth - (how === "push" ? 0 : layers.length);
        over.forEach((l) => l.close());
      }
    }
    // `from`: the screen the last push or Back left; what is replaced on the same screen is not a move.
    setState((s) => ({ route: next, step: how === "push" ? "forward" : stepOf(depthOf(s.route), depthOf(next)), from: how === "push" ? s.route : s.from }));
  }, []);
  /** Back where the customer came from inside the store; a page opened straight from a link goes to `fallback`. */
  const back = useCallback(function leave(fallback: Route) {
    if (web && closing) { afterClosing.push(() => leave(fallback)); return; }
    if (web) writeLate();
    if (web && depthNow() > 0) window.history.back();
    else go(fallback, "replace");
  }, [go]);
  return { route: state.route, step: state.step, from: state.from, go, back };
}
