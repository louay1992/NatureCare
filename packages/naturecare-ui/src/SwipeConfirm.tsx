// Swipe to confirm (owner's request, 2 December 2026: «اسحب للتأكيد» for sales deliveries and pickups, among the
// captain's ways to confirm). A deliberate gesture that cannot happen by accident, and that reads as handing over:
//   - Touching the thumb dips it to 0.94 at once (120ms), so it reads as grabbed before the finger moves.
//   - The thumb starts at the reading edge (right) and travels with the finger 1:1 on the UI thread toward the left,
//     which is forward in Arabic. A gold-to-green fill grows behind it; the label and its arrows fade and drift ahead.
//   - Past 82% of the track, or flicked past half with speed, it commits: a click haptic as the threshold is crossed,
//     a firm one on release, the thumb springs to the end, its arrow turns into a check, and a ring turns while the
//     server answers. Short of that it springs home with its own speed, critically damped (rubber-banding at both
//     ends); only the committed throw keeps a little life (0.8).
//   - First sight: the thumb nudges forward once to teach the gesture. A tap on the track instead of a drag repeats
//     the nudge and says «اسحب الدائرة».
//   - If the confirmation fails (pending ends and the parent stays), the thumb returns home and the label comes back.
// Reduced motion: no nudge, no springs, no press dip; the thumb still follows the finger and the result settles at once.
// Screen readers get a button: a double tap confirms. On the web, Enter or Space confirms.
// Haptics go through the app (`onHaptic`, the kit's HapticHandler contract), so its haptics preference governs them;
// `haptics` with no `onHaptic` still plays them here for one release, then goes.
// Needs react-native-gesture-handler and react-native-reanimated (the captain app); imported from its own path so the
// marketer app, which has neither gesture handler nor a use for this yet, never bundles it.
import React, { useEffect, useRef, useState } from "react";
import { Platform, Pressable, View, type LayoutChangeEvent } from "react-native";
import Animated, {
  Easing, cancelAnimation, interpolate, Extrapolation, useAnimatedReaction, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Circle, Path } from "react-native-svg";
import * as Haptics from "expo-haptics";
import type { HapticHandler } from "./haptics";
import { useReduceMotion, useUITheme } from "./theme";
import { T } from "./internal";

const HEIGHT = 60;
const PAD = 4;
const THUMB = HEIGHT - PAD * 2;
const native = Platform.OS !== "web";

