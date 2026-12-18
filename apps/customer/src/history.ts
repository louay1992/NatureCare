// The address bar as the app's router on the web: every screen is a real address, so a pasted link, a QR code, a reload
// of a deep page and the browser's back button all land where the customer expects. Off the web (the installed app
// later), the same routes are kept in memory.
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { depthOf, parseRoute, routePath, stepOf, type Route, type Step } from "./route";

const web = Platform.OS === "web" && typeof window !== "undefined";

function current(): Route {
  return web ? parseRoute(window.location.pathname, window.location.search) : { kind: "home" };
}

export type Navigate = (route: Route, how?: "push" | "replace") => void;

/** The route, and which way the last move went: a push goes forward; the browser's Back and Forward go the way their
 *  history entry lies (its depth); a replace compares the two routes' depths (the cart's «متابعة الطلب» is a step in, a
 *  page opened from a link and closed to the store a step back). */
export function useRoute(): { route: Route; step: Step; go: Navigate; back: (fallback: Route) => void } {
  const [state, setState] = useState<{ route: Route; step: Step }>(() => ({ route: current(), step: "none" }));
  // The depth of the history entry on screen, to tell the browser's Back from its Forward.
  const here = useRef(web ? (window.history.state?.depth ?? 0) : 0);
  useEffect(() => {
    if (!web) return;
    const onPop = () => {
      const depth = window.history.state?.depth ?? 0;
      const step = stepOf(here.current, depth);
      here.current = depth;
      setState({ route: current(), step });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const go = useCallback<Navigate>((next, how = "push") => {
    if (web) {
      const path = routePath(next);
      const at = window.location.pathname + window.location.search;
      if (path !== at) {
        const depth = (window.history.state?.depth ?? 0) + (how === "push" ? 1 : 0);
        window.history[how === "push" ? "pushState" : "replaceState"]({ depth }, "", path);
        here.current = depth;
      }
    }
    setState((s) => ({ route: next, step: how === "push" ? "forward" : stepOf(depthOf(s.route), depthOf(next)) }));
  }, []);
  /** Back where the customer came from inside the store; a page opened straight from a link goes to `fallback`. */
  const back = useCallback((fallback: Route) => {
    if (web && (window.history.state?.depth ?? 0) > 0) window.history.back();
    else go(fallback, "replace");
  }, [go]);
  return { route: state.route, step: state.step, go, back };
}
