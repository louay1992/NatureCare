// Closing a round is the captain's own check (owner, 29 December 2026): what must be with him, what he counted, and where a
// difference may come from.
import test from "node:test";
import assert from "node:assert/strict";
import {
  beforeClosing, closedToday, comparison, dayToClose, countPayload, countProgress, countState, gapReasons, heldLines, moneyWith, newCount, nothingToClose, pendingCount, restoreCount, roundChange, roundFacts, ownMoney, roundPeriod, shamUnseen, stillInRound, sumTyped, wageLines,
} from "../src/domain/round-count.ts";
import { roundMoneyRows, type Round, type RoundSummary } from "../src/domain/operations34.ts";
import type { Order } from "../src/domain/types.ts";

const from = "2026-12-29T06:00:00Z";
// Opened owing 100,000; delivered one order paid in cash, one into his Sham Cash account and one paid to the administration;
// declared a payment of 20,000 that nobody confirmed yet.
const round = (over: Partial<RoundSummary> = {}): RoundSummary => ({
  captain: "سامر", from, to: "2026-12-29T15:00:00Z", currency: "ل.س", last_seq: 40,
  delivered: [
    { order_id: "o1", order_no: 3011, customer: "ليلى", amount: 60000, at: "2026-12-29T08:00:00Z", method: "cash", fee: 8000 },
    { order_id: "o2", order_no: 3012, customer: "هبة", amount: 35000, at: "2026-12-29T09:00:00Z", method: "sham", fee: 5000 },
    { order_id: "o3", order_no: 3013, customer: "رنا", amount: -7000, at: "2026-12-29T10:00:00Z", method: "admin", fee: 7000 },
  ],
  postponed: [], returns: [], pendingPeer: [],
  pendingPayments: [{ id: "r1", request_no: 12, amount: 20000, scope: "delivery", label: "دفعة نقدية", at: "2026-12-29T11:00:00Z" }],
  money: { opening: 100000, collections: 88000, pickups: 0, payments: 0, adjustments: 0, closing: 188000 },
  wages: { orders: 20000, pickups: 0, gifts: 0, exchanges: 0, incentives: 0, total: 20000, sham: 5000 },
  cash: { custody: 188000, handed: 20000, given: 0, held: 168000, sham: 35000, pocket: 133000, own: 20000, shipping: 0, shipping_held: 0 },
  operations: [], operations_count: 3, previous: null,
  ...over,
});
const counted = (over: Partial<ReturnType<typeof newCount>>) => ({ ...newCount(from), ...over });
const titles = (r: RoundSummary, gap: number, c = counted({}), orders: Order[] = [], pickups: Parameters<typeof gapReasons>[4] = []) =>
  gapReasons(r, gap, c, orders, pickups).map((x) => x.title);

test("counted by its notes: the sum of the notes and of his Sham Cash account against what must be with him", () => {
  const c = counted({ notes: { 5000: 26, 1000: 3, 500: 0 } });
  assert.deepEqual(comparison(round(), c), { cash: 133000, sham: 35000, total: 168000, expected: 168000, gap: 0 });
  assert.deepEqual(comparison(round(), { ...c, notes: { 5000: 25, 1000: 3 } })?.gap, -5000);
  assert.deepEqual(comparison(round(), { ...c, sham: "30,000" })?.gap, -5000, "what he found in the account, when he looked");
});

test("his own money is counted with it only when he says so, the part in his Sham Cash account too", () => {
  const c = counted({ by: "sum", sum: "148,000", own: true });
  assert.deepEqual(comparison(round(), c), { cash: 148000, sham: 40000, total: 188000, expected: 188000, gap: 0 });
});

test("nothing written is no count, and a sum that cannot be read is none either; zero is one", () => {
  assert.equal(comparison(round(), counted({})), null);
  assert.equal(comparison(round(), counted({ notes: { 5000: 0 } })), null);
  assert.equal(comparison(round(), counted({ by: "sum", sum: "12,34" })), null);
  assert.equal(comparison(round(), counted({ by: "sum", sum: "5", sham: "x" })), null);
  assert.equal(comparison(round(), counted({ by: "sum", sum: "0" }))?.gap, -133000);
  assert.deepEqual(comparison(round(), counted({ sham: "" })), { cash: 0, sham: 0, total: 0, expected: 168000, gap: -168000 }, "he looked in the account and found nothing");
});

