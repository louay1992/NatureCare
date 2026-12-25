import assert from "node:assert/strict";
import test from "node:test";
import {
  byDay, dayTitle, depositNext, depositSteps, entrySign, filtered, mergeRows, NO_FILTER, percent, positionUnits, progressModel, settledGrew,
  settlementDays, statementFilter, subscription, recentConfirmation,
} from "../src/live/invest/view.ts";
import {
  accountName, actorName, allocationLine, campaignLabel, channelName, depositLabel, depositMeaning, depositOpen, entryStatus, entryTitle,
  financialTransferTitle, isProfitKind, piecesCount, positionLabel, sharesCount, teamLine, transferStatus,
} from "../src/live/invest/labels.ts";
import { pushRoute, popRoute, replaceRoute, returnTo, routeTitle, startStack, topRoute } from "../src/live/invest/routes.ts";

const noon = new Date("2026-12-04T09:00:00Z"); // 12:00 in Damascus

test("the statement filter sends Damascus days, inclusive, and null where nothing is chosen", () => {
  assert.deepEqual(statementFilter(NO_FILTER, noon), { group: null, direction: null, from: null, to: null });
  assert.equal(filtered(NO_FILTER), false);
  assert.deepEqual(statementFilter({ group: "transfer", direction: "in", period: "today" }, noon), { group: "transfer", direction: "in", from: "2026-12-04", to: "2026-12-04" });
  assert.deepEqual(statementFilter({ group: "all", direction: "out", period: "week" }, noon), { group: null, direction: "out", from: "2026-11-28", to: "2026-12-04" });
  assert.equal(statementFilter({ group: "all", direction: "all", period: "month" }, noon).from, "2026-11-05");
  // Just after midnight in Damascus is already the next day there.
  assert.equal(statementFilter({ group: "all", direction: "all", period: "today" }, new Date("2026-12-04T21:30:00Z")).from, "2026-12-05");
  assert.equal(filtered({ group: "all", direction: "all", period: "week" }), true);
});

test("statement rows sit under their Damascus day, and a page never doubles a row", () => {
  const rows = [
    { id: "c", at: "2026-12-04T08:00:00Z" }, { id: "b", at: "2026-12-03T22:30:00Z" }, { id: "a", at: "2026-12-03T10:00:00Z" },
  ];
  const groups = byDay(rows);
  assert.deepEqual(groups.map((g) => [g.day, g.rows.map((r) => r.id)]), [["2026-12-04", ["c", "b"]], ["2026-12-03", ["a"]]]);
  assert.equal(dayTitle("2026-12-04", noon), "اليوم");
  assert.equal(dayTitle("2026-12-03", noon), "أمس");
  assert.equal(dayTitle("2026-11-30", noon), "2026/11/30");
  assert.deepEqual(mergeRows([{ id: "a" }, { id: "b" }], [{ id: "b" }, { id: "c" }], 2).map((r) => r.id), ["a", "b", "c"]);
  assert.deepEqual(mergeRows([{ id: "a" }], [{ id: "z" }], 0).map((r) => r.id), ["z"], "a first page replaces what was held");
  assert.equal(entrySign({ direction: "in" }), 1);
  assert.equal(entrySign({ direction: "out" }), -1);
});

test("a participation's four states come from the server's counts, and the current one is the earliest still open", () => {
  const model = progressModel({ waiting: 2, reserved: 1, awaiting_settlement: 0, settled: 2 });
  assert.equal(model.total, 5);
  assert.deepEqual(model.parts.map((p) => [p.label, p.count]), [["بانتظار البيع", 2], ["محجوزة لطلب", 1], ["بانتظار التسوية", 0], ["مسوّاة", 2]]);
  assert.equal(model.settledShare, 0.4);
  assert.equal(model.current, "waiting");
  assert.equal(progressModel({ waiting: 0, reserved: 0, awaiting_settlement: 3, settled: 2 }).current, "awaiting_settlement");
  assert.equal(progressModel({ waiting: 0, reserved: 0, awaiting_settlement: 0, settled: 5 }).current, "settled");
  assert.equal(progressModel(null).current, null);
  assert.equal(progressModel(null).total, 0);
  assert.equal(settledGrew(2, 3), true);
  assert.equal(settledGrew(null, 3), false, "the first read shows no change");
  assert.equal(settledGrew(3, 3), false, "a re-read of the same count repeats nothing");
  assert.deepEqual(positionUnits({ model: "collective", pieces: null, shares: 10 }), { unit: "shares", count: 10 });
  assert.deepEqual(positionUnits({ model: "selected", pieces: 5, shares: null }), { unit: "pieces", count: 5 });
});

