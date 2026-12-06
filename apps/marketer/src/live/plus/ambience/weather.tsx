// Snow and heavy rain over the whole membership card, behind its content. The flakes, drops and ripples come from the
// shared fields (packages/naturecare-ui/src/ambience/core.js), which the console's preview draws the same way. One clock
// (a frame callback) drives them all on the UI thread; it stops entirely while the card is off screen, covered, or the
// app is in the background, and never starts with reduced motion (a still frame of the same weather shows instead).
// - Snow: small round white flakes of varied size and speed with a slight drift, nearer flakes larger and faster, a thin
//   white trace at both bottom corners.
// - Rain: thin slanted lines in one direction, nearer drops longer and faster, short ripples at the bottom edge, a calm
//   cool light. Silent.
// - Behind her name (the start side, top) the weather thins out, so the name always reads first.
// - It starts once Plus has settled (AmbienceLayer's gate): the field mounts then, and fades in over 700 ms as it starts
//   to fall. When the rank badge plays mid-visit the field fades out (180 ms) rather than freezing in sight, and fades back
//   in afterwards. Scrolled away or covered, it holds its frame.
// What it costs, without end while she looks at the card (WEATHER_COUNTS and the endless motion are the owner's choice):
// - The clock steps at most once per 60-Hz frame for rain (a 90-Hz display keeps every frame, 120 Hz every second one)
//   and 30 times a second for snow, which falls at 9–29 pt/s; each step re-runs one small worklet per flake or drop.
// - The fade and the night's softer light are folded into each flake's own opacity: no container ever stays translucent
//   (on iOS a translucent container over moving children is drawn offscreen on every frame).
// - On a phone a drop's constant slant is a static style of its own (an inner view), so each frame sends only its
//   position. On the web the slant stays in the drop's one transform string (one element per drop: measured lighter
//   there than a second element, and than promoting every drop to its own compositor layer).
import React, { memo, useCallback, useEffect, useMemo, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { useAnimatedStyle, useFrameCallback, useSharedValue, type FrameInfo, type SharedValue } from "react-native-reanimated";
import {
  dropAt, flakeAt, RAIN_ANGLE, RAIN_COLOR, RAIN_LIGHT, rainDrops, rippleAt, SNOW_COLOR, snowFlakes, snowTrace, STILL_AT, WEATHER_COUNTS,
  type Drop, type Flake,
} from "@naturecare/ui/src/ambience";
import { accumulate, RAIN_STEP_MS, SNOW_STEP_MS } from "./plan";

export type WeatherProps = {
  kind: "snow" | "rain";
  intensity: 1 | 2 | 3;
  /** It may fall now (Plus has settled, the card is in view, nothing covers it, the rank is not playing). */
  running: boolean;
  reduced: boolean;
  night: boolean;
  /** The rank badge plays over a field already shown: it fades out instead of freezing in sight. */
  veiled?: boolean;
  /** It may mount (it first does a moment before it starts to fall); defaults to `running`. */
  armed?: boolean;
};

const FADE_IN_MS = 700;
const FADE_OUT_MS = 180;
/** The night theme softens the weather by this much (in each view's own opacity). */
const NIGHT = 0.9;
const WEB = Platform.OS === "web";

/** The fade's curve (ease in-out), from its linear level. */
function shown(level: number) {
  "worklet";
  return level < 0.5 ? 2 * level * level : 1 - Math.pow(-2 * level + 2, 2) / 2;
}

function useClock(kind: WeatherProps["kind"], running: boolean, veiled: boolean, reduced: boolean) {
  const clock = useSharedValue(STILL_AT);
  /** The fade's level, 0 → 1, moved with the clock (so the fade adds no updates of its own). */
  const level = useSharedValue(reduced ? 1 : 0);
  /** +1 fading in (or falling), −1 fading out. */
  const dir = useSharedValue(1);
  const waited = useSharedValue(0);
  const step = kind === "snow" ? SNOW_STEP_MS : RAIN_STEP_MS;
  // Stable: registered once per kind, never again on a re-render.
  const tick = useCallback((info: FrameInfo) => {
    "worklet";
    const a = accumulate(waited.get(), info.timeSincePreviousFrame);
    if (a < step) {
      waited.set(a);
      return;
    }
    waited.set(0);
    const lv = level.get();
    if (dir.get() > 0) {
      if (lv < 1) level.set(Math.min(1, lv + a / FADE_IN_MS));
    } else {
      if (lv <= 0) return;
      level.set(Math.max(0, lv - a / FADE_OUT_MS));
    }
    clock.set(clock.get() + a / 1000);
  }, [step, waited, level, dir, clock]);
  const frame = useFrameCallback(tick, false);
  useEffect(() => {
    if (reduced) {
      frame.setActive(false);
      level.set(1);
      return;
    }
    if (running) {
      dir.set(1);
      frame.setActive(true);
      return;
    }
    if (veiled && level.get() > 0) {
      dir.set(-1);
      frame.setActive(true);
      const timer = setTimeout(() => frame.setActive(false), FADE_OUT_MS + 60);
      return () => clearTimeout(timer);
    }
    frame.setActive(false);
  }, [running, veiled, reduced]); // eslint-disable-line react-hooks/exhaustive-deps -- the frame callback and shared values are stable
  useEffect(() => () => frame.setActive(false), []); // eslint-disable-line react-hooks/exhaustive-deps
  return { clock, level };
}

type Common = { clock: SharedValue<number>; level: SharedValue<number>; w: number; h: number; k: number };

function SnowFlake({ f, clock, level, w, h, k }: Common & { f: Flake }) {
  const half = f.size / 2;
  const style = useAnimatedStyle(() => {
    const r = flakeAt(f, clock.value, w, h);
    const opacity = r[2] * shown(level.value) * k;
    return WEB
      ? { opacity, transform: `translate(${(r[0] - half).toFixed(2)}px, ${(r[1] - half).toFixed(2)}px)` }
      : { opacity, transform: [{ translateX: r[0] - half }, { translateY: r[1] - half }] };
  });
  return <Animated.View style={[{ position: "absolute", left: 0, top: 0, width: f.size, height: f.size, borderRadius: half, backgroundColor: SNOW_COLOR }, style]} />;
}

function RainDrop({ d, clock, level, w, h, k }: Common & { d: Drop }) {
  const style = useAnimatedStyle(() => {
    const r = dropAt(d, clock.value, w, h);
    const opacity = r[2] * shown(level.value) * k;
    return WEB
      ? { opacity, transform: `translate(${r[0].toFixed(2)}px, ${r[1].toFixed(2)}px) rotate(${RAIN_ANGLE}deg)` }
      : { opacity, transform: [{ translateX: r[0] }, { translateY: r[1] }] };
  });
  const box = { position: "absolute" as const, left: 0, top: 0, width: d.width, height: d.len };
  if (WEB) return <Animated.View style={[box, { borderRadius: d.width, backgroundColor: RAIN_COLOR }, style]} />;
  // The slant is the inner view's own static transform, about the drop's centre as before: only the position moves.
  return (
    <Animated.View style={[box, style]}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: d.width, backgroundColor: RAIN_COLOR, transform: [{ rotate: `${RAIN_ANGLE}deg` }] }]} />
    </Animated.View>
  );
}

