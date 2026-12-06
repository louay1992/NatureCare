import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activeLedgerFilters, activePeerFilters, clearLedgerFilter, clearPeerFilter, filtersButtonLabel, peerPeriodOf,
} from "../src/domain/filter-chips.ts";
import { peerPeriod } from "../src/domain/peer-transfers.ts";

const today = "2026-12-06";
const captains = [{ id: "c2", name: "نور" }, { id: "c3", name: "سامر" }];

test("the filters button says how many filters are on, in Arabic count grammar", () => {
  assert.equal(filtersButtonLabel(0), "تصفية");
  assert.equal(filtersButtonLabel(1), "تصفية، فلتر واحد مفعّل");
  assert.equal(filtersButtonLabel(2), "تصفية، فلتران مفعّلان");
  assert.equal(filtersButtonLabel(3), "تصفية، 3 فلاتر مفعّلة");
  assert.equal(filtersButtonLabel(10), "تصفية، 10 فلاتر مفعّلة");
  assert.equal(filtersButtonLabel(11), "تصفية، 11 فلتراً مفعّلاً");
  assert.equal(filtersButtonLabel(2, "فلاتر العمليات"), "فلاتر العمليات، فلتران مفعّلان");
  assert.equal(filtersButtonLabel(-1, "فلاتر العمليات"), "فلاتر العمليات");
});

test("peer operations: no chip for the default filters nor for the kind rail", () => {
  assert.deepEqual(activePeerFilters({ kind: "all", status: "all" }, captains, today), []);
  assert.deepEqual(activePeerFilters({ kind: "cash" }, captains, today), []);
});

test("peer operations: the sheet's filters as chips, in the sheet's order, each saying what pressing does", () => {
  const chips = activePeerFilters({ kind: "stock", status: "disputed", captain_id: "c3", ...peerPeriod("week", today) }, captains, today);
  assert.deepEqual(chips, [
    { key: "status", label: "بحاجة للمطابقة", spoken: "إزالة فلتر الحالة: بحاجة للمطابقة" },
    { key: "period", label: "آخر 7 أيام", spoken: "إزالة فلتر الفترة: آخر 7 أيام" },
    { key: "captain", label: "سامر", spoken: "إزالة فلتر الكابتن: سامر" },
  ]);
});

test("peer operations: a period reads as its name, or as its dates once the day has moved on", () => {
  assert.equal(activePeerFilters(peerPeriod("today", today), captains, today)[0].label, "اليوم");
  assert.equal(activePeerFilters(peerPeriod("month", today), captains, today)[0].label, "هذا الشهر");
  // Applied on the 5th as «اليوم»: on the 6th it is the 5th, not today.
  assert.equal(activePeerFilters(peerPeriod("today", "2026-12-05"), captains, today)[0].label, "2026/12/05");
  assert.equal(activePeerFilters(peerPeriod("week", "2026-12-05"), captains, today)[0].label, "2026/11/29 – 2026/12/05");
  assert.equal(activePeerFilters({ from: "2026-12-01" }, captains, today)[0].label, "من 2026/12/01");
  assert.equal(activePeerFilters({ to: "2026-12-01" }, captains, today)[0].label, "حتى 2026/12/01");
});

test("peer operations: a captain who is no longer offered still shows as a removable chip", () => {
  assert.deepEqual(activePeerFilters({ captain_id: "gone" }, captains, today), [
    { key: "captain", label: "كابتن محدد", spoken: "إزالة فلتر الكابتن: كابتن محدد" },
  ]);
});

test("peer operations: the sheet reopens on the period that is applied", () => {
  assert.equal(peerPeriodOf({}, today), "all");
  assert.equal(peerPeriodOf(peerPeriod("today", today), today), "today");
  assert.equal(peerPeriodOf(peerPeriod("week", today), today), "week");
  assert.equal(peerPeriodOf(peerPeriod("month", today), today), "month");
  assert.equal(peerPeriodOf(peerPeriod("today", "2026-12-05"), today), "custom");
});

test("peer operations: removing one chip clears that filter only; «مسح الكل» keeps the kind rail", () => {
  const f = { kind: "cash" as const, status: "pending" as const, captain_id: "c2", ...peerPeriod("week", today), direction: "history" as const };
  assert.deepEqual(clearPeerFilter(f, "status"), { ...f, status: "all" });
  const noPeriod = clearPeerFilter(f, "period");
  assert.equal("from" in noPeriod || "to" in noPeriod, false);
  assert.equal(noPeriod.captain_id, "c2");
  const noCaptain = clearPeerFilter(f, "captain");
  assert.equal("captain_id" in noCaptain, false);
  assert.equal(noCaptain.status, "pending");
  assert.deepEqual(clearPeerFilter(f, "all"), { kind: "cash", status: "all" });
  assert.deepEqual(clearPeerFilter({ status: "accepted" }, "all"), { kind: "all", status: "all" });
  assert.deepEqual(activePeerFilters(clearPeerFilter(f, "all"), captains, today), []);
});

test("day ledger: the kind and the direction as chips; nothing when the ledger shows everything", () => {
  assert.deepEqual(activeLedgerFilters({ kind: null, dir: null }), []);
  assert.deepEqual(activeLedgerFilters({ kind: "invest_deposit", dir: "in" }), [
    { key: "kind", label: "إيداعات المحفظة", spoken: "إزالة فلتر النوع: إيداعات المحفظة" },
    { key: "direction", label: "زيادة العهدة", spoken: "إزالة فلتر الاتجاه: زيادة العهدة" },
  ]);
  assert.deepEqual(activeLedgerFilters({ kind: "adjustment", dir: "out" }).map((c) => c.label), ["تسوية وعكس", "نقص العهدة"]);
  // A kind this app does not name yet (a newer server) stays removable.
  assert.equal(activeLedgerFilters({ kind: "future_kind", dir: null })[0].label, "نوع محدد");
});

test("day ledger: removing a chip clears that filter only; «مسح الكل» clears both", () => {
  const f = { kind: "collection", dir: "out" as const };
  assert.deepEqual(clearLedgerFilter(f, "kind"), { kind: null, dir: "out" });
  assert.deepEqual(clearLedgerFilter(f, "direction"), { kind: "collection", dir: null });
  assert.deepEqual(clearLedgerFilter(f, "all"), { kind: null, dir: null });
});
