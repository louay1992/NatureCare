// What the money pages say, worked out once: the account's leaf, the period he reads, the days of the log, what was refused.
import assert from "node:assert/strict";
import { test } from "node:test";
import { accountFigures, calendarOf, groupDays, logQuery, monthAfter, movementAbout, movementTitle, periodRange, periodWords, pickDay, quickRanges, refusedNow, spanDays, calledBy, toWhom, keepNumbers } from "../src/domain/money-view.ts";
import type { PaymentRequestRow, PaymentRequestsBalance } from "../src/domain/payment-requests.ts";

const waits = (over: Partial<PaymentRequestsBalance>): PaymentRequestsBalance => ({ total: 0, shipping: 0, delivery: 0, pending: 0, ...over });

test("the leaf says what is left to settle: what he owes less what he settled and waits for a yes", () => {
  assert.deepEqual(accountFigures({ balance: 182500 }, waits({ total: 182500, delivery: 182500, pending: 30000 })), { custody: 182500, waiting: 30000, owed: 152500, shipping: null, state: "owes" });
  assert.deepEqual(accountFigures({ balance: 182500.25 }, null), { custody: 182500.25, waiting: 0, owed: 182500.25, shipping: null, state: "owes" });
});
test("everything settled and waiting is not «nothing on you»; nothing at all is; and what the administration owes him is said the other way round", () => {
  assert.equal(accountFigures({ balance: 30000 }, waits({ pending: 30000 })).state, "waits");
  assert.equal(accountFigures({ balance: 0 }, null).state, "clear");
  assert.deepEqual(accountFigures({ balance: -500 }, waits({ pending: 0 })), { custody: -500, waiting: 0, owed: -500, shipping: null, state: "theirs" });
});
test("a captain of shipping areas: the leaf is for delivery only, the shipping money stands apart with its own waiting part", () => {
  const o = { balance: 900000, scopes: { delivery: 260000, shipping: 640000, shipping_officer: true } };
  assert.deepEqual(accountFigures(o, waits({ pending: 70000, pending_delivery: 20000, pending_shipping: 50000 })), { custody: 260000, waiting: 20000, owed: 240000, shipping: 640000, state: "owes" });
  // An older server gives one figure for both: it is not taken off his delivery money as if it were known to be its.
  assert.deepEqual(accountFigures(o, waits({ pending: 70000 })), { custody: 260000, waiting: 0, owed: 260000, shipping: 640000, state: "owes" });
});

const request = (over: Partial<PaymentRequestRow>): PaymentRequestRow => ({ id: "r", request_no: 1, kind: "transfer", method: "cash", label: "دفعة نقدية", amount: 1000, scope: "delivery", note: null, status: "rejected", created_at: "2026-12-29T08:00:00Z", decided_at: "2026-12-29T10:00:00Z", ...over });
test("a refusal stands on the account until he records another of its kind after it, or three days have passed", () => {
  const now = Date.parse("2026-12-30T10:00:00Z");
  assert.equal(refusedNow([request({ id: "a", request_no: 56 }), request({ id: "b", request_no: 55, status: "approved" })], now)?.id, "a");
  assert.equal(refusedNow([request({ id: "c", request_no: 57, status: "pending", created_at: "2026-12-29T12:00:00Z" }), request({ id: "a" })], now), null);
  assert.equal(refusedNow([request({ id: "d", request_no: 58, kind: "expense", status: "pending", created_at: "2026-12-29T12:00:00Z" }), request({ id: "a" })], now)?.id, "a", "an expense does not answer a refused payment");
  assert.equal(refusedNow([request({ decided_at: "2026-12-26T09:00:00Z", created_at: "2026-12-26T08:00:00Z" })], now), null);
  assert.equal(refusedNow([], now), null);
});

test("the days of the log, each with what it did to the custody", () => {
  const days = groupDays([
    { at: "2026-12-30T08:00:00Z", amount: 60000 }, { at: "2026-12-29T22:30:00Z", amount: -1000.1 },
    { at: "2026-12-29T09:00:00Z", amount: 500.2 }, { at: "2026-12-29T08:00:00Z", amount: -0.1 },
  ]);
  assert.deepEqual(days.map((x) => [x.day, x.rows.length, x.net]), [["2026-12-30", 2, 58999.9], ["2026-12-29", 2, 500.1]], "by Damascus time, to the cent");
});

