import { useLayoutEffect, useRef } from "react";
import { AppState } from "react-native";
import { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { EASE_OUT, useReducedMotionSetting } from "../../design/motion";
import { secondTap } from "./teamAccess";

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
