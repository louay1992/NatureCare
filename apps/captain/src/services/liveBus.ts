// The captain live channel's local fan-out (docs/captain-realtime-performance.ar.md). useCaptain owns the controller;
// screens with their own small reads (the Express panel, the customer replies) listen here instead of polling while
// the channel or its digest fallback covers them.
import { useEffect, useState } from "react";
import { createLiveBus } from "../../../../packages/naturecare-ui/src/live/liveBus.ts";
import type { LiveState } from "../../../../captain-live.js";

// While the controller watches the lanes (live, its 20 s digest fallback, joining or paused), a screen keeps only a slow
// safety read; with no controller (signed out) or on an older server (legacy) it polls as before. The bus itself is the
// kit's (packages/naturecare-ui/src/live/liveBus.ts), shared with the marketer app's rooms.
const covered = (s: LiveState) => s === "live" || s === "fallback" || s === "joining" || s === "paused";

export const liveBus = createLiveBus<LiveState>({ initial: "off", covered });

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

// Fan out invalidations, never payloads. Group bursts and leave the last edit, scanner
// and receipt alone. Only mounted readers subscribe, using the existing private transport.
export type Reading = "money" | "stock" | "invoices" | "transfers" | "payments" | "sales" | "deliveries";
export function watchReading(kind:Reading, read:()=>void, delay=450) {
  let timer:ReturnType<typeof setTimeout>|undefined;
  const off=liveBus.on(signal=>{
    if(signal!==kind || timer!==undefined)return;
    timer=setTimeout(()=>{
      timer=undefined;
      if(liveBus.state()!=="paused" && liveBus.state()!=="off")read();
    },delay);
  });
  return ()=>{off();clearTimeout(timer)};
}
export function useLiveRevision(kind:Reading, enabled=true){
  const [stamp,update]=useState(0);
  useEffect(()=>{
    if(enabled)return watchReading(kind,()=>update(s=>s+1));
  },[kind,enabled]);
  return stamp;
}
