import { test } from "node:test";
import assert from "node:assert/strict";
import { matchingReceipt, pickupAttempt, recoverPickup, sameAttempt, pickupShareText } from "../src/domain/pickupReceipt.ts";

const w = pickupAttempt({ id: "request", request_no: 13, revision: 3, name: "سلمى", amount: 110.25, fee: 10.1,
  net: 100.15, requested_at: "2026-12-13", phone: "private" });
const posted = { ...w, revision: 4, custody_before: 200.5, custody_after: 90.25, delivered_at: "2026-12-13T10:00:00Z" };

test("recovery requires the posted request, recipient, exact amounts and custody delta", () => {
  assert.ok(matchingReceipt(w, posted, true));
  assert.equal("phone" in w, false);
  for (const change of [{ id: "wrong" }, { id: undefined }, { revision: 3 }, { revision: undefined },
    { name: "شخص آخر" }, { request_no: 14 }, { amount: 110 }, { net: 100 }, { fee: 9.99 }, { fee: 10.1001 },
    { delivered_at: "" }, { custody_after: 90.26 }, { custody_before: NaN }, { custody_after: -1 }])
    assert.equal(matchingReceipt(w, { ...posted, ...change }, true), false);
  assert.equal(matchingReceipt(w, null, true), false);
});

test("old direct replies need a full match and cannot stand in for recovery reads", () => {
  const legacy = { ...posted, id: undefined, revision: undefined };
  assert.ok(matchingReceipt(w, legacy, false));
  assert.ok(!matchingReceipt(w, legacy, true));
  assert.ok(sameAttempt(w, { ...w }));
  assert.ok(!sameAttempt(w, { ...w, revision: 4 }));
  assert.ok(!sameAttempt(w, { ...w, name: "شخص آخر" }));
});

test("the receipt he shares says whom, how much and when, and nothing of his custody or his wage", () => {
  const paid = { request_no: 214, name: "ريم", amount: 90000, fee: 6000, net: 84000, custody_before: 182500, custody_after: 92500, delivered_at: "2026-12-29T10:20:00Z" };
  const text = pickupShareText(paid, "ل.س");
  assert.match(text, /طلب القبض 214/);
  assert.match(text, /دفعت لريم 84,000\sل\.س/);
  assert.doesNotMatch(text, /182,500|92,500|6,000|90,000/);
});

test("recovery preserves the first exact match even with out-of-order receipts and skips mismatches", async () => {
  const pending = Array.from({ length: 10 }, (_, n) => ({ ...w, id: String(n) }));
  const receipts = [{ ...posted, id: "9" }, { ...posted, id: "8" }, { ...posted, id: "0", revision: 3 }];
  let individual = 0, batches = 0;
  const single = async (attempt: typeof w) => { individual++; return receipts.find(row => row.id === attempt.id) ?? null; };
  const expected = await recoverPickup(pending, async () => undefined, single, () => true);
  assert.equal(individual, 9);
  const actual = await recoverPickup(pending, async ids => {
    batches++;
    assert.deepEqual(ids, pending.map(x => x.id));
    return receipts;
  }, single, () => true);
  assert.deepEqual(actual, expected);
  assert.equal(actual?.attempt.id, "8");
  assert.equal(individual, 9);
  assert.equal(batches, 1);
});

test("recovery bounds batches, ignores late replies and never falls back to single reads on errors", async () => {
  const pending = Array.from({ length: 101 }, (_, n) => ({ ...w, id: String(n) }));
  const sizes: number[] = [];
  const single = async () => assert.fail("unexpected single read");
  const batch = async (ids: string[]) => { sizes.push(ids.length); return [{ ...posted, id: "100" }]; };
  assert.equal(await recoverPickup([], batch, single, () => true), null);
  const found = await recoverPickup(pending, batch, single, () => true);
  assert.equal(found?.attempt.id, "100");
  assert.deepEqual(sizes, [100, 1]);
  assert.equal(await recoverPickup(pending, async () => { throw Error("offline"); }, single, () => true), null);
  let live = true;
  const inflight = recoverPickup(pending, async () => [{ ...posted, id: "1" }], single, () => live);
  live = false;
  assert.equal(await inflight, null);
  assert.deepEqual(await recoverPickup([w], async () => assert.fail("unexpected batch"), async () => posted, () => true), { attempt: w, posted });
});

test("a lost receipt batch keeps both local attempts available for the next refresh", async () => {
  const pending = [w, { ...w, id: "other" }];
  const saved = structuredClone(pending);
  const batches: string[][] = [];
  let singles = 0;
  const single = async () => { singles++; return null; };
  const result = await recoverPickup(pending, async ids => {
    batches.push(ids);
    throw Error("offline");
  }, single, () => true);
  assert.equal(result, null);
  assert.deepEqual(pending, saved);
  assert.deepEqual(batches, [["request", "other"]]);
  assert.equal(singles, 0);
  assert.deepEqual(await recoverPickup(pending, async () => [posted], single, () => true), { attempt: w, posted });
  assert.equal(singles, 0);
});
