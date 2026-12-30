import { exchangeLink, resolveExchangeNotice } from "../src/domain/exchangeNotice.ts";
import { redirectSystemPath } from "../src/app/+native-intent.ts";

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
    assert.equal(rows.reduce((sum, row) => sum + row.value, 0), common.closing);
  }
});

const notice = { event: "00000000-0000-4000-8000-000000000022", exchange: "00000000-0000-4000-8000-000000000012" };
const origin = "https://example.test";
const path = origin + "/captain?exchange=" + notice.exchange + "&event=" + notice.event;
const active = { ...task, id: notice.exchange };

test("exchange notification cold and warm routes leave navigation to the authenticated listener only", () => {
  assert.deepEqual(exchangeLink(path, origin), notice);
  assert.equal(redirectSystemPath({ path, initial: true }), "/");
  assert.equal(redirectSystemPath({ path, initial: false }), null);
  const sale = origin + "/captain?order=" + notice.exchange;
  assert.equal(redirectSystemPath({ path: sale, initial: false }), sale);
  for (const bad of [sale, "invalid", path + "&event=" + notice.event, path + "&order=123",
    path.replace(origin, "https://other.test"), path.replace("/captain", "/admin"), path.slice(0, -1)])
    assert.equal(exchangeLink(bad, origin), null);
});

test("notification always uses the exact assigned delivery task, never history, shipping or a different task", async () => {
  const valid = async () => true;
  assert.deepEqual(await resolveExchangeNotice(notice, valid, async (event, exchange) => {
    assert.equal(event, notice.event);
    assert.equal(exchange, active.id);
    return active;
  }), active);
  for (const row of [null, { ...active, shipping: true }, { ...active, status: "closed" as const }, task])
    assert.equal(await resolveExchangeNotice(notice, valid, async () => row), null);
  await assert.rejects(resolveExchangeNotice(notice, valid, async () => { throw Error("offline"); }), /offline/);
});

test("logout, account switch or a newer tap during loading cannot open stale exchange details", async () => {
  assert.equal(await resolveExchangeNotice(notice, async () => false, async () => assert.fail("no read after logout")), null);
  let current = true;
  const before = resolveExchangeNotice(notice, async () => current, async () => {
    current = false;
    return active;
  });
  assert.equal(await before, null);
});

test("a task says its two sides: what he takes first, then what he gives", async () => {
  const { exchangeFace, exchangeLine, exchangeDone } = await import("../src/domain/exchanges.ts");
  const first = exchangeFace(task);
  assert.deepEqual([first.title, first.sub, first.tone], ["تبديل عند الزبون", "الخطوة 1 من 2", ""]);
  assert.deepEqual(first.sides, [{ title: "خذ منه", name: "بلسم", now: true, done: false }, { title: "ثم أعطه", name: "كريم", now: false, done: false }]);
  const second = exchangeFace({ ...task, picked: true });
  assert.equal(second.sub, "الخطوة 2 من 2");
  assert.deepEqual(second.sides.map((x) => [x.title, x.now, x.done]), [["أخذت منه", false, true], ["ثم أعطه", true, false]]);
  const over = exchangeFace({ ...task, picked: true, status: "closed" });
  assert.deepEqual([over.sub, over.tone, ...over.sides.map((x) => x.title)], ["تم التبديل", "done", "أخذت منه", "أعطيته"]);
  assert.ok(over.sides.every((x) => x.done && !x.now));
  // Money in place of a product comes from the company, and nothing has a name to show for it.
  assert.deepEqual(exchangeFace({ ...task, solution: "refund", replacement_name: null, customer_delta: -20000 }).sides[1], { title: "ثم أعطه", from: "cash", now: false, done: false });
  const failed = exchangeFace({ ...task, status: "failed" });
  assert.deepEqual([failed.sub, failed.tone, ...failed.sides.map((x) => x.title)], ["تعذّرت المهمة", "off", "كنت ستأخذ", "وتعطيه"]);
  assert.equal(exchangeFace({ ...task, status: "failed", picked: true }).sides[0].title, "أخذت منه");
  // One step only: a piece for the administration, or one that goes back to its owner.
  const check = { ...task, leg: "inspection" as const, customer_delta: 0 };
  assert.deepEqual([exchangeFace(check).title, exchangeFace(check).sub], ["استلام للفحص", "خطوة واحدة"]);
  assert.deepEqual(exchangeFace(check).sides, [{ title: "خذ منه", name: "بلسم", now: true, done: false }, { title: "ثم سلّمها إلى", from: "office", now: false, done: false }]);
  assert.deepEqual(exchangeFace({ ...check, picked: true, status: "review" }).sides.map((x) => [x.title, x.now]), [["أخذت منه", false], ["سلّمها إلى", true]]);
  const back = { ...task, leg: "giveback" as const, picked: true, customer_delta: 0 };
  assert.deepEqual(exchangeFace(back).sides, [{ title: "رُفض الطلب", from: "office", now: false, done: false }, { title: "أعد إليه", name: "بلسم", now: true, done: false }]);
  assert.deepEqual(exchangeFace({ ...back, status: "rejected" }).sides[1], { title: "أعدت إليه", name: "بلسم", now: false, done: true });

  assert.equal(exchangeLine(task), "خذ بلسم، وأعطِ كريم");
  assert.equal(exchangeLine({ ...task, qty: 3 }), "خذ 3 من بلسم، وأعطِ 3 من كريم");
  assert.equal(exchangeLine({ ...task, picked: true }), "أعطِ كريم");
  assert.equal(exchangeLine({ ...task, solution: "refund", replacement_name: null }), "خذ بلسم، وأعد المبلغ");
  assert.equal(exchangeLine(check), "خذ بلسم للفحص");
  assert.equal(exchangeLine(back), "أعد بلسم إلى الزبون");
  assert.equal(exchangeLine({ ...task, status: "closed" }), "تم التبديل");

  const cash = (n: number) => n + " ل.س";
  assert.equal(exchangeDone(task, cash), "استلمت القطعة المطابقة");
  assert.equal(exchangeDone({ ...task, qty: 2 }, cash), "استلمت القطعتين المطابقتين");
  assert.equal(exchangeDone({ ...task, qty: 4 }, cash), "استلمت القطع المطابقة");
  assert.equal(exchangeDone(check, cash), "استلمت القطعة للفحص");
  assert.equal(exchangeDone(back, cash), "أعدت القطعة إلى الزبون");
  assert.equal(exchangeDone({ ...task, picked: true }, cash), "سلّمت البديل وحصّلت 20000 ل.س");
  assert.equal(exchangeDone({ ...task, picked: true, customer_delta: -500 }, cash), "سلّمت البديل ودفعت 500 ل.س");
  assert.equal(exchangeDone({ ...task, picked: true, customer_delta: 0 }, cash), "سلّمت البديل");
  assert.equal(exchangeDone({ ...task, picked: true, solution: "refund", customer_delta: -500 }, cash), "أعطيت الزبون 500 ل.س");
});
