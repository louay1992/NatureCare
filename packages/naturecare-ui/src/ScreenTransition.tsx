// Screen and section entrances, chosen by destination (development plan §8, owner reference). In right-to-left,
// going forward enters from the left edge and going back from the right. Exits are shorter than entrances.
//   forward / back : slide with a slight fade (lists into details, details back to lists)
//   fade           : tab switches and replacements of equal rank
//   expand         : a card opening into its own screen (scale from 0.94)
//   rise           : sheets, results and receipts (from below)
//   pop            : small confirmations and empty/success states (overshoot)
//
// On the phone the entrance runs on the native driver. In the browser it is a CSS animation (compositor-only opacity and
// transform), so a screen that mounts heavy content at the same moment does not stutter it; a new `transitionKey`
// restarts it by switching between two identical animations. `initial={false}` skips the entrance when the view first
// mounts (a tab that is on screen at launch) and plays it from the next `transitionKey`. Reduced motion (the system
// setting, kept live, or the app's own) shows the content at once.
import React, { useEffect, useRef, type ReactNode } from "react";
import { Animated, Platform, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { duration, ease, native } from "./motion";
import { useReduceMotion } from "./theme";

export type TransitionKind = "forward" | "back" | "fade" | "expand" | "rise" | "pop";

const web = Platform.OS === "web";
// A fade in the browser starts from 0.3, not 0: the screen it replaces disappears at once (display: none), and from 0
// its first frames were an empty ivory page for 40-80 ms, a flicker instead of a crossfade.
const from: Record<TransitionKind, ViewStyle> = {
  forward: { opacity: 0, transform: [{ translateX: -28 }] },
  back: { opacity: 0, transform: [{ translateX: 28 }] },
  fade: { opacity: 0.3 },
  expand: { opacity: 0, transform: [{ scale: 0.94 }] },
  rise: { opacity: 0, transform: [{ translateY: 32 }] },
  pop: { opacity: 0, transform: [{ scale: 0.8 }] },
};
const to: Record<TransitionKind, ViewStyle> = {
  forward: { opacity: 1, transform: [{ translateX: 0 }] },
  back: { opacity: 1, transform: [{ translateX: 0 }] },
  fade: { opacity: 1 },
  expand: { opacity: 1, transform: [{ scale: 1 }] },
  rise: { opacity: 1, transform: [{ translateY: 0 }] },
  pop: { opacity: 1, transform: [{ scale: 1 }] },
};
// Two identical animations per kind (written "0%/100%" and "from/to", so they get two names): switching between them
// restarts the entrance without remounting the screen. react-native-web compiles `animationKeyframes` only through
// StyleSheet.create. "backwards": once it ends no transform stays on the screen (a transform would become the containing
// block of anything fixed inside it).
// A keyframe's transform is written as CSS: react-native-web turns a transform array into CSS for a view's own style but
// not inside keyframes, where it dropped it, so every entrance in the browser was a plain fade (no slide, rise or scale).
const cssStep = (style: ViewStyle): ViewStyle => !Array.isArray(style.transform) ? style : {
  ...style,
  transform: (style.transform as Record<string, number>[]).map((step) => {
    const [name, value] = Object.entries(step)[0];
    return `${name}(${name.startsWith("translate") ? `${value}px` : value})`;
  }).join(" ") as unknown as ViewStyle["transform"],
};
const webAnimations = web ? StyleSheet.create(Object.fromEntries((Object.keys(from) as TransitionKind[]).flatMap((kind) =>
  [0, 1].map((copy) => [kind + copy, { animationKeyframes: [copy ? { from: cssStep(from[kind]), to: cssStep(to[kind]) } : { "0%": cssStep(from[kind]), "100%": cssStep(to[kind]) }], animationFillMode: "backwards" } as ViewStyle]))) as Record<string, ViewStyle>) : null;
const bezier = (points: readonly number[]) => `cubic-bezier(${points.join(",")})`;
const CSS_EASE = { out: bezier([0.16, 1, 0.3, 1]), pop: bezier([0.34, 1.56, 0.64, 1]) };

export function ScreenTransition({ kind = "fade", transitionKey, children, style, fill = true, duration: length, initial = true }: {
  kind?: TransitionKind; transitionKey?: string | number; children: ReactNode; style?: StyleProp<ViewStyle>;
  /** A quicker entrance for a part of a screen (a section switch) than for a whole screen. */
  duration?: number;
  /** Fill the parent (a screen). Off for a part of a scrolling page, which keeps the height of its content. */
  fill?: boolean;
  /** Play the entrance when the view first mounts (default). Off: only from the next `transitionKey`. */
  initial?: boolean;
}) {
  const reduced = useReduceMotion();
  const ms = length ?? (kind === "pop" ? duration.enter : duration.screen);
  // Browser: which of the two copies runs, and whether anything runs yet.
  const turn = useRef<{ key: typeof transitionKey; copy: number; started: boolean }>({ key: transitionKey, copy: 0, started: initial });
  if (web && turn.current.key !== transitionKey) turn.current = { key: transitionKey, copy: 1 - turn.current.copy, started: true };
  const t = useRef(new Animated.Value(reduced || !initial ? 1 : 0)).current;
  const mountedOnce = useRef(false);
  useEffect(() => {
    if (web) return;
    const first = !mountedOnce.current;
    mountedOnce.current = true;
    if (reduced || (first && !initial)) { t.setValue(1); return; }
    t.setValue(0);
    const run = Animated.timing(t, { toValue: 1, duration: ms, easing: kind === "pop" ? ease.pop : ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [transitionKey, kind, reduced, t, ms]); // eslint-disable-line react-hooks/exhaustive-deps
  if (web) {
    const animated = !reduced && turn.current.started && webAnimations;
    return <Animated.View style={[fill && { flex: 1 }, animated && [webAnimations[kind + turn.current.copy],
      { animationDuration: ms + "ms", animationTimingFunction: kind === "pop" ? CSS_EASE.pop : CSS_EASE.out } as ViewStyle], style]}>{children}</Animated.View>;
  }
  const transform = kind === "forward" ? [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [-28, 0] }) }]
    : kind === "back" ? [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }]
    : kind === "expand" ? [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }]
    : kind === "rise" ? [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [32, 0] }) }]
    : kind === "pop" ? [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }]
    : [];
  return <Animated.View style={[fill && { flex: 1 }, { opacity: t, transform }, style]}>{children}</Animated.View>;
}
