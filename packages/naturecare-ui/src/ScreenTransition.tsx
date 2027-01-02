// Screen and section entrances, chosen by destination (development plan §8, owner reference). In right-to-left,
// going forward enters from the left edge and going back from the right. Exits are shorter than entrances: a whole
// screen that is replaced leaves through ScreenSwap (./ScreenSwap), which keeps it under the new one for duration.exit.
//   forward / back : slide with a slight fade (lists into details, details back to lists)
//   fade           : tab switches and replacements of equal rank
//   expand         : a card opening into its own screen (scale from 0.94)
//   rise           : sheets, results and receipts (from below)
//   pop            : small confirmations and empty/success states (overshoot)
//   reveal         : a screen uncovered by one leaving over it: from nothing, usually after a `delay` (the exit's)
//   leanBack       : Back to a screen that was uncovered: from nothing, leaning 12 px in from the right (leanIn's mirror)
//   leanIn / slideIn / riseIn : a screen opened over one that disappears at once: from 30 %, leaning 12 px or sliding
//                    25 px in from the left (right-to-left forward), or rising 25 px. In the browser a CSS animation is
//                    on the first painted frame, where Reanimated's `entering` hides the view for a frame first.
//   slideBack      : slideIn's mirror, Back to a screen that had been hidden (25 px in from the right, from 30 %)
//
// On the phone the entrance runs on the native driver. In the browser it is a CSS animation (compositor-only opacity and
// transform), so a screen that mounts heavy content at the same moment does not stutter it; a new `transitionKey`
// restarts it by switching between two identical animations. `initial={false}` skips the entrance when the view first
// mounts (a tab that is on screen at launch) and plays it from the next `transitionKey`. Reduced motion (the system
// setting, kept live, or the app's own) shows the content at once.
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, AppState, Platform, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { cssStep } from "./cssStep";
import { curve, duration, ease, native } from "./motion";
import { useReduceMotion } from "./theme";

export type TransitionKind = "forward" | "back" | "fade" | "expand" | "rise" | "pop" | "reveal" | "leanIn" | "leanBack" | "slideIn" | "slideBack" | "riseIn";

// Scoped to the web workspace that owns the transition. All other consumers
// keep the existing CSS and native drivers, including unkeyed overlays.
export const SectionMotion = React.createContext<null | ((view: unknown, kind: TransitionKind, ms: number) => void)>(null);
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
  reveal: { opacity: 0 },
  leanIn: { opacity: 0.3, transform: [{ translateX: -12 }] },
  leanBack: { opacity: 0, transform: [{ translateX: 12 }] },
  slideIn: { opacity: 0.3, transform: [{ translateX: -25 }] },
  slideBack: { opacity: 0.3, transform: [{ translateX: 25 }] },
  riseIn: { opacity: 0.3, transform: [{ translateY: 25 }] },
};
const to: Record<TransitionKind, ViewStyle> = {
  forward: { opacity: 1, transform: [{ translateX: 0 }] },
  back: { opacity: 1, transform: [{ translateX: 0 }] },
  fade: { opacity: 1 },
  expand: { opacity: 1, transform: [{ scale: 1 }] },
  rise: { opacity: 1, transform: [{ translateY: 0 }] },
  pop: { opacity: 1, transform: [{ scale: 1 }] },
  reveal: { opacity: 1 },
  leanIn: { opacity: 1, transform: [{ translateX: 0 }] },
  leanBack: { opacity: 1, transform: [{ translateX: 0 }] },
  slideIn: { opacity: 1, transform: [{ translateX: 0 }] },
  slideBack: { opacity: 1, transform: [{ translateX: 0 }] },
  riseIn: { opacity: 1, transform: [{ translateY: 0 }] },
};
// Two identical animations per kind (written "0%/100%" and "from/to", so they get two names): switching between them
// restarts the entrance without remounting the screen. react-native-web compiles `animationKeyframes` only through
// StyleSheet.create. "backwards": once it ends no transform stays on the screen (a transform would become the containing
// block of anything fixed inside it).
// A keyframe's transform is written as CSS (cssStep.ts says why).
const webAnimations = web ? StyleSheet.create(Object.fromEntries((Object.keys(from) as TransitionKind[]).flatMap((kind) =>
  [0, 1].map((copy) => [kind + copy, { animationKeyframes: [copy ? { from: cssStep(from[kind]), to: cssStep(to[kind]) } : { "0%": cssStep(from[kind]), "100%": cssStep(to[kind]) }], animationFillMode: "backwards" } as ViewStyle]))) as Record<string, ViewStyle>) : null;
const bezier = (points: readonly number[]) => `cubic-bezier(${points.join(",")})`;
const CSS_EASE = { out: bezier(curve.out), pop: bezier(curve.pop) };