function Ripple({ i, clock, level, w, h, k }: Common & { i: number }) {
  const style = useAnimatedStyle(() => {
    const r = rippleAt(i, clock.value, w, h);
    const opacity = r[4] * shown(level.value) * k;
    return WEB
      ? { opacity, transform: `translate(${r[0].toFixed(2)}px, ${r[1].toFixed(2)}px) scale(${r[2].toFixed(4)}, ${r[3].toFixed(4)})` }
      : { opacity, transform: [{ translateX: r[0] }, { translateY: r[1] }, { scaleX: r[2] }, { scaleY: r[3] }] };
  });
  return <Animated.View style={[{ position: "absolute", left: 0, top: 0, width: 14, height: 4, borderRadius: 7, borderWidth: 1, borderColor: RAIN_COLOR }, style]} />;
}

/** RAIN_LIGHT with the night's softer light folded into its alpha. */
const softened = (colors: readonly string[], k: number) =>
  colors.map((c) => c.replace(/rgba\(([^,]+),([^,]+),([^,]+),\s*([0-9.]+)\)/, (_, r, g, b, a) => `rgba(${r},${g},${b},${+(Number(a) * k).toFixed(4)})`)) as [string, string];

const Field = memo(function Field({ kind, intensity, running, veiled = false, reduced, night, w, h }: Omit<WeatherProps, "armed"> & { w: number; h: number }) {
  const { clock, level } = useClock(kind, running, veiled, reduced);
  const k = night ? NIGHT : 1;
  const flakes = useMemo(() => (kind === "snow" ? snowFlakes(intensity) : []), [kind, intensity]);
  const drops = useMemo(() => (kind === "rain" ? rainDrops(intensity) : []), [kind, intensity]);
  const light = useMemo(() => softened(RAIN_LIGHT, k), [k]);
  const trace = useMemo(() => (kind === "snow" ? snowTrace(w) : []), [kind, w]);
  // The still parts (the light, the trace) fade with the field; at rest their wrapper is exactly opaque.
  const fadeStyle = useAnimatedStyle(() => ({ opacity: shown(level.value) }));
  const common = { clock, level, w, h, k };
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {kind === "rain" && (
        <Animated.View style={[StyleSheet.absoluteFill, fadeStyle]}>
          <LinearGradient colors={light} style={StyleSheet.absoluteFill} />
        </Animated.View>
      )}
      {flakes.map((f, i) => <SnowFlake key={i} f={f} {...common} />)}
      {drops.map((d, i) => <RainDrop key={i} d={d} {...common} />)}
      {kind === "rain" && Array.from({ length: WEATHER_COUNTS.ripples[intensity] }, (_, i) => <Ripple key={i} i={i} {...common} />)}
      {kind === "snow" && (
        <Animated.View style={[{ position: "absolute", left: 0, bottom: 0, width: w, height: 10 }, fadeStyle]}>
          <Svg width={w} height={10} viewBox={`0 0 ${w} 10`}>
            {trace.map((t, i) => <Path key={i} d={t.d} fill={SNOW_COLOR} opacity={t.opacity * k} />)}
          </Svg>
        </Animated.View>
      )}
    </View>
  );
});

/** The weather over the whole card, measured once it has a size, mounted once it may first fall (or at once as a still
 * frame with reduced motion). Decorative: hidden from accessibility, no touch. */
export const Weather = memo(function Weather(props: WeatherProps) {
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  // Mounted the first time it may fall: its views never land inside the screen's arrival or its first data.
  const may = props.armed ?? props.running;
  const [armed, setArmed] = useState(may);
  if (may && !armed) setArmed(true);
  return (
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden
      testID={`ambience-weather-${props.kind}`} style={StyleSheet.absoluteFill} onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setBox((old) => (old && Math.abs(old.w - width) < 1 && Math.abs(old.h - height) < 1 ? old : { w: width, h: height }));
      }}>
      {box && box.w > 0 && (armed || props.reduced) && (
        <Field kind={props.kind} intensity={props.intensity} running={props.running} veiled={props.veiled} reduced={props.reduced} night={props.night} w={box.w} h={box.h} />
      )}
    </View>
  );
});
