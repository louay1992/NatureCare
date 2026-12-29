import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { matchesDeposit } from "../../../packages/naturecare-ui/src/shamCash.ts";

const screen = readFileSync(new URL("../src/live/screens/wallet/DepositForm.tsx", import.meta.url), "utf8");
const body = stripTypeScriptTypes(screen.slice(screen.indexOf("  const submit ="), screen.indexOf("  const footer =")));
const input = { id: "original", amount: 125 };
const intent = { ...input, kind: "deposit" };

function form(reopened = true) {
  const state = { saved: reopened ? input : undefined, retryId: undefined as string | undefined,
    restored: !reopened, reads: 0, writes: 0, lookup: null as unknown, answer: intent as unknown, result: null as unknown };
  const reply = (value: unknown) => { if (value instanceof Error) throw value; return value; };
  // Each press captures its displayed state, as in a render. A double press shares the same lock.
  const lock = { current: false };
  const press = () => runInNewContext(body + ";submit()", {
    lock, intent: state.result, valid: true, reading: false, readFailed: false, key: "deposit.owner",
    amount: input.amount, submitted: state.saved, retryId: state.retryId, randomUUID: () => input.id,
    setRestored: (value: boolean) => { state.restored = value; },
    setRetryId: (id?: string) => { state.retryId = id; },
    setIntent: (row: unknown) => { state.result = row; },
    matchesDeposit, setSubmitted() {}, onChange() {}, setBusy() {}, fail() {}, drafts: new Map(),
    vault: {
      set: async (_: string, value: typeof input) => { state.saved = value; },
      remove: async () => { state.saved = undefined; },
    },
    payments: {
      request: async (action: string, args: {id: string}) => {
        assert.equal(action, "get"); assert.equal(args.id, input.id); state.reads++;
        return reply(state.lookup);
      },
      create: async (value: typeof intent) => {
        assert.equal(state.saved?.id, value.id); assert.deepEqual({ ...value }, intent); state.writes++;
        return reply(state.answer);
      },
    },
  });
  return { state, press };
}

test("after a lost deposit reply the original amount is locked and checking never creates an intent", async () => {
  const { state, press } = form(false);
  state.answer = new Error("lost");
  await press();
  assert.equal(state.restored, false);
  assert.deepEqual({ ...state.saved }, input);
  assert.match(screen, /restored && !submitted && !busy/);
  assert.match(screen, /depositPreview\(balance, submitted \? String\(submitted.amount\) : value\)/);
  await press();
  assert.equal(state.writes, 1);
  assert.equal(state.retryId, input.id);
  state.lookup = { ...intent, id: "canonical", request_id: input.id };
  await press();
  assert.equal(state.reads, 2);
  assert.equal(state.writes, 1);
  assert.equal(state.result, state.lookup);
  assert.equal(state.saved, undefined);
});

test("only an explicit retry after an empty lookup can create the original deposit, once", async () => {
  const { state, press } = form();
  for (state.lookup of [new Error("offline"), undefined, {}, false, { ...intent, amount: 1 }, { ...intent, id: "other" }]) {
    await press();
    assert.equal(state.saved, input);
    assert.equal(state.retryId, undefined);
    assert.equal(state.writes, 0);
  }
  state.lookup = null;
  await press();
  assert.equal(state.retryId, input.id);
  assert.equal(state.writes, 0);
  const before = state.reads;
  await Promise.all([press(), press()]);
  assert.equal(state.reads, before + 1);
  assert.equal(state.writes, 1);
  assert.equal(state.result, intent);
  assert.equal(state.saved, undefined);
});
