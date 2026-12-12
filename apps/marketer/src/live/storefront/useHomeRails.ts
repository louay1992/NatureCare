import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import type { Catalog } from "../model";
import { expiredPriceKeys, nextOfferEnd } from "./offers";
import { homeRails } from "./productsHome";

export const OfferTime = createContext<number | undefined>(undefined);
export const useOfferTime = () => useContext(OfferTime);

/** A single expiry clock for the rails, catalogue and any open product. */
export function useOfferClock(catalog: Catalog, refresh: () => Promise<void>, refreshAllowed: boolean) {
  const [now, setNow] = useState(Date.now);
  const attempted = useRef(new Set<string>());
  useEffect(() => {
    const wake = () => setNow(Date.now());
    const active = AppState.currentState !== "background" && AppState.currentState !== "inactive";
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (active) {
      const expired = expiredPriceKeys(catalog, now);
      for (const key of attempted.current) if (!expired.has(key)) attempted.current.delete(key);
      if (refreshAllowed && [...expired].some((key) => !attempted.current.has(key))) {
        attempted.current = expired;
        void refresh().catch(() => {});
      }
      const next = nextOfferEnd(catalog, now);
      // A late catalogue can already contain an elapsed deadline. Recheck it without waiting for a future offer.
      if (next !== undefined) timer = setTimeout(wake, Math.min(2_147_483_647, Math.max(0, next - Date.now())));
    }
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") wake();
      else clearTimeout(timer);
    });
    return () => { clearTimeout(timer); subscription.remove(); };
  }, [catalog, now, refresh, refreshAllowed]);
  return now;
}

export function useHomeRails(catalog: Catalog) {
  const now = useOfferTime();
  return useMemo(() => homeRails(catalog, undefined, now), [catalog, now]);
}