export function ScreenTransition({ kind = "fade", transitionKey, children, style, fill = true, duration: length, initial = true, delay = 0 }: {
  kind?: TransitionKind; transitionKey?: string | number; children: ReactNode; style?: StyleProp<ViewStyle>;
  /** A quicker entrance for a part of a screen (a section switch) than for a whole screen. */
  duration?: number;
  /** Fill the parent (a screen). Off for a part of a scrolling page, which keeps the height of its content. */
  fill?: boolean;
  /** Play the entrance when the view first mounts (default). Off: only from the next `transitionKey`. */
  initial?: boolean;
  /** Milliseconds the entrance holds its first frame (a screen still leaving over this one). None under reduced motion. */
  delay?: number;
}) {
  const reduced = useReduceMotion();
  const ms = length ?? (kind === "pop" ? duration.enter : duration.screen);
  // Browser: which of the two copies runs, and whether anything runs yet.
  const turn = useRef<{ key: typeof transitionKey; copy: number; started: boolean; n: number }>({ key: transitionKey, copy: 0, started: initial, n: 0 });
  if (web && turn.current.key !== transitionKey) turn.current = { key: transitionKey, copy: 1 - turn.current.copy, started: true, n: turn.current.n + 1 };
  const t = useRef(new Animated.Value(reduced || !initial ? 1 : 0)).current;
  const mountedOnce = useRef(false);
  useEffect(() => {
    if (web) return;
    const first = !mountedOnce.current;
    mountedOnce.current = true;
    if (reduced || (first && !initial)) { t.setValue(1); return; }
    t.setValue(0);
    const run = Animated.timing(t, { toValue: 1, duration: ms, delay, easing: kind === "pop" ? ease.pop : ease.out, useNativeDriver: native });
    run.start();
    // A native transition can be interrupted between its zero-opacity frame and
    // completion (proven on Android 15; nothing proves an iPhone never does it).
    // Settle that turn only, including after a suspend/resume.
    let settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      sub.remove();
      run.stop();
      t.setValue(1);
    };
    const timer = setTimeout(settle, delay + ms + 160);
    const sub = AppState.addEventListener("change", settle);
    return () => { if (!settled) { clearTimeout(timer); sub.remove(); run.stop(); } };
  // Only a new key (or the reduced setting) replays the entrance: a kind that changes under the same key (a direction
  // worked out again after a filter) must not slide the whole screen in again.
  }, [transitionKey, reduced, t, ms, delay]); // eslint-disable-line react-hooks/exhaustive-deps
  // Browser: once the entrance has run, its animation is taken off the view. Left on, it would play again whenever the
  // view is moved in the page, and Reanimated's web exit moves a leaving screen's children into a copy of it: a section
  // or a whole screen that had faded in faded in a second time under the exit (QA, 8 December 2026: the wallet's hero
  // card vanished for a frame on Back and the screen showed at half opacity while it left).
  const [settled, setSettled] = useState<number | null>(null);
  const turnNo = turn.current.n;
  const inner = React.useContext(SectionMotion);
  const owner = web && transitionKey != null && !delay && ms > 0 && kind !== "pop" ? inner : null;
  const section = useRef<React.ComponentRef<typeof Animated.View>>(null);
  const played = useRef(-1);
  React.useLayoutEffect(() => {
    if (!owner || !turn.current.started || played.current === turnNo) return;
    played.current = turnNo;
    if (!reduced && section.current) owner(section.current, kind, ms);
  }, [owner, turnNo, reduced, kind, ms]);
  useEffect(() => {
    if (!web || owner || !turn.current.started) return;
    const timer = setTimeout(() => setSettled(turnNo), ms + delay + 50);
    return () => clearTimeout(timer);
  }, [transitionKey, ms, delay, owner]); // eslint-disable-line react-hooks/exhaustive-deps
  if (web) {
    const animated = !owner && !reduced && turn.current.started && settled !== turnNo && webAnimations;
    return <Animated.View ref={owner ? section : undefined} style={[fill && { flex: 1 }, animated && [webAnimations[kind + turn.current.copy],
      { animationDuration: ms + "ms", animationDelay: delay + "ms", animationTimingFunction: kind === "pop" ? CSS_EASE.pop : CSS_EASE.out } as ViewStyle], style]}>{children}</Animated.View>;
  }
  const transform = kind === "forward" ? [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [-28, 0] }) }]
    : kind === "back" ? [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }]
    : kind === "expand" ? [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }]
    : kind === "rise" ? [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [32, 0] }) }]
    : kind === "pop" ? [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }]
    : kind === "leanIn" ? [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) }]
    : kind === "leanBack" ? [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }]
    : kind === "slideIn" ? [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [-25, 0] }) }]
    : kind === "slideBack" ? [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [25, 0] }) }]
    : kind === "riseIn" ? [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [25, 0] }) }]
    : [];
  const opacity = kind === "leanIn" || kind === "slideIn" || kind === "slideBack" || kind === "riseIn" ? t.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) : t;
  return <Animated.View style={[fill && { flex: 1 }, { opacity, transform }, style]}>{children}</Animated.View>;
}
