// The app's renderer of the seasonal scenes (packages/naturecare-ui/src/ambience: one description shared with the
// console's preview, so both show the same card). Each part is a layer on the 128 × 100 grid: an Svg of the whole grid
// inside an Animated.View, moved on the UI thread by its tracks over the entrance `p` (translate → rotate → scale about
// its origin, like the icons in design/icons/parts.tsx). Child parts move with their parent. Drawn strokes animate their
// dash offset; figures (a year, the completed years) are text drawn at the grid's scale and never resized with the text
// size, since the card's own title carries the words for reading and for TalkBack.
// The whole art is decorative: hidden from accessibility and transparent to touch.
import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Path, SvgXml } from "react-native-svg";
import Animated, { useAnimatedProps, useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { font } from "../../../design/tokens";
import { evaluate, figure, frame, GRID_H, GRID_W, leaving, NIGHT_GLOW, SCENE_ART, type OccasionId, type Part, type Track } from "@naturecare/ui/src/ambience";

export type ArtProps = {
  scene: OccasionId;
  /** Points per grid unit (1 on the card). */
  u: number;
  /** The entrance, 0 → 1 (1: settled). */
  p: SharedValue<number>;
  /** The handover of a scene that leaves, 0 → 1; omitted for a scene that stays. */
  q?: SharedValue<number>;
  night: boolean;
  evening: boolean;
  year: number | null;
  years: number | null;
};
type Ctx = Omit<ArtProps, "scene">;

const AnimatedPath = Animated.createAnimatedComponent(Path);
const shown = (part: Part, evening: boolean) => !part.when || (part.when === "evening") === evening;
const xml = (svg: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${GRID_W} ${GRID_H}" fill="none">${svg}</svg>`;

function Stroke({ d, stroke, width, length, track, cap, opacity, p }: {
  d: string; stroke: string; width: number; length: number; track: Track; cap: "round" | "butt"; opacity: number; p: SharedValue<number>;
}) {
  const props = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - evaluate(track, p.value)) }));
  return <AnimatedPath d={d} stroke={stroke} strokeWidth={width} strokeLinecap={cap} fill="none" opacity={opacity}
    strokeDasharray={`${length} ${length}`} animatedProps={props} />;
}

function Layer({ part, ctx }: { part: Part; ctx: Ctx }) {
  const { u, p, q, night, evening } = ctx;
  // Only the tracks travel to the UI thread, not the drawing.
  const motion = useMemo(() => ({ tx: part.tx, ty: part.ty, rotate: part.rotate, scale: part.scale, sx: part.sx, sy: part.sy, opacity: part.opacity }), [part]);
  const glow = !!part.glow;
  const dim = glow && night ? NIGHT_GLOW : 1;
  const style = useAnimatedStyle(() => {
    const f = frame(motion, p.value);
    const gone = q ? leaving(glow, q.value) : 1;
    return {
      opacity: f.opacity * dim * gone,
      transform: [{ translateX: f.tx * u }, { translateY: f.ty * u }, { rotate: `${f.rotate}deg` }, { scaleX: f.sx }, { scaleY: f.sy }],
    };
  });
  const markup = useMemo(() => (part.svg ? xml(part.svg) : null), [part.svg]);
  const origin = part.origin ? { transformOrigin: `${(part.origin[0] / GRID_W) * 100}% ${(part.origin[1] / GRID_H) * 100}%` } : null;
  const text = part.text ? figure(part.text.value, ctx) : null;
  const w = GRID_W * u, h = GRID_H * u;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, origin, style]}>
      {markup && <SvgXml xml={markup} width={w} height={h} />}
      {part.draw && (
        <Svg width={w} height={h} viewBox={`0 0 ${GRID_W} ${GRID_H}`} style={StyleSheet.absoluteFill}>
          <Stroke {...part.draw} cap={part.draw.cap ?? "round"} opacity={part.draw.opacity ?? 1} p={p} />
        </Svg>
      )}
      {part.text && text && (
        <View style={{ position: "absolute", left: part.text.x * u, top: part.text.y * u, width: part.text.w * u, alignItems: "center" }}>
          <Text allowFontScaling={false} numberOfLines={1}
            style={{ fontFamily: font.bold, fontSize: part.text.size * u, lineHeight: part.text.size * u * 1.25, color: part.text.color,
              fontVariant: ["tabular-nums"], writingDirection: "ltr", includeFontPadding: false }}>{text}</Text>
        </View>
      )}
      {part.parts?.filter((child) => shown(child, evening)).map((child) => <Layer key={child.id} part={child} ctx={ctx} />)}
    </Animated.View>
  );
}

/** One occasion's art in its grid box, anchored at the bottom-left of its parent. */
export function SceneArt({ scene, ...ctx }: ArtProps) {
  const art = SCENE_ART[scene];
  return (
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden
      testID={`ambience-art-${scene}`} style={{ position: "absolute", left: 0, bottom: 0, width: GRID_W * ctx.u, height: GRID_H * ctx.u }}>
      {art.parts.filter((part) => shown(part, ctx.evening)).map((part) => <Layer key={part.id} part={part} ctx={ctx} />)}
    </View>
  );
}
