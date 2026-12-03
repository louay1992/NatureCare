// The way into NatureCare Plus and back out, carried by the mark itself (owner's brief 1.2 §6).
//
// Open (420 ms): an ivory circle grows from where the mark is now until it covers the content (the first 62%), then
// melts away over Plus as its content arrives in turn; the flower flies on a short arc into the Plus header and «PLUS»
// trails it a beat behind and lands as the header's word. Close (360 ms): the circle starts over the whole content and
// shrinks back into the mark's kept place while the flower flies home from the header; the portal shows again exactly
// where it lands. The circle is one round layer clipped to the content and only scaled (no size or corner animation).
// The flight is drawn over the app (pointer events off): nothing waits for it, and Back reverses it from where it is.
// Coordinates are the overlay's own (the app's root view). Reduced motion never flies (the shell crossfades instead).
import React, { useEffect, useImperativeHandle } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, ReduceMotion, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { NatureCareFlower, PORTAL_FRAME, PORTAL_MOTION, PlusWord, isLight, plusWordHeight, type Rect } from "@naturecare/ui";
import { usePalette } from "../../../design/Theme";
import { EASE_IN_OUT } from "../../../design/motion";

export type FlightPlan = {
  id: number;
  dir: "open" | "close";
  logoFrom: Rect; logoTo: Rect;
  wordFrom: Rect; wordTo: Rect;
  veilFrom: Rect; veilTo: Rect;
};
export type FlightHandle = {
  /** A new landing place measured mid-flight (the Plus header laid out): the rest of the flight heads there. */
  retarget(logoTo: Rect, wordTo: Rect): void;
  /** Back during the flight: it returns the way it came, from where it is. */
  reverse(): void;
  /** The logo's rectangle now. */
  current(): Rect;
  /** Ends at once (the app left the foreground). */
  finish(): void;
};

/** The flying logo's own size (the portal's): it is scaled to the header's on the way. */
const SIZE = PORTAL_FRAME.logo;
const WORD_W = PORTAL_FRAME.wordWidth;
const WORD_H = PORTAL_FRAME.word;
/** The floating word's capitals (PlusPortal draws it at the same size). */
const WORD_CAP = 11;
/** The share of an open spent growing the surface over the content; Plus mounts under it at that moment. */
export const COVERED_AT = 0.62;

