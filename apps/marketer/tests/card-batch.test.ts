import test from "node:test";
import assert from "node:assert/strict";
import { batchCardReads } from "../src/live/storefront/orderReadQueue.ts";

test("one transport for twelve cards, retry is fresh, missing orders are not painted", async () => {
  let calls = 0;
  const read = batchCardReads<string>(async id => id, async ids => {
    calls++;
    return Object.fromEntries(ids.filter(id => id !== "other").map(id => [id, id]));
  });
  const ids = Array.from({ length: 12 }, (_, i) => String(i));
  assert.deepEqual(await Promise.all(ids.map(id => read(id))), ids);
  assert.equal(calls, 1);
  await assert.rejects(Promise.all([read("other"), read("2")]));
  assert.equal(calls, 2);
});
test("a recycled card does not cancel its neighbours, old servers retain individual reads", async () => {
  const controller = new AbortController();
  const read = batchCardReads<string>(async id => id, async () => undefined);
  const old = read("1", controller.signal);
  const next = [read("2"), read("3")];
  controller.abort();
  await assert.rejects(old, { name: "AbortError" });
  assert.deepEqual(await Promise.all(next), ["2", "3"]);
});
