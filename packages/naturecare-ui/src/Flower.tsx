// The NatureCare flower as a component (flower.ts holds the traced logo): the logo's 24 pieces in its green, no circle, no
// tile, in relief (owner, 4 December 2026, on the blue order card: «غير مفرغ ويوجد خطوط بيضاء بين أوراقه» and «تجسيم
// ثلاثي الأبعاد محسن»).
//
// - Cut out: nothing is painted between the pieces, so the logo's lines show whatever lies behind the mark (the cream
//   surface reads as the logo's own white, the blue card as blue). `backing` paints them only where a use asks for it.
// - Relief: each piece is a dome, lit at its crest and deepening to its edge, with a fine darker rim at large sizes; the heart sinks a
//   little (a shade at the centre) and a soft light falls from the top of the screen. The leaves' thickness (`side`) is
//   the flower's outline in a deep green just below it (never inside the open lines), so the flower stands up off the surface, and their soft shadow
//   (`shade`) lies a little further down: three copies of the pieces in the darkest green, each a little wider and fainter
//   (no blur filter, so it costs the same on every Android).
//
// `FlowerSide` and `FlowerShade` are the thickness and the shadow on their own, centred on the flower and not dropped: a
// flower that turns (the floating mark in a spin or a somersault) draws each in a layer that turns with the flower but is
// dropped below it in the screen's direction, so its thickness and shadow never circle round it.
import React, { useId } from "react";
import { Image, View } from "react-native";
import Svg, { ClipPath, Defs, G, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";
import { FLOWER_BACKING, FLOWER_GREEN, FLOWER_PIECE_CENTRES, FLOWER_PIECES, FLOWER_RELIEF, FLOWER_VIEWBOX, flowerDetail, type Relief } from "./flower";
import { useUITheme } from "./theme";

/** The shadow's layers: how much wider than the flower and their opacity. */
const SHADE = [[1, 0.16], [1.03, 0.08], [1.06, 0.04]] as const;
/** How far the shadow sits below the flower (dp at 56 dp). */
export const FLOWER_SHADE_DROP = 2;
/** How far the leaves' thickness shows below them (dp at 56 dp). */
export const FLOWER_SIDE_DROP = 0.9;
/** The room the widest shadow layer needs around the flower, as a share of its size. */
const SHADE_PAD = 0.04;

/** The thickness's and the shadow's drops in the 1000 grid (the same at every size, since they scale with the flower). */
const SIDE_UNITS = (FLOWER_SIDE_DROP * 1000) / 56;
const SHADE_UNITS = (FLOWER_SHADE_DROP * 1000) / 56;
/** The whole grid with the flower's outline cut out of it (even-odd): what lies outside the flower. */
const OUTSIDE = `M-200 -200H1200V1200H-200Z${FLOWER_BACKING}`;

const pieces = (fill: string) => FLOWER_PIECES.map((d, i) => <Path key={i} d={d} fill={fill} />);

/**
 * The flower's soft shadow alone, centred in a `size` square (its widest layer reaches a little past it), for the caller
 * to draw `FLOWER_SHADE_DROP` below the flower. Clipped to what lies outside the flower's outline, so it never tints the
 * open lines: they show the true surface behind the mark.
 */
export function FlowerShade({ size = 48, strength = 1 }: { size?: number; strength?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const pad = size * SHADE_PAD;
  const grid = 1000 * (1 + 2 * SHADE_PAD);
  return (
    <Svg width={size + pad * 2} height={size + pad * 2} viewBox={`${-1000 * SHADE_PAD} ${-1000 * SHADE_PAD} ${grid} ${grid}`}
      style={{ position: "absolute", left: -pad, top: -pad }} pointerEvents="none">
      <Defs>
        <ClipPath id={`${id}out`}>
          <Path d={OUTSIDE} clipRule="evenodd" transform={`translate(0 ${-SHADE_UNITS})`} />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${id}out)`}>
        {SHADE.map(([scale, opacity]) => (
          <G key={scale} transform={`translate(500 500) scale(${scale}) translate(-500 -500)`} opacity={Math.min(1, opacity * strength)}>
            {pieces("#031a0c")}
          </G>
        ))}
      </G>
    </Svg>
  );
}

/**
 * The leaves' thickness alone: the flower's outer silhouette in the deep green, centred in a `size` square, for the
 * caller to draw `FLOWER_SIDE_DROP` below the flower. It is clipped to what lies outside the flower's outline (that
 * outline raised by the same drop), so only the edge below the flower shows and the open lines stay open.
 */
export function FlowerSide({ size = 48, color = FLOWER_RELIEF.side }: { size?: number; color?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <Svg width={size} height={size} viewBox={FLOWER_VIEWBOX} style={{ position: "absolute", left: 0, top: 0 }} pointerEvents="none">
      <Defs>
        <ClipPath id={`${id}out`}>
          <Path d={OUTSIDE} clipRule="evenodd" transform={`translate(0 ${-SIDE_UNITS})`} />
        </ClipPath>
      </Defs>
      <Path d={FLOWER_BACKING} fill={color} clipPath={`url(#${id}out)`} />
    </Svg>
  );
}

export function NatureCareFlower({ size = 48, color = FLOWER_GREEN, relief = FLOWER_RELIEF, backing = null, side = true, shade = 0, label, testID }: {
  size?: number;
  /** The leaves' colour: the logo's green (in relief) unless a one-colour use asks otherwise (drawn flat). */
  color?: string;
  /** The relief's colours (the logo's greens by default; markRelief gives a theme's). */
  relief?: Relief;
  /** Painted between the pieces when given (`"surface"` for the theme's surface); by default the lines are open. */
  backing?: string | null;
  /** The leaves' thickness below them. Off where the caller draws it in its own turning layer (`FlowerSide`). */
  side?: boolean;
  /** The shadow's strength (0 none, 1 on a light surface, about 1.4 on a dark one). */
  shade?: number;
  /** Read by screen readers when given; otherwise the flower is decoration. */
  label?: string;
  testID?: string;
}) {
  const theme = useUITheme();
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const back = backing === "surface" ? theme.surface : backing;
  const raised = color === FLOWER_GREEN;
  const { rim, inset } = flowerDetail(size);
  // Each piece drawn in a little towards its own centre at small sizes, so the open lines stay about a dp wide.
  const at = (i: number) => {
    if (inset === 1) return undefined;
    const [cx, cy] = FLOWER_PIECE_CENTRES[i];
    return `translate(${cx} ${cy}) scale(${inset}) translate(${-cx} ${-cy})`;
  };
  const drawn = (fill: string) => FLOWER_PIECES.map((d, i) => <Path key={i} d={d} fill={fill} transform={at(i)} />);
  const a11y = {
    accessible: !!label, accessibilityRole: label ? ("image" as const) : undefined, accessibilityLabel: label,
    importantForAccessibility: label ? ("yes" as const) : ("no-hide-descendants" as const), accessibilityElementsHidden: !label,
  };
  // An app with its own artwork of the logo shows it as it is; a one-colour or a tinted use still takes the traced shape.
  if (theme.logo && raised && relief === FLOWER_RELIEF && !back) {
    return (
      <View style={{ width: size, height: size }} testID={testID} {...a11y}>
        <Image source={theme.logo.mark} accessible={false} alt="" fadeDuration={0} style={{ width: size, height: size }} />
      </View>
    );
  }
  const leaves = (
    <Svg width={size} height={size} viewBox={FLOWER_VIEWBOX} style={{ position: "absolute", left: 0, top: 0 }}>
      {raised ? (
        <Defs>
          {/* Each piece's dome: fitted to the piece itself, so every leaf has its own crest. */}
          <RadialGradient id={`${id}dome`} cx="0.5" cy="0.5" r="0.62">
            <Stop offset="0" stopColor={relief.crest} />
            <Stop offset="0.5" stopColor={relief.body} />
            <Stop offset="1" stopColor={relief.edge} />
          </RadialGradient>
          {/* The heart sinks: a soft shade on the eight heart pieces only, gone before the inner leaves. */}
          <RadialGradient id={`${id}heart`} gradientUnits="userSpaceOnUse" cx="500" cy="500" r="140">
            <Stop offset="0" stopColor={relief.side} stopOpacity={0.25} />
            <Stop offset="0.43" stopColor={relief.side} stopOpacity={0.25} />
            <Stop offset="1" stopColor={relief.side} stopOpacity={0} />
          </RadialGradient>
          {/* Light from the top of the screen, a little shadow at the bottom. */}
          <LinearGradient id={`${id}light`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="1000">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.24} />
            <Stop offset="0.45" stopColor="#FFFFFF" stopOpacity={0} />
            <Stop offset="0.7" stopColor="#0B2A10" stopOpacity={0} />
            <Stop offset="1" stopColor="#0B2A10" stopOpacity={0.2} />
          </LinearGradient>
        </Defs>
      ) : null}
      {back ? <Path d={FLOWER_BACKING} fill={back} /> : null}
      {raised ? (
        <>
          {FLOWER_PIECES.map((d, i) => (
            <Path key={i} d={d} transform={at(i)} fill={`url(#${id}dome)`}
              stroke={rim ? relief.side : undefined} strokeWidth={rim || undefined} strokeOpacity={rim ? 0.4 : undefined} />
          ))}
          <G>{drawn(`url(#${id}heart)`)}</G>
          <G>{drawn(`url(#${id}light)`)}</G>
        </>
      ) : drawn(color)}
    </Svg>
  );
  return (
    <View style={{ width: size, height: size }} testID={testID} {...a11y}>
      {shade ? (
        <View style={{ position: "absolute", left: 0, top: (FLOWER_SHADE_DROP * size) / 56, width: size, height: size }}>
          <FlowerShade size={size} strength={shade} />
        </View>
      ) : null}
      {raised && side ? (
        <View style={{ position: "absolute", left: 0, top: (FLOWER_SIDE_DROP * size) / 56, width: size, height: size }}>
          <FlowerSide size={size} color={relief.side} />
        </View>
      ) : null}
      {leaves}
    </View>
  );
}