test("when the administration owes him, nothing must be with him, and what he counts is over it", () => {
  const r = round({ cash: { ...round().cash!, held: -7000, sham: 0, pocket: 0 } });
  assert.deepEqual(comparison(r, counted({ by: "sum", sum: "0" })), { cash: 0, sham: 0, total: 0, expected: 0, gap: 0 });
  assert.deepEqual(moneyWith(r), { kind: "owed", value: 7000 });
  assert.deepEqual(moneyWith(round()), { kind: "held", value: 168000 });
  assert.deepEqual(moneyWith(round({ cash: { ...round().cash!, held: 0 } })), { kind: "none", value: 0 });
});

test("what goes to the server is the count as he made it and the sum he was shown, owed below zero too", () => {
  assert.deepEqual(countPayload(round(), counted({ notes: { 5000: 26, 1000: 3, 500: 0 } })), { notes: { 5000: 26, 1000: 3 }, sham: 35000, sham_seen: false, own: false, expected: 168000 });
  assert.deepEqual(countPayload(round(), counted({ by: "sum", sum: "١٤٨٬٠٠٠", own: true })), { cash: 148000, sham: 40000, sham_seen: false, own: true, expected: 188000 });
  assert.deepEqual(countPayload(round(), counted({ by: "sum", sum: "133000", sham: "35,000" })), { cash: 133000, sham: 35000, own: false, expected: 168000 }, "he looked in his account");
  const r = round({ cash: { ...round().cash!, held: -7000, sham: 0 } });
  assert.equal(countPayload(r, counted({ by: "sum", sum: "0" }))?.expected, -7000);
  assert.equal(countPayload(round(), counted({})), null, "a round may be closed without a count");
});

test("a count is out of date when the sum it was compared with changed, never because of the clock or of a movement that adds nothing", () => {
  const c = counted({ notes: { 5000: 26, 1000: 3 } });
  assert.equal(countState(round(), counted({})), "none");
  assert.equal(countState(round(), c), "started");
  const done = { ...c, done: { at: "2026-12-29T14:00:00Z", expected: 168000 } };
  assert.equal(countState(round({ last_seq: 41, to: "2026-12-29T16:00:00Z" }), done), "compared");
  assert.equal(countState(round({ cash: { ...round().cash!, held: 203000 } }), done), "stale");
});

test("a count left on the phone comes back for its own round only, and never with something that is not a count", () => {
  const c = counted({ notes: { 5000: 26 }, sham: "30000", own: true, done: { at: "2026-12-29T14:00:00Z", expected: 168000 } });
  assert.deepEqual(restoreCount(JSON.parse(JSON.stringify(c)), from), c);
  assert.equal(restoreCount(c, "2026-12-29T17:00:00Z"), null, "that round is closed");
  assert.equal(restoreCount("5000", from), null);
  assert.equal(restoreCount(null, from), null);
  assert.deepEqual(restoreCount({ from, by: "notes", notes: { 5000: -1, 1000: 2.5, 500: 4, x: 9 }, sum: 5, sham: 7, own: "yes", done: {} }, from),
    counted({ notes: { 500: 4 } }), "what can be read is kept");
});

test("the way from what he owes to what must be with him leaves out what already left his hands, and shipping", () => {
  const cash = { ...round().cash!, given: 15000, shipping: 30000 };
  assert.deepEqual(heldLines(cash).map((x) => [x.key, x.value]), [["handed", -20000], ["given", -15000], ["shipping", -30000]]);
  assert.deepEqual(heldLines({ ...cash, handed: 0, given: 0, shipping: 0 }), []);
});

