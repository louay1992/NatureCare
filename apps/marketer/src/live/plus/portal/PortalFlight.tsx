// The way into NatureCare Plus and back out, carried by the mark itself (owner's brief 1.2 §6).
//
// Open (420 ms): the portal's surface grows from where the mark is now until it covers the content (the first 62%), then
// melts away over Plus as its content arrives in turn; the logo flies on a short arc into the Plus header and «Plus»
// trails it a beat behind, landing above. Close (360 ms): the surface starts over the whole content and shrinks back to
// the mark's kept place while the logo flies home from the header; the portal shows again exactly where it lands.
// The flight is drawn over the app (pointer events off): nothing waits for it, and Back reverses it from where it is.
// Coordinates are the overlay's own (the app's root view). Reduced motion never flies (the shell crossfades instead).
import React, { useEffect, useImperativeHandle } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { cancelAnimation, ReduceMotion, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { PORTAL_MOTION, type Rect } from "@naturecare/ui";
import { LiveBrandMark } from "../../BrandLogo";
import { usePalette } from "../../../design/Theme";
import { EASE_IN_OUT } from "../../../design/motion";
import { font, radius } from "../../../design/tokens";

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
const SIZE = 52;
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

  const veil = useAnimatedStyle(() => {
    const k = t.get();
    const grow = open ? Math.min(1, k / COVERED_AT) : k;
    const fade = open ? (k <= COVERED_AT ? 1 : 1 - (k - COVERED_AT) / (1 - COVERED_AT)) : (k < 0.8 ? 1 : 1 - (k - 0.8) / 0.2);
    const r = open ? lerp(plan.veilFrom.width * 0.27, 0, grow) : lerp(0, plan.veilTo.width * 0.27, grow);
    return {
      opacity: fade,
      left: lerp(plan.veilFrom.x, plan.veilTo.x, grow), top: lerp(plan.veilFrom.y, plan.veilTo.y, grow),
      width: lerp(plan.veilFrom.width, plan.veilTo.width, grow), height: lerp(plan.veilFrom.height, plan.veilTo.height, grow),
      borderRadius: r,
    };
  });

  // The logo moves as one 52 dp layer (translate and scale only): it leaves the portal with its ring and lands at the
  // header's size without it (and the reverse on the way back).
  const logo = useAnimatedStyle(() => {
    const at = logoAt(t.get(), to.get().logo);
    return { transform: [{ translateX: at.x + at.width / 2 - SIZE / 2 }, { translateY: at.y + at.height / 2 - SIZE / 2 }, { scale: at.width / SIZE }] };
  });
  // At the portal the mark sits 2 dp inside a surface ring; at the header it fills its place.
  const atPortal = () => {
    "worklet";
    return open ? 1 - Math.min(1, t.get() / 0.35) : Math.max(0, (t.get() - 0.65) / 0.35);
  };
  const ring = useAnimatedStyle(() => ({ opacity: atPortal() }));
  const inner = useAnimatedStyle(() => ({ transform: [{ scale: 1 - atPortal() * (4 / SIZE) }] }));

  // «Plus» trails the logo a beat behind and lands above it; the pill gives way to the header's own word at the end.
  const word = useAnimatedStyle(() => {
    const k = Math.max(0, Math.min(1, (t.get() - 0.08) / 0.92));
    const target = to.get().word;
    const arc = Math.sin(Math.PI * k) * 20;
    const cx = lerp(plan.wordFrom.x + plan.wordFrom.width / 2, target.x + target.width / 2, k);
    const cy = lerp(plan.wordFrom.y + plan.wordFrom.height / 2, target.y + target.height / 2, k) - arc;
    const end = open ? k : 1 - k;
    return { opacity: open ? 1 - Math.max(0, (k - 0.75) / 0.25) : Math.min(1, k / 0.25), transform: [{ translateX: cx - 22 }, { translateY: cy - 9 }, { scale: lerp(1, 0.9, end) }] };
  });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.abs, { backgroundColor: c.ivory }, veil]} />
      <Animated.View style={[styles.logo, logo]}>
        <Animated.View style={inner}><LiveBrandMark size={SIZE} /></Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, styles.ring, { borderColor: c.surface }, ring]} />
      </Animated.View>
      <Animated.View style={[styles.word, { backgroundColor: c.surface, borderColor: c.gold }, word]}>
        <Text maxFontSizeMultiplier={1} style={[styles.wordText, { color: c.goldInk }]}>Plus</Text>
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  abs: { position: "absolute" },
  logo: { position: "absolute", left: 0, top: 0, width: SIZE, height: SIZE, alignItems: "center", justifyContent: "center" },
  ring: { borderRadius: SIZE * 0.27, borderWidth: 2 },
  word: { position: "absolute", left: 0, top: 0, width: 44, height: 18, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth * 2, alignItems: "center", justifyContent: "center" },
  wordText: { fontFamily: font.wordmark, fontSize: 12, lineHeight: 15, letterSpacing: 1.4, writingDirection: "ltr", includeFontPadding: false },
});
