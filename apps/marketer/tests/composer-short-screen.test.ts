import { test } from "node:test";
import assert from "node:assert/strict";
import { stripFits } from "../src/live/screens/wallet/composerKeyboard.ts";

// While typing, the composer keeps its title bar, the slim strip and the footer; the form scrolls between them. On a very
// short screen (320 × 568 with its keyboard up leaves the composer about 244 px) that space would be thinner than the
// focused field and its label, so the strip folds away too and the field being typed in comes first.
test("the strip stays while the focused field still fits under it, and folds away when it would not", () => {
  const field = 95; // the label and a 64 px box
  // A phone with room: 844 − 336 keyboard − the page's header.
  assert.equal(stripFits({ body: 444, bar: 64, strip: 62, footer: 70, field }), true);
  // 320 × 568: 308 above the keyboard, the composer from 64.
  assert.equal(stripFits({ body: 244, bar: 64, strip: 62, footer: 60, field }), false);
  // Exactly enough is enough.
  assert.equal(stripFits({ body: 64 + 62 + 60 + field, bar: 64, strip: 62, footer: 60, field }), true);
  // Nothing measured yet: keep the strip (no fold on a guess).
  assert.equal(stripFits({ body: 0, bar: 64, strip: 62, footer: 60, field }), true);
  assert.equal(stripFits({ body: 244, bar: 0, strip: 0, footer: 60, field }), true);
});
