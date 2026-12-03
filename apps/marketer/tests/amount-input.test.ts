import { test } from "node:test";
import assert from "node:assert/strict";
import { amountTyping, formatAmountText, rawAmountText } from "../src/live/screens/wallet/amountInput.ts";

// The pickup amount shows thousands separators while she types; the form keeps the raw figure.

test("what she types is kept as a plain figure: Latin digits, one decimal point, two decimals at most", () => {
  assert.equal(rawAmountText("50,000"), "50000");
  assert.equal(rawAmountText("٥٠٠٠٠"), "50000", "Arabic-Indic digits");
  assert.equal(rawAmountText("۵۰"), "50", "Persian digits");
  assert.equal(rawAmountText("12٫5"), "12.5", "the Arabic decimal separator");
  assert.equal(rawAmountText("1,234.567"), "1234.56");
  assert.equal(rawAmountText("1.2.3"), "1.23", "only the first point counts");
  assert.equal(rawAmountText("0050"), "50", "no leading zeros");
  assert.equal(rawAmountText("0"), "0");
  assert.equal(rawAmountText("0.5"), "0.5");
  assert.equal(rawAmountText(".5"), "0.5");
  assert.equal(rawAmountText("abc"), "");
  assert.equal(rawAmountText(""), "");
});

test("the plain figure is shown grouped by thousands, keeping a point being typed", () => {
  assert.equal(formatAmountText("50000"), "50,000");
  assert.equal(formatAmountText("1234567.5"), "1,234,567.5");
  assert.equal(formatAmountText("1234."), "1,234.");
  assert.equal(formatAmountText("999"), "999");
  assert.equal(formatAmountText(""), "");
});

test("typing at the end keeps the caret at the end as separators appear", () => {
  assert.deepEqual(amountTyping("5,000", "5,0000"), { raw: "50000", text: "50,000", caret: 6 });
  assert.deepEqual(amountTyping("", "7"), { raw: "7", text: "7", caret: 1 });
});

test("typing or deleting in the middle keeps the caret after the same digit", () => {
  // A 9 typed after «50,»: 50,9|000 → 509|,000 with the caret right after the 9.
  assert.deepEqual(amountTyping("50,000", "50,9000"), { raw: "509000", text: "509,000", caret: 3 });
  // The 3 of 52,341 deleted: 52,|41 → 5,2|41.
  assert.deepEqual(amountTyping("52,341", "52,41"), { raw: "5241", text: "5,241", caret: 3 });
});

test("deleting a separator deletes the digit before it instead of bouncing back", () => {
  // Backspace right after the comma of 50,000 removes the 0 before it.
  assert.deepEqual(amountTyping("50,000", "50000"), { raw: "5000", text: "5,000", caret: 1 });
});

test("a pasted or Arabic-Indic figure is normalised as a whole", () => {
  assert.deepEqual(amountTyping("", "٧٠٤٢٥"), { raw: "70425", text: "70,425", caret: 6 });
  assert.deepEqual(amountTyping("1,000", ""), { raw: "", text: "", caret: 0 });
});
