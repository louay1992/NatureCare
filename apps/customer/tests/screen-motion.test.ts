// The store's screens move with the history (plan 029, docs/motion-map.ar.md §3): a push goes forward, the browser's
// Back and Forward go the way their entry lies, data arriving cross-fades, a swapped screen leaves, and Back returns
// to the same place in the store. Pinned by source, as tests/sheet-motion.test.ts pins the sheets.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("the history tells the direction, not the depth alone", () => {
  const history = read("src/history.ts");
  assert.match(history, /step: how === "push" \? "forward" : stepOf\(depthOf\(s\.route\), depthOf\(next\)\)/);
  assert.match(history, /const step = stepOf\(here\.current, depth\);/);
  assert.doesNotMatch(read("App.tsx"), /setDirection\(depthOf/);
});

test("screens swap with an exit, and data arriving cross-fades", () => {
  const app = read("App.tsx");
  assert.match(app, /<ScreenSwap screenKey=\{page\} kind=\{kind\} initial=\{false\}>/);
  assert.match(app, /<ScreenSwap screenKey=\{phase\} kind="fade" initial=\{false\}>/);
  assert.match(app, /<ScreenSwap screenKey=\{screen\} kind=\{kind\} initial=\{false\}>/);
  assert.doesNotMatch(app, /<ScreenTransition/);
});

test("Back returns to the same place in her store", () => {
  const store = read("src/screens/StoreScreen.tsx");
  assert.match(store, /const scrolls = new Map<string, number>\(\);/);
  assert.match(store, /onScroll=\{\(e\) => scrolls\.set\(scrollKey, e\.nativeEvent\.contentOffset\.y\)\}/);
  assert.match(store, /restoreScroll \? scrolls\.get\(scrollKey\) \?\? 0 : 0/);
});

test("the front door assembles its logo once a session, and its content follows at once", () => {
  const home = read("src/screens/HomeScreen.tsx");
  assert.match(home, /let doorSeen = false;/);
  assert.match(home, /<AnimatedLogo size=\{96\} label="" intro=\{arrives\} \/>/);
  assert.match(home, /useArrival\(120 \+ i \* duration\.stagger, 8, arrives\)/);
});

test("the slow line fades into a slot reserved between the search block and the tiles, so nothing moves", () => {
  const states = read("src/screens/StateScreens.tsx");
  const slot = states.indexOf('<View style={{ minHeight: SLOW_SLOT, justifyContent: "center" }} testID="store-slow-slot">{slow && <SlowLine />}</View>');
  assert.ok(slot > 0, "the slot is always there, and the line appears inside it");
  assert.ok(slot > states.indexOf("<SkeletonBlock height={48} radius={999} />"), "after the search block");
  assert.ok(slot < states.indexOf("[0, 1, 2, 3].map"), "before the tiles, so it shows without scrolling");
  assert.match(states, /const SLOW_SLOT = 88;/);
  assert.match(states, /const arrival = useArrival\(0, 0\);/, "a fade in place: no rise");
  assert.doesNotMatch(states, /\{slow && <View/, "the old line that pushed the tiles is gone");
});

test("the cart closes behind the checkout, and the sign-in steps move", () => {
  assert.match(read("App.tsx"), /<CartSheet open=\{route\.kind !== "checkout" && !!route\.view\.cart\}/);
  const sign = read("src/SignInSheet.tsx");
  assert.match(sign, /<ScreenTransition kind=\{stepMove\} transitionKey=\{step\.kind\} fill=\{false\} initial=\{false\} duration=\{duration\.enter\}>/);
});
