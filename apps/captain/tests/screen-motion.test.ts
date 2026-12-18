// The captain's screen moves (plan 034, docs/motion-map.ar.md §5): a bar destination fades wherever it is opened from,
// every Back comes from the right, and Back mirrors forward on the kit's clock.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(new URL(`../src/ui/${file}`, import.meta.url), "utf8");

test("no navigation defaults to forward; a bar destination fades", () => {
  const app = read("CaptainApp.tsx");
  assert.doesNotMatch(app, /kind: ScreenMotionKind = "forward"/);
  assert.match(app, /: d\(screen\) === 0 \? "fade" : d\(screen\) < d\(seen\.screen\) \? "back" : "forward";/);
});

test("the implicit rule: bar destinations fade, shallower comes back, the rest (same depth included) pushes forward", () => {
  const app = read("CaptainApp.tsx");
  const rule = app.match(/: (d\(screen\) === 0 \? "fade" : [^;]+);/)?.[1];
  const table = app.match(/const screenDepth: Record<string, number> = \{([\s\S]*?)\};/)?.[1];
  assert.ok(rule && table, "the implicit kind rule and the screenDepth table");
  const depth = new Function(`return {${table}};`)() as Record<string, number>;
  const d = (x: string) => depth[x] ?? 1;
  const kind = (from: string, screen: string) =>
    new Function("d", "screen", "seen", `return ${rule};`)(d, screen, { screen: from }) as string;
  // «الأمان والتحديثات» → «تفضيلات الكابتن» (CaptainApp.tsx, the settings screen's `navigate("preferences")`): both depth 2.
  assert.equal(depth.settings, 2);
  assert.equal(depth.preferences, 2);
  assert.equal(kind("settings", "preferences"), "forward");
  assert.equal(kind("hub", "settings"), "forward");
  assert.equal(kind("settings", "hub"), "back");
  assert.equal(kind("home", "orders"), "fade");
  assert.equal(kind("hub", "orders"), "fade");
  assert.equal(kind("account", "sale"), "fade");
});

test("every incentives Back comes from the right", () => {
  const app = read("CaptainApp.tsx");
  assert.match(app, /setScreen\(incentiveBack, "back"\);/);
  assert.doesNotMatch(app, /onBack=\{\(\) => navigate\(incentiveBack\)\}/);
  assert.doesNotMatch(app, /onBack=\{\(\) => navigate\("incentives"\)\}/);
});

test("Back mirrors forward on the kit's clock", () => {
  assert.match(read("primitives.tsx"), /back: \{ duration: motionDuration\.enter, distance: 28, opacity: 0\.88 \},/);
});
