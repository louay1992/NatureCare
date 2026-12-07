// The box each part of a scene actually draws in, on the 128 × 100 grid, so the app sizes every layer and every Svg to its
// content instead of the whole grid (on Android each Svg keeps a bitmap of its full size and is blended over the card on
// every redrawn frame; a part covers 1–15% of the grid).
// - Computed once per part at first use from the shared description (packages/naturecare-ui/src/ambience), with no
//   browser: the markup's paths (M L H V C S Q T A Z, absolute and relative), rects, circles and ellipses, group
//   transforms and clip paths, plus a margin for the stroke, its caps and joins. A curve counts its control points and an
//   arc its whole ellipse, so the box may be a little larger than the drawing, never smaller.
// - When the shared description carries its own boxes (core.js withBoxes: `box` on every part, its drawing and its
//   children; `draw.box` on every stroke), the layer takes the union of both and a stroke's Svg takes `draw.box`. The
//   markup's own Svg is always measured here, since this reader also follows clip paths (each strip of the unrolling flag
//   carries the whole flag, clipped to one strip).
// - The Svg clips at the grid's edges today, so the drawing's box is clipped to the grid too: nothing that was hidden
//   outside it appears.
// Plain TypeScript (no React Native), so the unit tests run it directly.
import type { Draw, Part } from "@naturecare/ui/src/ambience";

/** [x, y, w, h] in grid units. */
export type Box = readonly [number, number, number, number];
type Bounds = { x0: number; y0: number; x1: number; y1: number };
type Matrix = readonly [number, number, number, number, number, number];

export const GRID_BOX: Box = [0, 0, 128, 100];
const ID: Matrix = [1, 0, 0, 1, 0, 0];
/** Antialiasing room around every drawing, in grid units. */
const SOFT = 0.75;

const empty = (): Bounds => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
const isEmpty = (b: Bounds) => !(b.x1 >= b.x0 && b.y1 >= b.y0);
const add = (b: Bounds, x: number, y: number) => {
  if (x < b.x0) b.x0 = x;
  if (x > b.x1) b.x1 = x;
  if (y < b.y0) b.y0 = y;
  if (y > b.y1) b.y1 = y;
};
const union = (a: Bounds, b: Bounds) => {
  if (isEmpty(b)) return;
  add(a, b.x0, b.y0);
  add(a, b.x1, b.y1);
};
const grow = (b: Bounds, m: number): Bounds => (isEmpty(b) ? b : { x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m });
const meet = (a: Bounds, b: Bounds): Bounds => ({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) });
const multiply = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];
/** The bounds of b once transformed by m (its four corners). */
const mapped = (m: Matrix, b: Bounds): Bounds => {
  if (isEmpty(b)) return b;
  const out = empty();
  for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) add(out, m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
  return out;
};

