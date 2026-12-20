// The root live core (live-core.js, shared with the captain controller and the web apps) as the kit sees it. The script
// is a UMD that always sets the NatureCareLive global; the repository root is an ES module package for node, where it
// exports nothing, so the kit imports it for its side effect and reads the global (Metro and node alike).
import "../../../../live-core.js";
import type { LiveCore } from "../../../../live-core.js";

export type {
  LiveClock, LiveHandlers, LiveNetwork, LiveSignal, LiveState, LiveTransport, Peer, PresenceMeta, ReadContext, ReadReason,
  ReadResult, Room, RoomOptions, RoomStatus,
} from "../../../../live-core.js";

export const liveCore: LiveCore = globalThis.NatureCareLive;

/** The clock every app's rooms run on. */
export const systemClock = {
  now: () => Date.now(),
  setTimeout: (run: () => void, ms: number): unknown => setTimeout(run, ms),
  clearTimeout: (handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  random: () => Math.random(),
};

/** The `realtime` options of every app's createClient (spec 1.4, R6): the socket's own retry is min(30 s, 1 s · 2^n),
 *  spread ×0.5 to ×1.5, so a project-wide reconnect does not come back in step. The heartbeat stays at the default. */
export function liveRealtimeOptions(random: () => number = Math.random) {
  return { reconnectAfterMs: (tries: number) => liveCore.reconnectAfterMs(tries, random) };
}