test("the money lines are signed and add up, the monthly incentive included, and a line nobody named is still told", () => {
  const money = { opening: 100000, collections: 88000, pickups: 30000, payments: 20000, adjustments: 0, closing: 128000, incentives: 10000 };
  const rows = roundMoneyRows(money);
  assert.deepEqual(rows.map((r) => [r.label, r.value]), [["رصيد بداية الجولة", 100000], ["تحصيل الطلبات", 88000], ["طلبات قبض دفعتها", -30000],
    ["تسديدات ومصاريف معتمدة", -20000], ["حافز التوصيل الشهري", -10000]]);
  assert.equal(rows.reduce((n, r) => n + r.value, 0), money.closing);
  assert.deepEqual(roundMoneyRows({ ...money, closing: 131000 }).at(-1), { key: "rest", label: "حركات أخرى", value: 3000 });
  assert.deepEqual(roundMoneyRows({ ...money, opening: 0, collections: 0, pickups: 0, payments: 0, incentives: 0, closing: 0 }).map((r) => r.key), ["opening"],
    "an empty round still says where it began");
});

test("the difference of the round before is named first: it is still with him", () => {
  const previous = { id: "p", round_no: 18, at: "2026-12-28T18:00:00Z", status: "closed", gap: -5000 };
  const reasons = gapReasons(round({ previous }), -5000, counted({ notes: { 5000: 25 } }), []);
  assert.deepEqual(reasons[0], { key: "previous", title: "الفرق نفسه من جولتك السابقة",
    detail: "أغلقت الكشف رقم 18 بنقص 5,000\u00A0ل.س", go: { to: "round", id: "p" } });
  assert.notEqual(gapReasons(round({ previous }), 5000, counted({}), [])[0]?.key, "previous");
});

test("more than he should have: what he set aside, confirmed too late, or never wrote down", () => {
  assert.equal(titles(round(), 20000)[0], "الدفعة رقم 12 ما زالت معك؟");
  assert.equal(titles(round(), 15000)[0], "أجورك ما زالت مع نقد الإدارة؟", "the part of them that he took in cash");
  assert.equal(titles(round({ pendingPayments: [] }), 20000, counted({ sham: "40000" }))[0], "أجورك ما زالت مع نقد الإدارة؟", "all of them, when he wrote what is in the account");
  assert.deepEqual(titles(round(), 15000, counted({ own: true })), [], "he counted them with it");
  assert.equal(titles(round(), 5000, counted({ sham: "40000" }))[0], "أجورك ضمن ما كتبته في شام كاش؟");
  const peer = { id: "t1", reference: "NC-CASH-9", kind: "cash", status: "pending", amount: 45000, direction: "in" as const, party: "فادي", handed_over: true };
  assert.equal(titles(round({ pendingPeer: [peer] }), 45000)[0], "نقد فادي الذي لم تؤكده بعد؟");
  assert.deepEqual(titles(round({ pendingPeer: [{ ...peer, handed_over: false }] }), 45000), [], "he has not handed it over");
  assert.equal(titles(round({ cash: { ...round().cash!, shipping: 30000, shipping_held: 30000 } }), 30000)[0], "نقد الشحن مع نقد جولتك؟");
  const open = { id: "o9", order_no: 3020, status: "in_delivery", total: 87500, delivery_fee: 7500, payment_method: "cash" } as Order;
  assert.equal(titles(round(), 87500, counted({}), [open])[0], "سلّمت الطلب 3020 ولم تسجّله؟");
  assert.equal(titles(round(), 80000, counted({}), [open])[0], "سلّمت الطلب 3020 ولم تسجّله؟", "his wage set aside");
  assert.deepEqual(titles(round(), 87500, counted({}), [{ ...open, status: "delivered" }]), []);
});

test("an order recorded as paid otherwise, whose money is in his hand", () => {
  const paid = { id: "o3", order_no: 3013, status: "delivered", total: 90000, delivery_fee: 7000, payment_method: "shamcash_prepaid", tsa_managed: true } as Order;
  const [reason] = gapReasons(round(), 90000, counted({}), [paid]);
  assert.deepEqual([reason.title, reason.detail, reason.go], ["استلمت نقداً قيمة الطلب 3013؟", "سُجّل أنه دُفع للإدارة، وقيمته 90,000\u00A0ل.س", { to: "order", id: "o3" }]);
  assert.equal(titles(round(), 40000)[0], "دفع زبون الطلب 3012 نقداً لا بشام كاش؟");
});

