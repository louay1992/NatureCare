// Animated state icons drawn as strokes: a check for done, an exclamation for attention, a cross for a problem and an
// "i" for information. The circle draws first, then the mark, so the icon tells what happened as it appears.
import { animatedShape } from "./animatedShape";
import React, { useEffect, useRef } from "react";
import { Animated } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { ease } from "./motion";
import { meaningColors, useReduceMotion, useUITheme, type Meaning } from "./theme";

const AnimatedCircle = animatedShape(Circle);
const AnimatedPath = animatedShape(Path);
const C = 2 * Math.PI * 10;
const marks: Record<Meaning, { d: string; length: number }> = {
  done: { d: "M7.5 12.4 L10.6 15.4 L16.6 9", length: 14 },
  attention: { d: "M12 7.2 L12 12.8 M12 16.2 L12 16.6", length: 12 },
  problem: { d: "M8.6 8.6 L15.4 15.4 M15.4 8.6 L8.6 15.4", length: 20 },
  info: { d: "M12 11 L12 16.6 M12 7.6 L12 8", length: 12 },
};

/** How long the glyph takes to draw: the ring, then the mark. A screen that waits for the glyph to land reads it here. */
export const glyphDraw = { ring: 260, mark: 220 } as const;

/** `color` draws the glyph in another ink (a check on a filled brand thumb); the meaning's own ink otherwise. */
export function StateGlyph({ meaning, size = 24, play = true, color }: { meaning: Meaning; size?: number; play?: boolean; color?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const ring = useRef(new Animated.Value(reduced || !play ? 1 : 0)).current;
  const mark = useRef(new Animated.Value(reduced || !play ? 1 : 0)).current;
  useEffect(() => {
    if (reduced || !play) { ring.setValue(1); mark.setValue(1); return; }
    ring.setValue(0); mark.setValue(0);
    const run = Animated.sequence([
      Animated.timing(ring, { toValue: 1, duration: glyphDraw.ring, easing: ease.out, useNativeDriver: false }),
      Animated.timing(mark, { toValue: 1, duration: glyphDraw.mark, easing: ease.out, useNativeDriver: false }),
    ]);
    run.start();
    return () => run.stop();
  }, [meaning, play, reduced, ring, mark]);
  const ink = color ?? meaningColors(theme, meaning).ink;
  const m = marks[meaning];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <AnimatedCircle cx={12} cy={12} r={10} fill="none" stroke={ink} strokeWidth={2} strokeLinecap="round"
        strokeDasharray={`${C} ${C}`} transform="rotate(-90 12 12)"
        strokeDashoffset={ring.interpolate({ inputRange: [0, 1], outputRange: [C, 0] })} />
      <AnimatedPath d={m.d} fill="none" stroke={ink} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"
        strokeDasharray={`${m.length} ${m.length}`}
        strokeDashoffset={mark.interpolate({ inputRange: [0, 1], outputRange: [m.length, 0] })} />
    </Svg>
  );
}