test("settlements are listed per day with principal and profit summed apart", () => {
  const days = settlementDays([
    { at: "2026-12-03T20:00:00Z", day: "2026-12-03", pieces: 1, principal: 100000, profit: 10000, reference: "NC-SET-2" },
    { at: "2026-12-04T20:00:00Z", day: "2026-12-04", pieces: 2, principal: 200000, profit: 20000, reference: "NC-SET-3" },
    { at: "2026-12-04T21:00:00Z", day: "2026-12-04", pieces: 1, principal: 100000.1, profit: 10000.2, reference: "NC-SET-4" },
  ]);
  assert.deepEqual(days.map((d) => [d.day, d.pieces, d.principal, d.profit]), [["2026-12-04", 3, 300000.1, 30000.2], ["2026-12-03", 1, 100000, 10000]]);
  assert.deepEqual(settlementDays(null), []);
});

test("a deposit's steps follow its status, and only a confirmed one completes them", () => {
  const states = (channel: "captain_cash" | "shamcash", status: string) => depositSteps({ channel, status }).map((s) => s.state);
  assert.equal(depositSteps({ channel: "captain_cash", status: "confirmed", financial: true })[2].label, "الإضافة للرصيد المالي");
  assert.equal(depositSteps({ channel: "captain_cash", status: "confirmed" })[2].label, "الإضافة للمحفظة");
  assert.deepEqual(states("captain_cash", "pending"), ["done", "current", "todo"]);
  assert.deepEqual(states("captain_cash", "confirmed"), ["done", "done", "done"]);
  assert.deepEqual(states("captain_cash", "declined"), ["done", "problem", "todo"]);
  assert.deepEqual(states("shamcash", "awaiting_transfer"), ["done", "current", "todo", "todo"]);
  assert.deepEqual(states("shamcash", "pending_review"), ["done", "done", "current", "todo"]);
  assert.deepEqual(states("shamcash", "needs_info"), ["done", "done", "current", "todo"]);
  assert.deepEqual(states("shamcash", "rejected"), ["done", "done", "problem", "todo"]);
  assert.deepEqual(states("shamcash", "confirmed"), ["done", "done", "done", "done"]);
  const can = { cancel: true, submit: true };
  assert.equal(depositNext({ channel: "shamcash", status: "awaiting_transfer", can }), "submit");
  assert.equal(depositNext({ channel: "shamcash", status: "needs_info", can }), "answer");
  assert.equal(depositNext({ channel: "shamcash", status: "pending_review", can }), "wait");
  assert.equal(depositNext({ channel: "captain_cash", status: "pending", can }), "wait");
  assert.equal(depositNext({ channel: "captain_cash", status: "confirmed", can }), "none");
  assert.equal(depositOpen("pending_review"), true);
  assert.equal(depositOpen("confirmed"), false);
});

test("subscription progress and shares of a batch read from the server's counts", () => {
  assert.deepEqual(subscription({ shares_total: 100, subscribed_shares: 60, my_shares: 10 }), { total: 100, taken: 60, mine: 10, share: 0.6, mineShare: 0.1, full: false });
  assert.equal(subscription({ shares_total: 100, subscribed_shares: 100, my_shares: 0 }).full, true);
  assert.equal(subscription({ shares_total: 0, subscribed_shares: 0, my_shares: 0 }).share, 0);
  assert.equal(percent(0.1), "10%");
  assert.equal(percent(0.125), "12.5%");
});

