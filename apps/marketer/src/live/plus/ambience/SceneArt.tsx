// The app's renderer of the seasonal scenes (packages/naturecare-ui/src/ambience: one description shared with the
// console's preview, so both show the same card). Each part is a layer moved on the UI thread by its tracks over the
// entrance `p` (translate → rotate → scale about its origin, like the icons in design/icons/parts.tsx). Child parts move
// with their parent. Drawn strokes animate their dash offset; figures (a year, the completed years) are text drawn at the
// grid's scale and never resized with the text size, since the card's own title carries the words for reading and for
// TalkBack. The whole art is decorative: hidden from accessibility and transparent to touch.
//
// What it costs (the card stays on screen while she scrolls, and an entrance plays once per cycle):
// - Each layer and each Svg is only as large as what its part draws (box.ts), not the whole 128 × 100 grid: on Android
//   every Svg keeps a bitmap of its own size, re-drawn whole when a stroke moves, and blended over the card each frame.
//   Its place, its origin and its viewBox are shifted by the box, so the picture is the same pixel for pixel.
// - A layer sends an update only when its frame changed: the transform is one string with fixed decimals, so an idle
//   layer compares equal and sends nothing; a part with no tracks is a plain view.
// - A settled scene (no entrance this visit, or reduced motion) mounts only the parts that can be seen at rest, as plain
//   views with their final frame: no worklet at all. An entrance (the first visit of the cycle, or a replay) mounts them all.
import React, { memo, useMemo } from "react";
import { PixelRatio, Platform, Text, View } from "react-native";
import Svg, { Path, SvgXml } from "react-native-svg";
import Animated, { useAnimatedProps, useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { font } from "../../../design/tokens";
import {
  evaluate, figure, frame, GRID_H, GRID_W, leaving, NIGHT_GLOW, SCENE_ART, settledVisible, type Motion, type OccasionId, type Part, type Track,
} from "@naturecare/ui/src/ambience";
import { GRID_BOX, layerBox, partBoxes, snap, type Box } from "./box";
import { partsToMount, restOpacity, transformString, type RestTest } from "./plan";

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
  /** Only the parts that can be seen once settled (a settled visit, or a scene that hands over). */
  restOnly?: boolean;
  /** Nothing moves (p stays 1): every layer is a plain view with its final frame. */
  still?: boolean;
  /** The whole art's opacity (its arrival after the screen, a replay's exit); 1 at rest. */
  veil?: SharedValue<number>;
};
type Ctx = Omit<ArtProps, "scene" | "veil"> & { ratio: number; visible: RestTest };

const AnimatedPath = Animated.createAnimatedComponent(Path);
const has = { tx: 1, ty: 2, rotate: 4, sx: 8, sy: 16 } as const;
const motionOf = (part: Part): Motion => ({ tx: part.tx, ty: part.ty, rotate: part.rotate, scale: part.scale, sx: part.sx, sy: part.sy, opacity: part.opacity });
const flagsOf = (part: Part) =>
  (part.tx ? has.tx : 0) | (part.ty ? has.ty : 0) | (part.rotate ? has.rotate : 0) | (part.scale || part.sx ? has.sx : 0) | (part.scale || part.sy ? has.sy : 0);

const opacityOf = (value: number) => {
  "worklet";
  return Math.round(value * 1000) / 1000;
};

const markupIn = (svg: string, box: Box) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(" ")}" fill="none">${svg}</svg>`;
const place = (box: Box, parent: Box, u: number) => ({ position: "absolute" as const, left: (box[0] - parent[0]) * u, top: (box[1] - parent[1]) * u, width: box[2] * u, height: box[3] * u });

function Stroke({ d, stroke, width, length, track, cap, opacity, p }: {
  d: string; stroke: string; width: number; length: number; track: Track; cap: "round" | "butt"; opacity: number; p: SharedValue<number>;
}) {
  const props = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - evaluate(track, p.value)) }));
  return <AnimatedPath d={d} stroke={stroke} strokeWidth={width} strokeLinecap={cap} fill="none" opacity={opacity}
    strokeDasharray={`${length} ${length}`} animatedProps={props} />;
}

/** The layer's drawing: its markup, its stroke and its figure, each in its own box inside the layer's. */
function Drawing({ part, box, ctx }: { part: Part; box: Box; ctx: Ctx }) {
  const { u, ratio } = ctx;
  const own = partBoxes(part);
  const svgBox = useMemo(() => (own.svg ? snap(own.svg, ratio) : null), [own.svg, ratio]);
  const drawBox = useMemo(() => (own.draw ? snap(own.draw, ratio) : null), [own.draw, ratio]);
  const markup = useMemo(() => (part.svg && svgBox ? markupIn(part.svg, svgBox) : null), [part.svg, svgBox]);
  const text = part.text ? figure(part.text.value, ctx) : null;
  const draw = part.draw;
  return (
    <>
      {markup && svgBox && <SvgXml xml={markup} width={svgBox[2] * u} height={svgBox[3] * u} style={place(svgBox, box, u)} />}
      {draw && drawBox && (
        <Svg width={drawBox[2] * u} height={drawBox[3] * u} viewBox={drawBox.join(" ")} style={place(drawBox, box, u)}>
          {ctx.still
            ? <Path d={draw.d} stroke={draw.stroke} strokeWidth={draw.width} strokeLinecap={draw.cap ?? "round"} fill="none" opacity={draw.opacity ?? 1}
                strokeDasharray={`${draw.length} ${draw.length}`} strokeDashoffset={draw.length * (1 - evaluate(draw.track, 1))} />
            : <Stroke {...draw} cap={draw.cap ?? "round"} opacity={draw.opacity ?? 1} p={ctx.p} />}
        </Svg>
      )}
      {part.text && text && (
        <View style={{ position: "absolute", left: (part.text.x - box[0]) * u, top: (part.text.y - box[1]) * u, width: part.text.w * u, alignItems: "center" }}>
          <Text allowFontScaling={false} numberOfLines={1}
            style={{ fontFamily: font.bold, fontSize: part.text.size * u, lineHeight: part.text.size * u * 1.25, color: part.text.color,
              fontVariant: ["tabular-nums"], writingDirection: "ltr", includeFontPadding: false }}>{text}</Text>
        </View>
      )}
    </>
  );
}

