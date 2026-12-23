// The captain's screen moves (plan 034, docs/motion-map.ar.md §5): a bar destination fades wherever it is opened from,
// every other move with no explicit kind is a push (forward, from the left, whatever the depth), every Back says so
// explicitly and comes from the right, and Back mirrors forward on the kit's clock.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(new URL(`../src/ui/${file}`, import.meta.url), "utf8");
const app = read("CaptainApp.tsx");

// The resolver that picks a move's kind (CaptainApp.tsx, `const kind = request?.from === …`) and the depth table,
// evaluated as the source has them.
const resolver = app.match(/const kind = (request\?\.from === seen\.screen[\s\S]*?);\n/)?.[1];
const table = app.match(/const screenDepth: Record<string, number> = \{([\s\S]*?)\};/)?.[1];
const depth = (table ? new Function(`return {${table}};`)() : {}) as Record<string, number>;
const d = (x: string) => depth[x] ?? 1;
const kind = (from: string, screen: string, request?: { from: string; to: string; kind?: string }) =>
  new Function("d", "screen", "seen", "request", `return ${resolver};`)(d, screen, { screen: from }, request) as string;

test("no navigation defaults to forward by argument; the implicit rule is fade for a bar destination, forward otherwise", () => {
  assert.doesNotMatch(app, /kind: ScreenMotionKind = "forward"/);
  assert.match(app, /: d\(screen\) === 0 \? "fade" : "forward";/);
  assert.ok(resolver && table, "the kind resolver and the screenDepth table");
});

test("a push into a shallower non-bar screen still comes from the left (the header bell from deep screens)", () => {
  // The bell's onPeer / onStockRequest open «التحويلات» (depth 1) with setScreen("peer-transfers") and no kind.
  assert.match(app, /setScreen\("peer-transfers"\);/);
  assert.equal(d("peer-transfers"), 1);
  for (const from of ["settings", "preferences", "incentives", "exchanges", "incentive-orders", "updates", "diagnostics"])
    assert.equal(kind(from, "peer-transfers"), "forward", `bell from ${from}`);
  assert.equal(kind("settings", "preferences"), "forward");
  assert.equal(kind("hub", "settings"), "forward");
  assert.equal(kind("preferences", "telecom"), "forward");
});

test("bar destinations fade wherever they are opened from", () => {
  for (const [from, to] of [["home", "orders"], ["hub", "orders"], ["account", "sale"], ["settings", "account"], ["incentive-orders", "home"]])
    assert.equal(kind(from, to), "fade", `${from} → ${to}`);
});

test("the implicit rule never goes back: only an explicit request does, and it wins", () => {
  for (const from of Object.keys(depth))
    for (const to of Object.keys(depth))
      if (from !== to) assert.notEqual(kind(from, to), "back", `${from} → ${to} implicit`);
  assert.equal(kind("settings", "hub", { from: "settings", to: "hub", kind: "back" }), "back");
  assert.equal(kind("incentives", "account", { from: "incentives", to: "account", kind: "back" }), "back");
  assert.equal(kind("incentive-orders", "incentives", { from: "incentive-orders", to: "incentives", kind: "back" }), "back");
  // A stale request (another move landed first) falls back to the rule.
  assert.equal(kind("settings", "hub", { from: "preferences", to: "hub", kind: "back" }), "forward");
});

test("every hardware Back passes back", () => {
  const handler = app.match(/BackHandler\.addEventListener\("hardwareBackPress"[\s\S]*?return \(\) => sub\.remove\(\);/)?.[0];
  assert.ok(handler, "the hardwareBackPress listener");
  const calls = handler.match(/setScreen\([^;]*?\)(?=[;)\s])/g) ?? [];
  assert.ok(calls.length >= 12, `found ${calls.length} setScreen calls in the Back handler`);
  for (const call of calls) assert.match(call, /, "back"\)$/, call);
  assert.match(handler, /setScreen\(incentiveBack, "back"\);/);
});

test("every on-screen Back passes back", () => {
  const backs = [...app.matchAll(/\b(?:onBack|onExit)=\{\(\)\s*=>\s*([^}]+)\}/g)].map((m) => m[1]);
  const bars = [...app.matchAll(/<(?:BackBar|Tool icon="back")[^>]*?onPress=\{\(\)\s*=>\s*([^}]+)\}/g)].map((m) => m[1]);
  assert.ok(backs.length >= 16, `found ${backs.length} onBack/onExit handlers`);
  assert.ok(bars.length >= 4, `found ${bars.length} BackBar handlers`);
  for (const call of [...backs, ...bars]) assert.match(call, /^navigateBack\(|, "back"\)$/, call);
  // The four incentives paths: hardware Back (above) and the three on-screen Backs.
  assert.equal((app.match(/onBack=\{\(\) => navigateBack\(incentiveBack\)\}/g) ?? []).length, 2);
  assert.equal((app.match(/onBack=\{\(\) => navigateBack\("incentives"\)\}/g) ?? []).length, 1);
  // The «+» tab pressed again returns where the sale was opened from.
  assert.match(app, /if \(to === "sale" && screen === "sale"\) \{\n\s*setScreen\(saleBack, "back"\);/);
  assert.match(app, /const navigateBack = \(to: Screen\) => navigate\(to, "back"\);/);
});

test("Back mirrors forward on the kit's clock", () => {
  assert.match(read("primitives.tsx"), /back: \{ duration: motionDuration\.enter, distance: 28, opacity: 0\.88 \},/);
});