/** `#rrggbb` with an alpha; any other colour is returned as it is. */
function alpha(color: string, a: number) {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return color;
  const n = parseInt(hex, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Whether a release at `x` (0…max, toward the end) with `velocity` (px/s toward the end) confirms. */
export function swipeCommits(x: number, max: number, velocity: number): boolean {
  "worklet";
  if (max <= 0) return false;
  return x >= max * 0.82 || (x >= max * 0.45 && velocity > 700);
}

/** Past the ends the thumb resists: it moves a third as far as the finger. */
function band(x: number, max: number): number {
  "worklet";
  if (x < 0) return x / 3;
  if (x > max) return max + (x - max) / 3;
  return x;
}

function Arrow({ color, size = 22 }: { color: string; size?: number }) {
  // Points left: forward in a right-to-left reading.
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M19 12H5M11 6l-6 6 6 6" />
    </Svg>
  );
}

function Check({ color, size = 22 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M5 12.5l4.5 4.5L19 7.5" />
    </Svg>
  );
}

function Chevrons({ color }: { color: string }) {
  return (
    <Svg width={26} height={16} viewBox="0 0 26 16" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M9 3L4 8l5 5" opacity={1} />
      <Path d="M16 3l-5 5 5 5" opacity={0.6} />
      <Path d="M23 3l-5 5 5 5" opacity={0.3} />
    </Svg>
  );
}

export function SwipeConfirm({ label, pendingLabel, pending, disabled = false, onConfirm, onHaptic, haptics = true, hint = "اسحب الدائرة إلى آخر الشريط", testID }: {
  /** What the swipe does, e.g. «اسحب لتأكيد التسليم». Also the screen reader's button label. */
  label: string;
  pendingLabel: string;
  pending: boolean;
  disabled?: boolean;
  onConfirm: () => void;
  /** The app's haptics: «selection» as the thumb crosses the point of no return, «medium» on the confirm. */
  onHaptic?: HapticHandler;
  /** Deprecated: without `onHaptic`, plays the haptics here directly (true by default). Kept for one release. */
  haptics?: boolean;
  hint?: string;
  testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const fill = theme.brandFill || theme.brand;
  const [width, setWidth] = useState(0);
  const [committed, setCommitted] = useState(false);
  const [told, setTold] = useState(false);
  const max = Math.max(0, width - THUMB - PAD * 2);
  const x = useSharedValue(0);
  const maxV = useSharedValue(0);
  const done = useSharedValue(0);
  const spin = useSharedValue(0);
  const off = disabled || pending;
  const offV = useSharedValue(off ? 1 : 0);
  const wasPending = useRef(pending);
  // The thumb already springs home or to the end with the finger's speed; the effects below only move it when the
  // confirmation came another way (a screen reader, the keyboard) or failed.
  const byGesture = useRef(false);
  const draggedAt = useRef(0);
  const toldTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (toldTimer.current) clearTimeout(toldTimer.current); }, []);
  const buzz = (strong: boolean) => {
    if (onHaptic) { onHaptic(strong ? "medium" : "selection"); return; }
    if (!haptics || !native) return;
    void (strong ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium) : Haptics.selectionAsync()).catch(() => {});
  };
  const commit = () => {
    if (off || committed) return;
    setCommitted(true);
    buzz(true);
    onConfirm();
  };
  const commitByGesture = () => { byGesture.current = true; commit(); };
  const markDrag = () => { draggedAt.current = Date.now(); };
  const nudge = () => {
    if (reduced || off || committed) return;
    x.set(withSequence(withTiming(18, { duration: 180, easing: Easing.bezier(0.23, 1, 0.32, 1) }), withSpring(0, { duration: 400, dampingRatio: 0.8 })));
  };

  useEffect(() => { maxV.set(max); }, [max, maxV]);
  useEffect(() => { offV.set(off ? 1 : 0); }, [off, offV]);
  // Teach the gesture once, when the track first has its width.
  const taught = useRef(false);
  useEffect(() => {
    if (!max || taught.current) return;
    taught.current = true;
    const t = setTimeout(nudge, 650);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [max]);
  // Committed: the thumb rests at the end as a check, and a ring turns while the server answers.
  useEffect(() => {
    if (committed) {
      done.set(reduced ? 1 : withTiming(1, { duration: 220, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
      if (!reduced) spin.set(withRepeat(withTiming(1, { duration: 900, easing: Easing.linear }), -1, false));
    }
  }, [committed, done, spin, reduced]);
  // A confirmation already on its way when this mounts (the card re-rendered mid-request) reads as committed, not disabled.
  useEffect(() => {
    if (!pending || committed || !max) return;
    x.set(max);
    setCommitted(true);
  }, [pending, committed, max, x]);
  // A confirmation that ended while this stays on screen failed: go home and offer the swipe again.
  useEffect(() => {
    if (wasPending.current && !pending && committed) {
      cancelAnimation(spin);
      spin.set(0);
      done.set(reduced ? 0 : withTiming(0, { duration: 180 }));
      x.set(reduced ? 0 : withSpring(0, { duration: 400, dampingRatio: 1 }));
      setCommitted(false);
    }
    wasPending.current = pending;
  }, [pending, committed, done, spin, x, reduced]);
  useEffect(() => {
    if (!committed) return;
    if (byGesture.current) { byGesture.current = false; return; }
    x.set(reduced ? max : withSpring(max, { duration: 300, dampingRatio: 0.8, overshootClamping: true }));
  }, [committed, max, x, reduced]);

  // A click as the thumb crosses the point of no return, either way.
  useAnimatedReaction(
    () => x.get() >= maxV.get() * 0.82 && maxV.get() > 0,
    (now, before) => { if (before !== null && now !== before && done.get() === 0) scheduleOnRN(buzz, false); },
  );

  const startX = useSharedValue(0);
  // The thumb answers the touch before the finger moves: it dips to 0.94 (120ms), and comes back on release (150ms).
  const held = useSharedValue(0);
  const pan = Gesture.Pan()
    .enabled(!off && !committed && max > 0)
    .activeOffsetX([-6, 6])
    .failOffsetY([-14, 14])
    .hitSlop({ top: 8, bottom: 8, left: 8, right: 8 })
    .onBegin(() => {
      cancelAnimation(x);
      startX.set(x.get());
      if (!reduced) held.set(withTiming(1, { duration: 120, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
    })
    .onFinalize(() => { held.set(withTiming(0, { duration: 150, easing: Easing.bezier(0.23, 1, 0.32, 1) })); })
    .onStart(() => { scheduleOnRN(markDrag); })
    .onUpdate((e) => {
      // Forward is toward the left: a negative translation moves the thumb ahead.
      x.set(band(startX.get() - e.translationX, maxV.get()));
    })
    .onEnd((e) => {
      const v = -e.velocityX;
      if (swipeCommits(x.get(), maxV.get(), v)) {
        x.set(withSpring(maxV.get(), { duration: 300, dampingRatio: 0.8, overshootClamping: true, velocity: v }));
        scheduleOnRN(commitByGesture);
      } else {
        // Home at its own speed (x grows forward, and v is x's own velocity), with no bounce: nothing was thrown.
        x.set(withSpring(0, { duration: 400, dampingRatio: 1, velocity: v }));
      }
    });

  const thumbStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -x.get() }, { scale: 1 - held.get() * 0.06 }] }));
  // The fill is absolute and childless: its width tracks the thumb without moving anything else.
  const fillStyle = useAnimatedStyle(() => ({
    width: Math.max(0, x.get()) + THUMB + PAD * 2,
    opacity: interpolate(x.get(), [0, maxV.get() * 0.15 || 1], [0, 1], Extrapolation.CLAMP),
  }));
  const labelStyle = useAnimatedStyle(() => ({
    opacity: done.get() ? 0 : interpolate(x.get(), [0, maxV.get() * 0.5 || 1], [1, 0], Extrapolation.CLAMP) * (offV.get() ? 0.6 : 1),
    transform: [{ translateX: -interpolate(x.get(), [0, maxV.get() || 1], [0, 24], Extrapolation.CLAMP) }],
  }));
  const pendingStyle = useAnimatedStyle(() => ({ opacity: done.get() }));
  const arrowStyle = useAnimatedStyle(() => ({ opacity: 1 - done.get(), transform: [{ scale: 1 - done.get() * 0.4 }] }));
  const checkStyle = useAnimatedStyle(() => ({ opacity: done.get(), transform: [{ scale: 0.6 + done.get() * 0.4 }] }));
  const ringStyle = useAnimatedStyle(() => ({ opacity: done.get(), transform: [{ rotate: `${spin.get() * 360}deg` }] }));

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint + "، أو انقر مرتين للتأكيد"}
      accessibilityState={{ disabled: off, busy: pending }}
      accessibilityActions={[{ name: "activate", label }]}
      onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === "activate") commit(); }}
      disabled={off || committed}
      onPress={(e) => {
        // Enter or Space on the web confirms; a tap on the track teaches the drag instead.
        if (Platform.OS === "web" && "key" in e.nativeEvent) { commit(); return; }
        // The release of a drag also arrives here as a press: only a real tap teaches.
        if (Date.now() - draggedAt.current < 800) return;
        nudge();
        setTold(true);
        if (toldTimer.current) clearTimeout(toldTimer.current);
        toldTimer.current = setTimeout(() => setTold(false), 2600);
        buzz(false);
      }}
      onLayout={onLayout}
      // The live track has its own tint and edge, so it never reads as one more pale button beside «اتصال» or «إلغاء».
      style={{ height: HEIGHT, borderRadius: HEIGHT / 2, overflow: "hidden", justifyContent: "center",
        backgroundColor: off && !committed ? theme.line : alpha(theme.brand, 0.12),
        borderWidth: 1.5, borderColor: off && !committed ? "transparent" : alpha(theme.brand, 0.28) }}
    >
      <Animated.View pointerEvents="none" style={[{ position: "absolute", right: 0, top: 0, bottom: 0, borderRadius: HEIGHT / 2, backgroundColor: fill }, fillStyle]} />
      <Animated.View pointerEvents="none" style={[{ position: "absolute", left: PAD * 4, right: THUMB + PAD * 3, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8 }, labelStyle]}>
        <T bold numberOfLines={1} color={theme.ink} style={{ flexShrink: 1 }}>{told ? "اسحب الدائرة إلى اليسار" : label}</T>
        {!off && <Chevrons color={theme.ink} />}
      </Animated.View>
      <Animated.View pointerEvents="none" style={[{ position: "absolute", left: PAD * 2, right: THUMB + PAD * 3, alignItems: "center" }, pendingStyle]}>
        <T bold numberOfLines={1} color={theme.onBrand}>{pending ? pendingLabel : committed ? pendingLabel : ""}</T>
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View testID={testID ? testID + "-thumb" : undefined}
          style={[{ position: "absolute", right: PAD, width: THUMB, height: THUMB, borderRadius: THUMB / 2, alignItems: "center", justifyContent: "center",
            // Disabled reads quieter than the live thumb in every theme: no fill, no gold, a soft arrow.
            backgroundColor: off && !committed ? theme.surfaceAlt : fill, borderWidth: 2, borderColor: off && !committed ? theme.line : theme.gold }, thumbStyle]}>
          <Animated.View style={[{ position: "absolute" }, arrowStyle]}><Arrow color={off && !committed ? theme.inkSoft : theme.onBrand} /></Animated.View>
          <Animated.View style={[{ position: "absolute" }, checkStyle]}><Check color={theme.onBrand} /></Animated.View>
          <Animated.View pointerEvents="none" style={[{ position: "absolute", width: THUMB + 2, height: THUMB + 2 }, ringStyle]}>
            <Svg width={THUMB + 2} height={THUMB + 2} viewBox="0 0 54 54">
              <Circle cx={27} cy={27} r={25} stroke={theme.gold} strokeWidth={3} strokeLinecap="round" strokeDasharray="38 120" fill="none" />
            </Svg>
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </Pressable>
  );
}
