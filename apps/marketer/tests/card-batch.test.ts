import test from "node:test";
import assert from "node:assert/strict";
import { batchCardReads, cardBatchUnavailable } from "../src/live/storefront/orderReadQueue.ts";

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

test("a missing batch RPC falls back to fresh reads, permission and network errors do not", async () => {
  for (const [status, code, mustReject] of [[404, undefined, false], [404, "PGRST202", false],
    [403, "42501", true], [404, "42501", true], [500, undefined, true], [0, undefined, true]] as const) {
    const calls: string[] = [];
    const read = batchCardReads<string>(async id => { calls.push(id); return id; }, async () => {
      if (cardBatchUnavailable(status, code)) return undefined;
      throw Error("unavailable");
    });
    const results = Promise.all([read("one"), read("two")]);
    if (mustReject) {
      await assert.rejects(results, /unavailable/);
      assert.deepEqual(calls, []);
    } else {
      assert.deepEqual(await results, ["one", "two"]);
      assert.deepEqual(calls, ["one", "two"]);
    }
  }
});
