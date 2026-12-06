import { useCallback, useInsertionEffect, useRef } from "react";

/** A callback whose identity never changes but which always runs the latest render's function. Passed to memoized screens
 *  and cards, it keeps their props equal between renders so they skip re-rendering (performance review, 6 December 2026).
 *  Call it from events and effects, never during render. */
export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const latest = useRef(fn);
  useInsertionEffect(() => { latest.current = fn; });
  return useCallback((...args: A) => latest.current(...args), []);
}
