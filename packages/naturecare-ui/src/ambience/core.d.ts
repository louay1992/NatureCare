export declare const GRID_W: 128;
export declare const GRID_H: 100;
export declare const ENTRANCE_MS: number;
export declare const HANDOFF_MS: number;
export declare const NIGHT_GLOW: number;
export declare const ink: Readonly<Record<string, string>>;

export type Ease = "linear" | "out" | "inOut" | "in" | "back";
/** [p, value, ease?]: p ascending in [0, 1]. */
export type Key = readonly [number, number] | readonly [number, number, Ease];
export type Track = readonly Key[];
/** [x, y, w, h] in grid units, in the part's own space before its tracks move it (see partBox in core.js). */
export type Box = readonly [number, number, number, number];
export type Draw = { d: string; stroke: string; width: number; length: number; track: Track; cap?: "round" | "butt"; opacity?: number;
  /** The stroke's own box, once withBoxes() has read the scene. */
  box?: Box };
export type ArtText = { x: number; y: number; w: number; size: number; color: string; value: "year" | "previousYear" | "years" };
export type Part = {
  id: string;
  /** Static SVG markup on the 128 × 100 grid (no <svg> element, no scripts, no external references). */
  svg?: string;
  origin?: readonly [number, number];
  tx?: Track; ty?: Track; rotate?: Track; scale?: Track; sx?: Track; sy?: Track; opacity?: Track;
  glow?: boolean;
  when?: "day" | "evening";
  draw?: Draw;
  text?: ArtText;
  parts?: readonly Part[];
  /** What the part draws with its children, once withBoxes() has read the scene (index.js does). A child's layer sits
   * in its parent's at (child.box[0] − box[0], child.box[1] − box[1]); the part turns about (origin − box[0..1]). */
  box?: Box;
};
export type SceneArt = { parts: readonly Part[] };
export type Frame = { tx: number; ty: number; rotate: number; sx: number; sy: number; opacity: number };
export type FigureContext = { year: number | null; years: number | null };

export declare function ease(kind: Ease | undefined, t: number): number;
export declare function evaluate(track: Track, p: number): number;
/** Only the tracks are read. */
export type Motion = Pick<Part, "tx" | "ty" | "rotate" | "scale" | "sx" | "sy" | "opacity">;
export declare function frame(part: Motion, p: number): Frame;
/** The part's opacity at p = 1 times its parent's. */
export declare function restOpacity(part: Pick<Part, "opacity">, parent?: number): number;
/** Whether anything of the part shows once settled (its `when`, opacity and scale at p = 1, something drawn, or a child
 * that shows). A settled visit or reduced motion need not mount a part for which this is false. */
export declare function settledVisible(part: Part, evening?: boolean, parent?: number): boolean;
export declare const BOX_MARGIN: number;
/** [x0, y0, x1, y1] of static SVG markup, every shape widened by its stroke and by BOX_MARGIN at least. */
export declare function markupBounds(svg: string): [number, number, number, number];
export declare function drawBox(draw: Draw): Box;
/** The part's box (markup, stroke, figure and children), or null when it draws nothing. */
export declare function partBox(part: Part): Box | null;
/** The scene with `box` on every part and `draw.box` on every draw (a copy; the description is left as it is). */
export declare function withBoxes(scene: SceneArt): SceneArt;
export declare function leaving(glow: boolean, q: number): number;
export declare function figure(value: ArtText["value"], ctx: FigureContext): string | null;
export declare function starPath(cx: number, cy: number, outer: number, inner: number, points: number, turn?: number): string;

export type Flake = { x: number; size: number; speed: number; phase: number; amp: number; freq: number; depth: number };
export type Drop = { x: number; len: number; speed: number; width: number; depth: number; phase: number };
export declare const WEATHER_COUNTS: { snow: readonly number[]; rain: readonly number[]; ripples: readonly number[] };
export declare const STILL_AT: number;
export declare const RAIN_ANGLE: number;
export declare function seeded(seed: number): () => number;
export declare function snowFlakes(intensity: 1 | 2 | 3): Flake[];
export declare function rainDrops(intensity: 1 | 2 | 3): Drop[];
export declare function quiet(x: number, y: number, w: number, h: number, floor: number): number;
export declare function flakeAt(f: Flake, clock: number, w: number, h: number): [number, number, number];
export declare function dropAt(d: Drop, clock: number, w: number, h: number): [number, number, number];
export declare function rippleAt(i: number, clock: number, w: number, h: number): [number, number, number, number, number];
export declare function snowTrace(w: number): { d: string; opacity: number }[];
export declare const SNOW_COLOR: string;
export declare const RAIN_COLOR: string;
export declare const RAIN_LIGHT: [string, string];
export declare function eveningAt(ms: number): boolean;
export declare const TITLE_INSET: number;
