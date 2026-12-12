import { test } from "node:test";
import assert from "node:assert/strict";
import { cashForTask, exchangeCommand, exchangeStep, confirmedExchange, exchangeStage, type ExchangeTask } from "../src/domain/exchanges.ts";
import { custodySteps, ledgerRef, roundMoneyRows, stepsGap } from "../src/domain/operations34.ts";

const task: ExchangeTask = {
  id: "case", request_no: 404, order_no: 123, revision: 5, shipping: false, qty: 1,
  status: "assigned", leg: "exchange", solution: "other", product_name: "شامبو",
  actual_name: "بلسم", replacement_name: "كريم", picked: false, customer_delta: 20000,
  fee: 10000, updated_at: "2026-12-12T10:00:00+03:00",
};

test("physical custody precedes delivery, even when no money changes hands", () => {
  assert.equal(exchangeStep(task), "pickup");
  assert.throws(() => exchangeCommand(task, "complete", "id"));
  const pickup = exchangeCommand(task, "pickup", "id");
  assert.deepEqual(pickup.data, { role: "captain", id: "case", revision: 5, request_id: "id", note: "" });
  const picked = { ...task, picked: true, revision: 6 };
  assert.equal(confirmedExchange(pickup, picked), true);
  assert.equal(confirmedExchange(pickup, { ...picked, revision: 5 }), false);
  assert.throws(() => exchangeCommand(picked, "pickup", "duplicate"));
  for (const amount of [0, 20000, -20000]) {
    const t = { ...picked, customer_delta: amount };
    const cmd = exchangeCommand(t, "complete", "receipt");
    assert.equal(cmd.data.amount, amount);
    assert.equal(cmd.data.delivered, true);
    assert.deepEqual(exchangeCommand(t, "complete", "receipt"), cmd);
    const result = { ...t, status: "completed" as const, revision: 7 };
    assert.equal(confirmedExchange(cmd, result), true);
    assert.equal(confirmedExchange(cmd, { ...result, status: "closed", revision: 8 }), true);
    assert.equal(confirmedExchange(cmd, { ...result, customer_delta: 123 }), false);
    assert.equal(confirmedExchange(cmd, { ...result, qty: 3 }), false);
    assert.equal(confirmedExchange(cmd, { ...result, leg: "giveback", status: "rejected" }), false);
    assert.equal(confirmedExchange(cmd, { ...result, id: "other" }), false);
    assert.equal(exchangeStep(result), null);
  }
});

test("inspection and return after refusal never collect or pay", () => {
  const inspect = { ...task, leg: "inspection" as const };
  assert.equal(cashForTask(inspect), 0);
  const reviewed = { ...inspect, status: "review" as const, picked: true, revision: 6 };
  assert.equal(confirmedExchange(exchangeCommand(inspect, "pickup", "r1"), reviewed), true);
  assert.equal(exchangeStep(reviewed), null);
  const giveback = { ...task, leg: "giveback" as const, picked: true };
  const cmd = exchangeCommand(giveback, "complete", "r2");
  assert.equal(cmd.data.amount, 0);
  assert.equal(confirmedExchange(cmd, { ...giveback, status: "rejected", revision: 7 }), true);
  assert.equal(exchangeStep({ ...giveback, picked: false }), null);
});

test("failed partial visit retains custody, documents a reason, never sends money", () => {
  const partial = { ...task, picked: true };
  assert.throws(() => exchangeCommand(partial, "fail", "id", "   "));
  const cmd = exchangeCommand(partial, "fail", "id", "  رفض الاستلام  ");
  assert.equal(cmd.data.note, "رفض الاستلام");
  assert.equal(cmd.data.amount, undefined);
  const failed = { ...partial, status: "failed" as const, revision: 6 };
  assert.equal(confirmedExchange(cmd, failed), true);
  assert.equal(exchangeStep(failed), null);
  assert.throws(() => exchangeCommand(failed, "fail", "id", "مرة ثانية"));
});

test("only assigned local tasks with a known solution and amount are executable", () => {
  for (const invalid of [{ shipping: true }, { qty: 0 }, { customer_delta: null }, { customer_delta: NaN },
    { solution: "wait" as const }, { solution: "refund" as const }, { replacement_name: null }]) {
    assert.equal(exchangeStep({ ...task, ...invalid }), null);
  }
  assert.throws(() => exchangeCommand({ ...task, shipping: true }, "fail", "id", "تأخر الشحن"));
  const refund = { ...task, solution: "refund" as const, customer_delta: -30000, replacement_name: null, picked: true };
  assert.equal(exchangeStage(refund), "استرجاع معتمد");
  assert.equal(exchangeCommand(refund, "complete", "id").data.amount, -30000);
});

test("exchange cash is signed and the fee is deducted once in both the account and the round", () => {
  assert.equal(ledgerRef({ exchange_no: 404, order_no: 123 }), "تبديل #404");
  for (const exchange_cash of [20000, -20000, 0]) {
    const common = { opening: 50000, exchange_cash, exchange_fees: 10000, closing: 40000 + exchange_cash };
    const steps = custodySteps({ ...common, orders: { count: 0, value: 0, collected: 0 },
      payments: { count: 0, total: 0 }, pickups: { count: 0, deducted: 0, net: 0, fees: 0 },
      adjustments: { count: 0, total: 0 } });
    assert.equal(stepsGap(steps), 0);
    const rows = roundMoneyRows({ ...common, collections: 0, payments: 0, pickups: 0, adjustments: 0 });
    assert.equal(rows.reduce((sum, [, amount]) => sum + amount, 0), common.closing);
  }
});
