// The hero stage draws only <Path> (PR #517, 21 December 2026). Twice on the slow API 31 and 33 emulators the supervisor
// app died while the stage turned to a new board: a NullPointerException in react-native-svg's RectView.relativeOnWidth,
// because the native view was created and drawn from a props map with no "x" (runs 50815050458 and 50850431855). Every
// board turn mounts a new layer (its glow, its rings, its mark and its panel) under views Reanimated animates, and on
// Android a node created from a partial props map draws with its lengths unset. Rect, Circle, Ellipse and Line read
// those lengths without a default; a Path starts with an empty path, so a missing `d` draws nothing for a frame instead
// of killing the app. So everything the stage mounts on a turn is drawn with Path: the kit's own shapes are written as
// paths (svgPath.ts), and a lucide icon whose drawing uses another shape comes from design/icons/pathGlyphs.ts, built
// from the same lucide data with every shape turned into its path.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { circlePath, pathOnlyIcon, rectPath } from "../../../packages/naturecare-ui/src/svgPath.ts";

const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
const SHAPES = /<(Rect|Circle|Ellipse|Line|Polygon|Polyline)\b/g;
const lucideDir = new URL("../node_modules/lucide-react-native/dist/cjs/icons/", import.meta.url);
const kebab = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/([A-Za-z])([0-9])/g, "$1-$2").toLowerCase();
type Node = [string, Record<string, string>];

/** The drawing of one lucide icon, read from its own file (the package itself needs react-native to load). */
function iconFile(file: string): { name: string; size: number; node: Node[] } {
  const text = readFileSync(new URL(`${file}.js`, lucideDir), "utf8");
  const match = text.match(/const __iconData = (\{[\s\S]*?\n\});/);
  assert.ok(match, `lucide icon ${file}.js has no __iconData`);
  return new Function(`return (${match[1]});`)();
}
const iconData = (name: string) => iconFile(kebab(name));
const onlyPaths = (data: { node: Node[] }) => data.node.every(([tag]) => tag === "path");

function block(text: string, start: string) {
  const from = text.indexOf(start);
  assert.ok(from >= 0, `${start} not found`);
  const end = text.indexOf("\n});", from);
  return text.slice(from, end);
}

test("a board turn mounts only Paths in the stage's backdrop: the glow and its two rings", () => {
  const layer = block(read("../../../packages/naturecare-ui/src/HeroStage.tsx"), "const StageLayer = memo(");
  assert.deepEqual([...layer.matchAll(SHAPES)].map((m) => m[1]), [],
    "StageLayer remounts on every turn; a Rect or Circle created without its x or cx throws in RectView.relativeOnWidth");
  assert.match(layer, /<Path d=\{rectPath\(0, 0, width, height\)\} fill=\{`url\(#glow-\$\{layer\.key\}\)`\}/);
});

test("the stage's figures (the ring) draw with Paths too, the animated arc included", () => {
  const figures = read("../../../packages/naturecare-ui/src/StageFigures.tsx");
  assert.deepEqual([...figures.matchAll(SHAPES)].map((m) => m[1]), []);
  assert.match(figures, /createAnimatedComponent\(Path\)/);
});

test("every lucide icon a stage panel draws, its mark included, is drawn with paths only", () => {
  const glyphs = read("../src/design/icons/pathGlyphs.ts");
  const converted = new Set([...glyphs.matchAll(/export const (\w+) = createLucideIcon\(pathOnlyIcon\((\w+)\)\);/g)].map((m) => m[1]));
  for (const file of ["../src/live/storefront/StagePanels.tsx", "../src/live/supervisor/TeamOverview.tsx", "../src/live/storefront/DeliveryMotion.tsx"]) {
    const text = read(file);
    const root = text.match(/import \{([^}]*)\} from "lucide-react-native";/);
    assert.ok(root, `${file} imports its icons from lucide`);
    for (const raw of root[1].split(",")) {
      const name = raw.trim();
      if (!name || name.startsWith("type ")) continue;
      assert.ok(onlyPaths(iconData(name)), `${file}: lucide's ${name} draws a ${iconData(name).node.find(([tag]) => tag !== "path")?.[0]}; take it from design/icons/pathGlyphs`);
    }
    const local = text.match(/import \{([^}]*)\} from "[./]+\/design\/icons\/pathGlyphs";/);
    for (const name of local ? local[1].split(",").map((s) => s.trim()).filter(Boolean) : [])
      assert.ok(converted.has(name), `${file}: ${name} is not one of the path-only glyphs`);
  }
  for (const name of converted) assert.ok(!onlyPaths(iconData(name)), `${name} is already path-only in lucide; import it from the package`);
});