test("less than he should have: money that is elsewhere, was given back, or left without a record", () => {
  assert.equal(titles(round(), -60000)[0], "نقد الطلب 3011 في مكان آخر؟");
  assert.equal(titles(round(), -35000, counted({ sham: "0" }))[0], "تحويل الطلب 3012 لم يصل إلى حسابك؟");
  const pickup = { id: "w1", request_no: 77, name: "سلمى", net: 48000, amount: 50000, fee: 2000 };
  assert.equal(titles(round(), -48000, counted({}), [], [pickup])[0], "دفعت طلب القبض 77 ولم تسجّله؟");
  const back = { seq: 41, at: "2026-12-29T12:00:00Z", kind: "collection_reversal" as const, title: "إرجاع", amount: -60000, after: 0, order_id: "o7", order_no: 3007 };
  assert.equal(titles(round({ operations: [back] }), 60000)[0], "لم تُعد نقد الطلب 3007 إلى زبونه؟");
  const edited = { ...back, kind: "collection_adjust" as const, title: "تعديل", amount: -12500, order_no: 3008, order_id: "o8" };
  assert.equal(titles(round({ operations: [edited] }), 12500)[0], "حصّلت القيمة القديمة للطلب 3008؟");
  assert.equal(titles(round({ operations: [{ ...edited, amount: 12500 }] }), -12500)[0], "حصّلت القيمة القديمة للطلب 3008؟");
});

test("the weaker guesses come after the stronger ones, three at most, and each order is named once", () => {
  const notes = { 5000: 25, 1000: 3 };
  const cheap = round({ delivered: [{ ...round().delivered[0], fee: 5000 }] });
  assert.deepEqual(gapReasons(cheap, 5000, counted({ notes }), []).map((x) => x.title), ["أجرة طلب واحد مع نقد الإدارة؟", "ورقة 5,000 واحدة زائدة؟"]);
  assert.deepEqual(gapReasons(round(), -5000, counted({ notes }), []).map((x) => [x.title, x.detail]), [["ورقة 5,000 واحدة ناقصة؟", "عددت 25 من هذه الفئة. أعد عدّها وحدها"]]);
  assert.deepEqual(gapReasons(round(), -500, counted({ notes }), []), [], "he counted no note of that kind");
  const two = round({ delivered: [...round().delivered, { order_id: "o4", order_no: 3014, customer: "سمر", amount: 20000, at: "2026-12-29T11:00:00Z", method: "cash", fee: 4000 }] });
  assert.deepEqual(titles(two, -80000), ["نقد الطلبين 3011 و3014 في مكان آخر؟"]);
  assert.deepEqual(gapReasons(round(), 0, counted({ notes }), []), []);
  const many = Array.from({ length: 6 }, (_, i) => ({ id: "w" + i, request_no: 80 + i, name: "سلمى", net: 9000, amount: 9500, fee: 500 }));
  assert.equal(gapReasons(round(), -9000, counted({}), [], many).length, 3);
});

test("a statement of before this change shows what it holds and invents nothing", () => {
  const old = round({ wages: undefined, cash: undefined, operations: undefined, operations_count: undefined, pendingPayments: undefined });
  const r = { id: "x", round_no: 4, period_from: from, period_to: old.to, snapshot: old, status: "submitted", created_at: old.to } as Round;
  assert.deepEqual(roundFacts(r), { delivered: 3, wages: null, must: null, owed: 188000, gap: null });
  assert.equal(comparison(old, counted({ by: "sum", sum: "5" })), null);
  const light = { ...r, status: "closed", snapshot: { ...round(), delivered: undefined }, counts: { delivered: 12, postponed: 1, returns: 0 },
    cash_count: { cash: 95000, sham: 0, own: false, expected: 100000, total: 95000, gap: -5000 } } as unknown as Round;
  assert.deepEqual(roundFacts(light), { delivered: 12, wages: 20000, must: 168000, owed: 188000, gap: -5000 });
});

