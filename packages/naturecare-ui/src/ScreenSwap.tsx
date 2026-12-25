// A swap of whole screens with an exit (docs/motion-map.ar.md §1): the screen being replaced stays drawn under the new
// one for duration.exit while it fades and steps aside the other way of the entrance, then unmounts. In right-to-left,
// going forward the new screen enters from the left (ScreenTransition) and the old one steps 14 px to the right, toward
// the reading start it came from; going back, the old one steps 14 px to the left. The leaving screen is the same
// instance (kept by its key), so it is drawn exactly as it was, keeps its scroll, takes no touch and is hidden from
// screen readers. On the web the exit is a CSS animation (compositor-only), so a heavy screen mounting at the same
// moment does not stutter it. Reduced motion (system or app): an instant swap with no exit, as the entrances.
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Platform, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { cssStep } from "./cssStep";
import { curve, duration, ease, native } from "./motion";
import { landRun } from "./readableFade";
import { ScreenTransition, type TransitionKind } from "./ScreenTransition";
import { useReduceMotion } from "./theme";

const web = Platform.OS === "web";

/** How far the leaving screen steps aside (px), by the kind of the move that replaces it: half the entrance, the other
 *  way. A kind with no direction only fades. */
export const EXIT_SHIFT: Record<TransitionKind, number> = { forward: 14, back: -14, slideIn: 14, slideBack: -14, leanIn: 6, leanBack: -6,
  fade: 0, expand: 0, rise: 0, pop: 0, reveal: 0, riseIn: 0 };
// One CSS exit per distance. react-native-web compiles animationKeyframes only through StyleSheet.create.
const webExits = web ? StyleSheet.create(Object.fromEntries([...new Set(Object.values(EXIT_SHIFT))].map((x) => [String(x), {
  animationKeyframes: [{ from: cssStep({ opacity: 1, transform: [{ translateX: 0 }] }), to: cssStep({ opacity: 0, transform: [{ translateX: x }] }) }],
  animationDuration: duration.exit + "ms", animationTimingFunction: `cubic-bezier(${curve.out.join(",")})`, animationFillMode: "forwards",
} as ViewStyle])) as Record<string, ViewStyle>) : null;

type Leaving = { key: string; node: ReactNode; kind: TransitionKind };

export function ScreenSwap({ screenKey, kind = "fade", initial = true, children, style, testID }: {
  /** The screen's identity: a new key swaps screens. */
  screenKey: string;
  /** How the new screen enters (ScreenTransition), and so which way the old one steps aside. Read when the key changes. */
  kind?: TransitionKind;
  /** Play the first screen's entrance when the swap first mounts. Every later screen enters. */
  initial?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const reduced = useReduceMotion();
  // The children as last committed, so the leaving screen is drawn exactly as it was on screen.
  const latest = useRef<ReactNode>(children);
  useEffect(() => { latest.current = children; });
  // Each showing of a screen is a generation (A#0, B#1, A#2…): coming back to A while A is still leaving mounts a new A
  // that enters, instead of reusing the leaving instance, whose native exit values would stay half-faded.
  const first = useRef(`${screenKey}#0`).current;
  const [shown, setShown] = useState({ key: screenKey, gen: 0 });
  const [leaving, setLeaving] = useState<Leaving | null>(null);
  if (shown.key !== screenKey) {
    setShown({ key: screenKey, gen: shown.gen + 1 });
    setLeaving(reduced ? null : { key: `${shown.key}#${shown.gen}`, node: latest.current, kind });
  }
  const id = `${shown.key}#${shown.gen}`;
  const done = useRef((key: string) => setLeaving((l) => (l?.key === key ? null : l))).current;
  // The leaving screen first, so the new one is drawn over it.
  return (
    <Animated.View testID={testID} style={[{ flex: 1 }, style]}>
      {leaving && leaving.key !== id
        ? <Layer key={leaving.key} kind={leaving.kind} leaving={leaving} done={done} initial={leaving.key === first ? initial : true}>{leaving.node}</Layer>
        : null}
      <Layer key={id} kind={kind} initial={id === first ? initial : true}>{children}</Layer>
    </Animated.View>
  );
}

/** One screen: the same element whether it is on screen or leaving, so React keeps the instance when it starts leaving. */
function Layer({ kind, leaving, done, initial, children }: {
  kind: TransitionKind; leaving?: Leaving; done?: (key: string) => void; initial: boolean; children: ReactNode;
}) {
  // The kind it entered with stays, so a layer that starts leaving does not replay its entrance.
  const [enter] = useState(kind);
  const out = useRef(new Animated.Value(0)).current;
  const shift = leaving ? EXIT_SHIFT[leaving.kind] : 0;
  const key = leaving?.key;
  useEffect(() => {
    if (!key) return;
    if (web) { const timer = setTimeout(() => done?.(key), duration.exit + 50); return () => clearTimeout(timer); }
    out.setValue(0);
    return landRun(Animated.timing(out, { toValue: 1, duration: duration.exit, easing: ease.out, useNativeDriver: native }), () => done?.(key), duration.exit);
  }, [key, out, done]);
  const exit = !leaving ? { flex: 1 }
    : web ? [StyleSheet.absoluteFill, webExits?.[String(shift)]]
    : [StyleSheet.absoluteFill, { opacity: out.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
        transform: [{ translateX: out.interpolate({ inputRange: [0, 1], outputRange: [0, shift] }) }] }];
  // Hidden from screen readers while it leaves: the native props for iOS and Android, and aria-hidden for the web, where
  // react-native-web ignores them.
  return (
    <Animated.View style={exit as StyleProp<ViewStyle>} pointerEvents={leaving ? "none" : "auto"} aria-hidden={leaving ? true : undefined}
      importantForAccessibility={leaving ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={!!leaving}>
      <ScreenTransition kind={enter} transitionKey={0} initial={initial}>{children}</ScreenTransition>
    </Animated.View>
  );
}
