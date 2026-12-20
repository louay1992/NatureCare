// The captain live channel's local fan-out (docs/captain-realtime-performance.ar.md). useCaptain owns the controller;
// screens with their own small reads (the Express panel, the customer replies) listen here instead of polling while
// the channel or its digest fallback covers them.
import { useEffect, useState } from "react";
import type { LiveState } from "../../../../captain-live.js";

type Listener = (kind: string, id: string | null) => void;
const listeners = new Set<Listener>();
let current: LiveState = "off";
// While the controller watches the lanes (live, its 20 s digest fallback, joining or paused), a screen keeps only a slow
// safety read; with no controller (signed out) or on an older server (legacy) it polls as before.
const covered = (s: LiveState) => s === "live" || s === "fallback" || s === "joining" || s === "paused";

export const liveBus = {
  state: () => current,
  covered: () => covered(current),
  /** The poll period a screen should use now: its own period unless the controller covers its data. */
  period: (base: number) => (covered(current) ? 15 * 60_000 : base),
  setState(next: LiveState) {
    if (next === current) return;
    const changed = covered(next) !== covered(current);
    current = next;
    if (changed) for (const fn of [...listeners]) fn("state", null);
  },
  emit(kind: string, id: string | null) {
    for (const fn of [...listeners]) fn(kind, id);
  },
  on(fn: Listener) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};

/** For a screen's own small read: a counter that moves on each Express signal (use it in the read's dependencies) and
 *  the poll period that applies now. */
export function useLiveExpress(base = 15000) {
  const [tick, setTick] = useState(0);
  const [isCovered, setCovered] = useState(liveBus.covered());
  useEffect(
    () =>
      liveBus.on((kind) => {
        if (kind === "express") setTick((t) => t + 1);
        else if (kind === "state") setCovered(liveBus.covered());
      }),
    [],
  );
  return { tick, period: isCovered ? 15 * 60_000 : base };
}
