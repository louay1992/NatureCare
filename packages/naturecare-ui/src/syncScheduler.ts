// A background sync cycle for the apps (performance plan, PR 2; it replaced the 30 s staggeredPoll of the marketer
// workspace). One cycle is `base` with ±`jitter` drawn again before every cycle, so phones that opened together drift
// apart instead of reaching the server in step. A failed cycle doubles the wait up to `max` (60, 120, 240, 480, 600 s for
// the workspace) and a successful one returns to `base`. Nothing runs while the app is hidden, only one cycle is in
// flight at a time, and the connection coming back (`online`) syncs after a random 0–`onlineDelay` ms. An `online` that
// arrives during a flight is kept and syncs 0–`onlineDelay` ms after that flight lands (the flight may have been trying
// the lost network), and a sync woken by `online` that fails is tried once more after about `onlineRetry` ms before the
// cycle backs off (review of 19 December 2026: it waited up to 30 minutes ±20% with the connection back). One retry only:
// nothing here retries on a timer of its own.
//
// The step function is pure (state + event → state + action) and is what the tests pin; createSyncScheduler only carries
// out its actions with real (or injected) timers. No React Native import: the apps wire AppState and `online` to it.

export type ScheduleOptions = {
  /** The wait between successful cycles, in ms. */
  base: number;
  /** The longest wait after repeated failures, in ms (before jitter). */
  max: number;
  /** The share of the wait drawn at random each cycle, both ways: 0.2 is ±20%. */
  jitter?: number;
  /** The `online` event syncs after a random 0–onlineDelay ms. */
  onlineDelay?: number;
  /** A sync woken by `online` that fails is tried once more after this many ms (±jitter); 15 s by default. */
  onlineRetry?: number;
};

export type SchedulePhase = "idle" | "armed" | "running" | "stopped";
export type ScheduleState = {
  phase: SchedulePhase;
  hidden: boolean;
  /** Consecutive failed cycles; 0 after a success. */
  failures: number;
  /** The armed timer was set by the `online` event (a second event in a row does not move it). */
  soon: boolean;
  /** An `online` event arrived during the flight: sync soon once it lands. */
  pending: boolean;
  /** What the armed or running sync is: a cycle (or a manual one), woken by `online`, or the one retry after that failed. */
  burst: "none" | "online" | "retry";
};
export type ScheduleEvent =
  | { type: "start" }
  | { type: "timer" }
  | { type: "done"; ok: boolean }
  | { type: "hide" }
  | { type: "show" }
  | { type: "online" }
  | { type: "now" }
  | { type: "stop" };
/** What the runtime does next: clear the timer, set it to `arm` ms, and/or run the task now. */
export type ScheduleAction = { arm?: number; run?: true; disarm?: true };

const FAILURE_CAP = 30;

export const initialSchedule = (hidden = false): ScheduleState => ({ phase: "idle", hidden, failures: 0, soon: false, pending: false, burst: "none" });

/** The wait before the next cycle after `failures` failed ones: base·2^failures capped at max, then ±jitter. */
export function syncDelay(failures: number, options: ScheduleOptions, random: () => number = Math.random) {
  const jitter = options.jitter ?? 0.2;
  const wait = Math.min(options.max, options.base * 2 ** Math.max(0, failures));
  const draw = Math.min(1, Math.max(0, random()));
  return Math.round(wait * (1 - jitter + 2 * jitter * draw));
}

