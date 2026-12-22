// A result, an error, an instruction or a button never enters through Reanimated's `entering`: on Android it can stay
// invisible in its own room (docs/entering-animations.ar.md). Such a thing arrives in the kit's Landing, which always
// ends readable. `entering` is left to the reviewed places below, each with its reason; a new one fails here.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";

const ts = createRequire(import.meta.url)("typescript") as typeof import("typescript");
const root = path.resolve(import.meta.dirname, "../../..");
const folders = ["apps/marketer/src", "apps/captain/src", "apps/customer/src", "apps/customer/App.tsx", "packages/naturecare-ui/src"];

/** Reviewed: file, what stands after `entering`, how many times, and why it may stay. */
const reviewed: [file: string, value: string, times: number, why: string][] = [
  ["apps/marketer/src/live/Shell.tsx", "!web || arrival ? undefined", 1, "the browser only (a CSS animation); the phone's screens arrive in Landing"],
  ["apps/marketer/src/live/ads/Motion.tsx", "reduced ? undefined : entering", 1, "the browser only (a CSS animation); the phone's steps arrive in Landing"],
  ["apps/marketer/src/live/ads/Motion.tsx", "reduced ? undefined : brandArrival", 1, "decoration: the mark, hidden from screen readers"],
  ["apps/marketer/src/live/plus/PlusMark.tsx", "play ? wordEntrance : undefined", 1, "decoration: the word beside the flower, once per app session"],
  ["apps/marketer/src/live/plus/WheelStage.tsx", "FadeIn.duration(120)", 1, "decoration: «−١» leaving the count, hidden from screen readers"],
  ["apps/marketer/src/live/plus/monthly/BloomCelebration.tsx", "animateChildren ? FadeIn.duration(150) : undefined", 1, "never on Android (animateChildren): the native dialog fades there"],
  ["apps/marketer/src/live/plus/monthly/BloomCelebration.tsx", "animateChildren ? FadeInDown.duration(240) : undefined", 1, "never on Android (animateChildren): the native dialog fades there"],
  ["apps/marketer/src/live/screens/Appearance.tsx", "ZoomIn.duration(motion.slow)", 1, "decoration: the night wash behind the preview"],
];
/** The kit's own components with a prop of this name (no layout animation). */
const ownProp = new Set(["PeopleRow", "Members", "Wheel"]);

type Found = { file: string; line: number; value: string };
function entrances(file: string, code: string): Found[] {
  const tree = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: Found[] = [];
  // Reanimated's builders in this file (FadeIn, ZoomIn, …): an object may carry one into a view by a spread.
  const add = (node: import("typescript").Node, value: string) => found.push({ file, line: tree.getLineAndCharacterOfPosition(node.getStart()).line + 1, value: value.replace(/\s+/g, " ") });
  const visit = (node: import("typescript").Node) => {
    if (ts.isJsxAttribute(node) && node.name.getText() === "entering" && !ownProp.has(node.parent.parent.tagName.getText()))
      add(node, node.initializer && ts.isJsxExpression(node.initializer) ? node.initializer.expression?.getText() ?? "" : node.initializer?.getText() ?? "");
    if (ts.isPropertyAssignment(node) && node.name.getText().replace(/["']/g, "") === "entering" && /\b(Fade|Slide|Zoom|Bounce|Flip|Stretch|LightSpeed|Roll|Rotate|Pinwheel)In|Keyframe/.test(node.initializer.getText()))
      add(node, node.initializer.getText());
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}
const walk = (at: string): string[] => /\.tsx?$/.test(at) ? [at] : readdirSync(path.join(root, at), { withFileTypes: true })
  .flatMap((entry) => entry.isDirectory() ? walk(`${at}/${entry.name}`) : /\.tsx?$/.test(entry.name) ? [`${at}/${entry.name}`] : []);
const all = folders.flatMap(walk).flatMap((file) => { const code = readFileSync(path.join(root, file), "utf8"); return code.includes("entering") ? entrances(file, code) : []; });
const allowed = (one: Found) => reviewed.find(([file, value]) => file === one.file && one.value.startsWith(value));

test("no result, error, instruction or button enters through Reanimated's `entering`", () => {
  assert.deepEqual(all.filter((one) => !allowed(one)).map((one) => `${one.file}:${one.line} entering={${one.value}}`), [],
    "wrap it in the kit's Landing; only decoration may join the reviewed list, with its reason and its row in docs/entering-animations.ar.md");
});

test("the reviewed list says what is really there", () => {
  for (const [file, value, times, why] of reviewed) {
    assert.equal(all.filter((one) => one.file === file && one.value.startsWith(value)).length, times, `${file}: ${value}`);
    assert.ok(why.length > 20, `${file}: a reason`);
  }
});

test("the rule sees a new one, however it is written", () => {
  const seen = (code: string) => entrances("x.tsx", code).length;
  assert.equal(seen('<Animated.View entering={FadeIn.duration(200)}><Banner message="تم" /></Animated.View>'), 1);
  assert.equal(seen("<Reanimated.View\n  entering={ zoom ? ZoomIn : undefined }\n/>"), 1);
  assert.equal(seen("const fade = { entering: FadeIn.duration(180), exiting: FadeOut };"), 1);
  assert.equal(seen("<MovingText entering={arrive} />"), 1, "a component made animated, too");
  assert.equal(seen("// <Animated.View entering={FadeIn}>\n<Landing><Banner /></Landing>"), 0);
});

test("what is reviewed as «the browser only» is so in the code", () => {
  const read = (file: string) => readFileSync(path.join(root, "apps/marketer/src/live", file), "utf8");
  // Reanimated mounts an entering view at opacity 0 on Android whatever its initial values, so a softer start is no reason.
  assert.match(read("ads/Motion.tsx"), /if \(!webArrival\) return <Landing \{\.\.\.phoneArrival\[direction\]\}[\s\S]*?return <Animated\.View entering=\{reduced \? undefined : entering\}/);
  assert.match(read("Shell.tsx"), /const web = Platform\.OS === "web";[\s\S]*function LayerArrival[\s\S]*?if \(!web\) return <Landing \{\.\.\.landing\} play=\{!!landing\}/);
  assert.match(read("plus/monthly/BloomCelebration.tsx"), /const nativeDialog = Platform\.OS === "android";\s+const animateChildren = !nativeDialog && !reduced;/);
});
