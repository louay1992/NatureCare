import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { TOAST_GAP, activeLayer, addLayer, removeLayer, toastClock, toastTop } from "../../../packages/naturecare-ui/src/toast.ts";

// Toasts under the status bar (owner's report, 7 December 2026): with Android edge-to-edge and in an installed PWA the
// status bar is drawn over the app, and the marketer's toasts sat at a bare 8dp under it. They must sit below the
// status bar, in the root window and inside every Modal that can be open while one fires.

test("the stack sits the gap below the status bar, never under it", () => {
  assert.equal(TOAST_GAP, 8);
  assert.equal(toastTop(0), 8);
  assert.equal(toastTop(24), 32);
  assert.equal(toastTop(47.5), 55.5);
  assert.equal(toastTop(Number.NaN), 8);
  assert.equal(toastTop(-10), 8);
});

test("the most recently opened Modal draws the stack; with none open the root does", () => {
  assert.equal(activeLayer([]), "root");
  let layers = addLayer(addLayer([], 1), 2);
  assert.equal(activeLayer(layers), 2);
  assert.equal(activeLayer(removeLayer(layers, 2)), 1);
  layers = removeLayer(layers, 1);
  assert.equal(activeLayer(layers), 2, "closing the lower Modal first keeps the upper one in charge");
  assert.equal(activeLayer(removeLayer(layers, 2)), "root");
  assert.deepEqual(addLayer(addLayer([], 3), 3), [3], "a layer registered twice is counted once");
});

test("a card that moves between layers keeps its clock and does not replay its entrance", () => {
  assert.deepEqual(toastClock({ shownAt: 1000, total: 3600, now: 1000, drawn: false }), { entered: false, remaining: 3600 });
  assert.deepEqual(toastClock({ shownAt: 1000, total: 3600, now: 2000, drawn: true }), { entered: true, remaining: 2600 });
  assert.deepEqual(toastClock({ shownAt: 1000, total: 3600, now: 9000, drawn: true }), { entered: true, remaining: 0 });
  assert.equal(toastClock({ shownAt: 1000, total: null, now: 9000, drawn: true }).remaining, null, "a sticky toast waits to be dismissed");
  assert.equal(toastClock({ shownAt: 1000, total: 3600, now: 1400, drawn: false }).entered, false, "a late first draw still drops in");
});

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("the marketer's root passes the status bar's height to the toasts", () => {
  const bridge = read("../src/design/KitBridge.tsx");
  assert.match(bridge, /useSafeAreaInsets/);
  assert.match(bridge, /ToastProvider topInset=\{top\}/);
  const toast = read("../../../packages/naturecare-ui/src/Toast.tsx");
  assert.match(toast, /toastTop\(/);
  assert.doesNotMatch(toast, /topInset \+ 8/);
});

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

test("every Modal that can be open while a toast fires draws the toasts above itself", () => {
  const src = fileURLToPath(new URL("../src", import.meta.url));
  const modals = sources(src).filter((path) => readFileSync(path, "utf8").includes("<Modal"));
  assert.ok(modals.length >= 4, "the marketer's Modals were found");
  for (const path of modals) assert.ok(readFileSync(path, "utf8").includes("<ToastLayer"), `${path} mounts <ToastLayer />`);
  // The shipping receipt opens in the gallery's full-screen viewer (Gallery.tsx's MediaViewer, which mounts the stack).
  assert.match(read("../src/live/storefront/ShippingParts.tsx"), /<MediaViewer[\s\S]*?<Zoomable/);
  for (const kit of ["Celebration.tsx", "PlacePicker.tsx"]) assert.match(read(`../../../packages/naturecare-ui/src/${kit}`), /<ToastLayer/);
});