test("a round closed today is closed until something new happens, by Damascus days", () => {
  const previous = { id: "p", round_no: 18, at: "2026-12-29T14:00:00Z", status: "closed", gap: null };
  const empty = round({ delivered: [], operations_count: 0, previous });
  const evening = Date.parse("2026-12-29T18:00:00Z");
  assert.equal(closedToday(empty, evening), true);
  assert.equal(closedToday(empty, Date.parse("2026-12-29T21:30:00Z")), false, "past midnight in Damascus");
  assert.equal(closedToday({ ...empty, operations_count: 1 }, evening), false);
  assert.equal(closedToday(round({ previous }), evening), false);
  assert.equal(closedToday({ ...empty, previous: null }, evening), false);
});

test("the period reads by Damascus days: the day is named once, and twice only when the round crossed a midnight", () => {
  const now = Date.parse("2026-12-29T15:00:00Z");
  assert.equal(roundPeriod("2026-12-29T06:10:00Z", null, now), "من 9:10 ص حتى الآن");
  assert.equal(roundPeriod("2026-12-28T17:10:00Z", null, now), "من أمس، 8:10 م حتى الآن");
  assert.equal(roundPeriod("2026-12-29T06:10:00Z", "2026-12-29T13:33:00Z", now), "اليوم، من 9:10 ص إلى 4:33 م");
  assert.equal(roundPeriod("2026-12-24T06:10:00Z", "2026-12-24T13:33:00Z", now), "الخميس 24/12، من 9:10 ص إلى 4:33 م");
  assert.equal(roundPeriod("2026-12-27T17:10:00Z", "2026-12-28T17:33:00Z", now), "من الأحد 27/12، 8:10 م إلى أمس، 8:33 م");
});

test("his wages line by line: only what he earned, and the lines make up the total", () => {
  const wages = { orders: 56000, pickups: 2000, gifts: 0, exchanges: 1500, incentives: 25000, total: 84500, sham: 5000 };
  assert.deepEqual(wageLines(wages), [
    { key: "orders", label: "أجور توصيل الطلبات", value: 56000 }, { key: "pickups", label: "أجور طلبات القبض", value: 2000 },
    { key: "exchanges", label: "أجور التبديل", value: 1500 }, { key: "incentives", label: "حافز التوصيل الشهري", value: 25000 },
  ]);
  assert.deepEqual(wageLines({ ...wages, orders: 0, pickups: 0, exchanges: 0, incentives: 0, total: 0 }), []);
  // What a later server adds is told, never left out of the sum.
  assert.deepEqual(wageLines({ ...wages, total: 85000 }).at(-1), { key: "rest", label: "أجور أخرى", value: 500 });
});

test("what is still in his round when he closes: the open orders that the statement does not already hold", () => {
  const order = (id: string, status: string, over = {}) => ({ id, order_no: Number(id.slice(1)), status, total: 1000, delivery_fee: 100, ...over }) as unknown as Order;
  const r = round({ postponed: [{ order_id: "o4", order_no: 4, customer: "س", deliver_from: from, deliver_to: from, confirmed: true }],
    returns: [{ order_id: "o5", order_no: 5, customer: "ن", status: "cancelled", at: from, pieces: 1 }] });
  const orders = [order("o1", "delivered"), order("o4", "in_delivery"), order("o5", "cancelled"), order("o6", "in_delivery"), order("o7", "assigned"),
    order("o8", "no_answer"), order("o9", "in_delivery", { fulfillment_type: "shipping" })];
  const followups = [{ order_id: "o7", status: "open" }] as Parameters<typeof stillInRound>[2];
  const left = stillInRound(r, orders, followups);
  assert.deepEqual(left.open.map((o) => o.id), ["o6"]);
  assert.deepEqual(left.later.map((o) => o.id), ["o7", "o8"], "a follow-up or an order he could not finish waits with the postponed ones");
});

test("while he counts: the cash in his hand against the part of the sum that is not in his Sham Cash account", () => {
  assert.deepEqual(countProgress(round(), counted({})), { cash: 0, target: 133000, rest: 133000 }, "nothing is counted yet, the account neither");
  assert.deepEqual(countProgress(round(), counted({ notes: { 5000: 20 } })), { cash: 100000, target: 133000, rest: 33000 });
  assert.deepEqual(countProgress(round(), counted({ notes: { 5000: 27 } })), { cash: 135000, target: 133000, rest: -2000 });
  assert.deepEqual(countProgress(round(), counted({ by: "sum", sum: "133,000", sham: "30,000" })), { cash: 133000, target: 138000, rest: 5000 }, "less in the account is more to find in his hand");
  assert.deepEqual(countProgress(round(), counted({ sham: "170000" })), { cash: 0, target: 0, rest: -2000 });
  assert.deepEqual(countProgress(round(), counted({ notes: { 5000: 20 }, own: true })), { cash: 100000, target: 148000, rest: 48000 });
  const owed = round({ cash: { ...round().cash!, held: -7000, sham: 0, pocket: 0 } });
  assert.deepEqual(countProgress(owed, counted({})), { cash: 0, target: 0, rest: 0 });
});

