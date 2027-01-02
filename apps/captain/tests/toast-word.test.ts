import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { footOf, keepFoot, wordOf, wordStays } from "../../../packages/naturecare-ui/src/toast.ts";

test("a passing word is one sentence: what happened, then what it means for him", () => {
  assert.deepEqual(wordOf({ title: "حُفظت المسودة", message: "تجدها أول «المناقلات».", meaning: "done" }), { text: "حُفظت المسودة. تجدها أول «المناقلات».", icon: "checkc", error: false });
  assert.deepEqual(wordOf({ title: "تعذّرت المشاركة", meaning: "problem" }), { text: "تعذّرت المشاركة", icon: "info", error: true });
  assert.deepEqual(wordOf({ title: "الفاتورة ممتلئة", meaning: "attention" }), { text: "الفاتورة ممتلئة", icon: "info", error: false });
});

test("a word that offers a way back waits longer for his finger", () => {
  assert.equal(wordStays({ title: "حُذفت المسودة", action: { label: "تراجع", onPress: () => {} } }), 6500);
  assert.equal(wordStays({ title: "نُسخ رقم الباركود" }), 3600);
});

test("the word stands over the foot of the page he reads now", () => {
  let feet = keepFoot([], 1, 88);
  assert.equal(footOf(feet), 88);
  // The next page comes in before the first one is gone; its foot is the one that counts, whatever the first still says.
  feet = keepFoot(feet, 2, 120);
  feet = keepFoot(feet, 1, 90);
  assert.equal(footOf(feet), 120);
  assert.equal(footOf(keepFoot(keepFoot(feet, 1, null), 2, null)), 0, "a page without a foot leaves only the phone's edge");
  const same = keepFoot(feet, 2, 120);
  assert.equal(same, feet, "the same height draws nothing again");
});

test("every window that can lie over a page draws the passing word over its own foot", () => {
  const ui = new URL("../src/ui/", import.meta.url), layers = readdirSync(ui).filter((file) => file.endsWith(".tsx")).filter((file) => /<ToastLayer/.test(readFileSync(new URL(file, ui), "utf8")));
  assert.ok(layers.length > 0);
  for (const file of layers) assert.doesNotMatch(readFileSync(new URL(file, ui), "utf8"), /<ToastLayer \/>/, file + " says where the word stands");
});