export const PortalFlight = React.forwardRef<FlightHandle, {
  plan: FlightPlan;
  onCovered: (id: number) => void;
  onLanded: (id: number, reversed: boolean) => void;
}>(function PortalFlight({ plan, onCovered, onLanded }, ref) {
  const c = usePalette();
  const t = useSharedValue(0);
  const back = useSharedValue(0);
  const covered = useSharedValue(0);
  const to = useSharedValue({ logo: plan.logoTo, word: plan.wordTo });
  const open = plan.dir === "open";
  const total = open ? PORTAL_MOTION.open : PORTAL_MOTION.close;

  useEffect(() => {
    t.set(0);
    covered.set(0);
    back.set(0);
    t.set(withTiming(1, { duration: total, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.Never }, (finished) => {
      "worklet";
      if (finished) scheduleOnRN(onLanded, plan.id, false);
    }));
    return () => cancelAnimation(t);
  }, [plan.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // The open covers the content once, at COVERED_AT (never again on the way back).
  useAnimatedReaction(() => t.get(), (now) => {
    if (open && !covered.get() && !back.get() && now >= COVERED_AT) {
      covered.set(1);
      scheduleOnRN(onCovered, plan.id);
    }
  });

  const lerp = (a: number, b: number, k: number) => {
    "worklet";
    return a + (b - a) * k;
  };

  const logoAt = (k: number, target: Rect) => {
    "worklet";
    const arc = Math.sin(Math.PI * k) * 26;
    return {
      x: lerp(plan.logoFrom.x, target.x, k), y: lerp(plan.logoFrom.y, target.y, k) - arc,
      width: lerp(plan.logoFrom.width, target.width, k), height: lerp(plan.logoFrom.height, target.height, k),
    };
  };

  useImperativeHandle(ref, () => ({
    retarget(logo, word) { to.set({ logo, word }); },
    reverse() {
      if (back.get()) return;
      back.set(1);
      const left = t.get();
      cancelAnimation(t);
      t.set(withTiming(0, { duration: Math.max(120, total * left), easing: EASE_IN_OUT, reduceMotion: ReduceMotion.Never }, (finished) => {
        "worklet";
        if (finished) scheduleOnRN(onLanded, plan.id, true);
      }));
    },
    current() { return logoAt(t.get(), to.get().logo); },
    finish() {
      cancelAnimation(t);
      const reversed = !!back.get();
      t.set(reversed ? 0 : 1);
      if (open && !reversed && !covered.get()) { covered.set(1); onCovered(plan.id); }
      onLanded(plan.id, reversed);
    },
  }), [plan.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // The circle: centred on the mark (its small end), big enough to cover the content's farthest corner, clipped to the
  // content (the big end). Open grows it, close shrinks it; only its scale and opacity move.
  const small = open ? plan.veilFrom : plan.veilTo;
  const big = open ? plan.veilTo : plan.veilFrom;
  const cx = small.x + small.width / 2 - big.x;
  const cy = small.y + small.height / 2 - big.y;
  const reach = Math.max(Math.hypot(cx, cy), Math.hypot(big.width - cx, cy), Math.hypot(cx, big.height - cy), Math.hypot(big.width - cx, big.height - cy));
  const D = Math.ceil(reach * 2 + 2);
  const s0 = small.width / D;
  const veil = useAnimatedStyle(() => {
    const k = t.get();
    const grow = open ? Math.min(1, k / COVERED_AT) : k;
    const fade = open ? (k <= COVERED_AT ? 1 : 1 - (k - COVERED_AT) / (1 - COVERED_AT)) : (k < 0.8 ? 1 : 1 - (k - 0.8) / 0.2);
    return { opacity: fade, transform: [{ scale: open ? lerp(s0, 1, grow) : lerp(1, s0, grow) }] };
  });

  // The flower moves as one 56 dp layer (translate and scale only) and lands at the header's size (the reverse on the
  // way back). It is the same drawing at both ends, so nothing changes on it but its place and size.
  const logo = useAnimatedStyle(() => {
    const at = logoAt(t.get(), to.get().logo);
    return { transform: [{ translateX: at.x + at.width / 2 - SIZE / 2 }, { translateY: at.y + at.height / 2 - SIZE / 2 }, { scale: at.width / SIZE }] };
  });
  // «PLUS» trails the flower a beat behind and gives way to the header's own word at the end.
  const word = useAnimatedStyle(() => {
    const k = Math.max(0, Math.min(1, (t.get() - 0.08) / 0.92));
    const target = to.get().word;
    const arc = Math.sin(Math.PI * k) * 20;
    const cx = lerp(plan.wordFrom.x + plan.wordFrom.width / 2, target.x + target.width / 2, k);
    const cy = lerp(plan.wordFrom.y + plan.wordFrom.height / 2, target.y + target.height / 2, k) - arc;
    const end = open ? k : 1 - k;
    // It grows (or shrinks back) to the header word's size, measured by the drawing's height.
    const header = open ? target : plan.wordFrom;
    const size = Math.max(0.6, Math.min(2.4, header.height / plusWordHeight(WORD_CAP)));
    return {
      opacity: open ? 1 - Math.max(0, (k - 0.8) / 0.2) : Math.min(1, k / 0.2),
      transform: [{ translateX: cx - WORD_W / 2 }, { translateY: cy - WORD_H / 2 }, { scale: lerp(1, size, end) }],
    };
  });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.clip, { left: big.x, top: big.y, width: big.width, height: big.height }]}>
        <Animated.View style={[styles.abs, { left: cx - D / 2, top: cy - D / 2, width: D, height: D, borderRadius: D / 2, backgroundColor: c.ivory }, veil]} />
      </View>
      <Animated.View style={[styles.logo, logo]}>
        <NatureCareFlower size={SIZE} backing={c.surface} shade={isLight(c.surface) ? 1 : 1.4} />
      </Animated.View>
      <Animated.View style={[styles.word, word]}>
        <PlusWord cap={WORD_CAP} color={c.brand} edge={c.surface} />
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  abs: { position: "absolute" },
  clip: { position: "absolute", overflow: "hidden" },
  logo: { position: "absolute", left: 0, top: 0, width: SIZE, height: SIZE, alignItems: "center", justifyContent: "center" },
  word: { position: "absolute", left: 0, top: 0, width: WORD_W, height: WORD_H, alignItems: "center", justifyContent: "center" },
});
