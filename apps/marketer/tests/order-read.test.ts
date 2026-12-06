import assert from "node:assert/strict";
import test from "node:test";
import { orderReadView, type OrderReadState } from "../src/live/storefront/orderRead.ts";

const first = { id: "o1" };
const refreshed = { id: "o1" };
const other = { id: "o2" };
const failed: OrderReadState<string> = { order: first, revision: 0, retry: 0, value: null, failed: true };
const loaded: OrderReadState<string> = { order: first, revision: 0, retry: 0, value: "مؤكد مع الزبون", failed: false };

test("an order read paints its own answer, and loads before the first one", () => {
  assert.deepEqual(orderReadView(undefined, { order: first, revision: 0, retry: 0, enabled: true }), { value: null, failed: false, loading: true });
  assert.deepEqual(orderReadView(loaded, { order: first, revision: 0, retry: 0, enabled: true }), { value: "مؤكد مع الزبون", failed: false, loading: false });
  assert.deepEqual(orderReadView(loaded, { order: first, revision: 0, retry: 0, enabled: false }), { value: null, failed: false, loading: false });
});

test("a refresh of the same order keeps its last answer until the new one arrives (no warning or schedule flickers out and back)", () => {
  // The list refresh hands the detail a new object for the same order; the pull to refresh raises the revision.
  assert.deepEqual(orderReadView(failed, { order: refreshed, revision: 0, retry: 0, enabled: true }), { value: null, failed: true, loading: false });
  assert.deepEqual(orderReadView(loaded, { order: refreshed, revision: 1, retry: 0, enabled: true }), { value: "مؤكد مع الزبون", failed: false, loading: false });
});

test("another order (a recycled list cell) never shows the previous order's answer, and a retry she asked for loads afresh", () => {
  assert.deepEqual(orderReadView(loaded, { order: other, revision: 0, retry: 0, enabled: true }), { value: null, failed: false, loading: true });
  assert.deepEqual(orderReadView(failed, { order: first, revision: 0, retry: 1, enabled: true }), { value: null, failed: false, loading: true });
});
