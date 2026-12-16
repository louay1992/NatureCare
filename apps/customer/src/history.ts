// The address bar as the app's router on the web: every screen is a real address, so a pasted link, a QR code, a reload
// of a deep page and the browser's back button all land where the customer expects. Off the web (the installed app
// later), the same routes are kept in memory.
import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";
import { parseRoute, routePath, type Route } from "./route";

const web = Platform.OS === "web" && typeof window !== "undefined";

function current(): Route {
  return web ? parseRoute(window.location.pathname, window.location.search) : { kind: "home" };
}

export type Navigate = (route: Route, how?: "push" | "replace") => void;

export function useRoute(): { route: Route; go: Navigate; back: (fallback: Route) => void } {
  const [route, setRoute] = useState<Route>(current);
  useEffect(() => {
    if (!web) return;
    const onPop = () => setRoute(current());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const go = useCallback<Navigate>((next, how = "push") => {
    if (web) {
      const path = routePath(next);
      const here = window.location.pathname + window.location.search;
      if (path !== here) {
        const depth = (window.history.state?.depth ?? 0) + (how === "push" ? 1 : 0);
        window.history[how === "push" ? "pushState" : "replaceState"]({ depth }, "", path);
      }
    }
    setRoute(next);
  }, []);
  /** Back where the customer came from inside the store; a page opened straight from a link goes to `fallback`. */
  const back = useCallback((fallback: Route) => {
    if (web && (window.history.state?.depth ?? 0) > 0) window.history.back();
    else go(fallback, "replace");
  }, [go]);
  return { route, go, back };
}
