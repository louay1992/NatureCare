import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The empty cart on a short screen (a phone turned, 740 × 410): the drawing, the words and the button no longer fit, and
// the centred column spilled over the «تراجع» banner above it; the drawing's ground line took the tap (landscape journey).

const page = readFileSync(new URL("../src/live/storefront/EmptyCart.tsx", import.meta.url), "utf8");
const scene = readFileSync(new URL("../../../packages/naturecare-ui/src/EmptyCartScene.tsx", import.meta.url), "utf8");

test("the page scrolls when it does not fit, so the column never spills over the banner", () => {
  assert.match(page, /<ScrollView[^>]*contentContainerStyle=\{styles\.page\}/);
  assert.match(page, /page: \{ flexGrow: 1,/);
});

test("the drawing is decoration: it never takes a tap", () => {
  assert.match(scene, /<View style=\{\{ width: s\(W\), height: s\(H\), pointerEvents: "none" \}\}/);
});
