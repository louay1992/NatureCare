// «أرباحي من الفريق» and «كشفي» in the supervisor app (brief §6): what each screen asks the server, how a split of the
// supervision reads (gross = deputy + net), how an order and a statement entry are named, what is held from her balance,
// and the deputy card's actions while a rate change waits.
import assert from "node:assert/strict";
import test from "node:test";
import { PAGE, supervisorClient } from "../src/live/supervisor/client.ts";
import { deputyActions, earningsRows, heldParts, heldTotal, orderStateLabel, profitChange, sectionLabel, statementLine } from "../src/live/supervisor/earningsView.ts";

const recorder = () => {
  const calls: [string, Record<string, unknown> | undefined][] = [];
  const client = supervisorClient(async <T,>(name: string, args?: Record<string, unknown>) => { calls.push([name, args]); return {} as T; });
  return { calls, client };
};

test("the earnings screens ask the server for all her teams or one, the order rows of a figure, and her statement", async () => {
  const { calls, client } = recorder();
  await client.teamEarnings(null, 30);
  await client.teamEarnings("t1", 7);
  await client.earningsOrders({ team: null, member: "m1", days: 30, state: "expected" }, 60);
  await client.statement();
  await client.statement(41);
  await client.deputyRatePreview("t1", 25);
  assert.deepEqual(calls, [
    ["supervisor_earnings", { p_team: null, p_days: 30 }],
    ["supervisor_earnings", { p_team: "t1", p_days: 7 }],
    ["supervisor_earnings_orders", { p_team: null, p_member: "m1", p_days: 30, p_state: "expected", p_limit: PAGE, p_offset: 60 }],
    ["supervisor_statement", { p_limit: PAGE, p_before: null }],
    ["supervisor_statement", { p_limit: PAGE, p_before: 41 }],
    ["supervisor_deputy_rate_preview", { p_team: "t1", p_rate: 25 }],
  ]);
});

const split = {
  gross: { expected: 30000, credited: 30000, reversed: 10000 },
  deputy: { expected: 6000, credited: 6000, reversed: 2000 },
  net: { expected: 24000, credited: 24000, reversed: 8000 },
};

test("the split reads her net, the deputy's share and their total for each of expected, credited and reversed", () => {
  assert.deepEqual(earningsRows(split), [
    { key: "net", label: "صافيّ", expected: 24000, credited: 24000, reversed: 8000 },
    { key: "deputy", label: "حصة النائبة", expected: 6000, credited: 6000, reversed: 2000 },
    { key: "gross", label: "إجمالي الإشراف", expected: 30000, credited: 30000, reversed: 10000 },
  ]);
  const noDeputy = { gross: split.net, deputy: { expected: 0, credited: 0, reversed: 0 }, net: split.net };
  assert.deepEqual(earningsRows(noDeputy).map((r) => r.key), ["net"], "without a deputy the total is her net: one row");
});

test("an order and a statement entry are named in words", () => {
  assert.equal(orderStateLabel("open"), "لم يُسلَّم بعد");
  assert.equal(orderStateLabel("awaiting_carrier"), "سُلّم، بانتظار مبلغ شركة الشحن");
  assert.equal(orderStateLabel("credited"), "أُضيف إلى رصيدكِ");
  assert.equal(orderStateLabel("partly_reversed"), "رُدّ جزء منه بمرتجع");
  assert.equal(orderStateLabel("reversed"), "رُدّ كاملاً بمرتجع");
  assert.equal(sectionLabel("supervision"), "إشراف");
  assert.equal(sectionLabel("voucher"), "قسيمة");
  assert.equal(sectionLabel("unknown-kind"), "حركة");
  const line = statementLine({ amount: -30, balance_before: 120, balance_after: 90, reference: "قسيمة إلى Lina", reason: null, section: "voucher" });
  assert.deepEqual(line, { sign: "−", amount: 30, tone: "out", title: "قسيمة إلى Lina", from: 120, to: 90 });
  const credit = statementLine({ amount: 20, balance_before: 100, balance_after: 120, reference: "#1001", reason: "تسليم طلب رقم 1001", section: "supervision" });
  assert.deepEqual([credit.sign, credit.tone, credit.title], ["+", "in", "إشراف · #1001"]);
  assert.equal(statementLine({ amount: 100, balance_before: 0, balance_after: 100, reference: null, reason: "منحة", section: "admin" }).title, "منحة");
});

