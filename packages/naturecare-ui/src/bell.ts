// «جرس يعرف ما يحدث»: what the bell shows, from the notices the app already loads and the phone's notification state.
// Pure, so arrivals, batches and reads are tested with node. The notification centre still opens as the app decides.
//
// Event → state → motion → settle (the marketer's BellIcon and the kit's NoticeBellMark play it):
//   enter, nothing unread → greet: a small bow, then still.
//   enter, unread         → ring: a short ring, the clapper lags, the badge appears. Never repeats while unread stays.
//                           With app alerts muted it bows instead (a muted bell never rings).
//   one new notice        → arrive: a clearer ring and one pulse of the badge.
//   new notice, muted     → quiet: app alerts are off, so nothing rings; the badge pulses once (owner's lead decision).
//   several in a burst    → batch: within 5 s of the last ring, nothing rings again; the badge shows the count of all
//                           of them. The arrival's pulse is the burst's only pulse (at most one ring and one pulse per
//                           5 s); muted arrivals pulse at most once per 5 s too. See bellBeat.
//   press                 → press: a tangible tip of the dome; the centre opens at once.
//   one read              → readOne: a light tick of the badge.
//   all read              → readAll: the badge shrinks away and the bell settles.
//   app alerts off        → mode muted: a slash is drawn across the bell.
//   phone permission off  → mode denied: a warning mark, different from her own choice to mute.
// No ringing while something stays unread, and never a sound.

// Shared by the marketer's, the supervisor's and the customer's bells (moved here from the marketer app, 25 December 2026).

export type BellMode = "on" | "muted" | "denied";
export type BellMotion = "none" | "greet" | "ring" | "arrive" | "batch" | "quiet" | "press" | "readOne" | "readAll" | "mode";
export type NoticeIdentity = { id: string; read_at: string | null };
// Hydration, a reread and a read-state change are not a new notification.
export function noticeArrival(previous: ReadonlySet<string> | undefined, notices: NoticeIdentity[]) {
  const fresh = previous !== undefined && notices.some((notice) => !notice.read_at && !previous.has(notice.id));
  const seen = new Set(previous);
  notices.forEach((notice) => seen.add(notice.id));
  return { fresh, seen };
}

export type BellState = {
  unread: number;
  /** Notice ids already known (undefined until the first list arrives: hydration is not an arrival). */
  seen?: ReadonlySet<string>;
  motion: BellMotion;
  seq: number;
  /** When the ring of the current burst started (0: none). */
  burstAt: number;
  /** Notices that arrived in the current burst. */
  burst: number;
  mode: BellMode;
};
export type BellEvent =
  | { type: "notices"; notices: NoticeIdentity[]; unread: number; at: number }
  | { type: "enter"; at: number }
  | { type: "press"; at: number }
  | { type: "mode"; mode: BellMode; at: number };

/** Arrivals within this time of the last ring share it: the badge updates, the bell does not ring again. */
export const BELL_BATCH_MS = 5000;

export function initialBell(unread: number, mode: BellMode = "on"): BellState {
  return { unread: Math.max(0, unread), motion: "none", seq: 0, burstAt: 0, burst: 0, mode };
}

function play(state: BellState, motion: BellMotion, patch: Partial<BellState> = {}): BellState {
  return { ...state, ...patch, motion, seq: state.seq + 1 };
}

export function bellReducer(state: BellState, event: BellEvent): BellState {
  switch (event.type) {
    case "enter":
      return play(state, state.unread > 0 && state.mode !== "muted" ? "ring" : "greet");
    case "press":
      return play(state, "press");
    case "mode":
      return event.mode === state.mode ? state : play(state, "mode", { mode: event.mode });
    case "notices": {
      const unread = Math.max(0, Math.floor(event.unread));
      const hydrating = state.seen === undefined;
      const { fresh, seen } = noticeArrival(state.seen, event.notices);
      const arrived = hydrating ? 0 : event.notices.filter((notice) => !notice.read_at && !state.seen?.has(notice.id)).length;
      if (hydrating) return { ...state, seen, unread };
      if (fresh) {
        // App alerts muted: no ring at all, the badge alone tells.
        if (state.mode === "muted") return play(state, "quiet", { seen, unread });
        // Within the window of the last ring: one answer for the whole burst.
        if (state.burstAt > 0 && event.at - state.burstAt < BELL_BATCH_MS)
          return play(state, "batch", { seen, unread, burst: state.burst + arrived });
        return play(state, "arrive", { seen, unread, burstAt: event.at, burst: arrived });
      }
      if (unread === 0 && state.unread > 0) return play(state, "readAll", { seen, unread, burstAt: 0, burst: 0 });
      if (unread < state.unread) return play(state, "readOne", { seen, unread });
      // The same list read again, or a count that changed without a new notice: the badge shows it, nothing rings.
      return { ...state, seen, unread };
    }
  }
}

/** What the badge last answered: the burst it pulsed for and when. */
export type BellBeatMemory = { burst: number; at: number };
export const initialBellBeat: BellBeatMemory = { burst: 0, at: Number.NEGATIVE_INFINITY };

/** The badge's beat for a bell motion: one pulse per burst (the arrival's), none for the rest of that burst; a muted
 *  arrival pulses at most once per window; a read ticks. A burst whose arrival this badge never saw (it mounted
 *  mid-burst) still gets its one pulse. Pure, so the "one pulse" rule is tested with node. */
export function bellBeat(memory: BellBeatMemory, state: Pick<BellState, "motion" | "burstAt">, now: number): { beat?: "pulse" | "tick"; memory: BellBeatMemory } {
  switch (state.motion) {
    case "arrive":
      return { beat: "pulse", memory: { burst: state.burstAt, at: now } };
    case "batch":
      return state.burstAt > 0 && memory.burst === state.burstAt ? { memory } : { beat: "pulse", memory: { burst: state.burstAt, at: now } };
    case "quiet":
      return now - memory.at < BELL_BATCH_MS ? { memory } : { beat: "pulse", memory: { burst: memory.burst, at: now } };
    case "readOne":
      return { beat: "tick", memory };
    default:
      return { memory };
  }
}

type PushStatus = { configured: boolean; bound: boolean; permission: string; web?: string };
/** The phone's notification state as the bell shows it. Without push on this build (a build without Firebase) there is
 *  no choice to show, so the bell is plain. On the web app a browser that cannot receive them yet (an iPhone tab before
 *  the app is on the home screen, an in-app browser) is muted: she gets no alerts there, and the centre says why. A
 *  refusal in the phone's or the browser's settings wins over her own switch. */
export function bellMode(status: PushStatus | null | undefined): BellMode {
  if (!status?.configured) return status?.web && status.web !== "ready" ? "muted" : "on";
  if (status.permission === "denied") return "denied";
  return status.bound ? "on" : "muted";
}
