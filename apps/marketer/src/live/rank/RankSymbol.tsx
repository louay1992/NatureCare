// Draws a rank symbol from rankArt.ts with react-native-svg. Animated, each part is an absolutely placed layer whose
// opacity and transform come from poses.ts on the UI thread (useAnimatedStyle), turning about the part's own origin, so
// React never renders per frame. At rest the whole symbol is one flat SVG. The medal's centre is the kit's NatureCare
// emblem (AnimatedLogo at rest), never redrawn.
import React, { memo, useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from "react-native-svg";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { AnimatedLogo } from "@naturecare/ui";
import { isCore, restOf, scenePose, sweepPose, touchPose, upgradeFromPose, upgradeLeavePose, upgradePose, type Pose } from "./poses";
import { SYMBOL_ART, type Layer, type RankColors, type Shape } from "./rankArt";
import type { RankSymbol as Symbol } from "./rank";
import type { SceneId } from "./scenes";

/** The shared values one badge animates. `mode` 0 plays `scene` at `p`; 1 plays the upgrade at `up` (with `calm` 1,
 * reduced motion: the new symbol stays at rest and only cross-fades). `hush` 0 keeps the motif back while the badge
 * waits for its scene: the ring and the core stay (poses.ts CORE), exactly the first frame of every scene. */
export type RankMotion = {
  hush: SharedValue<number>;
  p: SharedValue<number>;
  scene: SharedValue<SceneId>;
  touch: SharedValue<number>;
  sweep: SharedValue<number>;
  up: SharedValue<number>;
  mode: SharedValue<number>;
  adjacent: SharedValue<boolean>;
  calm: SharedValue<number>;
};

const GONE: Pose = { o: 0, x: 0, y: 0, s: 1, r: 0, d: 1 };
/** Where a part of this symbol is now. `leaving`: this is the previous symbol of an upgrade, giving way to that one. */
function poseOf(symbol: Symbol, leaving: Symbol | undefined, part: string, motion: RankMotion): Pose {
  "worklet";
  const upgrading = motion.mode.get() === 1;
  if (leaving) {
    if (!upgrading) return GONE;
    const u = motion.up.get();
    // Reduced motion: the old symbol simply fades out over the first fifth of a second.
    if (motion.calm.get() === 1) return part === "whole" ? { ...GONE, o: u >= 0.11 ? 0 : 1 - u / 0.11 } : restOf(part);
    // A jump of more than one rank: it dissolves as a whole.
    if (!motion.adjacent.get()) return part === "whole" ? upgradeFromPose(u, false) : restOf(part);
    return upgradeLeavePose(symbol, leaving, part, u);
  }
  if (upgrading) return motion.calm.get() === 1 ? restOf(part) : upgradePose(symbol, part, motion.up.get(), motion.adjacent.get());
  return scenePose(symbol, motion.scene.get(), part, motion.p.get());
}

function ShapeView({ shape, colors, gradient }: { shape: Shape; colors: RankColors; gradient: string }) {
  if (shape.kind === "glow")
    return <>
      <Defs><RadialGradient id={gradient} cx="50%" cy="50%" r="50%">
        <Stop offset="0" stopColor={colors[shape.color]} stopOpacity={1} />
        <Stop offset="1" stopColor={colors[shape.color]} stopOpacity={0} />
      </RadialGradient></Defs>
      <Circle cx={shape.cx} cy={shape.cy} r={shape.r} fill={`url(#${gradient})`} />
    </>;
  const paint = {
    fill: shape.fill ? colors[shape.fill] : "none",
    stroke: shape.stroke ? colors[shape.stroke] : undefined,
    strokeWidth: shape.stroke ? shape.width ?? 1 : undefined,
    strokeLinecap: shape.stroke ? ("round" as const) : undefined,
    opacity: shape.opacity,
    strokeDasharray: shape.dash,
    strokeDashoffset: shape.dashOffset,
  };
  return shape.kind === "path" ? <Path d={shape.d} {...paint} /> : <Circle cx={shape.cx} cy={shape.cy} r={shape.r} {...paint} />;
}

function Emblem({ layer, size }: { layer: Layer; size: number }) {
  if (!layer.emblem) return null;
  const k = size / 48;
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden
    style={{ position: "absolute", left: (layer.emblem.cx - layer.emblem.size / 2) * k, top: (layer.emblem.cy - layer.emblem.size / 2) * k }}>
    <AnimatedLogo size={layer.emblem.size * k} active={false} label="" />
  </View>;
}

const origin = (layer: Layer) => ({ transformOrigin: `${(layer.origin[0] / 48) * 100}% ${(layer.origin[1] / 48) * 100}%` });

function AnimatedLayer({ symbol, leaving, layer, size, colors, motion, id }: { symbol: Symbol; leaving?: Symbol; layer: Layer; size: number; colors: RankColors; motion: RankMotion; id: string }) {
  const k = size / 48;
  const part = layer.part;
  const style = useAnimatedStyle(() => {
    const q = poseOf(symbol, leaving, part, motion);
    const t = leaving ? touchPose(symbol, part, 0) : touchPose(symbol, part, motion.touch.get());
    let o = leaving || isCore(symbol, part) ? q.o : q.o * motion.hush.get(), r = q.r + t.r;
    if (part === "rimLight" && !leaving) {
      const w = sweepPose(symbol, part, motion.sweep.get());
      if (w.o > o) { o = w.o; r = w.r; }
    }
    return { opacity: o, transform: [{ translateX: q.x * k }, { translateY: q.y * k }, { rotate: `${r}deg` }, { scale: q.s * t.s }] };
  });
  // A part with no moving parts inside is cached as a texture on Android while it moves, so a frame only composites it.
  return <Animated.View pointerEvents="none" renderToHardwareTextureAndroid={!layer.children?.length} style={[StyleSheet.absoluteFill, origin(layer), style]}>
    {layer.shapes.length > 0 && <Svg width={size} height={size} viewBox="0 0 48 48" style={StyleSheet.absoluteFill}>
      {layer.shapes.map((shape, i) => <ShapeView key={i} shape={shape} colors={colors} gradient={`${id}${layer.part}${i}`} />)}
    </Svg>}
    <Emblem layer={layer} size={size} />
    {layer.children?.map((child, i) => <AnimatedLayer key={child.part + i} symbol={symbol} leaving={leaving} layer={child} size={size} colors={colors} motion={motion} id={id} />)}
  </Animated.View>;
}

function WholeGroup({ symbol, leaving, size, motion, children }: { symbol: Symbol; leaving?: Symbol; size: number; motion: RankMotion; children: React.ReactNode }) {
  const k = size / 48;
  const style = useAnimatedStyle(() => {
    const q = poseOf(symbol, leaving, "whole", motion);
    const t = leaving ? touchPose(symbol, "whole", 0) : touchPose(symbol, "whole", motion.touch.get());
    return { opacity: q.o, transform: [{ translateX: q.x * k }, { translateY: q.y * k }, { rotate: `${q.r + t.r}deg` }, { scale: q.s * t.s }] };
  });
  return <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
}

// Parts that only exist while something happens (a drop, a glow, lights): never drawn at rest.
const PASSING = new Set(["drop", "glow", "sparkA", "sparkB", "glint", "rimLight"]);
const flatten = (layers: Layer[]): Layer[] => layers.flatMap((l) => (PASSING.has(l.part) ? [] : [l, ...flatten(l.children ?? [])]));

/** One symbol on its round tile. Without `motion` it is drawn at rest as one SVG (a badge at rest, the ladder in «رتبتي»),
 * with the same parts in the same order as the layers' rest pose, so folding the layers into it changes no pixel. The tile
 * clips, so the twig can rise from below its edge. `bare` leaves out the tile colour (a symbol laid over another one);
 * `leaving` draws it as the previous symbol of an upgrade, transforming into that new symbol. */
export const RankSymbolArt = memo(function RankSymbolArt({ symbol, size, colors, motion, bare = false, leaving }: {
  symbol: Symbol; size: number; colors: RankColors; motion?: RankMotion; bare?: boolean; leaving?: Symbol;
}) {
  const id = "rk" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const layers = SYMBOL_ART[symbol];
  let body: React.ReactNode;
  if (motion) body = <WholeGroup symbol={symbol} leaving={leaving} size={size} motion={motion}>
    {layers.map((layer, i) => <AnimatedLayer key={layer.part + i} symbol={symbol} leaving={leaving} layer={layer} size={size} colors={colors} motion={motion} id={id} />)}
  </WholeGroup>;
  else {
    const still = flatten(layers);
    body = <>
      <Svg width={size} height={size} viewBox="0 0 48 48" style={StyleSheet.absoluteFill}>
        {still.flatMap((layer) => layer.shapes.map((shape, i) => <ShapeView key={layer.part + i} shape={shape} colors={colors} gradient={`${id}${layer.part}${i}`} />))}
      </Svg>
      {still.map((layer) => <Emblem key={layer.part} layer={layer} size={size} />)}
    </>;
  }
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden
    style={{ width: size, height: size, borderRadius: size / 2, overflow: "hidden", backgroundColor: bare ? "transparent" : colors.disc }}>
    {body}
  </View>;
});