test("the account the statement speaks of is never told as counted before he looked in it", () => {
  assert.equal(shamUnseen(round(), counted({ notes: { 5000: 26 } })), 35000);
  assert.equal(shamUnseen(round(), counted({ own: true })), 40000);
  assert.equal(shamUnseen(round(), counted({ sham: "35,000" })), 0);
  assert.equal(shamUnseen(round(), counted({ sham: "" })), 0, "he looked and found nothing");
  assert.equal(shamUnseen(round({ cash: { ...round().cash!, sham: 0 } }), counted({})), 0, "there is nothing to look for");
});

test("a sum as he writes it: separators go, so a digit more never makes it unreadable", () => {
  assert.equal(sumTyped("125,0004"), "1250004");
  assert.equal(sumTyped("١٢٥٬٠٠٠"), "١٢٥٠٠٠");
  assert.equal(sumTyped("1 250 000,"), "1250000");
  assert.equal(sumTyped("12.5"), "12.5");
  assert.equal(sumTyped("x12"), "x12", "what is no number is told, not hidden");
});

test("what waits for an answer says, row by row, whether it is counted now", () => {
  const cash = { id: "p", reference: "NC-CASH-4", kind: "cash", status: "pending" };
  assert.equal(pendingCount({ ...cash, direction: "out", handed_over: true }), "سلّمته، فلا تعدّه مع نقدك");
  assert.equal(pendingCount({ ...cash, direction: "out", handed_over: false }), "ما زال معك حتى تسلّمه، فعدّه مع نقدك");
  assert.equal(pendingCount({ ...cash, direction: "in", handed_over: true }), "لم تؤكد استلامه بعد، فلا تعدّه مع نقدك");
  assert.equal(pendingCount({ ...cash, direction: "in", handed_over: false }), "لم يصلك بعد");
  assert.equal(pendingCount({ ...cash, kind: "stock", direction: "out", handed_over: true }), "", "stock is no cash");
});

test("what changed while he was reading: another sum, a movement that left it as it was, or the round itself", () => {
  const read = round();
  assert.equal(roundChange(read, round({ to: "2026-12-29T15:05:00Z" })), null, "the clock alone changes nothing");
  assert.deepEqual(roundChange(read, round({ last_seq: 41, cash: { ...read.cash!, custody: 208000, held: 188000 } })), { kind: "sum", was: 168000, now: 188000 });
  assert.deepEqual(roundChange(read, round({ last_seq: 42 })), { kind: "moved" });
  assert.deepEqual(roundChange(read, round({ cash: { ...read.cash!, handed: 0, held: 188000 } })), { kind: "sum", was: 168000, now: 188000 }, "an answer to a payment moves no custody, and changes what must be with him");
  const next = round({ from: read.to, last_seq: 40, previous: { id: "p", round_no: 19, at: read.to, status: "closed", gap: 0 } });
  assert.deepEqual(roundChange(read, next), { kind: "closed", no: 19 });
  const old = round({ cash: undefined, wages: undefined });
  assert.deepEqual(roundChange(old, { ...old, last_seq: 41, money: { ...old.money, closing: 200000 } }), { kind: "sum", was: 188000, now: 200000 });
  const owed = round({ cash: { ...read.cash!, held: -5000 } });
  assert.deepEqual(roundChange(owed, { ...owed, last_seq: 41, cash: { ...read.cash!, held: -9000 } }), { kind: "moved" }, "nothing must be with him in both");
});

