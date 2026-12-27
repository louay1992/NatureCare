// The captain live channel's local fan-out (docs/captain-realtime-performance.ar.md). useCaptain owns the controller;
// screens with their own small reads (the Express panel, the customer replies) listen here instead of polling while
// the channel or its digest fallback covers them.
import { useEffect, useState } from "react";
import { createLiveBus } from "../../../../packages/naturecare-ui/src/live/liveBus.ts";
import type { LiveState, Transport } from "../../../../captain-live.js";

// While the controller watches the lanes (live, its 20 s digest fallback, joining or paused), a screen keeps only a slow
// safety read; with no controller (signed out) or on an older server (legacy) it polls as before. The bus itself is the
// kit's (packages/naturecare-ui/src/live/liveBus.ts), shared with the marketer app's rooms.
const covered = (s: LiveState) => s === "live" || s === "fallback" || s === "joining" || s === "paused";

const bus = createLiveBus<LiveState>({ initial: "off", covered });
// Paused and live have the same coverage. Wake dirty readers separately so a
// resume does not re-arm every screen's safety poll.
const activity = new Set<(next: LiveState) => void>();
export function onLiveActivity(listener: (state: LiveState) => void) {
  activity.add(listener);
  return () => { activity.delete(listener); };
}
export const liveBus = {
  ...bus,
  setState(next: LiveState) {
    if (next === bus.state()) return;
    bus.setState(next);
    for (const change of [...activity]) change(next);
  },
};

/** For a screen's own small read: a counter that moves on each Express signal (use it in the read's dependencies) and
 *  the poll period that applies now. */
export function useLiveExpress(base = 15000) {
  const [tick, setTick] = useState(0);
  const [isCovered, setCovered] = useState(liveBus.covered());
  useEffect(() => {
    const stop = watchReading("express", () => setTick((t) => t + 1), 80);
    const off = liveBus.on((kind) => {
      if (kind === "state") setCovered(liveBus.covered());
    });
    return () => { stop(); off(); };
  }, []);
  return { tick, period: isCovered ? 15 * 60_000 : base };
}

// Fan out invalidations, never payloads. Group bursts and leave the last edit, scanner
// and receipt alone. Only mounted readers subscribe, using the existing private transport.
export type Reading = "money" | "stock" | "invoices" | "transfers" | "payments" | "sales" | "deliveries" | "express";
export function watchReading(kind: Reading, read: () => void, delay = 450) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dirty = false;
  const arm = (state: LiveState) => {
    if (state === "off" || state === "paused") {
      clearTimeout(timer);
      timer = undefined;
      // Preserve one pending invalidation while asleep, never across sessions.
      if (state === "off") dirty = false;
    } else if (dirty && timer === undefined) {
      timer = setTimeout(() => {
        timer = undefined;
        dirty = false;
        read();
      }, delay);
    }
  };
  const off = liveBus.on(signal => {
    if (signal !== kind || liveBus.state() === "off") return;
    dirty = true;
    arm(liveBus.state());
  });
  activity.add(arm);
  return () => {
    off();
    activity.delete(arm);
    clearTimeout(timer);
  };
}
export function useLiveRevision(kind:Reading, enabled=true){
  const [stamp,update]=useState(0);
  useEffect(()=>{
    if(enabled)return watchReading(kind,()=>update(s=>s+1));
  },[kind,enabled]);
  return stamp;
}

// Reuse the controller's single private connection. Never interpret a signal
// as money or as an instruction to select a payment.
export function withPaymentSignals<H>(base: Transport<H>): Transport<H> {
  return {
    join(topic, handlers) {
      return base.join(topic, {
        ...handlers,
        signal(payload) {
          const kind: unknown = payload?.kind;
          if (kind === "tsa") liveBus.emit("tsa", null);
          else if (kind === "quick_count") liveBus.emit("quick_count", null);
          else handlers.signal(payload);
        },
      });
    },
    leave(handle) { base.leave(handle); },
  };
}

export const watchPayment = (read: () => void) => liveBus.on(kind => {
  if (kind === "tsa") read();
});