test("a shape turns into the path that draws the same outline, from the same start and in the same direction", () => {
  assert.equal(rectPath(0, 0, 320, 180), "M0 0H320V180H0Z");
  assert.equal(rectPath(2, 3, 20, 14, 2), "M4 3H20A2 2 0 0 1 22 5V15A2 2 0 0 1 20 17H4A2 2 0 0 1 2 15V5A2 2 0 0 1 4 3Z");
  assert.equal(rectPath(0, 0, 10, 4, 9), "M5 0H5A5 2 0 0 1 10 2V2A5 2 0 0 1 5 4H5A5 2 0 0 1 0 2V2A5 2 0 0 1 5 0Z", "rx and ry are held to half the side");
  // A circle starts at its right (3 o'clock) and runs clockwise, like react-native-svg's Circle, so a ring drawn by a
  // dash keeps its start at the top once turned -90°.
  assert.equal(circlePath(46, 46, 42), "M88 46A42 42 0 1 1 4 46A42 42 0 1 1 88 46Z");
  assert.equal(circlePath(0.5, 0.25, 1 / 3), "M0.833 0.25A0.333 0.333 0 1 1 0.167 0.25A0.333 0.333 0 1 1 0.833 0.25Z");
});

test("a lucide drawing keeps its paths and keys, and each other shape becomes its path", () => {
  const icon = pathOnlyIcon({
    name: "sample", size: 24,
    node: [
      ["path", { d: "M1 1h2", key: "a" }],
      ["rect", { x: "8", y: "2", width: "8", height: "4", rx: "1", ry: "1", key: "b" }],
      ["circle", { cx: "17", cy: "18", r: "2", key: "c" }],
      ["ellipse", { cx: "12", cy: "5", rx: "9", ry: "3", key: "d" }],
      ["line", { x1: "8.5", x2: "15.5", y1: "13.5", y2: "10.5", key: "e" }],
      ["polyline", { points: "3.29 7 12 12 20.71 7", key: "f" }],
      ["polygon", { points: "3,1 5,4 1,4", key: "g" }],
    ],
  });
  assert.equal(icon.name, "sample");
  assert.deepEqual(icon.node, [
    ["path", { d: "M1 1h2", key: "a" }],
    ["path", { d: "M9 2H15A1 1 0 0 1 16 3V5A1 1 0 0 1 15 6H9A1 1 0 0 1 8 5V3A1 1 0 0 1 9 2Z", key: "b" }],
    ["path", { d: "M19 18A2 2 0 1 1 15 18A2 2 0 1 1 19 18Z", key: "c" }],
    ["path", { d: "M21 5A9 3 0 1 1 3 5A9 3 0 1 1 21 5Z", key: "d" }],
    ["path", { d: "M8.5 13.5L15.5 10.5", key: "e" }],
    ["path", { d: "M3.29 7L12 12L20.71 7", key: "f" }],
    ["path", { d: "M3 1L5 4L1 4Z", key: "g" }],
  ]);
  assert.throws(() => pathOnlyIcon({ name: "group", node: [["g", { key: "x" }]] }), /cannot draw "g"/);
});

test("every path-only glyph converts its lucide drawing whole: one path per shape, nothing left over", () => {
  const glyphs = read("../src/design/icons/pathGlyphs.ts");
  const imports = [...glyphs.matchAll(/import \{ __iconData as (\w+) \} from "lucide-react-native\/icons\/([\w-]+)";/g)];
  assert.ok(imports.length >= 10, "the glyphs read their drawings from lucide's own icon files");
  for (const [, local, file] of imports) {
    const source = iconFile(file);
    const icon = pathOnlyIcon(source);
    assert.equal(icon.node.length, source.node.length, `${local} (${file})`);
    assert.ok(icon.node.every(([tag, attrs]) => tag === "path" && typeof attrs.d === "string" && attrs.d.length > 0), local);
  }
});