test("labels: only the profit kind is called «ربح», and unknown keys never show raw", () => {
  assert.equal(entryTitle("profit"), "ربح محقق");
  assert.equal(entryTitle("principal_return"), "أصل مسترد");
  assert.equal(entryTitle("transfer_in", "عنوان الخادم"), "عنوان الخادم", "the server's own title wins");
  assert.equal(entryTitle("something_new"), "حركة في المحفظة");
  for (const kind of ["principal_return", "close_return", "collective_refund", "transfer_in", "cash_deposit", "shamcash_deposit"]) {
    assert.equal(isProfitKind(kind), false);
    assert.doesNotMatch(entryTitle(kind), /ربح/, kind + " includes principal and is never named profit");
  }
  assert.equal(isProfitKind("profit"), true);
  assert.equal(entryStatus("posted"), "مقيَّدة");
  assert.equal(entryStatus("x"), "مسجَّلة");
  assert.equal(transferStatus("completed"), "مكتمل");
  assert.equal(accountName("investment"), "محفظة استثماراتي");
  assert.equal(accountName("financial"), "الرصيد المالي");
  assert.equal(channelName("shamcash"), "شام كاش");
  assert.equal(depositLabel("shamcash", "pending_review"), "بانتظار التحقق");
  assert.equal(depositLabel("captain_cash", "pending", "بانتظار الكابتن أحمد"), "بانتظار الكابتن أحمد");
  assert.equal(depositLabel("captain_cash", "zzz"), "قيد المتابعة");
  assert.equal(depositMeaning("needs_info"), "attention");
  assert.equal(depositMeaning("rejected"), "problem");
  assert.equal(depositMeaning("confirmed"), "done");
  assert.equal(actorName("captain"), "الكابتن");
  assert.equal(positionLabel("held"), "بانتظار التفعيل");
  assert.equal(campaignLabel("open"), "الاكتتاب مفتوح");
  assert.match(teamLine("exclude", true), /فريقكِ لا تُحتسب/);
  assert.match(teamLine("count", true), /فريقكِ تُحتسب/);
  assert.match(allocationLine("oldest_eligible"), /أقدم مشاركة مؤهلة/);
  assert.equal(financialTransferTitle("invest_transfer_out"), "تحويل إلى محفظة استثماراتي");
  assert.equal(financialTransferTitle("invest_transfer_in"), "تحويل من محفظة استثماراتي");
});

test("Arabic counts of pieces and shares", () => {
  assert.equal(piecesCount(1), "قطعة واحدة");
  assert.equal(piecesCount(2), "قطعتان");
  assert.equal(piecesCount(5), "5 قطع");
  assert.equal(piecesCount(11), "11 قطعة");
  assert.equal(piecesCount(103), "103 قطع");
  assert.equal(piecesCount(0), "0 قطعة");
  assert.equal(sharesCount(1), "حصة واحدة");
  assert.equal(sharesCount(10), "10 حصص");
  assert.equal(sharesCount(40), "40 حصة");
});

test("the section's route stack: forward, back, a result replacing its form, and a return that keeps context", () => {
  let stack = startStack({ k: "hub" });
  assert.equal(stack.move, "fade");
  stack = pushRoute(stack, { k: "products" });
  assert.equal(stack.move, "forward");
  assert.equal(pushRoute(stack, { k: "products" }), stack, "a double tap opens it once");
  stack = pushRoute(stack, { k: "transfer", direction: "to_invest", amount: 50000 });
  // The transfer becomes its receipt: Back never returns to a form that was already sent.
  stack = replaceRoute(stack, { k: "transferReceipt", id: "t1" });
  assert.equal(stack.move, "rise");
  assert.deepEqual(stack.routes.map((r) => r.k), ["hub", "products", "transferReceipt"]);
  stack = returnTo(stack, { k: "products" });
  assert.equal(stack.move, "back");
  assert.deepEqual(topRoute(stack), { k: "products" });
  stack = popRoute(stack)!;
  assert.deepEqual(stack.routes, [{ k: "hub" }]);
  assert.equal(popRoute(stack), null, "back from the root leaves the section");
  // A stack that did not start at the hub (a marketer's, opened from the Plus tab) leaves no finished form underneath.
  const direct = returnTo(startStack({ k: "transferReceipt", id: "t1" }), { k: "statement" });
  assert.deepEqual(direct.routes.map((r) => r.k), ["statement"]);
  assert.deepEqual(returnTo(pushRoute(startStack({ k: "hub" }), { k: "transferReceipt", id: "t1" }), { k: "statement" }).routes.map((r) => r.k), ["hub", "statement"]);
  assert.equal(pushRoute(startStack({ k: "deposits" }), { k: "deposit", id: "d1", fresh: true }).move, "rise");
  assert.equal(pushRoute(startStack({ k: "deposits" }), { k: "deposit", id: "d1" }).move, "forward");
  assert.equal(routeTitle({ k: "statement" }), "سجل المحفظة");
});

test("a confirmation is celebrated only while it is news", () => {
  const now = Date.parse("2026-12-04T12:00:00Z");
  assert.equal(recentConfirmation("2026-12-04T11:40:00Z", now), true);
  assert.equal(recentConfirmation("2026-12-04T10:59:00Z", now), false, "older than an hour: a plain receipt (a new phone, an old deposit)");
  assert.equal(recentConfirmation("2026-11-01T09:00:00Z", now), false);
  assert.equal(recentConfirmation(null, now), false);
  assert.equal(recentConfirmation("not a date", now), false);
  assert.equal(recentConfirmation("2026-12-04T12:02:00Z", now), true, "a small clock difference with the server is tolerated");
  assert.equal(recentConfirmation("2026-12-04T13:00:00Z", now), false);
});
