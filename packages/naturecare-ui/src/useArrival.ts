// The kit's one "arrives once" entrance for a card or a section: it rises a few points and fades in over duration.enter
// (280ms, ease.out) after `delay`, on the native driver, transform and opacity only. The showcase (cover, tiles, routines
// and their steps) and the deals (DailyDealCard, ComboCard) share it; until 18 December 2026 each kept its own copy.
//   - Plays once per mount: `delay` is read on the first render, so a re-render with a new index (a filter, a sort)
//     never replays or cuts it.
//   - Interrupted (unmounted, or reduced motion turned on mid-way): it stops and lands at rest (opacity 1, no offset)
//     instead of freezing half way; an animation that never reports lands too (landRun).
//   - `arrives` false (a showcase already seen this session: ./Showcase `arrivalKey`) or reduced motion: in place at once.
import { useEffect, useRef } from "react";
import { Animated } from "react-native";
import { landRun } from "./readableFade";
import { duration, ease, native } from "./motion";
import { useReduceMotion } from "./theme";

export function useArrival(delay: number, rise: number, arrives = true) {
  const reduced = useReduceMotion();
  const still = reduced || !arrives;
  const fade = useRef(new Animated.Value(still ? 1 : 0)).current;
  const wait = useRef(delay).current;
  useEffect(() => {
    if (still) { fade.setValue(1); return; }
    const run = Animated.timing(fade, { toValue: 1, duration: duration.enter, delay: wait, easing: ease.out, useNativeDriver: native });
    landRun(run, () => fade.setValue(1), wait + duration.enter);
    return () => { run.stop(); fade.setValue(1); };
  }, [fade, wait, still]);
  return { opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [still ? 0 : rise, 0] }) }] };
}
