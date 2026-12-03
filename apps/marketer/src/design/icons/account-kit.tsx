// What every account and preference icon shares: its row props, the entrance from the row stage (once per visit, from
// its starting pose), the press (part-level, a timed 170 ms release), state motions that wait for the entrance and for
// the icon to be seen, reduced motion (still states) and the background (everything stops and rests).
import { useEffect, useLayoutEffect, useRef } from "react";
import { iconTiming } from "./tokens";
import { useIconMotion } from "./runtime";
import { useIconTimers, type IconTimers } from "./timers";
import type { RowEntrance, WhenSeen } from "./rows";

export type RowIconProps = {
  size?: number;
  color: string;
  /** The colour behind the icon (drawn under badges and marks). */
  halo: string;
  pressed?: boolean;
  /** From the row stage: the entrance of this visit (delay −1: skipped, rest at once). */
  entrance?: RowEntrance;
  /** From the row stage: still to enter in this visit (drawn in the starting pose until it does). */
  pre?: boolean;
  /** From the row stage: runs a state motion when the row is on screen (now, or when she scrolls to it). */
  seen?: WhenSeen;
  testID?: string;
};

export type IconMoves = {
  /** The starting pose of the entrance (lines undrawn, parts away). */
  pre: () => void;
  /** The entrance from the starting pose, after `delay`. */
  enter: (delay: number) => void;
  /** Rest: every part in its still pose for the current state (also reduced motion and the background). */
  rest: () => void;
  press?: () => void;
  release?: () => void;
};

/** Wires an icon's moves to its row: entrance, press, background, reduced motion. Returns `when` for state motions
 *  (run now if seen and not entering, else as soon as both hold) and the icon's timers. */
const immediately: WhenSeen = (run) => run();

export function useRowIcon({ entrance, pre = false, seen = immediately, pressed = false }: RowIconProps, moves: IconMoves, entranceMs: number) {
  const { reduced, active } = useIconMotion();
  const timers = useIconTimers();
  const latest = useRef(moves);
  useEffect(() => { latest.current = moves; });
  const enteringUntil = useRef(0);

  // Still to enter: the starting pose from the first frame (never a flash of the rest pose first).
  useLayoutEffect(() => {
    if (pre && !reduced) latest.current.pre();
  }, [pre, reduced]);
  useEffect(() => {
    if (!entrance) return;
    if (entrance.delay < 0 || reduced || !active) { latest.current.rest(); return; }
    enteringUntil.current = Date.now() + entrance.delay + entranceMs;
    latest.current.enter(entrance.delay);
    // entranceMs is a constant of the icon.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entrance?.seq]);

  const wasPressed = useRef(false);
  useEffect(() => {
    if (reduced) return;
    if (pressed) { wasPressed.current = true; latest.current.press?.(); return; }
    if (wasPressed.current) { wasPressed.current = false; latest.current.release?.(); }
  }, [pressed, reduced]);

  useEffect(() => {
    if (active) return;
    timers.clear();
    latest.current.rest();
  }, [active, timers]);

  // A state motion waits for the row to be seen, then for its entrance to finish (an entrance starting in the same
  // moment registers first: the check runs a frame later).
  const when = (run: () => void) => seen(() => timers.after(34, () => {
    const wait = enteringUntil.current - Date.now();
    if (wait > 0) timers.after(wait, run);
    else run();
  }));
  return { reduced, active, timers, when };
}

/** The latest value for moves that run later (effects, timers), kept current before any effect of the icon runs. */
export function useLatest<T>(value: T) {
  const ref = useRef(value);
  useLayoutEffect(() => { ref.current = value; });
  return ref;
}

/** A still state under reduced motion: shown for `ms`, then the icon rests. */
export function holdStill(timers: IconTimers, ms: number, show: () => void, back: () => void) {
  timers.clear();
  show();
  timers.after(ms, back);
}

export const release = iconTiming.release;
export const press = iconTiming.press;
