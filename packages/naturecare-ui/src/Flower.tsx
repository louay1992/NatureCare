// The NatureCare flower as a component (flower.ts holds the traced logo). Drawn as is: the eight connected leaves in the
// logo's green, no circle, no tile. The backing (the surface colour by default) fills the white lines so the mark reads
// the same over a photo; pass `backing={null}` where it already sits on its own surface. `shade` (the floating Plus mark
// only) lays a soft shadow of the flower's own outline under it, so it stands off any content without a frame: three
// offset copies of the silhouette in the darkest green at falling opacity, drawn in the same SVG (no blur filter, so it
// costs the same on every Android).
import React from "react";
import { View } from "react-native";
import Svg, { G, Path } from "react-native-svg";
import { FLOWER_BACKING, FLOWER_GREEN, FLOWER_PETALS, FLOWER_VIEWBOX } from "./flower";
import { useUITheme } from "./theme";

/** The shadow's layers: offset down (in dp at 56 dp) and opacity. */
const SHADE = [[1, 0.16], [2.2, 0.08], [3.4, 0.04]] as const;

export function NatureCareFlower({ size = 48, color = FLOWER_GREEN, backing, shade = 0, label, testID }: {
  size?: number;
  /** The leaves' colour: the logo's green unless a one-colour use asks otherwise. */
  color?: string;
  /** Under the leaves, in their lines; null leaves them open. */
  backing?: string | null;
  /** The shadow's strength (0 none, 1 on a light surface, about 1.4 on a dark one). */
  shade?: number;
  /** Read by screen readers when given; otherwise the flower is decoration. */
  label?: string;
  testID?: string;
}) {
  const theme = useUITheme();
  const back = backing === undefined ? theme.surface : backing;
  const a11y = {
    accessible: !!label, accessibilityRole: label ? ("image" as const) : undefined, accessibilityLabel: label,
    importantForAccessibility: label ? ("yes" as const) : ("no-hide-descendants" as const), accessibilityElementsHidden: !label,
  };
  const leaves = (
    <>
      {back ? <Path d={FLOWER_BACKING} fill={back} /> : null}
      <Path d={FLOWER_PETALS} fill={color} fillRule="evenodd" />
    </>
  );
  if (!shade) return <Svg width={size} height={size} viewBox={FLOWER_VIEWBOX} testID={testID} {...a11y}>{leaves}</Svg>;
  // The shadow reaches below the square, so the drawing is taller than `size` while the flower keeps its square.
  const unit = 1000 / 56;
  const extra = Math.ceil(SHADE[SHADE.length - 1][0] * unit) + 20;
  return (
    <View style={{ width: size, height: size }} testID={testID} {...a11y}>
      <Svg width={size} height={size * (1000 + extra) / 1000} viewBox={`0 0 1000 ${1000 + extra}`} style={{ position: "absolute", left: 0, top: 0 }}>
        {SHADE.map(([dy, opacity]) => (
          <G key={dy} y={dy * unit} opacity={Math.min(1, opacity * shade)}><Path d={FLOWER_BACKING} fill="#031a0c" /></G>
        ))}
        {leaves}
      </Svg>
    </View>
  );
}
