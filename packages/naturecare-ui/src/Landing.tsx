// The entrance of whatever she must read or press: a result, an error, an instruction, a button, a price. It always ends
// readable and usable: when its animation ends, when it is cut short, when reduced motion is switched on half way, and
// soon after its time if it never reports (landFade).
//
// Why not Reanimated's `entering`: on Android it mounts the view at opacity 0 and keeps the way back in its native
// bookkeeping, where the last frame can be lost if React commits as the fade ends; no later render brings the view back
// (the supervisor's «انتقلت … إلى فريقها الجديد», Android 15, 22 December 2026). `entering` stays for decoration only:
// docs/entering-animations.ar.md lists every place, and the entrance rules in each app's tests refuse a new one.
//
// Leaving and making room stay Reanimated's (`exiting`, `layout`): put them on an Animated.View around this one.
//
// On the phone it runs on the native driver. In the browser it is a CSS animation over a style that hides nothing, taken
// off once played (Reanimated's web exit moves the children into a copy, where it would play again).
import React, { useEffect, useState, type ComponentRef, type Ref } from "react";
import { Animated, Platform, StyleSheet, type View, type ViewProps, type ViewStyle } from "react-native";
import { cssStep } from "./cssStep";
import { curve, duration, ease, native } from "./motion";
import { landFade, LANDING_GRACE } from "./readableFade";
import { useReduceMotion } from "./theme";

type Move = { x?: number; y?: number; scale?: number };
// Where it comes from, in points. In right-to-left, forward arrives from the left and Back from the right. No further than
// 20: React's record of a view's place is the starting one until it lands, and a press area reaches 20 points around a
// button, so a finger that moves a little while the button arrives is still on it.
const places = { fade: {}, above: { y: -20 }, below: { y: 20 }, left: { x: -20 }, right: { x: 20 } } satisfies Record<string, Move>;

const step = (opacity: number, { x = 0, y = 0, scale = 1 }: Move, moves: boolean): ViewStyle =>
  moves ? { opacity, transform: [{ translateX: x }, { translateY: y }, { scale }] } : { opacity };
// react-native-web compiles `animationKeyframes` only through StyleSheet.create: one sheet per entrance, made once.
const sheets = new Map<string, ViewStyle>();
function cssEntrance(start: number, move: Move, moves: boolean) {
  const key = [start, move.x, move.y, move.scale, moves].join();
  let sheet = sheets.get(key);
  if (!sheet) {
    const frames = { "0%": cssStep(step(start, move, moves)), "100%": cssStep(step(1, {}, moves)) };
    sheet = StyleSheet.create({ entrance: { animationKeyframes: [frames], animationFillMode: "backwards" } as ViewStyle }).entrance;
    sheets.set(key, sheet);
  }
  return sheet;
}

export function Landing({ from = "fade", ms = duration.feedback, delay = 0, start = 0, play = true, gentle = false, style, children, ...rest }: ViewProps & {
  ref?: Ref<ComponentRef<typeof View>>;
  from?: keyof typeof places | Move;
  ms?: number;
  delay?: number;
  /** The opacity it starts from. */
  start?: number;
  /** Off: simply there. Read when it mounts, like everything about the entrance; a new `key` plays it again. */
  play?: boolean;
  /** Under reduced motion, keep the fade (without the movement) because it explains a change. */
  gentle?: boolean;
}) {
  const reduced = useReduceMotion();
  const [entrance] = useState(() => {
    const move: Move = reduced ? {} : typeof from === "string" ? places[from] : from;
    return { plays: play && (!reduced || gentle), move, moves: Object.keys(move).length > 0, ms, delay, start, gentle };
  });
  const [t] = useState(() => new Animated.Value(entrance.plays ? 0 : 1));
  const [landed, setLanded] = useState(!entrance.plays);
  const still = reduced && !entrance.gentle;
  useEffect(() => {
    if (landed) return;
    // The end goes down both ways: setValue to the native driver, whose last frame Android keeps over React's, and the
    // render to React's own style. The value stays attached at rest, so the native side cannot miss it.
    const land = () => { t.setValue(1); setLanded(true); };
    if (still) { land(); return; }
    return landFade((ended) => {
      if (Platform.OS === "web") return () => {};
      const run = Animated.timing(t, { toValue: 1, duration: entrance.ms, delay: entrance.delay, easing: ease.out, useNativeDriver: native });
      run.start(ended);
      return () => run.stop();
    }, land, entrance.delay + entrance.ms + LANDING_GRACE);
  }, [landed, still, t, entrance]);
  let motion: unknown;
  if (entrance.plays && Platform.OS === "web") {
    if (!landed) motion = [cssEntrance(entrance.start, entrance.move, entrance.moves),
      { animationDuration: entrance.ms + "ms", animationDelay: entrance.delay + "ms", animationTimingFunction: `cubic-bezier(${curve.out.join()})` }];
  } else if (entrance.plays) {
    const { x = 0, y = 0, scale = 1 } = entrance.move;
    const way = (first: number, last: number) => t.interpolate({ inputRange: [0, 1], outputRange: [first, last] });
    motion = { opacity: way(entrance.start, 1), ...(entrance.moves && { transform: [{ translateX: way(x, 0) }, { translateY: way(y, 0) }, { scale: way(scale, 1) }] }) };
  }
  return <Animated.View {...rest} style={[style, motion as ViewStyle]}>{children}</Animated.View>;
}
