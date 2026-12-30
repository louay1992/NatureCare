import assert from "node:assert/strict";
import test from "node:test";
import { needsOf } from "../src/domain/needs.ts";

const now = Date.parse("2026-12-30T12:00:00Z"), order = (n: number) => ({ id: "o" + n, order_no: n, customer_name: "زبون " + n }) as never;
const none = { postponedDue: [], incoming: [], calls: [], ready: [], waiting: 0, held: 0, now };

test("nothing waits for him, nothing is said", () => { assert.deepEqual(needsOf(none), []); });

test("one of a kind is named, several are counted", () => {
  const call = (n: number) => ({ order: order(n), call: { due_at: "2026-12-30T10:00:00Z" } }) as never;
  const [one] = needsOf({ ...none, calls: [call(5)] }), [many] = needsOf({ ...none, calls: [call(5), call(6), call(7)] });
  assert.equal(one.key, "calls");
  assert.match(one.title, /زبون 5/);
  assert.equal((one.order as { order_no: number } | undefined)?.order_no, 5);
  assert.match(many.title, /3/);
  assert.equal(many.order, undefined);
});

test("a customer who asked for an answer is one of them", () => {
  const [need] = needsOf({ ...none, replies: [{ order: order(9), words: "يريد اتصالاً منك" }] });
  assert.equal(need.key, "replies");
  assert.match(need.title, /زبون 9/);
  assert.match(need.note ?? "", /يريد اتصالاً منك/);
});

test("what is not there is left out, whatever else waits", () => {
  const keys = needsOf({ ...none, waiting: 2, exchanges: 3, withdrawals: 1 }).map((need) => need.key);
  assert.ok(keys.includes("waiting") && keys.includes("exchanges") && keys.includes("withdrawals"));
  assert.ok(!keys.includes("deposits") && !keys.includes("shipping"));
});
