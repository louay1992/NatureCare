// The download button (owner's brief and reference video, 7 December 2026): a round button that saves a picture or a
// video on her phone and shows the whole journey in its own icon.
// - idle: a down arrow.
// - press: a ripple spreads from the button and it dips; the arrow lies down into a flat line (180 ms).
// - downloading: the line vibrates as a wave pinned at both ends, and a thin ring fills clockwise from the top with the
//   share received, its percentage in a small pill under the button. When the size is unknown the ring is a short arc
//   that turns instead, with no number.
// - ready (the web on a phone, when the browser needs a fresh tap to open its share sheet): the arrow stands again on a
//   filled button (brand on a page, light on the dark viewer), asking for that tap.
// - done: the wave flattens and the line bends into a check (success ink); after a moment the check unbends back into
//   the arrow.
// - failed: the wave flattens into a dash on a danger tint with a short shake; a tap tries again.
// The app owns the work and the state (`phase`, `progress`); the button only draws it and reports the haptics.
// Reduced motion: no ripple, wave, shake or turning arc; the shapes change at once and the ring still fills, because
// it says how far the download is.
import React, { useEffect, useRef } from "react";
import { Pressable, View } from "react-native";
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import { arrowPath, checkPath, downloadLabel, percentLabel, wavePath, type DownloadPhase } from "./download";
import type { HapticHandler } from "./haptics";
import { T, touch } from "./internal";
import { duration } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
const NEVER = ReduceMotion.Never;
const TWO_PI = Math.PI * 2;

export type { DownloadPhase } from "./download";

