// The entrance of something new and rare that the user earned (a voucher, a reward): the card rises into place and a
// gold ring breathes out from its edge once. It is the delight budget of the kit, so use it only for events that happen
// a few times a month, never for list rows or tab content. Plays once on mount when `play` is true; reduced motion and
// `play={false}` render the content in place with no movement (the caller still shows a word such as «جديدة»).
import React, { useEffect, useRef, type ReactNode } from "react";
import { Animated, type StyleProp, type ViewStyle } from "react-native";
import { landRun } from "./readableFade";
import { ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";

export const arrivalTiming = { rise: 380, ringDelay: 160, ringIn: 180, ringOut: 760 } as const;

export function Arrival({ play, children, onDone, radius, style }: {
  play: boolean; children: ReactNode; onDone?: () => void; radius?: number; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const animate = play && !reduced;
  const rise = useRef(new Animated.Value(animate ? 0 : 1)).current;
  const ring = useRef(new Animated.Value(0)).current;
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!animate) { rise.setValue(1); ring.setValue(0); if (play) done.current?.(); return; }
    rise.setValue(0); ring.setValue(0);
    const run = Animated.parallel([
      Animated.timing(rise, { toValue: 1, duration: arrivalTiming.rise, easing: ease.out, useNativeDriver: native }),
      Animated.sequence([
        Animated.delay(arrivalTiming.ringDelay),
        Animated.timing(ring, { toValue: 1, duration: arrivalTiming.ringIn, easing: ease.out, useNativeDriver: native }),
        Animated.timing(ring, { toValue: 2, duration: arrivalTiming.ringOut, easing: ease.out, useNativeDriver: native }),
      ]),
    ]);
    // Interrupted (unmounted or replayed) or never reported: land on the final frame instead of freezing half way.
    const land = () => { rise.setValue(1); ring.setValue(0); };
    const stop = landRun(run, () => { land(); done.current?.(); }, arrivalTiming.ringDelay + arrivalTiming.ringIn + arrivalTiming.ringOut);
    return () => { stop(); land(); };
  }, [animate, play, rise, ring]);
  // One tree whether or not it plays, so the content is never remounted when `play` turns off after the entrance.
  return (
    <Animated.View style={[style, {
      opacity: rise,
      transform: [
        { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) },
        { scale: rise.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
      ],
    }]}>
      {children}
      {/* A faint warm wash under the ring at its peak (the content stays readable through it). */}
      <Animated.View pointerEvents="none" accessible={false} style={{
        position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderRadius: radius ?? theme.radius.lg, backgroundColor: theme.goldSoft,
        opacity: ring.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 0.35, 0] }),
      }} />
      <Animated.View pointerEvents="none" accessible={false} style={{
        position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderRadius: radius ?? theme.radius.lg, borderWidth: 3, borderColor: theme.gold,
        opacity: ring.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 1, 0] }),
        transform: [{ scale: ring.interpolate({ inputRange: [0, 1, 2], outputRange: [1, 1.015, 1.035] }) }],
      }} />
    </Animated.View>
  );
}