test("what is held from her balance shows only what holds something, with its total", () => {
  assert.deepEqual(heldParts({ vouchers: 30, challenges: 0, purchases: 107, withdrawals: 0, ads: 0, total: 137 }), {
    total: 137,
    parts: [{ key: "vouchers", label: "قسائم لم تُستخدم", value: 30 }, { key: "purchases", label: "مشترياتي قيد التوصيل", value: 107 }],
  });
  assert.deepEqual(heldParts({ vouchers: 0, challenges: 0, purchases: 0, withdrawals: 0, ads: 0, total: 0 }), { total: 0, parts: [] });
});

test("while a rate change waits she can cancel it or end the post now; a waiting promotion is only cancelled", () => {
  assert.deepEqual(deputyActions({ state: "pending", kind: "rate" }), ["cancel", "remove"]);
  assert.deepEqual(deputyActions({ state: "pending", kind: "promote" }), ["cancel"]);
  assert.deepEqual(deputyActions({ state: "active", kind: "promote" }), ["rate", "remove"]);
  assert.deepEqual(deputyActions({ state: "active", kind: "rate" }), ["rate", "remove"]);
});

test("home reads what is held from her balance as one total, and nothing from an older server", () => {
  assert.equal(heldTotal({ vouchers: 30, challenges: 0, purchases: 107, withdrawals: 0, ads: 0, total: 137 }), 137);
  assert.equal(heldTotal(undefined), 0);
  assert.equal(heldTotal("broken"), 0);
});

test("«لماذا تغيّر ربحي؟» names the change and each reason the server proved, in its own words", () => {
  const m = (n: number) => `${n} ل.س`;
  const view = profitChange({
    days: 7, change: -8000,
    current: { pieces: 3, gross: 20000, deputy: 4000, returns: 4000, exchanges: 0, net: 12000 },
    previous: { pieces: 2, gross: 20000, deputy: 0, returns: 0, exchanges: 0, net: 20000 },
    reasons: [
      { kind: "pieces", amount: 10000, before: 2, now: 3 },
      { kind: "margin", amount: -10000, before: 10000, now: 6666.67 },
      { kind: "deputy", amount: -4000, before: 0, now: 4000, terms: [{ team: "فريق الشام", kind: "promote", rate: 20, effective_at: "2026-12-10T09:00:00Z", ended_at: null, close_reason: null }] },
      { kind: "returns", amount: -4000, before: 0, now: 4000, orders_before: 0, orders_now: 1 },
    ],
  }, m);
  assert.deepEqual([view.tone, view.headline], ["down", "نقص صافيكِ 8000 ل.س عن الأيام السبعة السابقة"]);
  assert.deepEqual(view.reasons.map((r) => [r.key, r.title, r.amount, r.tone]), [
    ["pieces", "عدد القطع", 10000, "up"], ["margin", "حصة الإشراف للقطعة", -10000, "down"],
    ["deputy", "حصة النائبة", -4000, "down"], ["returns", "المرتجعات", -4000, "down"]]);
  assert.equal(view.reasons[0].detail, "3 قطع مقابل 2 في الفترة السابقة");
  assert.equal(view.reasons[1].detail, "متوسط 6666.67 ل.س للقطعة مقابل 10000 ل.س");
  assert.equal(view.reasons[2].detail, "4000 ل.س مقابل 0 ل.س · نائبة فريق الشام بنسبة 20٪");
  assert.equal(view.reasons[3].detail, "طلب واحد بمرتجع مقابل لا طلبات");
  const same = profitChange({ days: 30, change: 0, current: { pieces: 0, gross: 0, deputy: 0, returns: 0, exchanges: 0, net: 0 },
    previous: { pieces: 0, gross: 0, deputy: 0, returns: 0, exchanges: 0, net: 0 }, reasons: [] }, m);
  assert.deepEqual([same.tone, same.headline, same.reasons.length], ["same", "لم يتغيّر صافيكِ عن الثلاثين يوماً السابقة", 0]);
  assert.equal(profitChange({ ...same.source, days: 1, change: 500, reasons: [{ kind: "exchanges", amount: 500, before: 0, now: 500 }] }, m).headline,
    "زاد صافيكِ 500 ل.س عن اليوم السابق");
  // Any other period names its length with the number's own noun form (NC355-85 follow-up), never «5 يوماً».
  assert.equal(profitChange({ ...same.source, days: 5 }, m).headline, "لم يتغيّر صافيكِ عن الفترة السابقة (5 أيام)");
  assert.equal(profitChange({ ...same.source, days: 14 }, m).headline, "لم يتغيّر صافيكِ عن الفترة السابقة (14 يوماً)");
});
