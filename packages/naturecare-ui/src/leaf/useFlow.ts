// The page's own word for flow.ts: hand the ref to what holds the parts (a View, or a ScrollView for what it scrolls).
import type React from "react";
import { useCallback, useRef } from "react";
import { useReduceMotion } from "../theme";
import { flow } from "./flow";

export function useFlow(sheet = false, also?: React.Ref<never>) {
  const still = useReduceMotion(), stop = useRef<(() => void) | undefined>(undefined);
  // Nothing is drawn again for it: it begins with the part and ends with it.
  return useCallback((next: object | null) => {
    stop.current?.();
    const scroller = next as { getInnerViewNode?: () => object | null } | null;
    stop.current = still || !next ? undefined : flow((scroller?.getInnerViewNode?.() ?? next) as never, sheet);
    if (typeof also === "function") also(next as never); else if (also) also.current = next as never;
  }, [still, sheet, also]);
}