export function scheduleStep(state: ScheduleState, event: ScheduleEvent, options: ScheduleOptions,
  random: () => number = Math.random): { state: ScheduleState; action: ScheduleAction } {
  if (state.phase === "stopped") return { state, action: {} };
  const arm = (next: ScheduleState) => ({ state: { ...next, phase: "armed" as const, soon: false, pending: false, burst: "none" as const }, action: { arm: syncDelay(next.failures, options, random) } });
  const soon = (next: ScheduleState) => {
    const delay = Math.floor(Math.min(0.999999, Math.max(0, random())) * (options.onlineDelay ?? 5_000));
    return { state: { ...next, phase: "armed" as const, soon: true, pending: false, burst: "online" as const }, action: { arm: delay } };
  };
  switch (event.type) {
    case "start":
      if (state.phase !== "idle") return { state, action: {} };
      return state.hidden ? { state, action: {} } : arm(state);
    case "timer":
      if (state.phase !== "armed" || state.hidden) return { state, action: {} };
      return { state: { ...state, phase: "running", soon: false }, action: { run: true } };
    case "now":
      if (state.phase === "running" || state.hidden) return { state, action: {} };
      return { state: { ...state, phase: "running", soon: false, burst: "none" }, action: { run: true } };
    case "done": {
      if (state.phase !== "running") return { state, action: {} };
      const failures = event.ok ? 0 : Math.min(FAILURE_CAP, state.failures + 1);
      const next = { ...state, failures };
      if (next.hidden) return { state: { ...next, phase: "idle", soon: false, pending: false, burst: "none" }, action: {} };
      if (next.pending) return soon(next);
      if (!event.ok && next.burst === "online") {
        const retry = syncDelay(0, { ...options, base: options.onlineRetry ?? 15_000, max: options.onlineRetry ?? 15_000 }, random);
        return { state: { ...next, phase: "armed", soon: true, burst: "retry" }, action: { arm: retry } };
      }
      return arm(next);
    }
    case "hide":
      // A flight already in the air lands; nothing new is armed until the app is shown again (an `online` kept during the
      // flight is dropped: the return to the app syncs on its own).
      return { state: { ...state, hidden: true, phase: state.phase === "running" ? "running" : "idle", soon: false, pending: false,
        burst: state.phase === "running" ? state.burst : "none" }, action: { disarm: true } };
    case "show":
      if (!state.hidden) return { state, action: {} };
      return state.phase === "idle" ? arm({ ...state, hidden: false }) : { state: { ...state, hidden: false }, action: {} };
    case "online":
      if (state.hidden || state.soon) return { state, action: {} };
      if (state.phase === "running") return { state: { ...state, pending: true }, action: {} };
      return soon(state);
    case "stop":
      return { state: { ...state, phase: "stopped", soon: false, pending: false }, action: { disarm: true } };
  }
}

type Timers = { setTimeout: (run: () => void, ms: number) => unknown; clearTimeout: (handle: unknown) => void };

export type SyncScheduler = {
  start(): void;
  stop(): void;
  hide(): void;
  show(): void;
  /** The connection came back: one sync after a random 0–onlineDelay ms (after the flight in the air, if any). */
  online(): void;
  /** Run a cycle now unless one is in flight (or the app is hidden). */
  now(): void;
  state(): ScheduleState;
};

/** The task's promise resolving counts as a success, unless it resolves to `false`; a rejection is a failure. */
export function createSyncScheduler(options: ScheduleOptions & {
  run: () => unknown;
  hidden?: boolean;
  timers?: Timers;
  random?: () => number;
}): SyncScheduler {
  const timers: Timers = options.timers ?? { setTimeout: (run, ms) => setTimeout(run, ms), clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) };
  const random = options.random ?? Math.random;
  let state = initialSchedule(!!options.hidden);
  let handle: unknown;
  const dispatch = (event: ScheduleEvent) => {
    const step = scheduleStep(state, event, options, random);
    state = step.state;
    const { action } = step;
    if (action.disarm || action.arm !== undefined || action.run) {
      if (handle !== undefined) timers.clearTimeout(handle);
      handle = undefined;
    }
    if (action.arm !== undefined) handle = timers.setTimeout(() => { handle = undefined; dispatch({ type: "timer" }); }, action.arm);
    if (action.run) execute();
  };
  const execute = () => {
    let outcome: Promise<unknown>;
    try { outcome = Promise.resolve(options.run()); } catch (problem) { outcome = Promise.reject(problem); }
    outcome.then((value) => dispatch({ type: "done", ok: value !== false }), () => dispatch({ type: "done", ok: false }));
  };
  return {
    start: () => dispatch({ type: "start" }),
    stop: () => dispatch({ type: "stop" }),
    hide: () => dispatch({ type: "hide" }),
    show: () => dispatch({ type: "show" }),
    online: () => dispatch({ type: "online" }),
    now: () => dispatch({ type: "now" }),
    state: () => state,
  };
}
