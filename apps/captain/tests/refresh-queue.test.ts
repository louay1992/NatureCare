import assert from "node:assert/strict";
import { test } from "node:test";
import { createRefreshQueue } from "../src/services/refreshQueue.ts";

function bindQueue(inFlight: () => Promise<unknown> | null, refresh: () => Promise<unknown>) {
  const request = createRefreshQueue();
  return () => request(inFlight, refresh);
}

test("changes received during an older snapshot read share one later refresh", async () => {
  const older = Promise.withResolvers<void>();
  let calls = 0;
  const queue = bindQueue(() => older.promise, async () => { calls++; });

  const pending = queue();
  await Promise.resolve();
  assert.equal(queue(), pending);
  assert.equal(queue(), pending);
  assert.equal(calls, 0);
  older.resolve();
  await pending;
  assert.equal(calls, 1);
});

test("changes received after a queued refresh starts cause one further read", async () => {
  const first = Promise.withResolvers<void>();
  let calls = 0;
  const queue = bindQueue(() => null, async () => {
    calls++;
    if (calls === 1) await first.promise;
  });

  const pending = queue();
  await Promise.resolve();
  assert.equal(calls, 1);
  assert.equal(queue(), pending);
  assert.equal(queue(), pending);
  first.resolve();
  await pending;
  assert.equal(calls, 2);

  await queue();
  assert.equal(calls, 3);
});

test("a failed older read or refresh does not prevent a later change from syncing", async () => {
  const older = Promise.withResolvers<void>();
  let calls = 0;
  const queue = bindQueue(() => older.promise, async () => {
    calls++;
    if (calls === 1) throw Error("temporary failure");
  });

  const pending = queue();
  await Promise.resolve();
  older.reject(Error("temporary failure"));
  await pending;
  await queue();
  assert.equal(calls, 2);
});
