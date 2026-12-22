// Shapes written as paths, for drawings that mount while the screen moves (the hero stage's board turns).
//
// Why (PR #517, 21 December 2026): on Android a react-native-svg view can be created and drawn from a props map that is
// missing some of its props. Rect, Circle, Ellipse and Line then read an unset length (x, cx, r…) and throw a
// NullPointerException in VirtualView.relativeOnWidth, which kills the app; it happened twice on slow emulators while the
// stage turned. A Path starts with an empty path, so the same race draws nothing for one frame instead. These helpers
// give the outline each shape draws, from the same start and in the same direction, so a dash (a ring that draws
// itself) behaves as it did. Pure: no React, testable without a device.

const num = (value: number) => String(Number(value.toFixed(3)));
const read = (value: unknown) => {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** A rectangle, its corners rounded by rx and ry as SVG does (one given stands for both; each held to half its side). */
export function rectPath(x: number, y: number, width: number, height: number, rx?: number, ry?: number): string {
  let a = rx ?? ry ?? 0, b = ry ?? rx ?? 0;
  a = Math.max(0, Math.min(a, width / 2));
  b = Math.max(0, Math.min(b, height / 2));
  if (!a || !b) return `M${num(x)} ${num(y)}H${num(x + width)}V${num(y + height)}H${num(x)}Z`;
  const arc = (toX: number, toY: number) => `A${num(a)} ${num(b)} 0 0 1 ${num(toX)} ${num(toY)}`;
  return `M${num(x + a)} ${num(y)}H${num(x + width - a)}${arc(x + width, y + b)}V${num(y + height - b)}${arc(x + width - a, y + height)}`
    + `H${num(x + a)}${arc(x, y + height - b)}V${num(y + b)}${arc(x + a, y)}Z`;
}

/** An ellipse, from its right point and clockwise (on screen, y down), like react-native-svg's own Circle and Ellipse. */
export function ellipsePath(cx: number, cy: number, rx: number, ry: number): string {
  const arc = (toX: number) => `A${num(rx)} ${num(ry)} 0 1 1 ${num(toX)} ${num(cy)}`;
  return `M${num(cx + rx)} ${num(cy)}${arc(cx - rx)}${arc(cx + rx)}Z`;
}

/** A circle, from its right point (3 o'clock) and clockwise. */
export const circlePath = (cx: number, cy: number, r: number) => ellipsePath(cx, cy, r, r);

function pointsPath(points: unknown, closed: boolean) {
  const values = String(points ?? "").trim().split(/[\s,]+/).filter(Boolean).map(Number);
  const pairs: string[] = [];
  for (let i = 0; i + 1 < values.length; i += 2) pairs.push(`${num(values[i])} ${num(values[i + 1])}`);
  return pairs.length ? `M${pairs.join("L")}${closed ? "Z" : ""}` : "";
}

type Attributes = Record<string, unknown>;
type DrawingNode = readonly [string, Attributes, ...unknown[]];
const GEOMETRY = ["x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "x1", "y1", "x2", "y2", "points"];

function toPath(tag: string, attrs: Attributes): string {
  switch (tag) {
    case "path": return String(attrs.d ?? "");
    case "rect": return rectPath(read(attrs.x), read(attrs.y), read(attrs.width), read(attrs.height),
      attrs.rx === undefined ? undefined : read(attrs.rx), attrs.ry === undefined ? undefined : read(attrs.ry));
    case "circle": return circlePath(read(attrs.cx), read(attrs.cy), read(attrs.r));
    case "ellipse": return ellipsePath(read(attrs.cx), read(attrs.cy), read(attrs.rx), read(attrs.ry));
    case "line": return `M${num(read(attrs.x1))} ${num(read(attrs.y1))}L${num(read(attrs.x2))} ${num(read(attrs.y2))}`;
    case "polyline": return pointsPath(attrs.points, false);
    case "polygon": return pointsPath(attrs.points, true);
    default: throw Error(`pathOnlyIcon cannot draw "${tag}" as a path`);
  }
}

/**
 * An icon's drawing (lucide's `__iconData`: a list of [tag, attributes]) with every shape turned into the path that
 * draws it. Keys and the other attributes stay; the result is drawn by the same icon component (lucide's
 * `createLucideIcon`), so size, colour and stroke are unchanged.
 */
export function pathOnlyIcon<T extends { node: readonly DrawingNode[] }>(icon: T): T {
  const node = icon.node.map(([tag, attrs]) => {
    if (tag === "path") return [tag, attrs] as const;
    const rest: Attributes = {};
    for (const [name, value] of Object.entries(attrs)) if (!GEOMETRY.includes(name)) rest[name] = value;
    const d = toPath(tag, attrs);
    return ["path", { d, ...rest }] as const;
  });
  return { ...icon, node } as T;
}
