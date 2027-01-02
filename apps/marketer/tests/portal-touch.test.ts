import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The Plus portal is laid over the whole content area so the mark can rest anywhere in it. Its full-area root has to stay
// a layout-only view: React Native then flattens it away and the mark, the word and the shadow sit straight in the shell.
// Any prop that makes the root a real native view (accessibility hiding, a testID, `collapsable={false}`, `accessible`,
// `pointerEvents="none"`, opacity) creates a view the size of the screen above the content. On Android it took the taps
// meant for the screen under it while the mark was hidden by a sheet or a hint (PR #148: «كل المنتجات» under the empty-cart
// hint, the profit field on the product page, scrolling in the wallet), with every thread idle. Hiding the mark from
// TalkBack belongs on the mark itself.

const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "live", "plus", "portal", "PlusPortal.tsx"), "utf8");

function openingTag(marker: RegExp): string {
  const at = source.search(marker);
  assert.ok(at >= 0, "tag not found: " + marker);
  const start = source.lastIndexOf("<", at);
  let depth = 0;
  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    else if (ch === ">" && depth === 0 && source[i - 1] !== "=") return source.slice(start, i + 1);
  }
  throw new Error("unterminated tag");
}

test("the portal's full-area root stays layout-only, so Android flattens it and never puts it over the content", () => {
  const root = openingTag(/style=\{StyleSheet\.absoluteFill\}/);
  assert.match(root, /pointerEvents="box-none"/);
  const props = [...root.matchAll(/\s([A-Za-z]+)=/g)].map((m) => m[1]).sort();
  assert.deepEqual(props, ["pointerEvents", "style"], "only pointerEvents and style on the root, found: " + props.join(", "));
});

test("a hidden mark is hidden from TalkBack on the mark itself, and takes no touch", () => {
  const logo = openingTag(/testID="portal-logo"/);
  assert.match(logo, /pointerEvents=\{hidden \|\| travelling \? "none" : "auto"\}/);
  assert.match(logo, /importantForAccessibility=\{hidden \? "no-hide-descendants" : "auto"\}/);
  assert.match(logo, /accessibilityElementsHidden=\{hidden\}/);
});

test("the row's clipping view is native from its first mount, so it keeps its box-none", () => {
  const row = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "live", "plus", "portal", "RowLayer.tsx"), "utf8");
  const clip = row.slice(row.indexOf("<View"), row.indexOf("<Animated.View"));
  assert.match(clip, /collapsable=\{false\}/);
  assert.match(clip, /pointerEvents="box-none"/);
});
