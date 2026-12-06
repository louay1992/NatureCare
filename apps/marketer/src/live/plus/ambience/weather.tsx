// Snow and heavy rain over the whole membership card, behind its content. The flakes, drops and ripples come from the
// shared fields (packages/naturecare-ui/src/ambience/core.js), which the console's preview draws the same way. One clock
// (a frame callback) drives them all on the UI thread; it stops entirely while the card is off screen, covered, or the
// app is in the background, and never starts with reduced motion (a still frame of the same weather shows instead).
// - Snow: small round white flakes of varied size and speed with a slight drift, nearer flakes larger and faster, a thin
//   white trace at both bottom corners.
// - Rain: thin slanted lines in one direction, nearer drops longer and faster, short ripples at the bottom edge, a calm
//   cool light. Silent.
// - Behind her name (the start side, top) the weather thins out, so the name always reads first.
import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { useAnimatedStyle, useFrameCallback, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import {
  dropAt, flakeAt, RAIN_ANGLE, RAIN_COLOR, RAIN_LIGHT, rainDrops, rippleAt, SNOW_COLOR, snowFlakes, snowTrace, STILL_AT, WEATHER_COUNTS,
  type Drop, type Flake,
} from "@naturecare/ui/src/ambience";

export type WeatherProps = { kind: "snow" | "rain"; intensity: 1 | 2 | 3; running: boolean; reduced: boolean; night: boolean };

function useClock(running: boolean, reduced: boolean) {
  const clock = useSharedValue(STILL_AT);
  const fade = useSharedValue(reduced ? 1 : 0);
  const frame = useFrameCallback((info) => {
    clock.value += Math.min(64, info.timeSincePreviousFrame ?? 16) / 1000;
  }, false);
  useEffect(() => {
    const go = running && !reduced;
    frame.setActive(go);
    if (go) fade.set(withTiming(1, { duration: 700 }));
    else if (reduced) fade.set(1);
  }, [running, reduced]); // eslint-disable-line react-hooks/exhaustive-deps -- the frame callback and shared values are stable
  useEffect(() => () => frame.setActive(false), []); // eslint-disable-line react-hooks/exhaustive-deps
  return { clock, fade };
}

function SnowFlake({ f, clock, w, h }: { f: Flake; clock: SharedValue<number>; w: number; h: number }) {
  const style = useAnimatedStyle(() => {
    const [x, y, opacity] = flakeAt(f, clock.value, w, h);
    return { opacity, transform: [{ translateX: x - f.size / 2 }, { translateY: y - f.size / 2 }] };
  });
  return <Animated.View style={[{ position: "absolute", left: 0, top: 0, width: f.size, height: f.size, borderRadius: f.size / 2, backgroundColor: SNOW_COLOR }, style]} />;
}

function RainDrop({ d, clock, w, h }: { d: Drop; clock: SharedValue<number>; w: number; h: number }) {
  const style = useAnimatedStyle(() => {
    const [x, y, opacity] = dropAt(d, clock.value, w, h);
    return { opacity, transform: [{ translateX: x }, { translateY: y }, { rotate: `${RAIN_ANGLE}deg` }] };
  });
  return <Animated.View style={[{ position: "absolute", left: 0, top: 0, width: d.width, height: d.len, borderRadius: d.width, backgroundColor: RAIN_COLOR }, style]} />;
}

function Ripple({ i, clock, w, h }: { i: number; clock: SharedValue<number>; w: number; h: number }) {
  const style = useAnimatedStyle(() => {
    const [x, y, sx, sy, opacity] = rippleAt(i, clock.value, w, h);
    return { opacity, transform: [{ translateX: x }, { translateY: y }, { scaleX: sx }, { scaleY: sy }] };
  });
  return <Animated.View style={[{ position: "absolute", left: 0, top: 0, width: 14, height: 4, borderRadius: 7, borderWidth: 1, borderColor: RAIN_COLOR }, style]} />;
}

function Field({ kind, intensity, running, reduced, night, w, h }: WeatherProps & { w: number; h: number }) {
  const { clock, fade } = useClock(running, reduced);
  const flakes = useMemo(() => (kind === "snow" ? snowFlakes(intensity) : []), [kind, intensity]);
  const drops = useMemo(() => (kind === "rain" ? rainDrops(intensity) : []), [kind, intensity]);
  const shownStyle = useAnimatedStyle(() => ({ opacity: fade.value * (night ? 0.9 : 1) }));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, shownStyle]}>
      {kind === "rain" && <LinearGradient colors={RAIN_LIGHT} style={StyleSheet.absoluteFill} />}
      {flakes.map((f, i) => <SnowFlake key={i} f={f} clock={clock} w={w} h={h} />)}
      {drops.map((d, i) => <RainDrop key={i} d={d} clock={clock} w={w} h={h} />)}
      {kind === "rain" && Array.from({ length: WEATHER_COUNTS.ripples[intensity] }, (_, i) => <Ripple key={i} i={i} clock={clock} w={w} h={h} />)}
      {kind === "snow" && (
        <Svg width={w} height={10} viewBox={`0 0 ${w} 10`} style={{ position: "absolute", left: 0, bottom: 0 }}>
          {snowTrace(w).map((t, i) => <Path key={i} d={t.d} fill={SNOW_COLOR} opacity={t.opacity} />)}
        </Svg>
      )}
    </Animated.View>
  );
}

/** The weather over the whole card, measured once it has a size. Decorative: hidden from accessibility, no touch. */
export function Weather(props: WeatherProps) {
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  return (
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden
      testID={`ambience-weather-${props.kind}`} style={StyleSheet.absoluteFill} onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setBox((old) => (old && Math.abs(old.w - width) < 1 && Math.abs(old.h - height) < 1 ? old : { w: width, h: height }));
      }}>
      {box && box.w > 0 && <Field {...props} w={box.w} h={box.h} />}
    </View>
  );
}
