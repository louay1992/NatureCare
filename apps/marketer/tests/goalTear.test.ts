import test from "node:test";
import assert from "node:assert/strict";
import { isPrizeDocument, connectPrize, type SurfaceProps, type PrizeMessage } from "../src/live/goals/tear/protocol.ts";

function fixture(received = false) {
  const calls: string[] = [];
  const replies: PrizeMessage[] = [];
  let ok = false;
  const p: SurfaceProps = {
    initial: {
      type: "init",
      received,
      theme: "jasmine",
      sound: true,
      reduce: false,
      title: "test",
      value: "1",
      label: "test",
      progress: "",
      validity: "",
      actionLabel: "test",
    },
    ready: () => calls.push("ready"),
    failed: () => calls.push("failed"),
    current: () => ({
      busy: false,
      onReceive: async () => {
        calls.push("receive");
        return ok ? { ok: true } : { ok: false, error: "رفض" };
      },
      onUse: async () => {
        calls.push("use");
        return ok ? { ok: true, result: "أُضيف 25,000 ل.س" } : { ok: false, error: "رفض" };
      },
      onSave: () => calls.push("save"),
      onReceipt: () => calls.push("receipt"),
      onClose: () => calls.push("close"),
    }),
  };
  return {
    ...connectPrize(p, (m) => replies.push(m)),
    calls,
    replies,
    confirm() {
      ok = true;
    },
  };
}
test("the scene cannot send an amount, skip receipt, spend while pending or re-use credit", async () => {
  const p = fixture();
  for (const x of ["receive", "use", "ready", "ready", "use", "receipt", "save", '{"amount":5}', "receive"]) await p.handle(x);
  assert.deepEqual(p.calls, ["ready", "receive"]);
  assert.equal(p.replies.length, 1);
  await p.handle("use");
  p.confirm();
  await Promise.all(["receive", "receive", "use", "close"].map(p.handle));
  await Promise.all(["use", "use", "receipt"].map(p.handle));
  for (const x of ["use", "receive", "receipt", "close"]) await p.handle(x);
  assert.deepEqual(p.calls, ["ready", "receive", "receive", "use", "receipt"]);
});
test("save, reopen without a new tear, and ignore late answers after unmount", async () => {
  const p = fixture(true);
  p.confirm();
  for (const x of ["ready", "receive", "save", "use"]) await p.handle(x);
  assert.deepEqual(p.calls, ["ready", "save"]);
  const q = fixture(true);
  await q.handle("ready");
  const pending = q.handle("use");
  q.stop();
  await pending;
  assert.equal(q.replies.length, 0);
});

test("accept only a local goal surface, including the Android opaque origin", () => {
  for (const url of ["", "about:blank", "null", undefined]) assert.ok(isPrizeDocument(url));
  for (const url of ["https://example.com", "about:blank.example", "file:///local"]) assert.equal(isPrizeDocument(url), false);
});

test("a reply carries the operation's own amount or error without another render", async () => {
  const p = fixture(true);
  await p.handle("ready");
  await p.handle("use");
  p.confirm();
  await p.handle("use");
  assert.deepEqual(p.replies, [
    { type: "result", ok: false, error: "رفض" },
    { type: "result", ok: true, result: "أُضيف 25,000 ل.س" },
  ]);
});
