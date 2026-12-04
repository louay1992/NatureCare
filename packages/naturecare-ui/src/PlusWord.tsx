// «PLUS» of NatureCare Plus (plusWord.ts holds the letters and their layouts): four Cinzel Black capitals in relief, in
// the logo's greens, so the word is made of the same material as the flower it rides on (owner, 4 December 2026: «جعلها
// ثلاثية الابعاد ومتناغمة مع اللوغو»).
//
// Each letter is its own drawing, so the word can lie straight (the Plus header) or curve round the floating flower like
// the lettering of a seal, and a flight can bend it between the two. Its layers, bottom up:
// - halo: a thin outline in the surface colour, so the word reads over a card, a photo or the dark hero band without a box
//   of its own (none in the header, where it already sits on its own surface);
// - shade: a soft shadow a little below, the same light from the top of the screen as the flower's;
// - side: the letter's thickness, the darkest green, stepped just below the face;
// - face: lit at the top and deepening to its foot, with a fine darker rim that keeps the serifs crisp.
// Sized by its capitals' height, so it is the same on every phone and every text size.
import React, { useId } from "react";
import { View } from "react-native";
import Svg, { Defs, G, LinearGradient, Path, Stop } from "react-native-svg";
import { markRelief, type MarkRelief } from "./flower";
import { PLUS_CAP_UNITS, PLUS_INK, PLUS_LETTERS, plusLayout } from "./plusWord";
import { isLight } from "./color";
import { useUITheme } from "./theme";

/** Room around the word's ink for its halo and relief, in font units: what layouts reserve for it. */
const PAD = 120;
/** The word's box for capitals `cap` dp high when it lies straight (its relief included), for layouts that place it. */
export const plusWordWidth = (cap: number) => ((PLUS_INK.width + 2 * PAD) * cap) / PLUS_CAP_UNITS;
export const plusWordHeight = (cap: number) => ((PLUS_INK.height + 2 * PAD) * cap) / PLUS_CAP_UNITS;

/** Room drawn around each letter (its halo, thickness and shadow), in font units. */
const ROOM = 260;
/** The relief in dp per dp of the capitals' height: the thickness and how far the shadow falls. */
const DEPTH = 0.11;
const SHADE_FALL = 0.17;

type WordRelief = MarkRelief["word"];

/**
 * One letter of «PLUS» in relief, centred on its own (0, 0): place it inside a parent at the letter's pose (the parent's
 * size can be zero; turn the parent to turn the letter). `tilt` is that turn in degrees, so the thickness and the shadow
 * still fall down the screen, as on the flower.
 */
export function PlusLetter({ index, cap, relief, halo, tilt = 0, dark = false }: {
  index: number;
  /** Height of the capitals in dp. */
  cap: number;
  /** The word's colours (markRelief(...).word): the flower's material, a step deeper on a light surface. */
  relief: WordRelief;
  /** On a dark surface the shadow is a little stronger. */
  dark?: boolean;
  /** The surface colour for the halo; null draws none. */
  halo: string | null;
  tilt?: number;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const letter = PLUS_LETTERS[index];
  const colours = relief;
  const s = cap / PLUS_CAP_UNITS;
  const unit = 1 / s;
  const w = letter.width + 2 * ROOM;
  const h = PLUS_CAP_UNITS + 2 * ROOM;
  // "Down the screen" in the letter's own turned frame.
  const a = (tilt * Math.PI) / 180;
  const down = (dp: number) => `translate(${Math.sin(a) * dp * unit} ${Math.cos(a) * dp * unit})`;
  const depth = cap * DEPTH;
  const steps = [0.25, 0.5, 0.75, 1].map((k) => k * depth);
  const fall = cap * SHADE_FALL;
  return (
    <Svg width={w * s} height={h * s} viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`} pointerEvents="none"
      style={{ position: "absolute", left: (-w * s) / 2, top: (-h * s) / 2 }}>
      <Defs>
        <LinearGradient id={`${id}face`} gradientUnits="userSpaceOnUse" x1="0" y1={-PLUS_CAP_UNITS / 2} x2="0" y2={PLUS_CAP_UNITS / 2}>
          <Stop offset="0" stopColor={colours.crest} />
          <Stop offset="0.55" stopColor={colours.body} />
          <Stop offset="1" stopColor={colours.edge} />
        </LinearGradient>
      </Defs>
      {halo ? (
        <G>
          {[0, depth].map((dp) => (
            <Path key={dp} d={letter.d} transform={down(dp)} fill={halo} stroke={halo} strokeWidth={3.2 * unit} strokeLinejoin="round" />
          ))}
        </G>
      ) : null}
      {/* shade */}
      <G opacity={dark ? 0.4 : 0.18}>
        <Path d={letter.d} transform={down(fall)} fill={colours.side} stroke={colours.side} strokeWidth={0.9 * unit} strokeLinejoin="round" />
      </G>
      {/* side */}
      {steps.map((dp) => <Path key={dp} d={letter.d} transform={down(dp)} fill={colours.side} />)}
      {/* face */}
      <Path d={letter.d} fill={`url(#${id}face)`} stroke={colours.rim} strokeOpacity={0.45} strokeWidth={0.3 * unit} strokeLinejoin="round" />
    </Svg>
  );
}

export function PlusWord({ cap = 11, bend = 0, radius = 0, halo, relief, label, testID }: {
  /** Height of the capitals in dp. */
  cap?: number;
  /** 0 lies straight; 1 curves on an arc of `radius` dp whose centre is `radius` below the word's middle. */
  bend?: number;
  radius?: number;
  /** The halo's colour (the surface colour by default); null draws none. */
  halo?: string | null;
  /** The word's colours (markRelief(...).word); by default the company's greens for the theme's surface. */
  relief?: WordRelief;
  /** Read by screen readers when given; otherwise decoration. */
  label?: string;
  testID?: string;
}) {
  const theme = useUITheme();
  const ring = halo === undefined ? theme.surface : halo;
  const dark = !isLight(theme.surface);
  const colours = relief ?? markRelief(null, dark).word;
  const poses = plusLayout(cap, bend, radius);
  const width = plusWordWidth(cap);
  const height = plusWordHeight(cap);
  return (
    <View testID={testID} pointerEvents="none" style={{ width, height, overflow: "visible" }}
      accessible={!!label} accessibilityRole={label ? "image" : undefined} accessibilityLabel={label}
      importantForAccessibility={label ? "yes" : "no-hide-descendants"} accessibilityElementsHidden={!label}>
      {poses.map((pose, i) => (
        <View key={PLUS_LETTERS[i].char} style={{ position: "absolute", left: width / 2 + pose.x, top: height / 2 + pose.y, width: 0, height: 0,
          transform: [{ rotate: `${pose.rotate}deg` }] }}>
          <PlusLetter index={i} cap={cap} relief={colours} dark={dark} halo={ring} tilt={pose.rotate} />
        </View>
      ))}
    </View>
  );
}
