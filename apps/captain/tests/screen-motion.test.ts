// How the captain's pages give their place to one another (docs/motion-map.ar.md §5, the approved design of 29 December 2026): the places of
// the bar stand side by side under every other page; a page opens over them, and every Back uncovers what it was opened from. The arrow in the
// head and the phone's own button are one step, asked in one place.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { moveOf } from "../../../packages/naturecare-ui/src/leaf/turn.ts";
import { isPlace, placeOf, placeOrder, defaultTabs } from "../src/domain/navigation.ts";

const read = (file: string) => readFileSync(new URL(`../src/ui/${file}`, import.meta.url), "utf8");
const app = read("CaptainApp.tsx");
const end = (screen: string) => ({ id: placeOf(screen, defaultTabs), root: isPlace(screen, defaultTabs) });
const move = (from: string, to: string, kind: "forward" | "back" = "forward") => moveOf(kind, end(from), end(to), placeOrder(defaultTabs));

test("the places lie side by side, in the order he gave the bar: none ever comes in over another", () => {
  // home, stock, orders, account from the right: a place further along stands to the left.
  assert.equal(move("home", "account"), "left");
  assert.equal(move("account", "home"), "right");
  assert.equal(move("orders", "stock"), "right");
  assert.equal(move("orders", "home", "back"), "right", "also when Back brings him there");
  assert.equal(moveOf("forward", { id: "home", root: true }, { id: "orders", root: true }, ["home", "orders"]), "left");
});

test("a page opens over the one before it, and leaving it uncovers that one", () => {
  for (const [from, to] of [["home", "hub"], ["hub", "settings"], ["settings", "preferences"], ["preferences", "telecom"], ["account", "round"], ["incentives", "incentive-orders"]])
    assert.equal(move(from, to), "over", `${from} → ${to}`);
  for (const [from, to] of [["settings", "hub"], ["incentive-orders", "incentives"], ["hub", "home"], ["round", "account"]])
    assert.equal(move(from, to, "back"), "away", `${from} → ${to}`);
  assert.equal(move("preferences", "orders"), "away", "a place is never laid over the page he was on: that page leaves");
});

test("the head's arrow and the phone's button are the same step, and it always says back", () => {
  const step = app.match(/const stepBack = \(\): boolean => \{[\s\S]*?\n  \};/)?.[0];
  assert.ok(step, "one step back");
  for (const call of step.match(/setScreen\([^;]*?\)(?=[;)\s])/g) ?? []) assert.match(call, /, "back"\)$/, call);
  assert.match(step, /if \(!before\) return false;/, "from the round, Back leaves the app");
  const phone = app.match(/BackHandler\.addEventListener\("hardwareBackPress"[\s\S]*?return \(\) => sub\.remove\(\);/)?.[0];
  assert.ok(phone && phone.includes("return stepBackNow.current();"));
  assert.match(app, /const headBack = useCallback\(\(\) => \{ stepBackNow\.current\(\); \}, \[\]\);/);
  assert.match(app, /back=\{headBack\} backLabel=\{backLabelTo\(before\)\}/);
  // Nothing he sent is left behind: these pages keep him until the answer is there, and open parts close before the page does.
  for (const guard of ["exchangeBusy", "payBusy", "investBusy", "shipBusy", "shipScreenBack", "telecomBack", "roundBusy", "prefsGuard"]) assert.ok(step.includes(guard + ".current"), guard);
  assert.match(step, /innerBack\(\)/, "a page inside a screen closes before the screen does");
});

test("every way back that a page draws itself says back", () => {
  const backs = [...app.matchAll(/\b(?:onBack|onExit)=\{\(\)\s*=>\s*([^}]+)\}/g)].map((m) => m[1]);
  for (const call of backs) assert.match(call, /^navigateBack\(|, "back"\)$/, call);
  assert.match(app, /const navigateBack = \(to: Screen\) => navigate\(to, "back"\);/);
  assert.doesNotMatch(app, /kind: ScreenMotionKind = "forward"/, "no navigation asks for a direction by default");
});
