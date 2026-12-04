// The way into NatureCare Plus and back out, carried by the mark itself (owner's brief 1.2 §6).
//
// Open (420 ms): an ivory circle rises from behind the flower where it is now and grows over the content (260 ms, a
// strong ease-out, so it answers the tap at once); Plus mounts under it once it covers the content, and the circle melts
// away (160 ms) only once Plus has laid out its header, so the old tab never shows through and Plus never pops in. The
// flower flies on a short arc into the Plus header and «PLUS» trails it a beat behind (straightening from its lean) and
// lands exactly on the header's word, which takes over in the same frame. On the way the flower's backing and shadow
// fade out, since the header draws the flower without them.
// Close (360 ms): the circle first fades in over Plus (100 ms), Plus is removed under it, then it shrinks back into the
// mark's kept place while the flower flies home from the header (starting at once, so Back answers at once) and gets
// its backing and shadow back. The flight stays two frames past its landing with the mark already shown under it, so
// the hand-off never shows a frame with no mark.
// The circle is one round layer clipped to the content and only scaled and faded (no size or corner animation). The
// flight is drawn over the app (pointer events off): nothing waits for it, and Back on the way in returns the flower
// from where it is to the mark's kept place. Coordinates are the overlay's own (the app's root view). Reduced motion
// never flies (the shell crossfades instead).
import React, { useEffect, useImperativeHandle } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, ReduceMotion, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { NatureCareFlower, PORTAL_FRAME, PORTAL_MOTION, PlusWord, isLight, plusWordHeight, type Rect } from "@naturecare/ui";
import { usePalette } from "../../../design/Theme";
import { EASE_OUT } from "../../../design/motion";

