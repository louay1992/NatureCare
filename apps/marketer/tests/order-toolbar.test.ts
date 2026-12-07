import assert from "node:assert/strict";
import test from "node:test";
import { activeOrderFilters, applyLabel, cardMoment, clearOrderFilter, filtersLabel, frequentCustomers, orderPresets, ordersCount, rememberSearch, searchPlaceholder, sortLabel, toolbarFlags, toolbarScroll, topArea, type ToolbarFlags, type ToolbarScroll } from "../src/live/storefront/orderToolbar.ts";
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
  assert.deepEqual(chips, [{ key: "area", label: "كفرسوسة", spoken: "إزالة فلتر المنطقة: كفرسوسة", edit: "تعديل فلتر المنطقة: كفرسوسة" }]);
  // An area no longer in the loaded history still reads as a filter (never an empty chip).
  assert.equal(activeOrderFilters({ ...defaultOrderFilters, area: "gone" }, regions, now)[0].label, "منطقة محفوظة");
});

test("dates read as the sheet's own shortcuts when they match, else as Damascus days", () => {
  const label = (from: string, until: string) => activeOrderFilters({ ...defaultOrderFilters, from, until }, regions, now)[0];
  const today = recentDays(1, now), week = recentDays(7, now);
  assert.deepEqual(label(today.from, today.until), { key: "dates", label: "اليوم", spoken: "إزالة فلتر التاريخ: اليوم", edit: "تعديل فلتر التاريخ: اليوم" });
  assert.equal(label(week.from, week.until).label, "آخر 7 أيام");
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

test("the toolbar hides after a deliberate scroll down and returns on a short scroll up, never near the top", () => {
  const start: ToolbarScroll = { hidden: false, anchor: 0, last: 0, dir: 0 };
  const run = (ys: number[], room = 60) => ys.reduce((state, y) => toolbarScroll(state, y, room), start);
  // A small drift down keeps it; a deliberate 24-point scroll past its own height hides it.
  assert.equal(run([30, 70, 80]).hidden, false);
  assert.equal(run([30, 70, 100]).hidden, true);
  // Up by more than 12 points brings it back; less does not.
  assert.equal(run([30, 70, 120, 110]).hidden, true);
  assert.equal(run([30, 70, 120, 100]).hidden, false);
  // Back within its own height it always shows (a scroll to the top, a new search).
  assert.equal(run([30, 70, 200, 40]).hidden, false);
  assert.equal(run([30, 70, 200, 0]).hidden, false);
  // A long scroll down after showing again hides it again.
  assert.equal(run([30, 70, 200, 180, 230]).hidden, true);
});

test("scrolling reaches the screen only when what it shows flips: the toolbar tucked, the hairline under the rail", () => {
  const prev: ToolbarFlags = { view: 1, tucked: false, raised: true };
  // Nothing on screen changes: the very same object, so React bails out and nothing renders.
  assert.strictEqual(toolbarFlags(prev, 1, { hidden: false, anchor: 10, last: 20, dir: 1 }, 20), prev);
  // The hairline appears once the list has slid more than 4 points under the rail, and goes back at the top.
  const flat: ToolbarFlags = { view: 1, tucked: false, raised: false };
  const still = { hidden: false, anchor: 0, last: 0, dir: 0 } as const;
  assert.strictEqual(toolbarFlags(flat, 1, still, 4), flat);
  const raised = toolbarFlags(flat, 1, still, 5);
  assert.notStrictEqual(raised, flat);
  assert.deepEqual(raised, { view: 1, tucked: false, raised: true });
  assert.deepEqual(toolbarFlags(raised, 1, still, 0), { view: 1, tucked: false, raised: false });
  // Tucked follows the toolbar's own decision.
  assert.deepEqual(toolbarFlags(prev, 1, { hidden: true, anchor: 60, last: 120, dir: 1 }, 120), { view: 1, tucked: true, raised: true });
  // A new view always answers with its own object, even with the same flags (the old view's state counts for nothing).
  const next = toolbarFlags(prev, 2, { hidden: false, anchor: 10, last: 20, dir: 1 }, 20);
  assert.notStrictEqual(next, prev);
  assert.equal(next.view, 2);
});

test("a long scroll down and back renders the orders screen four times, not once per scroll event", () => {
  // The list reports its offset every 32ms; fold every report the way Orders.tsx does and count what reaches React.
  const ys: number[] = [];
  for (let y = 0; y <= 3000; y += 20) ys.push(y);
  for (let y = 2980; y >= 0; y -= 20) ys.push(y);
  let scroll: ToolbarScroll = { hidden: false, anchor: 0, last: 0, dir: 0 };
  let flags: ToolbarFlags = { view: 1, tucked: false, raised: false };
  const renders: ToolbarFlags[] = [];
  const flips: [number, boolean][] = [];
  for (const y of ys) {
    const was = scroll.hidden;
    scroll = toolbarScroll(scroll, y, 60);
    if (scroll.hidden !== was) flips.push([y, scroll.hidden]);
    const shown = toolbarFlags(flags, 1, scroll, y);
    if (shown !== flags) { renders.push(shown); flags = shown; }
  }
  // The toolbar behaves as before: hidden 24 points past its height on the way down, back after 12 points up.
  assert.deepEqual(flips, [[100, true], [2980, false]]);
  assert.deepEqual(renders.map(({ tucked, raised }) => [tucked, raised]), [[false, true], [true, true], [false, true], [false, false]]);
});

test("presets: «آخر 7 أيام» and «متابعة في» her busiest area, only while no filter is on and only when they find orders", () => {
  const count = (filters: { from: string; area: string }, group?: string) => (filters.area === "a1" && group === "follow" ? 2 : filters.from ? 4 : 0);
  const presets = orderPresets(defaultOrderFilters, ["a1", "المزة"], count, now);
  const week = recentDays(7, now);
  assert.deepEqual(presets.map((preset) => [preset.key, preset.label, preset.spoken]), [
    ["week", "آخر 7 أيام", "تطبيق فلتر: آخر 7 أيام"],
    ["area-follow", "متابعة في المزة", "تطبيق فلتر: تحتاج متابعة في المزة"],
  ]);
  assert.deepEqual(presets[0].filters, { ...defaultOrderFilters, ...week });
  assert.equal(presets[0].group, undefined);
  assert.deepEqual(presets[1].filters, { ...defaultOrderFilters, area: "a1" });
  assert.equal(presets[1].group, "follow");
  // The sort she chose stays.
  assert.equal(orderPresets({ ...defaultOrderFilters, sort: "oldest" }, ["a1", "المزة"], count, now)[0].filters.sort, "oldest");
  // A filter already on: the slot belongs to the active chips.
  assert.deepEqual(orderPresets({ ...defaultOrderFilters, area: "a2" }, ["a1", "المزة"], count, now), []);
  assert.deepEqual(orderPresets({ ...defaultOrderFilters, ...week }, ["a1", "المزة"], count, now), []);
  // Nothing to find, or no area in her history: that preset is not offered.
  assert.deepEqual(orderPresets(defaultOrderFilters, ["a2", "كفرسوسة"], count, now).map((preset) => preset.key), ["week"]);
  assert.deepEqual(orderPresets(defaultOrderFilters, undefined, () => 0, now), []);
});

test("her busiest area is the one most of her orders go to (ties: the newest order)", () => {
  const order = (area_id: string | null, area: string | null, created_at: string) => ({ area_id, area, created_at });
  assert.deepEqual(topArea([order("a1", "المزة", "2026-12-01"), order("a2", "كفرسوسة", "2026-12-02"), order("a1", "المزة", "2026-11-30")]), ["a1", "المزة"]);
  assert.deepEqual(topArea([order("a1", "المزة", "2026-12-01"), order("a2", "كفرسوسة", "2026-12-03")]), ["a2", "كفرسوسة"]);
  assert.equal(topArea([order(null, null, "2026-12-01")]), undefined);
});

test("recent searches: newest first, three at most, no repeats or fragments", () => {
  assert.deepEqual(rememberSearch([], "  سلمى "), ["سلمى"]);
  assert.deepEqual(rememberSearch(["ريم", "سلمى"], "سلمى"), ["سلمى", "ريم"]);
  assert.deepEqual(rememberSearch(["ريم", "سلمى", "جنى"], "لمى"), ["لمى", "ريم", "سلمى"]);
  // One letter is a fragment of typing, not a search.
  assert.deepEqual(rememberSearch(["ريم"], "س"), ["ريم"]);
  // Arabic letter forms and Latin case count as the same search.
  assert.deepEqual(rememberSearch(["أحمد"], "احمد"), ["احمد"]);
  assert.deepEqual(rememberSearch(["Louay"], "louay"), ["louay"]);
});

test("frequent customers: names with two orders or more, busiest first, not repeating a recent search", () => {
  const order = (customer_name: string, created_at: string) => ({ customer_name, created_at });
  const orders = [order("ريم", "2026-12-01"), order("سلمى", "2026-12-02"), order("ريم", "2026-12-03"), order("سلمى", "2026-12-04"),
    order("سلمى", "2026-12-05"), order("جنى", "2026-12-05"), order("لمى", "2026-12-01"), order("لمى", "2026-11-01")];
  assert.deepEqual(frequentCustomers(orders, []), ["سلمى", "ريم", "لمى"]);
  assert.deepEqual(frequentCustomers(orders, ["ريم"]), ["سلمى", "لمى"]);
  assert.deepEqual(frequentCustomers(orders, [], 1), ["سلمى"]);
});

test("the card's «آخر حالة · date» never breaks apart: glued, and on its own line when the badge column has no room", () => {
  const moment = { label: "آخر حالة", date: "2026-12-03T10:00:00Z" };
  // Room beside the name: one glued phrase in the badge column.
  assert.deepEqual(cardMoment(moment, 390, 1), { text: "آخر\u00A0حالة\u00A0·\u00A02026/12/03", below: false });
  // Larger text or a narrow phone: the same phrase moves under the name, where the whole line is its own.
  assert.equal(cardMoment(moment, 390, 1.24).below, true);
  assert.equal(cardMoment(moment, 320, 1).below, true);
  assert.equal(cardMoment(moment, 430, 1.24).below, false);
  // Before the first layout (no width yet): under the name, never a phrase cut in two.
  assert.equal(cardMoment(moment, 0, 1).below, true);
  // No date: the label says so, glued the same way.
  assert.equal(cardMoment({ label: "إنشاء الطلب" }, 390, 1).text, "إنشاء\u00A0الطلب\u00A0·\u00A0غير\u00A0متاح");
});
