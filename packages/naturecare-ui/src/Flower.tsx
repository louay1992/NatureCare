// The NatureCare flower as a component (flower.ts holds the traced logo). Drawn as is: the eight connected leaves in the
// logo's green, no circle, no tile, no shadow. The backing (the surface colour by default) fills the white lines so the
// mark reads the same over a photo; pass `backing={null}` where it already sits on its own surface.
import React from "react";
import Svg, { Path } from "react-native-svg";
import { FLOWER_BACKING, FLOWER_GREEN, FLOWER_PETALS, FLOWER_VIEWBOX } from "./flower";
import { useUITheme } from "./theme";

export function NatureCareFlower({ size = 48, color = FLOWER_GREEN, backing, label, testID }: {
  size?: number;
  /** The leaves' colour: the logo's green unless a one-colour use asks otherwise. */
  color?: string;
  /** Under the leaves, in their lines; null leaves them open. */
  backing?: string | null;
  /** Read by screen readers when given; otherwise the flower is decoration. */
  label?: string;
  testID?: string;
}) {
  const theme = useUITheme();
  const back = backing === undefined ? theme.surface : backing;
  return (
    <Svg width={size} height={size} viewBox={FLOWER_VIEWBOX} testID={testID}
      accessible={!!label} accessibilityRole={label ? "image" : undefined} accessibilityLabel={label}
      importantForAccessibility={label ? "yes" : "no-hide-descendants"} accessibilityElementsHidden={!label}>
      {back ? <Path d={FLOWER_BACKING} fill={back} /> : null}
      <Path d={FLOWER_PETALS} fill={color} fillRule="evenodd" />
    </Svg>
  );
}
