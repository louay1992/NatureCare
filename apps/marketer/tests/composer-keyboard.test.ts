import { test } from "node:test";
import assert from "node:assert/strict";
import { composerStrip, deliveryGap, focusScrollTarget, keepVisibleTarget, keyboardOverlap, nextDeliveryField, stepCaption } from "../src/live/screens/wallet/composerKeyboard.ts";

test("before an amount, the strip leads with the balance (the amount step: what is available to take)", () => {
  assert.deepEqual(composerStrip("delivery", { available: 310, requested: null, net: null }), {
    lead: { label: "رصيدك المتاح", value: 310 }, side: { label: "الصافي", value: null } });
  assert.deepEqual(composerStrip("amount", { available: 310, requested: 0, net: null }).lead, { label: "المتاح للقبض", value: 310 });
});

test("once there is an amount, one term everywhere: «المتاح بعد الطلب», with the net beside it", () => {
  for (const step of ["delivery", "amount", "confirm"] as const) {
    const strip = composerStrip(step, { available: 310, requested: 15, net: 10 });
    assert.deepEqual([strip.lead, strip.side], [{ label: "المتاح بعد الطلب", value: 295 }, { label: "الصافي", value: 10 }], step);
  }
});

test("on the amount step the strip is the meter: it carries the gauge in place of the step line", () => {
  const gauge = { ratio: 0.4, ticks: [0.75, 0.5] };
  assert.deepEqual(composerStrip("amount", { available: 310, requested: 15, net: 10, gauge }).gauge, gauge);
  assert.equal(composerStrip("delivery", { available: 310, requested: 15, net: 10, gauge }).gauge, undefined, "elsewhere the step line stays");
});

test("the strip never shows a negative balance, and keeps an unknown net empty", () => {
  assert.equal(composerStrip("amount", { available: 300, requested: 800, net: null }).lead.value, 0);
  assert.equal(composerStrip("delivery", { available: -40, requested: null, net: null }).lead.value, 0);
});

test("the folded rail names the step and its place", () => {
  const labels = ["بيانات التسليم", "المبلغ", "التأكيد"];
  assert.equal(stepCaption(0, labels), "1/3 · بيانات التسليم");
  assert.equal(stepCaption(1, labels), "2/3 · المبلغ");
  assert.equal(stepCaption(9, labels), "3/3 · التأكيد");
  assert.equal(stepCaption(-1, ["المبلغ", "التأكيد"]), "1/2 · المبلغ");
  assert.equal(stepCaption(0, []), "");
});

test("the keyboard overlap is measured against the composer's real frame, not a height frozen at first layout", () => {
  // Composer from y=80 to the foot of a 760dp content area; keyboard top at 430.
  assert.equal(keyboardOverlap(80, 680, 430), 330);
  // The bottom bar went away after the first layout: the frame grew, so does the overlap (no empty band).
  assert.equal(keyboardOverlap(80, 750, 430), 400);
  // A window the system already resized ends at the keyboard: nothing to add twice.
  assert.equal(keyboardOverlap(80, 350, 430), 0);
  assert.equal(keyboardOverlap(80, 680, 0), 0);
  assert.equal(keyboardOverlap(80, 680, Number.NaN), 0);
});

test("a focused field sits with its label just under the strip, within the scroll range", () => {
  assert.equal(focusScrollTarget({ fieldTop: 420, labelSpace: 36, margin: 8, maxScroll: 900 }), 376);
  assert.equal(focusScrollTarget({ fieldTop: 30, labelSpace: 36, margin: 8, maxScroll: 900 }), 0);
  assert.equal(focusScrollTarget({ fieldTop: 420, labelSpace: 36, margin: 8, maxScroll: 200 }), 200);
  assert.equal(focusScrollTarget({ fieldTop: 420, labelSpace: 36, margin: 8, maxScroll: -40 }), 0);
});

test("after the keyboard closes, the last field is kept in view with the smallest scroll", () => {
  const base = { scroll: 100, viewport: 400, margin: 12, maxScroll: 1000 };
  assert.equal(keepVisibleTarget({ ...base, top: 200, bottom: 280 }), 100, "already visible: no scroll");
  assert.equal(keepVisibleTarget({ ...base, top: 560, bottom: 640 }), 252, "below: brought up to the foot");
  assert.equal(keepVisibleTarget({ ...base, top: 40, bottom: 120 }), 28, "above: brought down to the top");
  assert.equal(keepVisibleTarget({ ...base, top: 0, bottom: 900 }), 0, "taller than the view: its top wins");
});

test("next moves name to the phone only when the phone is editable, otherwise to the note", () => {
  assert.equal(nextDeliveryField("name", { alternatePhone: true }), "phone");
  assert.equal(nextDeliveryField("name", { alternatePhone: false }), "note");
  assert.equal(nextDeliveryField("phone", { alternatePhone: true }), "note");
});

test("the last field's done submits a complete step or goes to the first gap in screen order", () => {
  const ok = { needsName: true, nameValid: true, needsProvince: true, provinceChosen: true, placeChosen: true, needsPhone: true, phoneValid: true, noteValid: true };
  assert.equal(deliveryGap(ok), "ready");
  assert.equal(deliveryGap({ ...ok, nameValid: false, phoneValid: false }), "name");
  assert.equal(deliveryGap({ ...ok, provinceChosen: false, placeChosen: false }), "province");
  assert.equal(deliveryGap({ ...ok, placeChosen: false }), "region");
  assert.equal(deliveryGap({ ...ok, needsProvince: false, provinceChosen: false, placeChosen: false }), "region");
  assert.equal(deliveryGap({ ...ok, phoneValid: false }), "phone");
  assert.equal(deliveryGap({ ...ok, needsPhone: false, phoneValid: false }), "ready");
  assert.equal(deliveryGap({ ...ok, noteValid: false }), "note");
  assert.equal(deliveryGap({ ...ok, needsName: false, nameValid: false }), "ready");
});
