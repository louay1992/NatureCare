import { test } from "node:test";
import assert from "node:assert/strict";
import { pickupAmount, pickupAmountProblem, pickupPresets, typedAmount } from "../src/live/storefront/fulfilment.ts";

test("the typed amount is read as she writes it, before the balance and minimum are checked", () => {
  assert.equal(typedAmount("50000"), 50000);
  assert.equal(typedAmount("٥٠٠٠٠"), 50000, "Arabic-Indic digits");
  assert.equal(typedAmount(" 1,250.5 "), 1250.5);
  assert.equal(typedAmount("80000"), 80000, "more than the balance is still read, so the meter can warn");
  for (const text of ["", "  ", "abc", "1,2,3", "12.345", "-500"]) assert.equal(typedAmount(text), null, JSON.stringify(text));
});

test("a valid pickup is a typed amount within the balance, the minimum and the fee", () => {
  assert.equal(pickupAmount("50000", 70425, 5000, 2000), 50000);
  assert.equal(pickupAmount("80000", 70425, 5000, 2000), undefined, "over the balance");
  assert.equal(pickupAmount("4000", 70425, 5000, 2000), undefined, "under the minimum");
  assert.equal(pickupAmount("2000", 70425, 0, 2000), undefined, "does not cover the fee");
  assert.equal(pickupAmount("", 70425, 5000, 2000), undefined);
});

test("the quarter and half picks round down to the thousand and appear only when they make a valid pickup", () => {
  assert.deepEqual(pickupPresets(70425, 5000, 2000), [
    { share: 0.25, label: "ربع المتاح", mark: "¼", amount: 17000 },
    { share: 0.5, label: "نصف المتاح", mark: "½", amount: 35000 },
  ]);
  // A small balance: a quarter (2,000) does not cover the fee plus one; the half (5,000) does.
  assert.deepEqual(pickupPresets(10000, 0, 2000).map(({ amount }) => amount), [5000]);
  assert.deepEqual(pickupPresets(10000, 6000, 2000), [], "both under the minimum");
});

test("an amount that cannot be taken says why, one cause at a time", () => {
  assert.equal(pickupAmountProblem("50000", 70425, 5000, 2000), null);
  assert.equal(pickupAmountProblem("", 70425, 5000, 2000), null, "nothing typed yet is not an error");
  assert.deepEqual(pickupAmountProblem("80000", 70425, 5000, 2000), { kind: "over", by: 9575 });
  assert.deepEqual(pickupAmountProblem("4000", 70425, 5000, 2000), { kind: "minimum", minimum: 5000 });
  assert.deepEqual(pickupAmountProblem("2000", 70425, 0, 2000), { kind: "fee", fee: 2000 });
  assert.deepEqual(pickupAmountProblem("1,2,3", 70425, 5000, 2000), { kind: "unreadable" });
  // Over the balance wins over the other causes (it is what the meter shows).
  assert.deepEqual(pickupAmountProblem("900", 500, 1000, 2000), { kind: "over", by: 400 });
});
