// NC355-120: a redemption whose answer was lost is never forgotten and never charged twice, whatever happens to another
// request in between, and across a restart. A fake phone store and a fake server that keeps one claim per id, as
// supervisor_club_redeem does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { claimFor, pendingList, reconcile, shown, submit, type ClaimStore, type PendingClaim } from "../src/live/supervisor/redeemQueue.ts";

class Refused extends Error { definitive = true; }
const final = (e: unknown) => e instanceof Refused;

function phone() {
  let saved: unknown = null;
  // A new store over the same saved value is the app after a restart.
  const open = (): ClaimStore => ({ read: async () => pendingList(saved), write: async (list) => { saved = list.length ? structuredClone(list) : null; } });
  return { open, saved: () => saved };
}

function server(points: number) {
  const claims = new Map<string, number>();
  let balance = points, credited = 0, loseNext = false, unavailable = new Set<string>();
  const send = async (c: PendingClaim) => {
    if (!claims.has(c.id)) {
      if (unavailable.has(c.reward)) throw new Refused("العرض غير متاح حالياً");
      if (balance < c.cost) throw new Refused("النقاط المتاحة لا تكفي");
      claims.set(c.id, c.cost); balance -= c.cost; credited += c.cost / 2;
    }
    if (loseNext) { loseNext = false; throw new Error("network"); }
    return { balance };
  };
  return { send, claims, balance: () => balance, credited: () => credited, lose: () => { loseNext = true; }, close: (r: string) => unavailable.add(r) };
}

const claim = (id: string, reward: string, cost: number): PendingClaim => ({ id, reward, cost, recipient: {} });

test("A's answer is lost, B is refused, she reopens A after a restart: one debit and one credit for A", async () => {
  const p = phone(), s = server(300);
  let store = p.open();
  const a = claim("A", "cash-100", 200);
  s.lose();
  await assert.rejects(submit(store, s.send, final, a), /network/);
  assert.deepEqual((await store.read()).map((c) => c.id), ["A"], "A waits on the phone");
  s.close("gift-b");
  const b = claim("B", "gift-b", 50);
  const before = await reconcile(store, s.send, final, b.id);
  assert.deepEqual(before, { blocked: false, settled: 1, answer: { balance: 100 } }, "A is asked again, with its own id, before B leaves");
  await assert.rejects(submit(store, s.send, final, b), Refused);
  assert.deepEqual(await store.read(), [], "B's refusal dropped B only; A had its answer");
  store = p.open();
  const again = claimFor(await store.read(), "cash-100", () => claim("A2", "cash-100", 200));
  assert.equal(again.id, "A2", "nothing waits after A was answered, so a new request is new");
  assert.equal(s.claims.size, 1, "one claim for A");
  assert.deepEqual([s.balance(), s.credited()], [100, 100], "200 points spent once and 100 credited once");
});

test("a refusal of B keeps A while A has no answer yet, and A survives a restart", async () => {
  const p = phone(), s = server(300);
  const store = p.open();
  s.lose();
  await assert.rejects(submit(store, s.send, final, claim("A", "cash-100", 200)), /network/);
  s.close("gift-b");
  s.lose();
  const r = await reconcile(store, s.send, final, "B");
  assert.equal(r.blocked, true, "A still has no answer: B must wait");
  await assert.rejects(submit(store, s.send, final, claim("B", "gift-b", 50)), Refused);
  const restarted = p.open();
  assert.deepEqual((await restarted.read()).map((c) => c.id), ["A"], "A is kept through B's refusal and the restart");
  const reopened = claimFor(await restarted.read(), "cash-100", () => claim("NEW", "cash-100", 200));
  assert.equal(reopened.id, "A", "reopening A sends A's id again");
  await submit(restarted, s.send, final, reopened);
  assert.deepEqual(await restarted.read(), []);
  assert.deepEqual([s.claims.size, s.balance(), s.credited()], [1, 100, 100], "one debit, one credit");
});

test("B succeeds while A waits: both are charged once, and a for-good refusal of A drops A alone", async () => {
  const p = phone(), s = server(1000);
  const store = p.open();
  s.lose();
  await assert.rejects(submit(store, s.send, final, claim("A", "cash-100", 200)), /network/);
  await reconcile(store, s.send, final, "B");
  await submit(store, s.send, final, claim("B", "gift-b", 50));
  assert.deepEqual([s.claims.size, s.balance()], [2, 750]);
  const other = phone(), t = server(100);
  const st = other.open();
  await st.write([claim("X", "gone", 50), claim("Y", "cash", 500)]);
  t.close("gone");
  const r = await reconcile(st, t.send, final);
  assert.deepEqual(r, { blocked: false, settled: 2, answer: undefined }, "both refused for good: nothing left to ask");
  assert.deepEqual(await st.read(), []);
});

test("what an earlier version saved (one claim) is read as a list", () => {
  assert.deepEqual(pendingList(null), []);
  assert.deepEqual(pendingList({ id: "A", reward: "r", cost: 1, recipient: {} }).map((c) => c.id), ["A"]);
  assert.deepEqual(pendingList([{ id: "A", reward: "r" }, { nope: 1 }, null]).map((c) => c.id), ["A"]);
});

test("a replayed request's answer stays on screen when the read after it fails or arrives late (NC355-120)", async () => {
  const p = phone(), s = server(1700);
  const store = p.open();
  s.lose();
  await assert.rejects(submit(store, s.send, final, claim("A", "cash-100", 100)), /network/);
  const r = await reconcile(store, s.send, final);
  assert.deepEqual(r, { blocked: false, settled: 1, answer: { balance: 1600 } }, "«تحقّقي الآن» replays A and keeps the server's answer");
  const stale = { balance: 1700 };
  const recovered = { over: stale, data: r.answer! };
  assert.deepEqual(shown(stale, recovered), { balance: 1600 }, "the read on screen before the replay never hides it");
  assert.deepEqual(shown(stale, recovered), { balance: 1600 }, "a failed read after it leaves the same read on screen, so the answer stays");
  const after = { balance: 1600 };
  assert.equal(shown(after, recovered), after, "a read made after it replaces it");
  assert.equal(shown(stale, undefined), stale);
  const again = claimFor(await store.read(), "cash-100", () => claim("A2", "cash-100", 100));
  assert.equal(again.id, "A2", "A is answered: a new confirmation is her decision, made on the balance after A");
  assert.deepEqual([s.claims.size, s.balance(), s.credited()], [1, 1600, 50], "A charged once");
});
