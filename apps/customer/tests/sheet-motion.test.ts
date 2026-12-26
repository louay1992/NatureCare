// The cart on the kit's clock (plan 022, 18 December 2026): it opens on the kit's drawer curve over duration.screen and
// closes on ease.out over duration.exit, with no curve of its own. Every other window is Sheet.tsx, drawn over the whole
// app: a second sheet inside a page lay under the bottom bar, which covered its button (owner, 25 December 2026). Pinned by
// source, as the marketer app pins its own screens (apps/marketer/tests/kit-motion-tokens.test.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = (file: string) => readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");

test("the cart takes the kit's drawer and exit, never a curve of its own", () => {
  const sheet = read("CartSheet.tsx");
  assert.doesNotMatch(sheet, /Easing\.(bezier|out)\(/, "the kit's drawer and exit");
  assert.match(sheet, /duration: reduced \? 120 : open \? duration\.screen : duration\.exit, easing: open \? ease\.drawer : ease\.out/);
});

test("every window over a page is the one sheet, drawn over the whole app and above the keyboard", () => {
  assert.match(read("Sheet.tsx"), /<Over><KeyboardRoom reveal /);
  const windows = readdirSync(new URL("../src", import.meta.url)).filter((f) => f.endsWith("Sheet.tsx") && f !== "Sheet.tsx" && f !== "CartSheet.tsx");
  assert.ok(windows.length >= 6, windows.join());
  for (const file of windows) assert.match(read(file), /import \{ Sheet \} from "\.\/Sheet"/, file);
});
