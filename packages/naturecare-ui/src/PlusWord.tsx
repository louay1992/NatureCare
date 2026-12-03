// «PLUS» of NatureCare Plus (plusWord.ts holds the drawing): the four capitals in the brand colour with a thin outline
// in the surface colour under them, so the word reads on the ivory page, a white card, a photo or the dark hero band
// without a box of its own. Sized by its capitals' height, so it is the same on every phone and every text size.
import React from "react";
import Svg, { Path } from "react-native-svg";
import { PLUS_WORD_BOX, PLUS_WORD_PATH } from "./plusWord";
import { useUITheme } from "./theme";

/** Room around the capitals for the outline, in font units. */
const PAD = 120;
const [X, Y, W, H] = PLUS_WORD_BOX;
/** The drawing's width for a given capitals' height (outline room included), for layouts that place it. */
export const plusWordWidth = (cap: number) => ((W + 2 * PAD) * cap) / 721;
export const plusWordHeight = (cap: number) => ((H + 2 * PAD) * cap) / 721;

export function PlusWord({ cap = 11, color, edge, outline = 1.8, label, testID }: {
  /** Height of the capitals in dp. */
  cap?: number;
  /** The letters (the brand colour by default). */
  color?: string;
  /** The outline (the surface colour by default); null draws none (the word already sits on its own surface). */
  edge?: string | null;
  /** The outline's width in dp. */
  outline?: number;
  /** Read by screen readers when given; otherwise decoration. */
  label?: string;
  testID?: string;
}) {
  const theme = useUITheme();
  const fill = color ?? theme.brand;
  const rim = edge === undefined ? theme.surface : edge;
  const scale = cap / 721;
  return (
    <Svg width={plusWordWidth(cap)} height={plusWordHeight(cap)} viewBox={`${X - PAD} ${Y - PAD} ${W + 2 * PAD} ${H + 2 * PAD}`} testID={testID}
      accessible={!!label} accessibilityRole={label ? "image" : undefined} accessibilityLabel={label}
      importantForAccessibility={label ? "yes" : "no-hide-descendants"} accessibilityElementsHidden={!label}>
      {rim ? <Path d={PLUS_WORD_PATH} fill={rim} stroke={rim} strokeWidth={outline / scale} strokeLinejoin="round" /> : null}
      <Path d={PLUS_WORD_PATH} fill={fill} />
    </Svg>
  );
}
