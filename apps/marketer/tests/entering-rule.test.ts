// A result, an error, an instruction or a button never enters through Reanimated's `entering`: on Android it can stay
// invisible in its own room (docs/entering-animations.ar.md). Such a thing arrives in the kit's Landing, which always
// ends readable. `entering` is left to the reviewed places below, each with its reason; a new one fails here.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { entrances, entrancesIn, type Found } from "../../../packages/naturecare-ui/testing/enteringRule.ts";
import { root } from "../../../packages/naturecare-ui/testing/screenRig.ts";

// The captain's and the customer's screens are held to it by their own tests (entrances.test.ts there), which their checks run.
const folders = ["apps/marketer/src", "packages/naturecare-ui/src"];

/** Reviewed: file, what stands after `entering`, how many times, and why it may stay. */
const reviewed: [file: string, value: string, times: number, why: string][] = [
  ["apps/marketer/src/live/Shell.tsx", "sharedWeb || !web || arrival ? undefined", 1, "the browser only (a CSS animation); the phone's screens arrive in Landing"],
  ["apps/marketer/src/live/ads/Motion.tsx", "reduced ? undefined : entering", 1, "the browser only (a CSS animation); the phone's steps arrive in Landing"],
  ["apps/marketer/src/live/ads/Motion.tsx", "reduced ? undefined : brandArrival", 1, "decoration: the mark, hidden from screen readers"],
  ["apps/marketer/src/live/plus/PlusMark.tsx", "play ? wordEntrance : undefined", 1, "decoration: the word beside the flower, once per app session"],
  ["apps/marketer/src/live/plus/WheelStage.tsx", "FadeIn.duration(120)", 1, "decoration: «−١» leaving the count, hidden from screen readers"],
  ["apps/marketer/src/live/plus/monthly/BloomCelebration.tsx", "animateChildren ? FadeIn.duration(150) : undefined", 1, "never on Android (animateChildren): the native dialog fades there"],
  ["apps/marketer/src/live/plus/monthly/BloomCelebration.tsx", "animateChildren ? FadeInDown.duration(240) : undefined", 1, "never on Android (animateChildren): the native dialog fades there"],
  ["apps/marketer/src/live/screens/Appearance.tsx", "ZoomIn.duration(motion.slow)", 1, "decoration: the night wash behind the preview"],
  ["packages/naturecare-ui/src/HeroStage.tsx", "false", 1, "no layout animation: whether a panel is arriving, the kit's own yes or no to its lines"],
  ["packages/naturecare-ui/src/HeroStage.tsx", "arriving", 1, "no layout animation: whether a panel is arriving, the kit's own yes or no to its lines"],
];
const all = entrancesIn(folders);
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
  // Handed over by a name, a variable, a spread or a computed key: the value says nothing here, so its name is enough.
  assert.equal(seen("const entering = FadeIn.duration(1); const p = { entering, exiting: FadeOut };"), 1, "by shorthand");
  assert.equal(seen("const arrive = FadeIn.duration(1); const p = { entering: arrive };"), 1, "by a variable");
  assert.equal(seen("<Animated.View {...{ entering: arrive }} />"), 1, "by a spread");
  assert.equal(seen("const p = { entering: dockIn };"), 1, "by a value from elsewhere");
  assert.equal(seen('const p = { ["entering"]: FadeIn };'), 1, "by a computed key");
  assert.equal(seen('const key = "entering"; const p = { [key]: FadeIn };'), 1, "by a key held in a variable");
  assert.equal(seen("p.entering = FadeIn; p['entering'] = FadeIn;"), 2, "set afterwards");
  assert.equal(seen("const p = { get entering() { return FadeIn; } };"), 1, "by a getter");
  assert.equal(seen("// <Animated.View entering={FadeIn}>\n<Landing><Banner /></Landing>"), 0);
  assert.equal(seen("type P = { entering: boolean }; function Row({ entering }: P) { return entering ? 1 : 2; }"), 0, "reading a prop is not passing one");
});

test("what is reviewed as «the browser only» or as a yes or no is so in the code", () => {
  const read = (file: string) => readFileSync(path.join(root, "apps/marketer/src/live", file), "utf8");
  // Reanimated mounts an entering view at opacity 0 on Android whatever its initial values, so a softer start is no reason.
  assert.match(read("ads/Motion.tsx"), /if \(!webArrival\) return <Landing \{\.\.\.phoneArrival\[direction\]\}[\s\S]*?return <Animated\.View entering=\{reduced \? undefined : entering\}/);
  assert.match(read("Shell.tsx"), /const web = Platform\.OS === "web";[\s\S]*function LayerArrival[\s\S]*?if \(!web\) return <Landing \{\.\.\.landing\} play=\{!!landing\}/);
  assert.match(readFileSync(path.join(root, "packages/naturecare-ui/src/HeroStage.tsx"), "utf8"), /type Entry = \{ entering: boolean;/, "a yes or no, never a builder");
  assert.match(read("plus/monthly/BloomCelebration.tsx"), /const nativeDialog = Platform\.OS === "android";\s+const animateChildren = !nativeDialog && !reduced;/);
});
