// The NatureCare flower as a component (flower.ts holds the traced logo). Drawn as is: the eight connected leaves in the
// logo's green, no circle, no tile. The backing (the surface colour by default) fills the white lines so the mark reads
// the same over a photo; pass `backing={null}` where it already sits on its own surface. `shade` (the floating Plus mark
// and its flight only) lays a soft shadow of the flower's own outline under it, so it stands off any content without a
// frame: three copies of the silhouette in the darkest green, each a little wider and fainter (no blur filter, so it
// costs the same on every Android), dropped a little below the flower.
//
// `FlowerShade` is that shadow on its own, centred on the flower and not dropped: a flower that turns (the floating mark
// in a spin or a somersault) draws it in a layer that turns with the flower's outline but is dropped below it in the
// screen's direction, so the shadow never circles round the flower. The layers grow from the centre (not offset), so
// the same drawing works at any angle.
import React from "react";
import { View } from "react-native";
import Svg, { G, Path } from "react-native-svg";
import { FLOWER_BACKING, FLOWER_GREEN, FLOWER_PETALS, FLOWER_VIEWBOX } from "./flower";
import { useUITheme } from "./theme";

/** The shadow's layers: how much wider than the flower and their opacity. */
const SHADE = [[1, 0.16], [1.03, 0.08], [1.06, 0.04]] as const;
/** How far the shadow sits below the flower (dp at 56 dp). */
export const FLOWER_SHADE_DROP = 2;
/** The room the widest layer needs around the flower, as a share of its size. */
const SHADE_PAD = 0.04;

/** The flower's soft shadow alone, centred in a `size` square (its widest layer reaches a little past it). */
export function FlowerShade({ size = 48, strength = 1 }: { size?: number; strength?: number }) {
  const pad = size * SHADE_PAD;
  const grid = 1000 * (1 + 2 * SHADE_PAD);
  return (
    <Svg width={size + pad * 2} height={size + pad * 2} viewBox={`${-1000 * SHADE_PAD} ${-1000 * SHADE_PAD} ${grid} ${grid}`}
      style={{ position: "absolute", left: -pad, top: -pad }} pointerEvents="none">
      {SHADE.map(([scale, opacity]) => (
        <G key={scale} transform={`translate(500 500) scale(${scale}) translate(-500 -500)`} opacity={Math.min(1, opacity * strength)}>
          <Path d={FLOWER_BACKING} fill="#031a0c" />
        </G>
      ))}
    </Svg>
  );
}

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
  return (
    <View style={{ width: size, height: size }} testID={testID} {...a11y}>
      <View style={{ position: "absolute", left: 0, top: (FLOWER_SHADE_DROP * size) / 56, width: size, height: size }}>
        <FlowerShade size={size} strength={shade} />
      </View>
      <Svg width={size} height={size} viewBox={FLOWER_VIEWBOX} style={{ position: "absolute", left: 0, top: 0 }}>{leaves}</Svg>
    </View>
  );
}
