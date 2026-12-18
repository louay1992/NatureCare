import { useLayoutEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { EASE_OUT, useReducedMotionSetting } from "../../design/motion";
import { secondTap } from "./teamAccess";
import { EASE_OUT as KIT_EASE_OUT } from "@naturecare/ui/src/curves";
import { duration } from "@naturecare/ui/src/motion";
import { teamReturns } from "../layerMotion";

// Only a direct tap on the home tab participates. Swipes and links remain ordinary navigation.
export function useTeamTap(enabled: boolean, context: string, single: () => void, double: () => void) {
  const last = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const live = useRef({ single, double });
  useLayoutEffect(() => { live.current = { single, double }; });
  useLayoutEffect(() => {
    const reset = () => { last.current = null; clearTimeout(timer.current); };
    if (!enabled) return;
    const subscription = AppState.addEventListener("change", reset);
    return () => { reset(); subscription.remove(); };
  }, [enabled, context]);
  return () => {
    if (!enabled) return single();
    const now = Date.now();
    clearTimeout(timer.current);
    if (secondTap(last.current, now)) {
      last.current = null;
      live.current.double();
    } else {
      last.current = now;
      timer.current = setTimeout(() => { last.current = null; live.current.single(); }, 350);
    }
  };
}

// Only the incoming face is visible. The shop remains mounted behind it, preserving lists and cart.
export function useTeamFlip(active: boolean, team: boolean) {
  const reduced = useReducedMotionSetting();
  const angle = useSharedValue(0);
  const previous = useRef(team);
  useLayoutEffect(() => {
    const changed = previous.current !== team;
    previous.current = team;
    if (!active || reduced) { angle.set(0); return; }
    if (changed) {
      angle.set(team ? -74 : 74);
      angle.set(withTiming(0, { easing: EASE_OUT, duration: 320 }));
    }
  }, [active, team, angle, reduced]);
  return useAnimatedStyle(() => {
    const turn = angle.get();
    return { opacity: 1 - Math.abs(turn) / 150, transform: [{ perspective: 950 }, { rotateY: `${turn}deg` }, { scale: 1 - Math.abs(turn) / 1400 }] };
  });
}

// Leaving the team space as a Back without the flip: the shop comes back from the right (Back, in right-to-left), as a
// screen returning in the kit does (ScreenTransition "back": 28 px over duration.screen on ease.out). `asBack` is set by
// Shell's closeTeam({ back: true }) (controls.close) and read once here. In the browser only its opacity moves: a
// transform on the shop's root would become the containing block of its fixed bars.
export function useTeamReturn(flip: boolean, team: boolean, asBack: { current: boolean }) {
  const reduced = useReducedMotionSetting();
  const back = useSharedValue(0);
  const previous = useRef(team);
  // asBack is Shell's ref (teamBack), read once and cleared here; the compiler only knows a ref by a name ending in "Ref".
  /* eslint-disable react-hooks/immutability */
  useLayoutEffect(() => {
    const closed = previous.current && !team;
    previous.current = team;
    const plays = teamReturns({ closed, back: asBack.current, flip, reduced });
    asBack.current = false;
    if (!plays) { back.set(0); return; }
    back.set(1);
    back.set(withTiming(0, { easing: KIT_EASE_OUT, duration: duration.screen }));
  }, [flip, team, back, reduced, asBack]);
  /* eslint-enable react-hooks/immutability */
  const web = Platform.OS === "web";
  return useAnimatedStyle(() => web ? { opacity: 1 - back.get() } : { opacity: 1 - back.get(), transform: [{ translateX: 28 * back.get() }] });
}