test("before it closes for good he is asked once: a count he did not finish, or orders that are still with him", () => {
  const r = round(), whole = { notes: { 5000: 26, 1000: 3 } }, open = [{ id: "o9" }] as Order[];
  assert.equal(beforeClosing(r, counted({}), []), "none");
  assert.equal(beforeClosing(r, counted({ notes: { 5000: 26 } }), []), "started");
  assert.equal(beforeClosing(r, counted(whole), []), "counted", "he found it all, and has not compared it");
  assert.equal(beforeClosing(r, counted({ notes: { 5000: 30 } }), []), "counted", "or more than it");
  assert.equal(beforeClosing(r, counted({ ...whole, done: { at: from, expected: 168000 } }), []), null);
  assert.equal(beforeClosing(r, counted({ ...whole, done: { at: from, expected: 150000 } }), []), "stale");
  assert.equal(beforeClosing(r, counted({ ...whole, done: { at: from, expected: 168000 } }), open), "open");
  const empty = round({ cash: { ...r.cash!, held: 0, sham: 0, pocket: 0 } });
  assert.equal(beforeClosing(empty, counted({}), []), null, "nothing of the administration's is with him, so there is nothing to count");
  assert.equal(beforeClosing(empty, counted({}), open), "open");
  assert.equal(beforeClosing(round({ cash: undefined }), counted({}), []), null, "a server that keeps no count");
});

test("a round in which nothing happened, and with nothing to hand over, has nothing to close", () => {
  const nothing = round({ delivered: [], operations_count: 0, money: { opening: 0, collections: 0, pickups: 0, payments: 0, adjustments: 0, closing: 0 },
    cash: { ...round().cash!, custody: 0, held: 0, handed: 0, sham: 0, pocket: 0 } });
  assert.equal(nothingToClose(nothing), true);
  assert.equal(nothingToClose({ ...nothing, operations_count: 1 }), false);
  assert.equal(nothingToClose(round()), false);
  assert.equal(nothingToClose(round({ delivered: [], operations_count: 0 })), false, "yesterday's cash is still with him: he may count it");
  assert.equal(nothingToClose({ ...nothing, operations_count: undefined, cash: undefined }), true);
});

test("the day's end offers the closing: everything delivered, and something of it after his last closing", () => {
  const now = Date.parse("2026-12-29T16:00:00Z");
  const o = (id: string, status: string, delivered_at?: string) => ({ id, status, delivered_at }) as Order;
  const done = [o("1", "delivered", "2026-12-29T08:00:00Z"), o("2", "delivered", "2026-12-29T14:00:00Z"), o("3", "delivered", "2026-12-28T14:00:00Z")];
  assert.equal(dayToClose(done, null, now), 2, "what he delivered today, by Damascus days");
  assert.equal(dayToClose([...done, o("4", "in_delivery")], null, now), 0, "an order is still with him");
  assert.equal(dayToClose([...done, o("4", "assigned")], null, now), 0);
  assert.equal(dayToClose([...done, o("4", "no_answer")], null, now), 2, "it waits for its customer, not for him");
  assert.equal(dayToClose(done, "2026-12-29T15:00:00Z", now), 0, "closed after the last of them");
  assert.equal(dayToClose(done, "2026-12-29T10:00:00Z", now), 2, "one more came after he closed");
  assert.equal(dayToClose([o("3", "delivered", "2026-12-28T14:00:00Z")], null, now), 0, "nothing was delivered today");
});

test("his own money beside the administration's: his wages, his profit on a private sale, and what he was owed when the round began", () => {
  const wages = { ...round().wages!, sales: 15000 }, cash = { ...round().cash!, own: 45000 };
  assert.deepEqual(ownMoney({ wages, cash }), { words: "أجورك وربح بيعك الخاص", sales: 15000, before: 10000 });
  assert.deepEqual(ownMoney(round()), { words: "أجورك", sales: 0, before: 0 });
  assert.deepEqual(ownMoney({ wages: undefined, cash: undefined }), { words: "أجورك", sales: 0, before: 0 }, "a statement of the server before");
  const [own] = gapReasons(round({ wages, cash: { ...cash, own: 35000 } }), 30000, counted({}), []);
  assert.deepEqual([own?.key, own?.title], ["own", "أجورك وربح بيعك الخاص ما زالت مع نقد الإدارة؟"]);
});