/** A part that moves (or fades as its scene hands over): its frame on the UI thread. */
function MovingLayer({ part, ctx, frameStyle, children }: { part: Part; ctx: Ctx; frameStyle: object; children: React.ReactNode }) {
  const { u, p, q, night } = ctx;
  // Only the tracks travel to the UI thread, not the drawing.
  const motion = useMemo(() => motionOf(part), [part]);
  const flags = flagsOf(part);
  const glow = !!part.glow;
  const dim = glow && night ? NIGHT_GLOW : 1;
  const style = useAnimatedStyle(() => {
    const f = frame(motion, p.value);
    const gone = q ? leaving(glow, q.value) : 1;
    const opacity = opacityOf(f.opacity * dim * gone);
    return flags ? { opacity, transform: transformString(f, u, flags) } : { opacity };
  });
  return <Animated.View pointerEvents="none" style={[frameStyle, style]}>{children}</Animated.View>;
}

const Layer = memo(function Layer({ part, ctx, parent, parentOpacity }: { part: Part; ctx: Ctx; parent: Box; parentOpacity: number }) {
  const { u, ratio, evening, restOnly, still, q, visible } = ctx;
  const opacity = parentOpacity * restOpacity(part);
  const children = useMemo(() => partsToMount(part.parts ?? [], evening, !!restOnly, opacity, visible), [part, evening, restOnly, opacity, visible]);
  const box = useMemo(() => {
    const b = layerBox(part, children);
    return b ? snap(b, ratio) : null;
  }, [part, children, ratio]);
  if (!box) return null;
  // The origin stays where it was on the grid (the full-grid layer's centre when the part names none).
  const origin = part.origin ?? [GRID_W / 2, GRID_H / 2];
  const frameStyle = { ...place(box, parent, u), transformOrigin: [(origin[0] - box[0]) * u, (origin[1] - box[1]) * u, 0] as [number, number, number] };
  const content = (
    <>
      <Drawing part={part} box={box} ctx={ctx} />
      {children.map((child) => <Layer key={child.id} part={child} ctx={ctx} parent={box} parentOpacity={opacity} />)}
    </>
  );
  const flags = flagsOf(part);
  const moves = !still && (flags !== 0 || !!part.opacity || !!q);
  if (moves) return <MovingLayer part={part} ctx={ctx} frameStyle={frameStyle}>{content}</MovingLayer>;
  // Still: the final frame, once.
  const f = frame(motionOf(part), 1);
  const dim = part.glow && ctx.night ? NIGHT_GLOW : 1;
  const finalOpacity = opacityOf(f.opacity * dim);
  return (
    <View pointerEvents="none" style={[frameStyle, finalOpacity !== 1 && { opacity: finalOpacity }, flags !== 0 && { transform: transformString(f, u, flags) }]}>
      {content}
    </View>
  );
});

/** One occasion's art in its grid box, anchored at the bottom-left of its parent. */
export const SceneArt = memo(function SceneArt({ scene, veil, u, p, q, night, evening, year, years, restOnly, still }: ArtProps) {
  // Boxes start and end on whole device pixels, so a part is drawn exactly where the full grid drew it. A browser places
  // an <svg> on whole CSS pixels, so on the web they are snapped to whole points.
  const ratio = Platform.OS === "web" ? u : PixelRatio.get() * u;
  const ctx = useMemo<Ctx>(() => ({
    u, p, q, night, evening, year, years, restOnly, still, ratio,
    visible: (part: Part, parent: number) => settledVisible(part, evening, parent),
  }), [u, p, q, night, evening, year, years, restOnly, still, ratio]);
  const parts = useMemo(() => partsToMount(SCENE_ART[scene].parts, evening, !!restOnly, 1, ctx.visible), [scene, evening, restOnly, ctx.visible]);
  const veilStyle = useAnimatedStyle(() => (veil ? { opacity: veil.value } : {}));
  const box = { position: "absolute" as const, left: 0, bottom: 0, width: GRID_W * u, height: GRID_H * u };
  const layers = parts.map((part) => <Layer key={part.id} part={part} ctx={ctx} parent={GRID_BOX} parentOpacity={1} />);
  const hidden = { pointerEvents: "none" as const, accessible: false, importantForAccessibility: "no-hide-descendants" as const, accessibilityElementsHidden: true, "aria-hidden": true };
  return veil
    ? <Animated.View {...hidden} testID={`ambience-art-${scene}`} style={[box, veilStyle]}>{layers}</Animated.View>
    : <View {...hidden} testID={`ambience-art-${scene}`} style={box}>{layers}</View>;
});
