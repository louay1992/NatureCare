import { test } from "node:test";
import assert from "node:assert/strict";
import { composerStrip, deliveryGap, focusScrollTarget, keepVisibleTarget, keyboardOverlap, nextDeliveryField, stepCaption } from "../src/live/screens/wallet/composerKeyboard.ts";

test("the strip leads with the balance after the request outside the amount step", () => {
  assert.deepEqual(composerStrip("delivery", { remaining: 310, net: 295, fee: 15 }), {
    lead: { label: "رصيدك بعد الطلب", short: "المتبقي", value: 310 }, side: { label: "الصافي", value: 295 } });
  assert.equal(composerStrip("confirm", { remaining: 0, net: 295, fee: 15 }).lead.value, 0);
});

test("while typing the amount the meter shows what stays available, so the strip leads with the net and the fee", () => {
  assert.deepEqual(composerStrip("amount", { remaining: 310, net: 295, fee: 15 }), {
    lead: { label: "الصافي", value: 295 }, side: { label: "الأجرة", value: 15 } });
  const strip = composerStrip("amount", { remaining: 310, net: 295, fee: 15 });
  assert.ok(![strip.lead.label, strip.side.label].includes("رصيدك بعد الطلب"), "the strip does not repeat the meter");
});

test("the strip never shows a negative balance, and keeps an unknown net empty", () => {
  assert.equal(composerStrip("delivery", { remaining: -500, net: null, fee: 15 }).lead.value, 0);
  const strip = composerStrip("amount", { remaining: -500, net: null, fee: 15 });
  assert.equal(strip.lead.value, null);
  assert.equal(strip.side.value, 15);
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

test("the amount keeps its meter in view above it while typing, when the view can hold both", () => {
  // Meter from 300 to 344, the amount's label at 350, its box from 376 to 432; 140dp of view under the strip.
  const amount = { fieldTop: 376, fieldBottom: 432, labelSpace: 36, margin: 4, maxScroll: 900, leadTop: 300 };
  assert.equal(focusScrollTarget({ ...amount, viewport: 140 }), 296, "the meter's top sits just under the strip");
  // Without a lead (or a lead that is not above the field) the label leads, as for every other field.
  assert.equal(focusScrollTarget({ ...amount, leadTop: undefined, viewport: 140 }), 336);
  assert.equal(focusScrollTarget({ ...amount, leadTop: 500, viewport: 140 }), 336);
});

test("on a view too short for both, the field wins and the meter gives way at its top", () => {
  const amount = { fieldTop: 376, fieldBottom: 432, labelSpace: 36, margin: 4, maxScroll: 900, leadTop: 300 };
  // 110dp: the field's foot needs a scroll of at least 432 + 4 − 110 = 326; the meter's top tucks under the strip.
  assert.equal(focusScrollTarget({ ...amount, viewport: 110 }), 326);
  // Never past the point where the field's own label would go under the strip.
  assert.equal(focusScrollTarget({ ...amount, viewport: 60 }), 336);
  // An unknown view height keeps the meter's top in view.
  assert.equal(focusScrollTarget({ ...amount, viewport: 0 }), 296);
  assert.equal(focusScrollTarget({ ...amount, maxScroll: 250, viewport: 140 }), 250, "within the scroll range");
});

test("on a 360×640 screen with the keyboard up the condensed meter, the amount's label and its box fit under the strip", () => {
  // The web review measures a 128dp view between the strip and the footer at 360×640 (keyboard 45% of the height);
  // the condensed meter is 36dp, then a 4dp gap, a 25dp label line and the 56dp box, with 2dp to spare each way.
  const fits = (meter: number, gap: number) => {
    const label = 25, box = 56;
    const leadTop = 200, fieldTop = leadTop + meter + gap + label, fieldBottom = fieldTop + box;
    const scroll = focusScrollTarget({ fieldTop, fieldBottom, labelSpace: label + 10, margin: 2, maxScroll: 900, leadTop, viewport: 128 });
    return { meterInView: leadTop - scroll >= 2, fieldInView: fieldBottom - scroll <= 128 - 2 };
  };
  assert.deepEqual(fits(36, 4), { meterInView: true, fieldInView: true });
  // The step's usual 12dp gap and a 40dp meter would not fit: the field wins and the meter slides under the strip.
  assert.deepEqual(fits(40, 12), { meterInView: false, fieldInView: true });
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
