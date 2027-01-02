// The way into NatureCare Plus and back out, carried by the mark itself (owner's brief 1.2 §6).
//
// Open (420 ms): an ivory circle rises from behind the flower where it is now and grows over the content (220 ms, a
// strong ease-out, so it answers the tap at once); Plus mounts under it once it covers the content, and the circle melts
// away (160 ms) only once Plus has laid out its header, so the old tab never shows through and Plus never pops in. The
// flower flies on a short arc into the Plus header, swaying toward where it goes like a leaf on the air (upright again as
// it lands, so its light matches the header's flower) and settling with a small swell in its last 200 ms; «PLUS» trails
// it a beat behind, straightening from its lean and from its arc round the flower letter by letter, and lands exactly on the header's word, which takes over in the same
// frame. On the way the flower's shadow fades out,
// since the header draws the flower (cut out and in relief, like the mark) without it.
// Close (360 ms): the circle first fades in over Plus (100 ms), Plus is removed under it, then it shrinks back into the
// mark's kept place while the flower flies home from the header (starting at once, so Back answers at once), swaying the
// other way, gets its shadow back and settles home with a light haptic tap (the haptics preference). The flight stays two frames past its landing with the mark already shown under it, so
// the hand-off never shows a frame with no mark.
// The circle is one round layer clipped to the app above the tab bar, its header included (so the flower never lands on
// the old title, and the header's own mark stays hidden for the whole flight), and only scaled and faded. The
// flight is drawn over the app (pointer events off): nothing waits for it, and Back on the way in returns the flower
// from where it is to the mark's kept place. Coordinates are the overlay's own (the app's root view). Reduced motion
// never flies (the shell crossfades instead).
import React, { useEffect, useImperativeHandle, useLayoutEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { LANDING_GRACE } from "@naturecare/ui/src/readableFade";
import { FLOWER_SHADE_DROP, FlowerShade, NatureCareFlower, PORTAL_FRAME, PORTAL_MOTION, PlusLetter, isLight, plusLayout, plusWordHeight, type MarkRelief, type Rect } from "@naturecare/ui";
import type { SharedValue } from "react-native-reanimated";
import { usePalette } from "../../../design/Theme";
import { usePlusRelief } from "./usePlusRelief";
import { useImpact } from "../../../design/Feedback";
import { EASE_OUT } from "../../../design/motion";
import { between, FLIGHT, flowerAt, landingBump, lerp, orbit, swayAt } from "./flight";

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
/** The floating word's capitals and its arc round the flower (PlusPortal draws it the same). */
export const WORD_CAP = 8.5;
export const WORD_ARC = PORTAL_FRAME.logo / 2 + PORTAL_FRAME.gap + PORTAL_FRAME.word / 2;
/** The flying word's drawn height: measured here, once, since a plain helper cannot run inside the animated style. */
const WORD_DRAWN = plusWordHeight(WORD_CAP);
/** The circle's motion (ms): growing over the content on the way in, melting away over Plus, fading in over Plus on the
 * way out (its shrink takes the rest of the close), and when Plus begins to rise as it melts. */
export const VEIL = { grow: 220, melt: 160, cover: 100, rise: 40 } as const;
/** The circle starts behind the flower at this share of the flower's width, so no disc shows around it. */
const VEIL_START = 0.4;

export const PortalFlight = React.forwardRef<FlightHandle, {
  plan: FlightPlan;
  onCovered: (id: number) => void;
  onLanded: (id: number, reversed: boolean) => void;
}>(function PortalFlight({ plan, onCovered, onLanded }, ref) {
  const c = usePalette();
  const relief = usePlusRelief();
  const dark = !isLight(c.surface);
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
  /** The landing settle's progress (0 → 1), in the flight's last moment. */
  const land = useSharedValue(0);
  const impact = useImpact();
  const from = useSharedValue({ logo: plan.logoFrom, word: plan.wordFrom });
  const to = useSharedValue({ logo: plan.logoTo, word: plan.wordTo });
  /** Steps done: the flower landed, the circle finished, Plus covered and laid out, the landing reported. */
  const flown = useSharedValue(0);
  const cleared = useSharedValue(0);
  const covered = useSharedValue(0);
  const ready = useSharedValue(0);
  const landed = useSharedValue(0);

  const finish = useRef(() => {});
  useLayoutEffect(() => {
    finish.current = () => {
      if (landed.get()) return;
      [t, grow, cover, shrink, melt, ret, land].forEach(cancelAnimation);
      landed.set(1);
      const reversed = !!back.get();
      if (!reversed && !covered.get()) { covered.set(1); onCovered(plan.id); }
      onLanded(plan.id, reversed);
    };
  });

  useEffect(() => {
    const ease = { easing: EASE_OUT, reduceMotion: ReduceMotion.Never };
    // Closing, the flower is home a moment before the surface has shrunk away (an ease-out's tail would creep after it).
    const fly = open ? total : total - FLIGHT.homeEarly;
    t.set(withTiming(1, { duration: fly, ...ease }, (finished) => {
      "worklet";
      if (finished) flown.set(1);
    }));
    land.set(withDelay(fly - FLIGHT.settleMs, withTiming(1, { duration: FLIGHT.settleMs, easing: Easing.linear, reduceMotion: ReduceMotion.Never })));
    // Home: a light tap as the flower settles into the mark's place (the haptics preference decides; never the only cue).
    const tap = open ? undefined : setTimeout(() => impact(), fly - FLIGHT.settleMs);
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
    // The covered screen and the finger's way are given back at `onLanded`: when the steps' ends are never told, the
    // flight is finished for her (as a tap would) once its whole time is over.
    const limit = setTimeout(() => finish.current(), total + VEIL.melt + LANDING_GRACE);
    return () => { clearTimeout(limit); clearTimeout(tap); [t, grow, cover, shrink, melt, ret, land].forEach(cancelAnimation); };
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

  useImperativeHandle(ref, () => ({
    retarget(logo, word) { to.set({ logo, word }); },
    placed() { ready.set(1); },
    reverse() {
      if (back.get() || !open || covered.get()) return;
      const k = t.get();
      const wordK = Math.max(0, Math.min(1, (k - 0.08) / 0.92));
      from.set({
        logo: between(plan.logoFrom, to.get().logo, k, FLIGHT.arc),
        word: between(plan.wordFrom, to.get().word, wordK, 20),
      });
      back.set(1);
      [t, grow, land].forEach(cancelAnimation);
      land.set(0);
      const ms = Math.max(140, total * Math.min(1, k + 0.2));
      grow.set(withTiming(0, { duration: ms, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }));
      ret.set(withTiming(1, { duration: ms, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }, (finished) => {
        "worklet";
        if (finished && !landed.get()) { landed.set(1); scheduleOnRN(onLanded, plan.id, true); }
      }));
    },
    current() {
      return flowerAt({ back: back.get(), k: t.get(), r: ret.get(), from: plan.logoFrom, to: to.get().logo, src: from.get().logo, home: plan.logoHome ?? plan.logoFrom });
    },
    finish() { finish.current(); },
  }), [plan.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // The circle: centred on the mark (its small end), big enough to cover the farthest corner, clipped to the app above
  // the tab bar (the big end). Only its scale and opacity move.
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

  // The flower moves as one 56 dp layer (translate, rotate and scale only) and lands at the header's size (the reverse on
  // the way back). Its shadow (the floating mark's) fades toward the header, which draws the flower without it. The style
  // reads every shared value itself: Reanimated follows only the values in a style's own closure, and a helper reading
  // them would leave the flower standing at the mark while «PLUS» flew alone.
  const logo = useAnimatedStyle(() => {
    const returning = back.get();
    const k = t.get();
    const dest = to.get().logo;
    const at = flowerAt({ back: returning, k, r: ret.get(), from: plan.logoFrom, to: dest, src: from.get().logo, home: plan.logoHome ?? plan.logoFrom });
    const dir = dest.x >= plan.logoFrom.x ? 1 : -1;
    // Back on the way in: the sway it had eases out as it returns, and it does not settle.
    const sway = returning ? swayAt(k, dir) * (1 - ret.get()) : swayAt(k, dir);
    const swell = returning ? 0 : landingBump(land.get());
    return {
      transform: [
        { translateX: at.x + at.width / 2 - SIZE / 2 }, { translateY: at.y + at.height / 2 - SIZE / 2 },
        { rotate: `${sway}deg` }, { scale: (at.width / SIZE) * (1 + swell) },
      ],
    };
  });
  const dressed = useAnimatedStyle(() => {
    if (back.get()) return { opacity: 1 };
    const k = t.get();
    return { opacity: open ? 1 - Math.max(0, Math.min(1, (k - 0.7) / 0.3)) : Math.min(1, k / 0.3) };
  });
  // «PLUS» trails the flower a beat behind, sliding round its rim, and lands exactly on the header's word (the header shows its own in the same
  // frame), so it never dips. It grows (or shrinks back) to the header word's size, measured by the drawing's height.
  const word = useAnimatedStyle(() => {
    const header = open ? to.get().word : plan.wordFrom;
    const compactScale = Math.min(1,(open ? plan.wordFrom : plan.wordTo).width / WORD_W);
    const size = Math.max(0.6, Math.min(2.4, header.height / WORD_DRAWN));
    if (back.get()) {
      const r = ret.get();
      const at = between(from.get().word, plan.wordHome ?? plan.wordFrom, r, 14);
      const startScale = lerp(compactScale, size, Math.max(0, Math.min(1, (t.get() - 0.08) / 0.92)));
      return { transform: [{ translateX: at.x + at.width / 2 - WORD_W / 2 }, { translateY: at.y + at.height / 2 - WORD_H / 2 }, { scale: lerp(startScale, Math.min(1,(plan.wordHome??plan.wordFrom).width/WORD_W), r) }] };
    }
    const flown = t.get();
    const k = Math.max(0, Math.min(1, (flown - 0.08) / 0.92));
    const dest = to.get();
    // It turns about the flower where the flower is now, so it slides round its rim and never crosses its leaves.
    const logo = between(plan.logoFrom, dest.logo, flown, FLIGHT.arc);
    const at = orbit({ fromWord: plan.wordFrom, fromLogo: plan.logoFrom, toWord: dest.word, toLogo: dest.logo, logo, k });
    const end = open ? k : 1 - k;
    return {
      transform: [
        { translateX: at.x - WORD_W / 2 }, { translateY: at.y - WORD_H / 2 },
        { rotate: `${open ? lerp(plan.wordTilt ?? 0, 0, Math.min(1, k * 1.6)) : 0}deg` }, { scale: lerp(compactScale, size, end) },
      ],
    };
  });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.clip, { left: big.x, top: big.y, width: big.width, height: big.height }]}>
        <Animated.View style={[styles.abs, { left: cx - D / 2, top: cy - D / 2, width: D, height: D, borderRadius: D / 2, backgroundColor: c.ivory }, veil]} />
      </View>
      <Animated.View style={[styles.logo, logo]}>
        <Animated.View style={[styles.abs, { left: 0, top: (FLOWER_SHADE_DROP * SIZE) / 56, width: SIZE, height: SIZE }, dressed]}>
          <FlowerShade size={SIZE} strength={dark ? 1.4 : 1} />
        </Animated.View>
        <NatureCareFlower size={SIZE} relief={relief.flower} />
      </Animated.View>
      <Animated.View style={[styles.word, word]}>
        {[0, 1, 2, 3].map((i) => (
          <FlightLetter key={i} index={i} open={open} t={t} back={back} ret={ret} relief={relief.word} dark={dark} halo={c.surface} />
        ))}
      </Animated.View>
    </View>
  );
});

/** One letter of the flying «PLUS»: it leaves the floating mark on the arc and straightens into the header's line (open),
 * or curves back onto the arc (close); Back on the way in curves it back as the word returns. Its style reads the
 * shared values itself, so it follows them every frame. */
function FlightLetter({ index, open, t, back, ret, relief, dark, halo }: {
  index: number; open: boolean; t: SharedValue<number>; back: SharedValue<number>; ret: SharedValue<number>; relief: MarkRelief["word"]; dark: boolean; halo: string;
}) {
  const style = useAnimatedStyle(() => {
    // The word straightens over the first part of its flight, so it reads as a line long before it lands.
    const k = Math.max(0, Math.min(1, ((t.get() - 0.08) / 0.92) * 1.4));
    const going = open ? 1 - k : k;
    const bend = back.get() ? going + (1 - going) * ret.get() : going;
    const pose = plusLayout(WORD_CAP, bend, WORD_ARC)[index];
    return { transform: [{ translateX: pose.x }, { translateY: pose.y }, { rotate: `${pose.rotate}deg` }] };
  });
  return (
    <Animated.View style={[styles.letter, style]}>
      <PlusLetter index={index} cap={WORD_CAP} relief={relief} dark={dark} halo={halo} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  abs: { position: "absolute" },
  clip: { position: "absolute", overflow: "hidden" },
  logo: { position: "absolute", left: 0, top: 0, width: SIZE, height: SIZE, alignItems: "center", justifyContent: "center" },
  word: { position: "absolute", left: 0, top: 0, width: WORD_W, height: WORD_H },
  letter: { position: "absolute", left: WORD_W / 2, top: WORD_H / 2, width: 0, height: 0 },
});
