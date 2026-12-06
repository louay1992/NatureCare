import assert from "node:assert/strict";
import test from "node:test";
import { activeOrderFilters, applyLabel, clearOrderFilter, filtersLabel, ordersCount, searchPlaceholder, sortLabel } from "../src/live/storefront/orderToolbar.ts";
import { defaultOrderFilters } from "../src/live/storefront/orderHistory.ts";
import { recentDays } from "../src/live/storefront/calendar.ts";

const now = new Date("2026-12-06T09:00:00Z");
const regions: [string, string][] = [["a1", "المزة"], ["a2", "كفرسوسة"]];

test("no filters: no chips, and the button keeps its plain name", () => {
  assert.deepEqual(activeOrderFilters(defaultOrderFilters, regions, now), []);
  assert.equal(filtersLabel(0), "تصفية وترتيب");
});

test("the sort alone is not a filter: it shows in the summary, never as a chip or on the button's count", () => {
  assert.deepEqual(activeOrderFilters({ ...defaultOrderFilters, sort: "amountHigh" }, regions, now), []);
  assert.equal(sortLabel("amountHigh"), "الترتيب: المبلغ الأعلى");
  assert.equal(sortLabel("recent"), "الترتيب: الأحدث أولاً");
});

test("an area becomes one removable chip with its name", () => {
  const chips = activeOrderFilters({ ...defaultOrderFilters, area: "a2" }, regions, now);
  assert.deepEqual(chips, [{ key: "area", label: "كفرسوسة", spoken: "إزالة فلتر المنطقة: كفرسوسة" }]);
  // An area no longer in the loaded history still reads as a filter (never an empty chip).
  assert.equal(activeOrderFilters({ ...defaultOrderFilters, area: "gone" }, regions, now)[0].label, "منطقة محفوظة");
});

test("dates read as the sheet's own shortcuts when they match, else as Damascus days", () => {
  const label = (from: string, until: string) => activeOrderFilters({ ...defaultOrderFilters, from, until }, regions, now)[0];
  const today = recentDays(1, now), week = recentDays(7, now);
  assert.deepEqual(label(today.from, today.until), { key: "dates", label: "اليوم", spoken: "إزالة فلتر التاريخ: اليوم" });
  assert.equal(label(week.from, week.until).label, "آخر ٧ أيام");
  assert.equal(label("2026-12-01", "2026-12-01").label, "2026/12/01");
  assert.equal(label("2026-12-01", "2026-12-04").label, "2026/12/01 – 2026/12/04");
  assert.equal(label("2026-12-01", "").label, "من 2026/12/01");
  assert.equal(label("", "2026-12-04").label, "حتى 2026/12/04");
});

test("area then dates, in the sheet's order; the button counts them in Arabic", () => {
  const chips = activeOrderFilters({ sort: "oldest", area: "a1", from: "2026-12-01", until: "" }, regions, now);
  assert.deepEqual(chips.map((chip) => chip.key), ["area", "dates"]);
  assert.equal(filtersLabel(1), "تصفية وترتيب، فلتر واحد مفعّل");
  assert.equal(filtersLabel(2), "تصفية وترتيب، فلتران مفعّلان");
});

test("removing a chip clears only its own filter and keeps the sort", () => {
  const filters = { sort: "oldest" as const, area: "a1", from: "2026-12-01", until: "2026-12-04" };
  assert.deepEqual(clearOrderFilter(filters, "area"), { ...filters, area: "" });
  assert.deepEqual(clearOrderFilter(filters, "dates"), { ...filters, from: "", until: "" });
  assert.deepEqual(clearOrderFilter(filters, "all"), { ...defaultOrderFilters, sort: "oldest" });
});

test("the count agrees with what it counts", () => {
  assert.equal(ordersCount(0), "لا طلبات");
  assert.equal(ordersCount(1), "طلب واحد");
  assert.equal(ordersCount(2), "طلبان");
  assert.equal(ordersCount(5), "5 طلبات");
  assert.equal(ordersCount(11), "11 طلباً");
  assert.equal(ordersCount(103), "103 طلبات");
});

test("the sheet's button tells how many orders it will show", () => {
  assert.equal(applyLabel(0), "تطبيق التصفية · لا نتائج");
  assert.equal(applyLabel(1), "عرض طلب واحد");
  assert.equal(applyLabel(2), "عرض طلبين");
  assert.equal(applyLabel(5), "عرض 5 طلبات");
  assert.equal(applyLabel(11), "عرض 11 طلباً");
});

test("the placeholder fits the field: the full hint when there is room, shorter ones on narrow phones and large text", () => {
  assert.equal(searchPlaceholder(230, 1), "رقم الطلب أو اسم الزبون أو رقمه");
  assert.equal(searchPlaceholder(180, 1), "رقم الطلب أو اسم الزبون");
  assert.equal(searchPlaceholder(230, 1.24), "رقم الطلب أو اسم الزبون");
  assert.equal(searchPlaceholder(120, 1), "ابحثي عن طلب");
  // 320 points with the larger text: one word that fits (measured), never a hint cut off.
  assert.equal(searchPlaceholder(92, 1.24), "ابحثي");
  // Before the first layout the field has no width yet: the short hint, never a clipped long one.
  assert.equal(searchPlaceholder(0, 1), "ابحثي عن طلب");
});
