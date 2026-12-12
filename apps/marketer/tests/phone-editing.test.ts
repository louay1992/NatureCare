import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanPhoneSelection, phoneCopyText, phoneEditSelection } from "../src/live/phoneEditing.ts";

test("cleaning a formatted WhatsApp paste maps both selection offsets without reversing digits", () => {
  const raw = "\u200f+٩٦٣ ٩٤١-٢٣٤-٥٦٧\u200e";
  assert.deepEqual(cleanPhoneSelection(raw, { start: 0, end: raw.length }), { start: 0, end: 13 });
  assert.deepEqual(cleanPhoneSelection(raw, { start: 6, end: 10 }), { start: 4, end: 7 });
  assert.deepEqual(phoneEditSelection("", raw, { start: 0, end: 0 }), { start: 13, end: 13 });
});

test("Arabic digit inserted in the middle keeps its caret, including repeated digits", () => {
  assert.deepEqual(phoneEditSelection("0941234567", "0941٢234567", { start: 4, end: 4 }), { start: 5, end: 5 });
  assert.deepEqual(phoneEditSelection("0941111111", "0941١111111", { start: 4, end: 4 }), { start: 5, end: 5 });
  assert.deepEqual(phoneEditSelection("0941234567", "094١٢34567", { start: 3, end: 5 }), { start: 5, end: 5 });
});

test("cleaning formatting in a replacement does not move the cursor to the end of the field", () => {
  assert.deepEqual(phoneEditSelection("0941234567", "0941- ٢-34567", { start: 4, end: 5 }), { start: 5, end: 5 });
  assert.deepEqual(phoneEditSelection("0941234567", "094123456", { start: 10, end: 10 }), { start: 9, end: 9 });
  assert.deepEqual(phoneEditSelection("0941234567", "094134567", { start: 4, end: 4 }), { start: 4, end: 4 });
});

test("copy gives one clean canonical number or exactly the selected fragment", () => {
  for (const value of ["0941234567", "٠٩٤١٢٣٤٥٦٧", "+963 941-234-567", "+٩٦٣ ٩٤١-٢٣٤-٥٦٧"]) {
    assert.equal(phoneCopyText(value, { start: 0, end: value.length }), "+963941234567");
  }
  assert.equal(phoneCopyText("0941234567", { start: 3, end: 6 }), "123");
  assert.equal(phoneCopyText("09412a4567", { start: 0, end: 10 }), "09412a4567", "invalid letters stay visible");
  assert.equal(phoneCopyText("7654321490", { start: 0, end: 10 }), "7654321490", "never guess by reversing digits");
});