function transformOf(value: string | undefined): Matrix {
  let m = ID;
  if (!value) return m;
  for (const [, name, args] of value.matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)) {
    const v = args.split(/[\s,]+/).filter(Boolean).map(Number);
    let t: Matrix = ID;
    if (name === "matrix" && v.length === 6) t = v as unknown as Matrix;
    else if (name === "translate") t = [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0];
    else if (name === "scale") t = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
    else if (name === "rotate") {
      const a = ((v[0] ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      t = [c, s, -s, c, 0, 0];
      if (v.length === 3) t = multiply(multiply([1, 0, 0, 1, v[1], v[2]], t), [1, 0, 0, 1, -v[1], -v[2]]);
    } else if (name === "skewX") t = [1, 0, Math.tan(((v[0] ?? 0) * Math.PI) / 180), 1, 0, 0];
    else if (name === "skewY") t = [1, Math.tan(((v[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0];
    m = multiply(m, t);
  }
  return m;
}

/** The centre of an SVG arc (endpoint parameterisation), with its radii scaled up when they are too small. */
function arcBounds(b: Bounds, x1: number, y1: number, rx: number, ry: number, phi: number, large: boolean, sweep: boolean, x2: number, y2: number) {
  rx = Math.abs(rx); ry = Math.abs(ry);
  add(b, x1, y1);
  add(b, x2, y2);
  if (!rx || !ry) return;
  const a = (phi * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const xp = c * dx + s * dy, yp = -s * dx + c * dy;
  const lambda = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
  if (lambda > 1) { rx *= Math.sqrt(lambda); ry *= Math.sqrt(lambda); }
  const num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp;
  const den = rx * rx * yp * yp + ry * ry * xp * xp;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / (den || 1)));
  const cxp = (k * rx * yp) / ry, cyp = (-k * ry * xp) / rx;
  const cx = c * cxp - s * cyp + (x1 + x2) / 2, cy = s * cxp + c * cyp + (y1 + y2) / 2;
  // The whole ellipse (its axis-aligned bounds when it is turned).
  const hx = Math.hypot(rx * c, ry * s), hy = Math.hypot(rx * s, ry * c);
  add(b, cx - hx, cy - hy);
  add(b, cx + hx, cy + hy);
}

/** The bounds of a path's geometry (control points included), without the stroke. */
export function pathBounds(d: string): Bounds {
  const b = empty();
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? [];
  let i = 0, cmd = "", x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0;
  const num = () => Number(tokens[i++]);
  const more = () => i < tokens.length && !/[a-zA-Z]/.test(tokens[i]);
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    const ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === "Z") { x = sx; y = sy; add(b, x, y); cx = x; cy = y; continue; }
    if (!more()) { i++; continue; }
    if (C === "M") { x = ox + num(); y = oy + num(); sx = x; sy = y; add(b, x, y); cx = x; cy = y; cmd = rel ? "l" : "L"; }
    else if (C === "L" || C === "T") { x = ox + num(); y = oy + num(); add(b, x, y); cx = x; cy = y; }
    else if (C === "H") { x = ox + num(); add(b, x, y); cx = x; cy = y; }
    else if (C === "V") { y = oy + num(); add(b, x, y); cx = x; cy = y; }
    else if (C === "C") {
      const x1 = ox + num(), y1 = oy + num(), x2 = ox + num(), y2 = oy + num();
      x = ox + num(); y = oy + num();
      add(b, x1, y1); add(b, x2, y2); add(b, x, y); cx = x2; cy = y2;
    } else if (C === "S") {
      add(b, 2 * x - cx, 2 * y - cy);
      const x2 = ox + num(), y2 = oy + num();
      x = ox + num(); y = oy + num();
      add(b, x2, y2); add(b, x, y); cx = x2; cy = y2;
    } else if (C === "Q") {
      const x1 = ox + num(), y1 = oy + num();
      x = ox + num(); y = oy + num();
      add(b, x1, y1); add(b, x, y); cx = x1; cy = y1;
    } else if (C === "A") {
      const rx = num(), ry = num(), phi = num(), large = num() !== 0, sweep = num() !== 0;
      const nx = ox + num(), ny = oy + num();
      arcBounds(b, x, y, rx, ry, phi, large, sweep, nx, ny);
      x = nx; y = ny; cx = x; cy = y;
    } else i++;
  }
  return b;
}

const attr = (attrs: string, name: string) => attrs.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];

/** The bounds of a piece of markup on the grid: what it paints (not its <defs> or clip paths), strokes included. */
export function markupBounds(svg: string): Bounds {
  const clips = new Map<string, Bounds>();
  // passUp: what this element paints counts for its parent (not a clip path, a gradient or <defs>, whose children are
  // only definitions).
  type Frame = { m: Matrix; stroke: number; passUp: boolean; clip: Bounds | null; clipId?: string; b: Bounds };
  const root: Frame = { m: ID, stroke: 0, passUp: true, clip: null, b: empty() };
  const stack: Frame[] = [root];
  const done = (frame: Frame, parent: Frame) => {
    if (frame.clipId) clips.set(frame.clipId, frame.b);
    else if (frame.passUp) union(parent.b, frame.clip ? meet(frame.b, frame.clip) : frame.b);
  };
  for (const [, close, tag, attrs = "", self] of svg.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)) {
    const top = stack[stack.length - 1];
    if (close) {
      if (stack.length > 1) {
        stack.pop();
        done(top, stack[stack.length - 1]);
      }
      continue;
    }
    const m = multiply(top.m, transformOf(attr(attrs, "transform")));
    const strokeAttr = attr(attrs, "stroke");
    const width = attr(attrs, "stroke-width");
    const stroke = strokeAttr === "none" ? 0 : width != null ? Number(width) : strokeAttr ? Math.max(top.stroke, 1) : top.stroke;
    const clipRef = attr(attrs, "clip-path")?.match(/url\(#([^)]+)\)/)?.[1];
    const clip = clipRef && clips.has(clipRef) ? mapped(m, clips.get(clipRef)!) : null;
    const isClipDef = tag === "clipPath";
    const passUp = tag !== "defs" && !isClipDef && !/Gradient$|^stop$|^pattern$|^mask$|^filter$/.test(tag);
    const frame: Frame = { m, stroke, passUp, clip, clipId: isClipDef ? attr(attrs, "id") : undefined, b: empty() };
    // Geometry of this element, in its own user space.
    let own: Bounds | null = null;
    const n = (k: string) => Number(attr(attrs, k) ?? 0);
    if (tag === "path") own = pathBounds(attr(attrs, "d") ?? "");
    else if (tag === "rect") own = { x0: n("x"), y0: n("y"), x1: n("x") + n("width"), y1: n("y") + n("height") };
    else if (tag === "circle") own = { x0: n("cx") - n("r"), y0: n("cy") - n("r"), x1: n("cx") + n("r"), y1: n("cy") + n("r") };
    else if (tag === "ellipse") own = { x0: n("cx") - n("rx"), y0: n("cy") - n("ry"), x1: n("cx") + n("rx"), y1: n("cy") + n("ry") };
    else if (tag === "line") own = { x0: Math.min(n("x1"), n("x2")), y0: Math.min(n("y1"), n("y2")), x1: Math.max(n("x1"), n("x2")), y1: Math.max(n("y1"), n("y2")) };
    if (own && !isEmpty(own)) {
      // A stroke reaches half its width out, a miter join up to twice its width (the default miter limit is 4).
      const reach = isClipDef ? 0 : stroke * 2;
      union(frame.b, mapped(m, grow(own, reach)));
    }
    if (self) done(frame, top);
    else stack.push(frame);
  }
  return root.b;
}

/** The bounds of a drawn stroke (round or butt caps reach half its width; joins are round in practice, 2× to be safe). */
export const drawBounds = (draw: Draw): Bounds => grow(pathBounds(draw.d), draw.width * 2);

const GRID: Bounds = { x0: 0, y0: 0, x1: 128, y1: 100 };
const toBox = (b: Bounds): Box | null => (isEmpty(b) || b.x1 - b.x0 <= 0 || b.y1 - b.y0 <= 0 ? null : [b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0]);
const fromBox = (box: readonly number[]): Bounds => ({ x0: box[0], y0: box[1], x1: box[0] + box[2], y1: box[1] + box[3] });

export type PartBoxes = {
  /** The Svg of the part's markup, clipped to the grid (null: no markup, or nothing on the grid). */
  svg: Box | null;
  /** The Svg of its drawn stroke, clipped to the grid. */
  draw: Box | null;
  /** Its figure (the year, the completed years): the text's slot. */
  text: Box | null;
};

const cache = new WeakMap<Part, PartBoxes>();
/** The boxes of one part's own drawing (not its children), in grid units. */
export function partBoxes(part: Part): PartBoxes {
  let hit = cache.get(part);
  if (hit) return hit;
  const svg = part.svg ? toBox(meet(grow(markupBounds(part.svg), SOFT), GRID)) : null;
  const given = (part.draw as (Draw & { box?: readonly number[] }) | undefined)?.box;
  const draw = part.draw ? toBox(meet(given?.length === 4 ? fromBox(given) : grow(drawBounds(part.draw), SOFT), GRID)) : null;
  // The figure is a line of text in a slot `w` wide at (x, y); a figure wider than its slot overflows it equally on both
  // sides, so the slot is doubled for the layer's box (the text itself is never clipped).
  const text = part.text ? [part.text.x - part.text.w / 2, part.text.y, part.text.w * 2, part.text.size * 1.5] as const : null;
  hit = { svg, draw, text };
  cache.set(part, hit);
  return hit;
}

/** The layer's box: its own drawing and every child's, so children stay inside their parent's view (with the shared
 * description's own box when it has one). */
export function layerBox(part: Part, children: readonly Part[] = part.parts ?? []): Box | null {
  const b = empty();
  const given = (part as Part & { box?: readonly number[] | null }).box;
  if (given?.length === 4) union(b, fromBox(given));
  const own = partBoxes(part);
  for (const box of [own.svg, own.draw, own.text]) if (box) union(b, fromBox(box));
  for (const child of children) {
    const c = layerBox(child);
    if (c) union(b, fromBox(c));
  }
  return toBox(b);
}

/** A box grown outward to whole device pixels (`ratio` pixels per grid unit), so a layer placed at it sits on the same
 * pixel grid as the full-grid layer did and its Svg maps the drawing at exactly the same scale. */
export function snap(box: Box, ratio: number): Box {
  const x0 = Math.floor(box[0] * ratio + 1e-6) / ratio, y0 = Math.floor(box[1] * ratio + 1e-6) / ratio;
  const x1 = Math.ceil((box[0] + box[2]) * ratio - 1e-6) / ratio, y1 = Math.ceil((box[1] + box[3]) * ratio - 1e-6) / ratio;
  return [x0, y0, x1 - x0, y1 - y0];
}
