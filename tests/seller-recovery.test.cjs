const { test } = require("node:test");
const assert = require("node:assert/strict");
const { stripTypeScriptTypes } = require("node:module");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const read = (path) => readFileSync("apps/marketer/src/live/" + path, "utf8");
const shell = read("Shell.tsx");
const scheduler = stripTypeScriptTypes(shell.slice(shell.indexOf("const confirmPending ="), shell.indexOf("// ---- NatureCare Plus from the portal ----")));

// Exercise the real timer and its useEffectEvent callback. A manual confirmation can finish during reload.
// Stopping the scheduler alone does not cancel its already-running promise.
for (const change of ["cleared", "replaced", "disposed", "same"]) {
  test("late sale verification after a foreground refresh: " + change, async () => {
    const sales = { pending: { p_request: "previous" }, sending: false };
    const refresh = Promise.withResolvers(), calls = [];
    let dispose, run;
    vm.runInNewContext(scheduler, {
      sales, mounted: { current: true }, SEND_CONFIRMATION: {}, appHidden: () => false,
      useEffectEvent: (f) => f, useEffect: (effect) => { dispose = effect(); },
      createSyncScheduler: (options) => { run = options.run; return { start() {}, stop() {} }; },
      AppState: { addEventListener: () => ({ remove() {} }) },
      reload: () => refresh.promise, confirm: (...args) => { calls.push(args); return true; },
    });
    const flight = run();
    if (change === "disposed") dispose();
    if (change === "cleared") sales.pending = null;
    if (change === "replaced") sales.pending = { p_request: "next" };
    refresh.resolve();
    await flight;
    assert.deepEqual(calls, change === "same" ? [[undefined, true]] : []);
  });
}

const outbox = stripTypeScriptTypes(read("outbox.ts").slice(read("outbox.ts").indexOf("export function useOutbox")).replace(/^export /, ""));
function queue({ save, submit, observe = () => {} }) {
  const useOutbox = vm.runInNewContext(outbox + ";useOutbox", {
    sharedSalesWeb: false, sellerStorage: (owner) => owner, supervisorApp: false,
    useState: (initial) => [initial, (next) => { if (Array.isArray(next)) observe(next); }],
    useRef: (current) => ({ current }), useCallback: (callback) => callback, useEffect: (init) => init(),
    vault: { get: async () => [], set: (_, rows) => save(rows) }, readOutbox: (rows) => rows,
    service: { submit }, ServerError: class extends Error {}, needsPaymentCheck: () => false,
  });
  return useOutbox("seller", () => {});
}
const tick = () => new Promise(resolve => setImmediate(resolve));
const entry = (id) => ({ id, state: "queued", attempts: 0, packet: { p_request: id, p_revision: "v1" } });

test("a failed save never becomes a send, even with an overlapping reconnect and a second save", async () => {
  const saving = Promise.withResolvers(), attempts = [], visible = [], persisted = [];
  let called = false;
  const app = queue({
    save: async rows => { if (!called) { called = true; await saving.promise; } persisted.push(...rows.map(e => e.id)); },
    observe: rows => visible.push(...rows.map(e => e.id)),
    submit: async packet => { attempts.push(packet.p_request); return "confirmed"; },
  });
  await tick();
  const failed = app.enqueue(entry("unsaved"));
  await tick();
  const reconnect = app.flush(), next = app.enqueue(entry("saved"));
  saving.reject(Error("full"));
  await assert.rejects(failed, /full|حفظ/);
  await Promise.all([reconnect, next]);
  await tick();
  await app.flush();
  assert.equal(visible.includes("unsaved"), false);
  assert.equal(persisted.includes("unsaved"), false);
  assert.deepEqual(attempts, ["saved"]);
});

const api = read("api.ts");
const start = api.indexOf("  submit:", api.indexOf("export const service ="));
const service = stripTypeScriptTypes("({" + api.slice(start, api.indexOf("\n};", start)) + "})");
test("the first prepaid send does not silently retry an uncertain response", async () => {
  const sent = [];
  class ServerError extends Error { definitive = false; }
  const { submit } = vm.runInNewContext(service, {
    saleRpc: () => ({ submit: "commerce_submit_order_v2" }),
    submissionBody: packet => packet, needsPaymentCheck: packet => packet.p_options.payment_method === "shamcash_prepaid",
    appTiming: { measure: (_name, call) => call() }, ServerError,
    rpc: async (_name, packet) => { sent.push(packet.p_request); throw new ServerError("lost"); },
  });
  for (const method of ["shamcash_prepaid", "cash"]) {
    await assert.rejects(submit({p_request: method, p_options: {payment_method: method}}, false), /lost/);
  }
  assert.deepEqual(sent, ["shamcash_prepaid", "cash", "cash"]);
});