export function DownloadButton({ phase, progress, onPress, what, tone = "light", size = touch, onHaptic, testID }: {
  phase: DownloadPhase;
  /** The share received (0–1), or null while the file's size is unknown. */
  progress: number | null;
  onPress: () => void;
  /** What it saves, for its words: «الصورة» or «الفيديو». */
  what: string;
  /** "light" on a picture or a page (a surface disc); "dark" on the hero band or the full-screen viewer. */
  tone?: "light" | "dark";
  size?: number;
  onHaptic?: HapticHandler;
  testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const S = size;
  const c = S / 2, rr = S / 2 - 1.75, C = TWO_PI * rr;

  const collapse = useSharedValue(phase === "idle" || phase === "ready" ? 0 : 1);
  const amp = useSharedValue(0);
  const wave = useSharedValue(0);
  const tick = useSharedValue(phase === "done" ? 1 : 0);
  const fill = useSharedValue(0);
  const ringOn = useSharedValue(0);
  const spin = useSharedValue(0);
  const ripple = useSharedValue(1);
  const dip = useSharedValue(1);
  const shake = useSharedValue(0);
  const known = progress != null;
  const last = useRef(phase);

  // The shape: one path, redrawn on the UI thread from whichever stage it is in.
  const shape = useAnimatedProps(() => {
    const t = tick.get();
    if (t > 0.001) return { d: checkPath(t, S) };
    const k = collapse.get();
    if (k < 0.999) return { d: arrowPath(k, S) };
    return { d: wavePath(amp.get(), wave.get(), S) };
  });
  const ring = useAnimatedProps(() => ({ strokeDashoffset: C * (1 - fill.get()), opacity: ringOn.get() }));
  const turning = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.get()}deg` }] }));
  const press = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }, { scale: dip.get() }] }));
  const spread = useAnimatedStyle(() => ({ opacity: 0.32 * (1 - ripple.get()), transform: [{ scale: 0.7 + 0.8 * ripple.get() }] }));
  const pill = useAnimatedStyle(() => ({ opacity: ringOn.get() }));

  useEffect(() => {
    // A button mounted on a state already reached (the viewer opening on a saved picture) draws it without its haptic.
    const from = last.current;
    last.current = phase;
    const quick = (ms: number) => (reduced ? 0 : ms);
    cancelAnimation(wave);
    cancelAnimation(spin);
    if (phase === "downloading") {
      tick.set(withTiming(0, { duration: quick(120), reduceMotion: NEVER }));
      collapse.set(withTiming(1, { duration: quick(180), easing: EASE_OUT, reduceMotion: NEVER }));
      amp.set(reduced ? 0 : withDelay(160, withTiming(1, { duration: 220, easing: EASE_OUT, reduceMotion: NEVER })));
      if (!reduced) {
        wave.set(0);
        wave.set(withRepeat(withTiming(TWO_PI, { duration: 900, easing: Easing.linear, reduceMotion: NEVER }), -1, false));
      }
      ringOn.set(withTiming(1, { duration: quick(160), reduceMotion: NEVER }));
      if (from !== "downloading") fill.set(0);
      return;
    }
    amp.set(withTiming(0, { duration: quick(150), easing: EASE_OUT, reduceMotion: NEVER }));
    spin.set(0);
    if (phase === "done") {
      if (from !== phase) onHaptic?.("success");
      fill.set(withTiming(1, { duration: quick(140), reduceMotion: NEVER }));
      ringOn.set(withDelay(quick(260), withTiming(0, { duration: quick(240), reduceMotion: NEVER })));
      collapse.set(1);
      tick.set(withDelay(quick(140), withTiming(1, { duration: quick(260), easing: EASE_OUT, reduceMotion: NEVER })));
      return;
    }
    if (phase === "failed") {
      if (from !== phase) onHaptic?.("error");
      ringOn.set(withTiming(0, { duration: quick(160), reduceMotion: NEVER }));
      tick.set(0);
      collapse.set(withTiming(1, { duration: quick(160), easing: EASE_OUT, reduceMotion: NEVER }));
      if (!reduced) shake.set(withSequence(...[-3, 3, -2, 2, 0].map((x) => withTiming(x, { duration: 45, reduceMotion: NEVER }))));
      return;
    }
    // idle or ready: the arrow again. Coming back from the check, it unbends first, then stands up.
    ringOn.set(withTiming(phase === "ready" ? 1 : 0, { duration: quick(180), reduceMotion: NEVER }));
    if (phase === "ready") fill.set(1);
    const unbend = from === "done" ? quick(200) : 0;
    tick.set(withTiming(0, { duration: unbend, easing: EASE_IN_OUT, reduceMotion: NEVER }));
    collapse.set(withDelay(unbend, withTiming(0, { duration: quick(220), easing: EASE_OUT, reduceMotion: NEVER })));
    if (phase === "ready" && from !== phase) onHaptic?.("light");
    // The shared values are stable; the effect follows the phase (and Reduce Motion) only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, reduced]);

  // The ring: the share received, or a turning arc while the size is unknown.
  useEffect(() => {
    if (phase !== "downloading") return;
    if (known) {
      cancelAnimation(spin);
      spin.set(0);
      fill.set(withTiming(progress ?? 0, { duration: reduced ? 0 : 200, easing: EASE_OUT, reduceMotion: NEVER }));
    } else {
      fill.set(0.26);
      if (!reduced) spin.set(withRepeat(withTiming(360, { duration: 1000, easing: Easing.linear, reduceMotion: NEVER }), -1, false));
    }
  }, [phase, known, progress, reduced, fill, spin]);

  const pressIn = () => {
    if (phase === "downloading") return;
    dip.set(withTiming(0.94, { duration: reduced ? 0 : duration.press, easing: EASE_OUT, reduceMotion: NEVER }));
    if (!reduced) { ripple.set(0); ripple.set(withTiming(1, { duration: 420, easing: EASE_OUT, reduceMotion: NEVER })); }
  };
  const pressOut = () => dip.set(withTiming(1, { duration: reduced ? 0 : duration.feedback, easing: EASE_OUT, reduceMotion: NEVER }));
  const tap = () => {
    if (phase === "downloading") return;
    onHaptic?.("light");
    onPress();
  };

  const dark = tone === "dark";
  const failed = phase === "failed", done = phase === "done", ready = phase === "ready";
  const disc = failed ? (dark ? theme.danger : theme.dangerSoft)
    : ready ? (dark ? theme.onHero : theme.brandFill ?? theme.brand)
    : done ? (dark ? "rgba(255,255,255,0.22)" : theme.successSoft)
    : dark ? "rgba(255,255,255,0.14)" : theme.surface;
  const ink = failed ? (dark ? theme.onHero : theme.danger)
    : ready ? (dark ? theme.heroFrom : theme.onBrand)
    : done ? (dark ? theme.onHero : theme.success)
    : dark ? theme.onHero : theme.ink;
  const ringInk = ready && !dark ? theme.onBrand : dark ? theme.onHero : theme.brand;
  const label = downloadLabel(phase, progress, what);
  const pct = known && phase === "downloading" ? percentLabel(progress ?? 0) : null;

  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityLiveRegion="polite"
      accessibilityState={{ busy: phase === "downloading" }}
      accessibilityValue={pct ? { min: 0, max: 100, now: Math.floor((progress ?? 0) * 100) } : undefined}
      onPress={tap} onPressIn={pressIn} onPressOut={pressOut} hitSlop={4} style={{ width: S, height: S }}>
      <Animated.View pointerEvents="none" style={[{ position: "absolute", width: S, height: S, borderRadius: S / 2, backgroundColor: dark ? theme.onHero : theme.brand }, spread]} />
      <Animated.View style={[{ width: S, height: S, borderRadius: S / 2, backgroundColor: disc, alignItems: "center", justifyContent: "center" }, press]}>
        <Animated.View pointerEvents="none" style={[{ position: "absolute", width: S, height: S }, turning]}>
          <Svg width={S} height={S} accessible={false}>
            <AnimatedCircle cx={c} cy={c} r={rr} fill="none" stroke={ringInk} strokeWidth={2.5} strokeLinecap="round"
              strokeDasharray={`${C} ${C}`} transform={`rotate(-90 ${c} ${c})`} animatedProps={ring} />
          </Svg>
        </Animated.View>
        <Svg width={S} height={S} accessible={false} pointerEvents="none">
          <AnimatedPath fill="none" stroke={ink} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" animatedProps={shape} />
        </Svg>
      </Animated.View>
      {pct && (
        <Animated.View pointerEvents="none" style={[{ position: "absolute", top: S + 4, left: -16, right: -16, alignItems: "center" }, pill]}>
          <View style={{ paddingHorizontal: 8, paddingVertical: 1, borderRadius: 999, backgroundColor: theme.scrim }}>
            <T size={12} bold fixed color={theme.onHero} testID={testID ? testID + "-percent" : undefined}
              style={{ fontVariant: ["tabular-nums"], writingDirection: "ltr" }}>{pct}</T>
          </View>
        </Animated.View>
      )}
    </Pressable>
  );
}
