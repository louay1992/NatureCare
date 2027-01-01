// How high the foot of the page stands, for the passing word that is said over it. It is kept beside the pages, not in them: a foot that is laid
// out draws the word again, never the app.
import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore } from "react";
import type { LayoutChangeEvent } from "react-native";
import { footOf, keepFoot, type Foot } from "../toast";

export type Feet = { report: (id: number, height: number | null) => void; read: () => number; listen: (told: () => void) => () => void };
export function makeFeet(): Feet {
  let feet: Foot[] = [];
  const ears = new Set<() => void>();
  return {
    report: (id, height) => { const next = keepFoot(feet, id, height); if (next === feet) return; feet = next; for (const told of [...ears]) told(); },
    read: () => footOf(feet),
    listen: (told) => { ears.add(told); return () => { ears.delete(told); }; },
  };
}
const FeetContext = createContext<Feet | null>(null);
/** Around what a window, or the app itself, draws. */
export const FeetProvider = FeetContext.Provider;

const none = makeFeet();
/** For the word: how high the foot of what he reads now stands. */
export function useFootHeight(feet: Feet = none) { return useSyncExternalStore(feet.listen, feet.read, feet.read); }

let next = 1;
/** For the foot itself: it says its height as it is laid out (and how far it hangs over the edge of a floating window), and that it is gone. */
export function useFoot(under = 0) {
  const feet = useContext(FeetContext), [id] = useState(() => next++);
  useEffect(() => () => feet?.report(id, null), [feet, id]);
  return useCallback((event: LayoutChangeEvent) => feet?.report(id, Math.round(event.nativeEvent.layout.height) + under), [feet, id, under]);
}
