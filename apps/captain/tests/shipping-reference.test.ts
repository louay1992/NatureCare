import test from "node:test";
import assert from "node:assert/strict";
import { shippingReference, assignmentKey, returnProtocol } from "../src/services/shippingReference.ts";

test("the shipping count and editor share one result and a successful save replaces both", async () => {
  let calls = 0, at = 0;
  const counts: number[] = [];
  const ref = shippingReference(async (changes?: number[]) => { ++calls; return changes ?? [1]; }, () => at);
  const stop = ref.subscribe((value) => counts.push(value.length));
  await Promise.all(Array.from({ length: 10 }, () => ref.read()));
  assert.deepEqual(await ref.read(), [1]);
  assert.equal(calls, 1);
  await ref.save([2, 3]);
  assert.deepEqual(await ref.read(), [2, 3]);
  assert.equal(calls, 2);
  assert.deepEqual(counts,[1,2]);
  stop();
  at = 60_000;
  await ref.read();
  ref.invalidate();
  await ref.read();
  assert.equal(calls, 4);
  assert.deepEqual(counts,[1,2]);
});

test("no old read wins a race against a save, and errors do not poison a later read", async () => {
  let resolve!: (row: number) => void;
  let calls = 0;
  const ref = shippingReference<number,number>(async (n) => {
    ++calls;
    if (calls === 1) return new Promise<number>((ok) => {resolve = ok;});
    if (calls === 3) throw new Error("offline");
    return n ?? 3;
  });
  const slow = ref.read();
  const saved = ref.save(2);
  await assert.rejects(ref.save(99), /الحفظ/);
  assert.equal(await saved,2);
  resolve(1);
  await assert.rejects(slow,/إسناد/);
  assert.equal(await ref.read(),2);
  ref.invalidate();
  await assert.rejects(ref.read(),/offline/);
  assert.equal(await ref.read(),3);
  assert.equal(calls,4);
});

test("owner, captain, warehouse, company and area are independent parts of the assignment", () => {
  const key = (o="o", c="c", w="w", id="s", a="a") => assignmentKey(o,c,w,[{ shipping_company_id:id,area_id:a }]);
  assert.equal(new Set([key(), key("x"), key("o","x"),key("o","c","x"),key("o","c","w","x"),key("o","c","w","s","x")]).size,6);
});

test("a successful save belongs to the old assignment, not to readers after reassignment", async () => {
  const gate = Promise.withResolvers<number>();
  const ref = shippingReference<number, number>(async n => n == null ? 8 : gate.promise);
  const seen: number[] = [];
  ref.subscribe(value => seen.push(value));
  const old = ref.save(4);
  const waiting = ref.read();
  ref.invalidate();
  assert.equal(await ref.read(), 8);
  gate.resolve(4);
  assert.equal(await old, 4);
  await assert.rejects(waiting, /إسناد/);
  assert.deepEqual(seen, [8]);
  assert.equal(await ref.read(), 8);
});

test("before migration only an identified missing settings function enables the uncached original protocol", () => {
  const mode = returnProtocol();
  const error = { code: "PGRST202", message: "Could not find the function public.captain_reference_settings(p_known) in the schema cache" };
  for (const result of [
    { status: 404, error: { ...error, code: "42501" } }, { status: 503, error },
    { status: 404, error: { ...error, message: "public.captain_checked_return" } },
  ]) {
    mode.beforeMigration(result);
    assert.equal(mode.original(), false);
    assert.equal(mode.enabled(), false);
  }
  mode.beforeMigration({ status: 404, error });
  assert.equal(mode.original(), true);
  assert.equal(mode.enabled(), false);
});

test("a checked return never falls back to the original write, even after an older response or a schema reload", () => {
  const mode = returnProtocol();
  const absent = { status: 404, error: { code: "PGRST202", message: "public.captain_reference_settings" } };
  mode.beforeMigration(absent);
  mode.confirm(true);
  mode.beforeMigration(absent);
  mode.confirm(undefined);
  mode.confirm(false);
  assert.equal(mode.original(), false);
  assert.equal(mode.enabled(), true);
});
