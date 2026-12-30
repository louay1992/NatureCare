import assert from "node:assert/strict";
import { test } from "node:test";
import { daySummary, goalPlan, paceLine, projected } from "../src/live/home/day.ts";
import type { Order } from "../src/live/model.ts";
import type { WalletStatement } from "../src/live/storefront/walletRecords.ts";

const now = Date.parse("2026-12-28T21:10:00Z");
const before = "2026-12-28T20:59:00Z";
const after = "2026-12-28T21:01:00Z";
function order(n: number, status: string, profit = 5000, at = after): Order {
  return { id: String(n), order_no: n, status, created_at: before, status_at: at, customer_name: "ريم", customer_phone: "",
    assignment_reason: null, customer_address: "", delivery_fee: 200, total: 30000, items: [{ name: "كريم", unit_price: 30000, profit, qty: 1 }] };
}
const statement: WalletStatement = {
  balance: 120500, held: 5000, settings: { min: 100, note: "", enabled: true }, withdrawals: [],
  entries: [
    { id: 1, kind: "order_profit", amount: 14000, order_no: 1, at: before },
    { id: 2, kind: "order_profit", amount: 5850.25, order_no: 2, at: after },
    { id: 3, kind: "admin_reward", amount: 16000, at: after },
  ],
};
test("the home reads today's posted order profits, delivery count and goal by Damascus day independently", () => {
  const orders = [order(1, "delivered", 14000, before), order(2, "delivered"), order(3, "delivered"), order(4, "returned")];
  const day = daySummary(orders, statement, 10, now);
  assert.equal(day.day, "2026-12-29");
  assert.equal(day.recorded, 5850.25);
  assert.equal(day.credits.length, 1);
  assert.equal(day.pace?.delivered, 3);
  assert.equal(day.delivered.length, 2);
  assert.equal(day.eligible.length, 0);
});
test("profit stays unavailable if the ledger has not loaded, the missing goal stays unset", () => {
  const day = daySummary([order(1, "new")], null, null, now);
  assert.equal(day.pace, null);
  assert.equal(day.recorded, null);
  assert.equal(projected(day, new Set(["1"])), null);
});
test("the estimate adds just selected open orders once, stale selection drops out and nothing is persisted", () => {
  const orders = [order(6, "assigned", 400), order(2, "in_delivery", 5850.25), order(3, "no_answer", 250), order(4, "cancelled"), order(5, "returned")];
  const baseline = JSON.stringify([orders, statement]);
  const day = daySummary(orders, statement, null, now);
  assert.equal(day.moving.length, 2);
  assert.equal(day.expected, 650);
  assert.equal(projected(day, new Set(["6", "2", "4", "5", "missing"])), 6250.25);
  assert.equal(projected(day, new Set(["6", "3"])), 6500.25);
  assert.equal(projected(daySummary([order(6, "delivered")], statement, null, now), new Set(["6"])), day.recorded);
  assert.equal(JSON.stringify([orders, statement]), baseline);
});
test("the month planner spreads the remaining goal without extra deliveries and can plan the last day", () => {
  assert.deepEqual(goalPlan(9, 3, 2, 7), { predicted: 2, rest: 7, days: [3, 2, 2] });
  assert.deepEqual(goalPlan(4, 0, 6, 1), { predicted: 1, rest: 3, days: [3] });
  assert.deepEqual(goalPlan(2, 3, 8, 9), { predicted: 2, rest: 0, days: [0, 0, 0] });
});
test("a supervisor's team commissions are not her own sales and a truncated statement has no final total", () => {
  const fee = { id: 12, role: "supervisor", kind: "order_profit", order_no: 7, amount: 350, at: after };
  assert.equal(daySummary([], { ...statement, entries: [fee, ...statement.entries] }, null, now).recorded, 5850.25);
  const partial = daySummary([], { ...statement, entries: Array.from({ length: 300 }, (_, id) => ({ ...fee, id })) }, null, now);
  assert.equal(partial.partial, true);
  assert.equal(partial.recorded, null);
});
test("a supervisor's own sale counts in her day, a return takes its profit back and an exchange adds its difference", () => {
  const line = (id: number, kind: string, amount: number, role: string | null, order_no: number) => ({ id, kind, amount, role, order_no, at: after });
  const read = (...entries: ReturnType<typeof line>[]) => daySummary([], { ...statement, entries }, null, now);
  assert.equal(read(line(1, "order_profit", 5000, "supervisor_sale", 9)).recorded, 5000);
  assert.equal(read(line(1, "order_profit", 5000, "marketer", 9), line(2, "order_return", -5000, "marketer", 9)).recorded, 0);
  const day = read(line(1, "order_profit", 5000, "supervisor_sale", 9), line(2, "exchange_profit", 750, "supervisor_sale", 9), line(3, "exchange_fee", -200, "supervisor_sale", 9), line(4, "order_return", -300, "supervisor", 9));
  assert.equal(day.recorded, 5750);
  assert.equal(day.credits.length, 2);
});

test("the goal's sentence is sound Arabic before the first delivery, on the way and once reached", () => {
  assert.equal(paceLine({ delivered: 0, forecast: 0, reached: false }), "لم يُسجّل لكِ تسليم هذا الشهر بعد.");
  assert.equal(paceLine({ delivered: 2, forecast: 3, reached: false }), "على وتيرتكِ الحالية، نحو 3 تسليمات بنهاية الشهر.");
  assert.equal(paceLine({ delivered: 9, forecast: 9, reached: true }), "حقّقتِ هدفك لهذا الشهر.");
});
