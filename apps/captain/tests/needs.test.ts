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

test("a delivery he marked without a connection comes before everything else, by its number", () => {
  const [one, second] = needsOf({ ...none, waiting: 2, memos: [{ order: order(48), at: "2026-12-30T11:48:00Z" }] });
  assert.equal(one.key, "memo");
  assert.match(one.title, /48/);
  assert.match(one.note ?? "", /12 دقيقة/);
  assert.equal((one.order as { order_no: number } | undefined)?.order_no, 48);
  assert.equal(second.key, "waiting");
  const [two] = needsOf({ ...none, memos: [{ order: order(48), at: "2026-12-30T11:48:00Z" }, { order: order(50), at: "2026-12-30T11:50:00Z" }] });
  assert.match(`${two.title} ${two.note}`, /48.*50/);
});

test("what is not there is left out, whatever else waits", () => {
  const keys = needsOf({ ...none, waiting: 2, exchanges: 3, withdrawals: 1 }).map((need) => need.key);
  assert.ok(keys.includes("waiting") && keys.includes("exchanges") && keys.includes("withdrawals"));
  assert.ok(!keys.includes("deposits") && !keys.includes("shipping"));
});
