import test from "node:test";
import assert from "node:assert/strict";
import { orderContributions, periodNet } from "../src/live/supervisor/earningsView.ts";

const order = {
  gross: { credited: 100, reversed: 40, expected: 70 },
  deputy: { credited: 20, reversed: 8, expected: 14 },
  net: { credited: 80, reversed: 32, expected: 56 },
};

test("a period excludes current expectations and never deducts a deputy twice", () => {
  assert.equal(periodNet(order.net), 48);
  assert.equal(periodNet(order.net) + periodNet(order.deputy), periodNet(order.gross));
  assert.equal(periodNet({ ...order.net, expected: 800, credited: 0 }), -32);
  assert.equal(periodNet({ credited: 0.3, reversed: 0.1, expected: 9 }), 0.2);
});

test("each row contributes separately to the selected ledger movement or the current snapshot", () => {
  const rows = orderContributions(order, "all");
  assert.deepEqual(rows.map(({ key, amount, deputy }) => [key, amount, deputy]), [
    ["credited", 80, 20], ["reversed", 32, 8], ["expected", 56, 14],
  ]);
  for (const row of rows) {
    assert.deepEqual(orderContributions(order, row.key), [row]);
    assert.equal(row.gross, row.amount + row.deputy);
  }
  const open = { credited: 0, reversed: 0, expected: 90 };
  const zero = { credited: 0, reversed: 0, expected: 0 };
  assert.deepEqual(orderContributions({ net: open, gross: open, deputy: zero }, "all").map(x => x.key), ["expected"]);
});
