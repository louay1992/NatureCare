// A goal's track in two parts that never share a look: what was confirmed is a solid fill growing from the right (RTL),
// and what is only expected follows it as a lighter, hatched stretch, because it can still be cancelled or returned.
// Milestones stand on the track as small rings (25 / 50 / 75 / 100 by default); a ring fills when the confirmed part
// reaches it, and the last one fills in gold. It is announced as one progress bar whose value is the confirmed part
// only; the label (written by the app) says the expected part in its own sentence.
//
// Motion (development plan §8):
//  - the fill and the hatched stretch glide to a new value together in 360ms ease-out, from wherever they are (a value
//    arriving mid-way retargets); a delivery therefore reads as the fill growing over where the hatching stood.
//  - a ring fills (opacity, scale 0.8 → 1, 180ms) as the fill reaches it; a ring already passed is simply drawn filled.
//  - the first paint is drawn in place: nothing grows from zero because the bar was mounted again.
//  - reduced motion: every value is shown at once.
// The moving parts are absolute and childless (the fill, and a cover over the rest of the track), so animating their
// width re-lays out nothing else and keeps the rounded ends a scale would smear.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";

const clamp = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0);
const DEFAULT_MARKS = [0.25, 0.5, 0.75, 1];
export const goalBarTiming = { bar: 360, mark: 180 } as const;

/** Diagonal lines over `width` × `height`, 45° and `gap` apart: the hatching of anything that is only expected. */
function hatchPath(width: number, height: number, gap: number) {
  let d = "";
  for (let x = -height; x < width + gap; x += gap) d += `M${x} ${height}L${x + height} 0`;
  return d;
}

/** A small hatched swatch: the legend of the expected part, and the mark of an amount that waits for delivery. */
export function HatchSwatch({ width = 16, height = 10, radius = 3, style }: { width?: number; height?: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const theme = useUITheme();
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden
      style={[{ width, height, borderRadius: radius, overflow: "hidden", backgroundColor: theme.brandSoft, borderWidth: 1, borderColor: theme.brand }, style]}>
      <Svg width={width} height={height}><Path d={hatchPath(width, height, 5)} stroke={theme.brand} strokeWidth={1.2} opacity={0.75} /></Svg>
    </View>
  );
}

export type GoalBarProps = {
  /** The confirmed part of the target, 0–1: the solid fill. */
  confirmed: number;
  /** The expected part, 0–1, drawn after the fill and clipped to what is left of the track. */
  expected?: number;
  /** What a screen reader hears: the confirmed value and the target, with the expected part in its own sentence. */
  label: string;
  /** The announced value (0–100), the confirmed part only. Defaults to the fill, rounded down. */
  percent?: number;
  /** Milestones as fractions of the target; pass an empty list for a bare bar. */
  marks?: readonly number[];
  /** Track height; the rings stand a little taller. */
  height?: number;
  /** A goal at rest (paused): the fill is dimmed, the figures stay. */
  resting?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

export function GoalBar({ confirmed, expected = 0, label, percent, marks = DEFAULT_MARKS, height = 10, resting = false, testID, style }: GoalBarProps) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const done = clamp(confirmed);
  const waiting = Math.min(clamp(expected), 1 - done);
  const ring = marks.length ? height + 6 : 0;
  const [width, setWidth] = useState(0);
  const fill = useRef(new Animated.Value(done)).current;
  const rest = useRef(new Animated.Value(1 - done - waiting)).current;
  // One value per ring: 1 when the confirmed part has reached it.
  const lit = useRef(marks.map((mark) => new Animated.Value(done >= mark ? 1 : 0))).current;
  const shown = useRef(done);
  useEffect(() => {
    const from = shown.current;
    shown.current = done;
    if (reduced) {
      fill.setValue(done);
      rest.setValue(1 - done - waiting);
      lit.forEach((value, i) => value.setValue(done >= marks[i] ? 1 : 0));
      return;
    }
    const run = Animated.parallel([
      Animated.timing(fill, { toValue: done, duration: goalBarTiming.bar, easing: ease.out, useNativeDriver: false }),
      Animated.timing(rest, { toValue: 1 - done - waiting, duration: goalBarTiming.bar, easing: ease.out, useNativeDriver: false }),
      ...lit.map((value, i) => {
        const on = done >= marks[i];
        // A ring fills as the fill reaches it: the curve is front-loaded, so it gets there in the first half.
        const reach = on && done > from && marks[i] > from ? ((marks[i] - from) / (done - from)) * goalBarTiming.bar * 0.5 : 0;
        return Animated.timing(value, { toValue: on ? 1 : 0, delay: reach, duration: on ? goalBarTiming.mark : 120, easing: ease.out, useNativeDriver: native });
      }),
    ]);
    run.start();
    return () => run.stop();
    // The marks are a fixed list for the life of a bar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, waiting, reduced, fill, rest, lit]);
  const hatch = useMemo(() => (width > 0 ? hatchPath(width, height, 6) : ""), [width, height]);
  // The announced value is the confirmed part only (the web reads the aria-value props, Android the value object).
  const now = Math.max(0, Math.min(100, Math.floor(percent ?? done * 100)));
  const percentWidth = (value: Animated.Value) => value.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });
  return (
    <View testID={testID} accessible accessibilityRole="progressbar" accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now }} aria-valuemin={0} aria-valuemax={100} aria-valuenow={now}
      style={[{ height: Math.max(height, ring), justifyContent: "center", paddingHorizontal: ring / 2 }, style]}>
      <View onLayout={(event) => setWidth(Math.ceil(event.nativeEvent.layout.width))}
        style={{ height, borderRadius: height / 2, overflow: "hidden", backgroundColor: theme.brandSoft }}>
        {/* The hatching lies under the whole track; the fill (from the right) and the cover (from the left) leave it
            showing only where the expected part stands. */}
        {!!hatch && <Svg width={width} height={height} style={{ position: "absolute", top: 0, right: 0 }}>
          <Path d={hatch} stroke={theme.brand} strokeWidth={1.4} opacity={0.7} />
        </Svg>}
        <Animated.View style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: percentWidth(rest), backgroundColor: theme.line }} />
        {/* The fill is always opaque, so the hatching never shows through it: at rest it is dimmed over the track's own
            colour, not made see-through. */}
        <Animated.View style={{ position: "absolute", top: 0, bottom: 0, right: 0, width: percentWidth(fill), backgroundColor: theme.brandSoft,
          borderRadius: height / 2, overflow: "hidden" }}>
          <View style={{ flex: 1, backgroundColor: theme.brand, opacity: resting ? 0.45 : 1 }} />
        </Animated.View>
      </View>
      {marks.map((mark, i) => {
        const last = mark >= 1;
        const ink = last ? theme.gold : theme.brand;
        return (
          <View key={mark} pointerEvents="none" style={{ position: "absolute", top: (Math.max(height, ring) - ring) / 2, right: `${clamp(mark) * 100}%`, width: ring, height: ring,
            // The track is inset by half a ring on each side, so a ring's centre lands on its fraction of the track.
            marginRight: -ring * clamp(mark), borderRadius: ring / 2, borderWidth: 2, borderColor: done >= mark ? ink : theme.fieldLine ?? theme.inkSoft,
            backgroundColor: theme.window ?? theme.surface, alignItems: "center", justifyContent: "center" }}>
            <Animated.View style={{ width: ring - 8, height: ring - 8, borderRadius: ring / 2, backgroundColor: ink, opacity: lit[i],
              transform: [{ scale: lit[i].interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }] }} />
          </View>
        );
      })}
    </View>
  );
}
