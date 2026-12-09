import { useEffect, useReducer } from "react";
import { AppState } from "react-native";
import type { Catalog } from "../model";
import { nextOfferEnd } from "./offers";
import { homeRails } from "./productsHome";

/** Both entry points read the same catalogue. A visible rail refreshes locally at the next offer's end and when the
 * app resumes; hidden tabs keep no expiry timer. This does not fetch or invent an offer price. */
export function useHomeRails(catalog: Catalog, here: boolean) {
  const [offerRevision, tick] = useReducer((revision: number) => revision + 1, 0);
  useEffect(() => {
    if (!here) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const plan = () => {
      if (timer !== undefined) clearTimeout(timer);
      const now = Date.now(), next = nextOfferEnd(catalog, now);
      if (next === undefined) return;
      // JavaScript timers wrap above 2^31−1; a distant offer is checked again after the capped wait.
      timer = setTimeout(() => { tick(); plan(); }, Math.min(2_147_483_647, Math.max(0, next - now) + 20));
    };
    plan();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") { tick(); plan(); }
    });
    return () => { if (timer !== undefined) clearTimeout(timer); subscription.remove(); };
  }, [catalog, here]);
  // Re-evaluate on every visit too: the tab can have stayed mounted and hidden while an offer ended.
  return { rails: homeRails(catalog), offerRevision };
}