export type FlightPlan = {
  id: number;
  dir: "open" | "close";
  logoFrom: Rect; logoTo: Rect;
  wordFrom: Rect; wordTo: Rect;
  veilFrom: Rect; veilTo: Rect;
  /** Open: «PLUS»'s lean where she tapped it (it straightens on the way). */
  wordTilt?: number;
  /** Open: the mark's kept place and its word, where Back on the way in returns the flower. */
  logoHome?: Rect; wordHome?: Rect;
};
export type FlightHandle = {
  /** A new landing place measured mid-flight (the Plus header laid out): the rest of the flight heads there. */
  retarget(logoTo: Rect, wordTo: Rect): void;
  /** Plus has laid out under the circle: it may melt away. */
  placed(): void;
  /** Back during the way in: the flower returns from where it is to the mark's kept place. */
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
/** The flying word's drawn height: measured here, once, since a plain helper cannot run inside the animated style. */
const WORD_DRAWN = plusWordHeight(WORD_CAP);
/** The circle's motion (ms): growing over the content on the way in, melting away over Plus, fading in over Plus on the
 * way out. Its shrink takes the rest of the close. */
export const VEIL = { grow: 260, melt: 160, cover: 100 } as const;
/** The circle starts behind the flower at this share of the flower's width, so no disc shows around it. */
const VEIL_START = 0.4;

export const PortalFlight = React.forwardRef<FlightHandle, {
  plan: FlightPlan;
  onCovered: (id: number) => void;
  onLanded: (id: number, reversed: boolean) => void;
}>(function PortalFlight({ plan, onCovered, onLanded }, ref) {
  const c = usePalette();
  const open = plan.dir === "open";
  const total = open ? PORTAL_MOTION.open : PORTAL_MOTION.close;
  /** The flower's progress (0 → 1), and the circle's: grow (open) or cover then shrink (close), and melt (open). */
  const t = useSharedValue(0);
  const grow = useSharedValue(0);
  const cover = useSharedValue(0);
  const shrink = useSharedValue(0);
  const melt = useSharedValue(0);
  /** Back on the way in: the return's progress, from where the flower and the word were. */
  const back = useSharedValue(0);
  const ret = useSharedValue(0);
  const from = useSharedValue({ logo: plan.logoFrom, word: plan.wordFrom });
  const to = useSharedValue({ logo: plan.logoTo, word: plan.wordTo });
  /** Steps done: the flower landed, the circle finished, Plus covered and laid out, the landing reported. */
  const flown = useSharedValue(0);
  const cleared = useSharedValue(0);
  const covered = useSharedValue(0);
  const ready = useSharedValue(0);
  const landed = useSharedValue(0);

  useEffect(() => {
    const ease = { easing: EASE_OUT, reduceMotion: ReduceMotion.Never };
    t.set(withTiming(1, { duration: total, ...ease }, (finished) => {
      "worklet";
      if (finished) flown.set(1);
    }));
    if (open) {
      grow.set(withTiming(1, { duration: VEIL.grow, ...ease }, (finished) => {
        "worklet";
        if (!finished) return;
        covered.set(1);
        scheduleOnRN(onCovered, plan.id);
      }));
    } else {
      cover.set(withTiming(1, { duration: VEIL.cover, ...ease }, (finished) => {
        "worklet";
        if (!finished) return;
        covered.set(1);
        scheduleOnRN(onCovered, plan.id);
        shrink.set(withTiming(1, { duration: total - VEIL.cover, ...ease }, (done) => {
          "worklet";
          if (done) cleared.set(1);
        }));
      }));
    }
    return () => { [t, grow, cover, shrink, melt, ret].forEach(cancelAnimation); };
  }, [plan.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // On the way in, the circle melts once Plus is under it and laid out (or once the flower has landed, at the latest).
  useAnimatedReaction(() => open && covered.get() === 1 && !back.get() && (ready.get() === 1 || flown.get() === 1), (go, was) => {
    if (!go || was) return;
    melt.set(withTiming(1, { duration: VEIL.melt, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }, (finished) => {
      "worklet";
      if (finished) cleared.set(1);
    }));
  });
  // Landed when both the flower and the circle are done.
  useAnimatedReaction(() => flown.get() === 1 && cleared.get() === 1, (done) => {
    if (!done || landed.get()) return;
    landed.set(1);
    scheduleOnRN(onLanded, plan.id, false);
  });

  const lerp = (a: number, b: number, k: number) => {
    "worklet";
    return a + (b - a) * k;
  };
  const between = (a: Rect, b: Rect, k: number, arc: number) => {
    "worklet";
    return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) - Math.sin(Math.PI * k) * arc, width: lerp(a.width, b.width, k), height: lerp(a.height, b.height, k) };
  };
  const logoNow = () => {
    "worklet";
    if (back.get()) return between(from.get().logo, plan.logoHome ?? plan.logoFrom, ret.get(), 18);
    return between(plan.logoFrom, to.get().logo, t.get(), 26);
  };

  useImperativeHandle(ref, () => ({
    retarget(logo, word) { to.set({ logo, word }); },
    placed() { ready.set(1); },
    reverse() {
      if (back.get() || !open || covered.get()) return;
      const k = t.get();
      const wordK = Math.max(0, Math.min(1, (k - 0.08) / 0.92));
      from.set({
        logo: between(plan.logoFrom, to.get().logo, k, 26),
        word: between(plan.wordFrom, to.get().word, wordK, 20),
      });
      back.set(1);
      [t, grow].forEach(cancelAnimation);
      const ms = Math.max(140, total * Math.min(1, k + 0.2));
      grow.set(withTiming(0, { duration: ms, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }));
      ret.set(withTiming(1, { duration: ms, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }, (finished) => {
        "worklet";
        if (finished && !landed.get()) { landed.set(1); scheduleOnRN(onLanded, plan.id, true); }
      }));
    },
    current() { return logoNow(); },
    finish() {
      [t, grow, cover, shrink, melt, ret].forEach(cancelAnimation);
      if (landed.get()) return;
      landed.set(1);
      const reversed = !!back.get();
      if (!reversed && !covered.get()) { covered.set(1); onCovered(plan.id); }
      onLanded(plan.id, reversed);
    },
  }), [plan.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // The circle: centred on the mark (its small end), big enough to cover the content's farthest corner, clipped to the
  // content (the big end). Only its scale and opacity move.
  const small = open ? plan.veilFrom : plan.veilTo;
  const big = open ? plan.veilTo : plan.veilFrom;
  const cx = small.x + small.width / 2 - big.x;
  const cy = small.y + small.height / 2 - big.y;
  const reach = Math.max(Math.hypot(cx, cy), Math.hypot(big.width - cx, cy), Math.hypot(cx, big.height - cy), Math.hypot(big.width - cx, big.height - cy));
  const D = Math.ceil(reach * 2 + 2);
  const s0 = (small.width * VEIL_START) / D;
  const veil = useAnimatedStyle(() => {
    if (open) {
      const g = grow.get();
      // It rises from behind the flower (the flower covers its first frames), so no disc ever shows around the mark.
      return { opacity: Math.min(1, g / 0.15) * (1 - melt.get()), transform: [{ scale: lerp(s0, 1, g) }] };
    }
    const k = shrink.get();
    return { opacity: cover.get() * (k < 0.8 ? 1 : 1 - (k - 0.8) / 0.2), transform: [{ scale: lerp(1, s0, k) }] };
  });

  // The flower moves as one 56 dp layer (translate and scale only) and lands at the header's size (the reverse on the
  // way back). Its backing and shadow (the floating mark's) fade toward the header, which draws the bare flower.
  const logo = useAnimatedStyle(() => {
    const at = logoNow();
    return { transform: [{ translateX: at.x + at.width / 2 - SIZE / 2 }, { translateY: at.y + at.height / 2 - SIZE / 2 }, { scale: at.width / SIZE }] };
  });
  const dressed = useAnimatedStyle(() => {
    if (back.get()) return { opacity: 1 };
    const k = t.get();
    return { opacity: open ? 1 - Math.max(0, Math.min(1, (k - 0.7) / 0.3)) : Math.min(1, k / 0.3) };
  });
  // «PLUS» trails the flower a beat behind and lands exactly on the header's word (the header shows its own in the same
  // frame), so it never dips. It grows (or shrinks back) to the header word's size, measured by the drawing's height.
  const word = useAnimatedStyle(() => {
    const header = open ? to.get().word : plan.wordFrom;
    const size = Math.max(0.6, Math.min(2.4, header.height / WORD_DRAWN));
    if (back.get()) {
      const r = ret.get();
      const at = between(from.get().word, plan.wordHome ?? plan.wordFrom, r, 14);
      const startScale = lerp(1, size, Math.max(0, Math.min(1, (t.get() - 0.08) / 0.92)));
      return { transform: [{ translateX: at.x + at.width / 2 - WORD_W / 2 }, { translateY: at.y + at.height / 2 - WORD_H / 2 }, { scale: lerp(startScale, 1, r) }] };
    }
    const k = Math.max(0, Math.min(1, (t.get() - 0.08) / 0.92));
    const target = to.get().word;
    const at = between(plan.wordFrom, target, k, 20);
    const end = open ? k : 1 - k;
    return {
      transform: [
        { translateX: at.x + at.width / 2 - WORD_W / 2 }, { translateY: at.y + at.height / 2 - WORD_H / 2 },
        { rotate: `${open ? lerp(plan.wordTilt ?? 0, 0, Math.min(1, k * 1.6)) : 0}deg` }, { scale: lerp(1, size, end) },
      ],
    };
  });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.clip, { left: big.x, top: big.y, width: big.width, height: big.height }]}>
        <Animated.View style={[styles.abs, { left: cx - D / 2, top: cy - D / 2, width: D, height: D, borderRadius: D / 2, backgroundColor: c.ivory }, veil]} />
      </View>
      <Animated.View style={[styles.logo, logo]}>
        <Animated.View style={[StyleSheet.absoluteFill, dressed]}>
          <NatureCareFlower size={SIZE} backing={c.surface} shade={isLight(c.surface) ? 1 : 1.4} />
        </Animated.View>
        <NatureCareFlower size={SIZE} backing={null} />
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
