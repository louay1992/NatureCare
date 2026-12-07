// Hold-to-scan (owner's decision, 7 December 2026): the camera reads a barcode only while the captain holds the scan
// button, at most one code per press, and the product is checked when the finger lifts. A pack that merely passes
// through the frame, or the one beside it, is never read by itself.

export interface TriggerState {
  /** The scan button is held down. */
  holding: boolean;
  /** The code caught during this press, waiting for the release. */
  code: string | null;
}

export const idleTrigger: TriggerState = { holding: false, code: null };

/** A new press starts clean: the last code is forgotten, so the same pack can be scanned twice on purpose. */
export function pressTrigger(_: TriggerState): TriggerState {
  return { holding: true, code: null };
}

/** The camera is reading only while the button is held and nothing has been caught in this press yet. */
export function triggerReading(state: TriggerState): boolean {
  return state.holding && state.code === null;
}

/** A code from the camera counts only while reading; whatever it sees afterwards in the same press is ignored. */
export function readTrigger(state: TriggerState, raw: string): TriggerState {
  const code = raw.trim();
  if (!code || !triggerReading(state)) return state;
  return { ...state, code };
}

/** Lifting the finger ends the press and hands over the code to check, if one was caught. */
export function releaseTrigger(state: TriggerState): { state: TriggerState; code: string | null } {
  return { state: idleTrigger, code: state.holding ? state.code : null };
}
