// Findings of the second review round on pull request #355: the deputy rate preview follows only its latest request and
// blocks the slide until it answers (NC355-12), and «حسابي» reads her voucher log again after a voucher is sent from a
// member's file, only once she is back on it (NC355-24, NC355-19).
import assert from "node:assert/strict";
import test from "node:test";
import { rateRequested, rateSettled, rateShown, type RatePreviews } from "../src/live/supervisor/ratePreview.ts";
import { accountReads, type Read } from "../src/live/supervisor/accountReads.ts";
import { shouldRead, wantedOf } from "../src/live/supervisor/loadState.ts";
import { PAGE, supervisorClient } from "../src/live/supervisor/client.ts";

type Preview = { per_1000: number };

test("NC355-12: a cached rate asked again waits for its new answer, and a failed answer blocks the slide", () => {
  let all: RatePreviews<Preview> = {};
  all = rateRequested(all, 20, 1);
  assert.deepEqual(rateShown(all, 20), { pending: true, ready: false });
  all = rateSettled(all, 20, 1, { value: { per_1000: 200 } });
  assert.equal(rateShown(all, 20).ready, true);

  // She picks 30, then 20 again: the cached 20 is dropped until the new request answers.
  all = rateRequested(all, 30, 2);
  all = rateSettled(all, 30, 2, { value: { per_1000: 300 } });
  all = rateRequested(all, 20, 3);
  assert.deepEqual(rateShown(all, 20), { pending: true, ready: false }, "no stale 20 while it is asked again");
  assert.equal(rateShown(all, 30).value?.per_1000, 300, "30 keeps its own answer");

  // The new request fails: the error shows for 20 and the slide stays disabled.
  all = rateSettled(all, 20, 3, { error: "تعذّر حساب المعاينة" });
  assert.deepEqual(rateShown(all, 20), { pending: false, ready: false, error: "تعذّر حساب المعاينة" });

  // A late answer of an older request for 20 does not bring back a value the latest request did not give.
  all = rateSettled(all, 20, 1, { value: { per_1000: 200 } });
  assert.equal(rateShown(all, 20).ready, false);
  assert.equal(rateShown(all, 20).error, "تعذّر حساب المعاينة");

  // A retry clears the error and waits again; its answer is the one shown.
  all = rateRequested(all, 20, 4);
  assert.deepEqual(rateShown(all, 20), { pending: true, ready: false });
  all = rateSettled(all, 20, 4, { value: { per_1000: 200 } });
  assert.deepEqual(rateShown(all, 20), { pending: false, ready: true, value: { per_1000: 200 } });
  assert.deepEqual(rateShown(all, 10), { pending: false, ready: false }, "a rate never asked is not ready");
});

/** Counts the reads one mounted useLoad makes over a sequence of renders (same rule as useLoad: wanted + shouldRead). */
function readsOver(renders: Read[]): number {
  let started: string | undefined;
  let reads = 0;
  for (const r of renders) {
    const wanted = wantedOf(r.key, 0, r.refresh);
    if (shouldRead(started, wanted, r.enabled)) { started = wanted; reads++; }
  }
  return reads;
}

test("NC355-24: the voucher log reads again once after a voucher is sent, and not on an unchanged Back", () => {
  const team = "team-a";
  const at = (refreshKey: number, active: boolean) => accountReads({ team, period: 30, refreshKey, active }).vouchers;
  // «حسابي» opened (empty log), a member's file over it, a voucher sent there (refreshKey 0 → 1), Back to «حسابي».
  const sent = [at(0, true), at(0, false), at(1, false), at(1, true)];
  assert.equal(readsOver(sent), 2, "the first read, then one more on the way back");
  // Opening a file and going Back with nothing changed reads nothing more.
  assert.equal(readsOver([at(0, true), at(0, false), at(0, true)]), 1);
  // The new read keeps the same scope, so the old log stays on screen while it reads (no blank list).
  assert.equal(at(0, true).key, at(1, true).key);
});

test("NC355-19: a hidden «حسابي» reads nothing when she switches team on another tab", () => {
  const reads = (team: string, active: boolean) => accountReads({ team, period: 30, refreshKey: 0, active });
  const sequence = [reads("team-a", true), reads("team-a", false), reads("team-b", false)];
  for (const name of ["earnings", "notices", "vouchers"] as const) {
    assert.equal(readsOver(sequence.map((s) => s[name])), 1, `${name}: no read while hidden`);
  }
  // Back on «حسابي» the new team's earnings and log are read once.
  const back = [...sequence, reads("team-b", true)];
  assert.equal(readsOver(back.map((s) => s.vouchers)), 2);
  assert.equal(readsOver(back.map((s) => s.earnings)), 2);
  assert.equal(readsOver(back.map((s) => s.notices)), 1, "notices are hers, not the team's");
});

test("NC355-15: «مبيعاتي» pages on (time, id), like the team list", async () => {
  const sent: Record<string, unknown>[] = [];
  const client = supervisorClient(async <T,>(_name: string, args?: Record<string, unknown>) => { sent.push(args ?? {}); return [] as T; });
  await client.mySales();
  await client.mySales({ at: "2026-12-12T09:00:00Z", id: "o9" });
  assert.deepEqual(sent, [
    { p_before: null, p_before_id: null, p_limit: PAGE },
    { p_before: "2026-12-12T09:00:00Z", p_before_id: "o9", p_limit: PAGE },
  ]);
});
