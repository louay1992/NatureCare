// A linear gradient that fills its parent, drawn with react-native-svg rather than expo-linear-gradient.
//
// On Android, react-native-svg draws into a bitmap once and redraws only when its props change, so a large gradient
// under moving content costs one texture. expo-linear-gradient draws its shape again on every frame of the content
// above it; under the card gallery's drag that froze the CI emulator's renderer ("bad color buffer handle") each run,
// and the journey passed once the gradients were gone. Use this for large still gradients behind motion.
import { useId } from "react";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

type Point = { x: number; y: number };

/** `#rrggbbaa` → colour and opacity, as SVG wants them; any other colour is passed on whole and opaque. */
export function splitAlpha(colour: string): { colour: string; opacity: number } {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})$/i.exec(colour);
  return m ? { colour: `#${m[1]}`, opacity: Math.round((parseInt(m[2], 16) / 255) * 1000) / 1000 } : { colour, opacity: 1 };
}

const pct = (v: number) => `${Math.round(v * 10000) / 100}%`;

export function GradientFill({ colors, locations, start = { x: 0, y: 0 }, end = { x: 0, y: 1 }, style }: {
  colors: readonly string[];
  /** Where each colour sits, 0 to 1; spread evenly when left out. */
  locations?: readonly number[];
  start?: Point;
  end?: Point;
  style?: StyleProp<ViewStyle>;
}) {
  const id = `g${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const last = Math.max(colors.length - 1, 1);
  return (
    <Svg pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" width="100%" height="100%"
      preserveAspectRatio="none" style={[StyleSheet.absoluteFill, style]}>
      <Defs>
        <LinearGradient id={id} x1={pct(start.x)} y1={pct(start.y)} x2={pct(end.x)} y2={pct(end.y)}>
          {colors.map((c, i) => {
            const { colour, opacity } = splitAlpha(c);
            return <Stop key={i} offset={locations?.[i] ?? i / last} stopColor={colour} stopOpacity={opacity} />;
          })}
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}
