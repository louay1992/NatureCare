// The customer's two sheets on the kit's clock (plan 022, 18 December 2026): the cart and the form sheets open on the
// kit's drawer curve over duration.screen and close on ease.out over duration.exit, with no curve of their own. Pinned by
// their source, as the marketer app pins its own screens (apps/marketer/tests/kit-motion-tokens.test.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");

test("the cart and form sheets take the kit's drawer and exit, never a curve of their own", () => {
  for (const file of ["CartSheet.tsx", "form.tsx"]) {
    const sheet = read(file);
    assert.doesNotMatch(sheet, /Easing\.(bezier|out)\(/, `${file}: the kit's drawer and exit`);
    assert.match(sheet, /duration: reduced \? 120 : open \? duration\.screen : duration\.exit, easing: open \? ease\.drawer : ease\.out/);
  }
});
