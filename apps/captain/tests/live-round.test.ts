import assert from "node:assert/strict";
import { test } from "node:test";
import { liveBus, watchReading, watchPayment, withPaymentSignals } from "../src/services/liveBus.ts";
import { liveScope, ownsRead, checkOrderBase, changedNotice } from "../src/services/liveRead.ts";
import { roundUpdates } from "../src/domain/round-updates.ts";
import type { Snapshot, Order } from "../src/domain/types.ts";

const captain = { id: "c", warehouse_id: "w" } as Snapshot["captain"];
const frame = { owner: "u", captain, orders: [] as Order[], stock: [], notifications: [], payments: [] };

test("paused reader coalesces unfinished and background work, discards pending callbacks at logout or disposal", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  liveBus.setState("live");
  let reads = 0;
  const close = watchReading("stock", () => reads++);
  try {
    liveBus.emit("stock", null);
    t.mock.timers.tick(400);
    liveBus.setState("paused");
    for (let i = 0; i < 200; i++) liveBus.emit("stock", null);
    t.mock.timers.tick(60_000);
    assert.equal(reads, 0);
    liveBus.setState("joining");
    liveBus.setState("live");
    liveBus.emit("stock", null);
    t.mock.timers.tick(450);
    assert.equal(reads, 1);
    liveBus.emit("stock", null);
    liveBus.setState("paused");
    liveBus.setState("fallback");
    t.mock.timers.tick(450);
    assert.equal(reads, 2, "resume without another event");
    liveBus.emit("stock", null);
    liveBus.setState("off");
    liveBus.setState("live");
    t.mock.timers.tick(450);
    assert.equal(reads, 2);
    liveBus.emit("stock", null);
    close();
    t.mock.timers.tick(450);
    assert.equal(reads, 2);
  } finally {
    close();
    liveBus.setState("off");
  }
});

test("in-flight reads and round details stay scoped to the current session, captain and warehouse", () => {
  const scope = liveScope(frame, 3);
  assert.ok(ownsRead(scope, frame, 3));
  assert.equal(ownsRead(scope, null, 3), false);
  assert.equal(ownsRead(scope, frame, 4), false);
  for (const other of [
    { ...frame, owner: "another" },
    { ...frame, captain: { ...captain, id: "other" } },
    { ...frame, captain: { ...captain, warehouse_id: "other" } },
  ]) {
    assert.equal(ownsRead(scope, other, 3), false);
    assert.deepEqual(roundUpdates(frame, { ...other, payments: [{ id: "p" }] as Snapshot["payments"] }, 5), []);
  }
  assert.doesNotThrow(() => checkOrderBase(frame.orders, frame.orders));
  assert.throws(() => checkOrderBase(frame.orders, [...frame.orders]));
});

test("only new assignments to this captain surface, reordered joins do not invent product edits", () => {
  const order = { id: "o", captain_id: "c", status: "in_delivery", order_no: 12, total: 34,
    order_items: [{ id: "a", product_id: "x", qty: 1 }, { id: "b", product_id: "y", qty: 2 }],
  } as Order;
  const active = { ...frame, orders: [order] };
  assert.deepEqual(roundUpdates(frame, active, 1).map(e => e.order), ["o"]);
  assert.deepEqual(roundUpdates(frame, { ...frame, orders: [{ ...order, captain_id: "other" }] }, 2), []);
  const reversed = [...order.order_items].reverse();
  assert.deepEqual(roundUpdates(active, { ...frame, orders: [{ ...order, order_items: reversed }] }, 3), []);
  reversed[0] = { ...reversed[0], qty: 4 };
  assert.match(roundUpdates(active, { ...frame, orders: [{ ...order, order_items: reversed }] }, 4)[0].label, /المنتجات/);
});

test("replayed notices and read marks leave scanners alone while new links and decisions invalidate them", () => {
  const notice = { id: "n", kind: "invoice", body: "pending", inventory_invoice_id: "invoice" } as Snapshot["notifications"][number];
  assert.ok(changedNotice(undefined, notice));
  assert.equal(changedNotice(notice, { ...notice, read_by: ["me"] }), false);
  assert.ok(changedNotice(notice, { ...notice, body: "approved" }));
  assert.ok(changedNotice(notice, { ...notice, inventory_invoice_id: "other" }));
});

test("captain payments reuse the existing private transport without changing other signals", () => {
  let payload!: (data: { kind: string; id: null; revision: null }) => void;
  let reads = 0, orders = 0, left = 0;
  const transport = withPaymentSignals({
    join(topic, handlers) { payload = handlers.signal as typeof payload; return topic; },
    leave() { left++; },
  });
  const stop = watchPayment(() => reads++);
  const room = transport.join("captain:local", { signal() { orders++; }, status() {} });
  payload({ kind: "tsa", id: null, revision: null });
  payload({ kind: "order", id: null, revision: null });
  stop();
  payload({ kind: "tsa", id: null, revision: null });
  transport.leave(room);
  assert.deepEqual([reads, orders, left], [1, 1, 1]);
});