test("the period he reads, and how it is said", () => {
  const custom = { from: "2026-12-01", to: "2026-12-09" }, today = "2026-12-30";
  assert.deepEqual(periodRange("today", custom, today), { from: today, to: today });
  assert.deepEqual(periodRange("week", custom, today), { from: "2026-12-24", to: today });
  assert.deepEqual(periodRange("month", custom, today), { from: "2026-12-01", to: today });
  assert.deepEqual(periodRange("custom", custom, today), custom);
  assert.equal(periodWords({ from: today, to: today }, today), "اليوم");
  assert.equal(periodWords({ from: "2026-12-29", to: "2026-12-29" }, today), "أمس");
  assert.equal(periodWords({ from: "2026-12-07", to: "2026-12-07" }, today), "الاثنين 7/12");
  assert.equal(periodWords(custom, today), "1/12 إلى 9/12");
  assert.equal(periodWords({ from: "2025-12-01", to: "2026-01-09" }, today), "1/12/2025 إلى 9/1/2026", "the year only where it could be mistaken");
});

test("a range is chosen with two taps, in either order, a year at most", () => {
  assert.deepEqual(pickDay({ from: null, to: null }, "2026-12-07"), { from: "2026-12-07", to: null });
  assert.deepEqual(pickDay({ from: "2026-12-07", to: null }, "2026-12-09"), { from: "2026-12-07", to: "2026-12-09" });
  assert.deepEqual(pickDay({ from: "2026-12-07", to: null }, "2026-12-01"), { from: "2026-12-01", to: null });
  assert.deepEqual(pickDay({ from: "2026-12-01", to: "2026-12-09" }, "2026-12-05"), { from: "2026-12-05", to: null });
  assert.deepEqual(pickDay({ from: "2025-01-01", to: null }, "2026-12-09"), { from: "2025-01-01", to: "2026-01-01" });
  assert.equal(spanDays("2026-12-01", "2026-12-09"), 9);
  assert.deepEqual(quickRanges("2026-12-30").map((x) => [x.label, x.from, x.to]), [["أمس", "2026-12-29", "2026-12-29"], ["هذا الأسبوع", "2026-12-26", "2026-12-30"], ["الشهر الماضي", "2026-11-01", "2026-11-30"], ["آخر 30 يوماً", "2026-12-01", "2026-12-30"]]);
});
test("the calendar begins on Saturday", () => {
  const cells = calendarOf("2026-12");
  assert.equal(cells.length % 7, 0);
  assert.equal(cells.indexOf("2026-12-01"), 3, "1 December 2026 is a Tuesday");
  assert.equal(cells.filter(Boolean).length, 31);
  assert.equal(monthAfter("2026-12", 1), "2027-01");
  assert.equal(monthAfter("2026-01", -1), "2025-12");
});

test("a movement is named with the number he knows it by, and says who it was with", () => {
  assert.equal(movementTitle({ title: "تحصيل طلب", order_no: 3011 }), "تحصيل طلب 3011");
  assert.equal(movementTitle({ title: "صرف قبض", request_no: 214 }), "صرف قبض 214");
  assert.equal(movementTitle({ title: "تحصيل الطلب 52", order_no: 52 }), "تحصيل الطلب 52", "not twice");
  assert.equal(movementTitle({ title: "فرق التبديل", exchange_no: 7, order_no: 3011 }), "فرق التبديل 7", "an exchange has its own number");
  assert.equal(movementTitle({ title: "تسوية" }), "تسوية");
  assert.equal(movementAbout({ party: "ليلى حسن", scope: "delivery" }), "ليلى حسن");
  assert.equal(movementAbout({ party: "سامر الحلبي", peer_reference: "NC-P-12", scope: "shipping" }), "سامر الحلبي، \u2068NC-P-12\u2069، من حساب الشحن");
  assert.equal(movementAbout({}), "");
});

test("what he types to find a movement: Arabic digits are digits, and the number on its receipt is the movement's own", () => {
  assert.equal(logQuery("  ٣٠١١ "), "3011");
  assert.equal(logQuery("nc-c-1216"), "1216");
  assert.equal(logQuery("ليلى  حسن"), "ليلى  حسن");
});

test("a name inside a sentence: «دفعت لريم», and the name he calls her by", () => {
  assert.equal(toWhom("ريم العلي"), "لريم العلي");
  assert.equal(toWhom("الإدارة"), "للإدارة");
  assert.equal(calledBy("ريم العلي"), "ريم");
  assert.equal(calledBy("أبو الخير الدمشقي"), "أبو الخير");
  assert.equal(calledBy("عبد الرحمن الشهابي"), "عبد الرحمن");
  assert.equal(calledBy("  "), "");
});

test("a number stays beside the word it belongs to, and a long amount stays free to move", () => {
  assert.equal(keepNumbers("جادة الشطا، بناء 9، الطابق 2"), "جادة الشطا، بناء\u00a09، الطابق\u00a02");
  assert.equal(keepNumbers("المزة"), "المزة");
  assert.equal(keepNumbers("استلم 120000"), "استلم 120000");
});
