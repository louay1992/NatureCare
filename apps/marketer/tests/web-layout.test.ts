// The layout made for the marketer web (web.nature-care.net: a 320 px phone, a zoomed page, a short browser window) stays
// on the web: the Android and iOS apps keep the values they had before the web build (src/design/webLayout.ts).
import assert from "node:assert/strict";
import test from "node:test";
import {
  portalIntro, productStackedAction, rowLayout, shellHeader, walletHintBelow,
} from "../src/design/webLayout.ts";

test("the product page stacks its action bar from 360 px on the web, below 360 px on the phones", () => {
  assert.equal(productStackedAction(360, 1, "web"), true);
  assert.equal(productStackedAction(360, 1, "android"), false);
  assert.equal(productStackedAction(359, 1, "ios"), true);
  assert.equal(productStackedAction(400, 1.3, "android"), true);
  assert.equal(productStackedAction(400, 1, "web"), false);
});

test("the header compacts at narrow widths on the web only", () => {
  assert.deepEqual(shellHeader(320, "web"), { narrow: true, tiny: false, compactCart: true, titleLines: 2 });
  assert.deepEqual(shellHeader(290, "web"), { narrow: true, tiny: true, compactCart: true, titleLines: 2 });
  assert.deepEqual(shellHeader(370, "web"), { narrow: false, tiny: false, compactCart: true, titleLines: 2 });
  assert.deepEqual(shellHeader(420, "web"), { narrow: false, tiny: false, compactCart: false, titleLines: 2 });
  // The phones: the gear, the full mark and the cart's label at every width; a title on one line.
  for (const width of [290, 320, 370, 420]) {
    assert.deepEqual(shellHeader(width, "android"), { narrow: false, tiny: false, compactCart: false, titleLines: 1 });
    assert.deepEqual(shellHeader(width, "ios"), { narrow: false, tiny: false, compactCart: false, titleLines: 1 });
  }
});

test("the portal's introduction: 6 s and only with room on the web, 9 s at every width on the phones", () => {
  assert.deepEqual(portalIntro(320, 1, "web"), { shownMs: 6000, room: false });
  assert.deepEqual(portalIntro(390, 1.3, "web"), { shownMs: 6000, room: false });
  assert.deepEqual(portalIntro(390, 1, "web"), { shownMs: 6000, room: true });
  assert.deepEqual(portalIntro(320, 1.3, "android"), { shownMs: 9000, room: true });
  assert.deepEqual(portalIntro(390, 1, "ios"), { shownMs: 9000, room: true });
});

test("a row keeps a short figure on one line on the web; the phones keep the label and value as given", () => {
  const web = rowLayout("سيروم فيتامين سي × 2", "80,000 ل.س", "web");
  assert.deepEqual(web, { label: "سيروم فيتامين سي × 2", value: "80,000 ل.س", valueLines: 1, valueShrink: 0, labelFill: true });
  const sentence = rowLayout("ملاحظة", "يصل الطلب خلال يومين إلى عنوان الزبونة في دمشق", "web");
  assert.equal(sentence.valueLines, undefined);
  assert.equal(sentence.valueShrink, 1);
  assert.deepEqual(rowLayout("سيروم فيتامين سي × 2", "80,000 ل.س", "android"),
    { label: "سيروم فيتامين سي × 2", value: "80,000 ل.س", valueLines: undefined, valueShrink: 1, labelFill: false });
});

test("the wallet's pull hint drops under the header on the web only", () => {
  assert.equal(walletHintBelow("web"), 64);
  assert.equal(walletHintBelow("android"), undefined);
  assert.equal(walletHintBelow("ios"), undefined);
});

test("measured, the wallet's pull hint sits under the gold weight it describes, or under the real header (QA, 8 December 2026)", () => {
  // A fixed 64 px hid a two-line title at 320 px with the largest text and covered «رصيدك المتاح» at every size.
  const place = { stackTop: 8, headerBottom: 112, weightBottom: 330, windowHeight: 844, toastHeight: 72, bottomRoom: 88 };
  assert.equal(walletHintBelow("web", place), 330 + 8 - 8, "under the weight: the balance and the title stay clear");
  // No room under the weight above the bottom bar: under the header's measured bottom edge instead.
  assert.equal(walletHintBelow("web", { ...place, weightBottom: 470, windowHeight: 568 }), 112 + 8 - 8);
  // A title on two lines pushes the header down, and the hint with it.
  assert.equal(walletHintBelow("web", { ...place, headerBottom: 150, weightBottom: 470, windowHeight: 568 }), 150);
  // Never above the stack's own top.
  assert.equal(walletHintBelow("web", { ...place, stackTop: 200, headerBottom: 20, weightBottom: 700, windowHeight: 568 }), 0);
  // The phones keep the hint where it always was.
  assert.equal(walletHintBelow("android", place), undefined);
});
