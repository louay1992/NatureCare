import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { checkFailedNote, transferNotFound, writeOutcome } from "../src/live/invest/rules.ts";

// Run the screen's handlers against a persisted draft. All server replies are synthetic.
const source = readFileSync(new URL("../src/live/invest/Transfer.tsx", import.meta.url), "utf8");
const handlers = stripTypeScriptTypes(source.slice(source.indexOf("async function send(existing?"), source.indexOf("  const accounts:")));
class ServerError extends Error {}
const failure = (code: string, message: string, status = 400) =>
  Object.assign(new ServerError(message), { code, status, definitive: true });
const missing = failure("P0001", "التحويل غير موجود");
const unavailable = failure("PGRST202", "function not found", 404);
const attempt = { id: "efdfd560-7f0a-442a-b3fd-256f15129c47", amount: 1000, direction: "to_invest", at: 1 };
type Draft = typeof attempt & { closing?: boolean };
const completed = { ...attempt, status: "completed" };
const closed = { ...attempt, closed: true };

function screen(restored: Draft = attempt) {
  let pending: Draft | null = restored;
  const state = { saved: restored as Draft | null, absent: false, reads: 0, sends: 0, closes: 0,
    read: missing as unknown, write: unavailable as unknown, close: closed as unknown, receipt: null as unknown };
  const reply = (result: unknown) => { if (result instanceof Error) throw result; return result; };
  const args = [attempt.id, attempt.direction, attempt.amount];
  const actions = runInNewContext(handlers + ";({ check, send, closeAttempt })", {
    get pending() { return pending; }, get absent() { return state.absent; },
    transferring: { current: false }, alive: { current: true }, busy: false, readFailed: false, done: false,
    setBusy() {}, setError() {}, setRaw() {}, setTouched() {}, setStep() {}, notify() {},
    setPending: (draft: Draft | null) => { pending = draft; state.absent = false; },
    setAbsent: (value: boolean) => { state.absent = value; },
    finish: (receipt: unknown) => { state.receipt = receipt; },
    ServerError, transferNotFound, writeOutcome, checkFailedNote, requireVerification: false, Keyboard: { dismiss() {} },
    key: "one.owner",
    vault: {
      set: async (_: string, value: Draft) => { state.saved = value; },
      remove: async () => { state.saved = null; },
    },
    investApi: {
      transferReceipt: async (id: string) => { assert.equal(id, attempt.id); state.reads++; return reply(state.read); },
      transfer: async (...values: unknown[]) => { assert.deepEqual(values, args); state.sends++; return reply(state.write); },
      closeTransferAttempt: async (...values: unknown[]) => {
        assert.deepEqual(values, args);
        assert.equal(state.saved?.closing, true);
        state.closes++;
        return reply(state.close);
      },
    },
  });
  return { state, check: () => actions.check(pending), send: () => actions.send(pending), close: () => actions.closeAttempt(pending) };
}

test("only the exact missing receipt unlocks transfer choices and a read never closes or sends", async () => {
  const app = screen();
  for (const problem of [unavailable, failure("NC403", "غير مفعّل"), failure("P0001", "الحساب غير موجود"),
    failure("P0001", missing.message, 503), new Error("offline"), null, {}, { ...completed, amount: 1 }]) {
    app.state.read = problem;
    await app.check(); await app.close(); await app.send();
    assert.equal(app.state.absent, false);
    assert.equal(app.state.saved, attempt);
  }
  app.state.read = missing;
  await app.check();
  assert.equal(app.state.absent, true);
  assert.equal(app.state.sends + app.state.closes, 0);
});

test("explicit retries keep the original key after a second lost reply or refusal", async () => {
  for (const result of [new Error("reply lost"), unavailable, failure("NC403", "متوقف")]) {
    const app = screen();
    app.state.write = result;
    await app.check();
    await Promise.all([app.send(), app.send(), app.close()]);
    assert.equal(app.state.sends, 1);
    assert.equal(app.state.closes, 0);
    assert.equal(app.state.saved, attempt);
    assert.equal(app.state.absent, false);
    app.state.read = completed;
    await app.check();
    assert.equal(app.state.receipt, completed);
    assert.equal(app.state.saved, null);
  }
});

test("an interrupted close survives restart, never resends money and closes the same ID on explicit confirmation", async () => {
  for (const result of [new Error("lost close reply"), unavailable, null, { ...closed, id: "other" }, { ...closed, closed: false }]) {
    const app = screen();
    app.state.close = result;
    await app.check(); await app.close();
    assert.equal(app.state.saved?.closing, true);
    const reopened = screen(structuredClone(app.state.saved!));
    await reopened.check(); await reopened.send();
    assert.equal(reopened.state.sends, 0);
    await Promise.all([reopened.close(), reopened.close()]);
    assert.equal(reopened.state.closes, 1);
    assert.equal(reopened.state.saved, null);
    assert.equal(reopened.state.receipt, null);
  }
});

test("if the writer overtakes a missing receipt the attempted close shows the completed transfer", async () => {
  const app = screen();
  await app.check();
  app.state.close = completed;
  await app.close();
  assert.equal(app.state.receipt, completed);
  assert.equal(app.state.saved, null);
  assert.equal(app.state.sends, 0);
});
