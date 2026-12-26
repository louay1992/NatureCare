// The family's bell for an app that has no icon runtime of its own (the customer's): the marketer's drawing, angles and
// times (apps/marketer/src/design/icons/BellIcon.tsx), over the same rules (bell.ts). The dome swings from its knob; the
// clapper hangs from the same knob and lags, so a ring reads as a ring and not as an icon wobbling. It bows once when it
// appears with nothing waiting, rings once for what waits, rings clearer for a new notice (once for a burst), and never
// again while something stays unread. Reduced motion: still.
import React, { useEffect, useReducer, useRef } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { bellReducer, initialBell, type NoticeIdentity } from "./bell";
import { EASE_IN_OUT, EASE_OUT } from "./curves";
import { useReduceMotion } from "./theme";

const DOME = "M6.2 16.4V11.2a5.8 5.8 0 0 1 11.6 0v5.2l1.5 1.8c.4.5.1 1.2-.6 1.2H5.3c-.7 0-1-.7-.6-1.2l1.5-1.8Z";
const KNOB = "M12 3.3v2.1", CLAPPER = "M10.1 20.4a1.9 1.9 0 0 0 3.8 0Z";
const ORIGIN = "50% 13.75%", LAG = 70, SLACK = 4, CLAPPER_FACTOR = 1;
/** Angles and their times: greet 480 ms, ring 480, arrive 440, readAll 320. */
const SWINGS = {
  greet: [[-9, 2, 0], [160, 150, 170]], ring: [[-14, 9.8, -4.2, 0], [90, 115, 105, 170]],
  arrive: [[-20, 15, -7, 0], [80, 110, 100, 150]], readAll: [[-4, 0], [120, 200]],
} as const;

/** The bell's state from the notices the app holds. `notices` undefined until the first list is known; `greet` false for a
 *  bell drawn after another already greeted her this visit. */
export function useNoticeBell(notices: NoticeIdentity[] | undefined, unread: number, greet = true) {
  const [state, dispatch] = useReducer(bellReducer, undefined, () => initialBell(unread));
  const entered = useRef(false), known = !!notices;
  useEffect(() => { if (notices) dispatch({ type: "notices", notices, unread, at: Date.now() }); }, [notices, unread]);
  useEffect(() => {
    if (!known || !greet || entered.current) return;
    entered.current = true;
    dispatch({ type: "enter", at: Date.now() });
  }, [known, greet]);
  return state;
}

export function NoticeBellMark({ motion, seq, pressed = false, color, size = 24 }: { motion: string; seq: number; pressed?: boolean; color: string; size?: number }) {
  const reduced = useReduceMotion();
  const dome = useSharedValue(0), clapper = useSharedValue(0);
  const until = useRef(0);
  useEffect(() => {
    const swing = SWINGS[motion as keyof typeof SWINGS];
    if (!seq || !swing || reduced) return;
    const [angles, times] = swing;
    const steps = (factor: number) => withSequence(...angles.map((a, i) => withTiming(a * factor, { duration: times[i], easing: i === angles.length - 1 ? EASE_OUT : EASE_IN_OUT })) as [number, ...number[]]);
    dome.set(steps(1));
    clapper.set(withDelay(LAG, steps(CLAPPER_FACTOR)));
    until.current = Date.now() + times.reduce<number>((a, b) => a + b, 0);
  }, [motion, seq, reduced, dome, clapper]);
  // A press: a tangible tip of the dome, the clapper answering.
  useEffect(() => {
    if (reduced || (!pressed && Date.now() < until.current)) return;
    const to = pressed ? -8 : 0, timing = { duration: pressed ? 110 : 170, easing: EASE_OUT };
    dome.set(withTiming(to, timing));
    clapper.set(withDelay(LAG / 2, withTiming(to, timing)));
  }, [pressed, reduced, dome, clapper]);
  useEffect(() => () => { cancelAnimation(dome); cancelAnimation(clapper); }, [dome, clapper]);
  const domeStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${dome.get()}deg` }] }));
  // It never leaves the bell's mouth.
  const clapperStyle = useAnimatedStyle(() => { const d = dome.get(); return { transform: [{ rotate: `${d + Math.max(-SLACK, Math.min(SLACK, clapper.get() - d))}deg` }] }; });
  return (
    <View style={{ width: size, height: size }} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
      <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: ORIGIN }, clapperStyle]}>
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none"><Path d={CLAPPER} stroke={color} strokeWidth={1.6} strokeLinejoin="round" fill={color} fillOpacity={0.13} /></Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: ORIGIN }, domeStyle]}>
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d={DOME} stroke={color} strokeWidth={1.9} strokeLinejoin="round" fill={color} fillOpacity={0.13} />
          <Path d={KNOB} stroke={color} strokeWidth={1.9} strokeLinecap="round" />
        </Svg>
      </Animated.View>
    </View>
  );
}
