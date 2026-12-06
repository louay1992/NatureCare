import { test } from "node:test";
import assert from "node:assert/strict";
import { duplicateNumbers, duplicateShort, duplicateSentence, duplicateSpoken, isTrustedCustomer, TRUSTED_CUSTOMER, TRUSTED_CUSTOMER_HINT } from "../../../packages/naturecare-ui/src/duplicate.ts";

// A repeated order (server 20261206100000): the same customer phone and the same products on another order.

test("the other orders' numbers are read from the server field, in order, once each, ignoring anything else", () => {
  assert.deepEqual(duplicateNumbers({ duplicates: [{ order_no: 205 }, { order_no: 202 }, { order_no: 205 }] }), [202, 205]);
  assert.deepEqual(duplicateNumbers({ duplicates: [{ order_no: "17" }, { order_no: null }, null, { order_no: -3 }, { order_no: 2.5 }, {}] as never }), [17]);
  for (const order of [{}, { duplicates: null }, { duplicates: "202" }, null, undefined]) assert.deepEqual(duplicateNumbers(order as never), []);
});

test("the order says it is repeated on the system with the other order's number, as the owner wrote it", () => {
  assert.equal(duplicateSentence([202]), "طلب مكرر على النظام برقم #202");
  assert.equal(duplicateSentence([202, 205]), "طلب مكرر على النظام برقم #202 و#205");
  assert.equal(duplicateSentence([202, 205, 230]), "طلب مكرر على النظام برقم #202 و#205 و#230");
  assert.equal(duplicateSentence([]), "");
});

test("a card carries the short form, which stays short however many repeats there are", () => {
  assert.equal(duplicateShort([202]), "مكرر #202");
  assert.equal(duplicateShort([202, 205]), "مكرر #202 و#205");
  assert.equal(duplicateShort([202, 205, 230]), "مكرر مع 3 طلبات");
  assert.equal(duplicateShort([]), "");
});

test("a screen reader hears the sentence with plain numbers", () => {
  assert.equal(duplicateSpoken([202]), "طلب مكرر على النظام برقم 202");
  assert.equal(duplicateSpoken([202, 205]), "طلب مكرر على النظام برقم 202 و205");
});

// «زبون دائم وموثوق» (server 20261206110000): two or more of the customer's other orders were delivered.
test("only the server's true makes a trusted customer, in the owner's words", () => {
  assert.equal(isTrustedCustomer({ trusted_customer: true }), true);
  for (const order of [{ trusted_customer: false }, { trusted_customer: "true" }, { trusted_customer: 1 }, {}, null, undefined]) {
    assert.equal(isTrustedCustomer(order as never), false);
  }
  assert.equal(TRUSTED_CUSTOMER, "زبون دائم وموثوق");
  assert.equal(TRUSTED_CUSTOMER_HINT, "استلم طلبين أو أكثر من قبل.");
});
