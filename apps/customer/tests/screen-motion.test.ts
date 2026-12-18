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
