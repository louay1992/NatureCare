import { test } from "node:test";
import assert from "node:assert/strict";
import { areaCountLabel, comparePlaceNames, foldArabic, groupByLetter, letterOf, placeSuggestions, provinceCountLabel, resultsLabel, searchPlaces,
  sortPlaces } from "../../../packages/naturecare-ui/src/place.ts";
import { customerArea, recentAreas } from "../src/live/storefront/activity.ts";
import type { Order } from "../src/live/model.ts";

// The checkout's place picker (owner, 3 December 2026): about twenty governorates and two hundred areas, found by one
// search that forgives how Arabic is typed, browsed alphabetically, and never chosen for her.

const provinces = [{ id: "dam", name: "دمشق" }, { id: "rif", name: "ريف دمشق" }, { id: "hom", name: "حمص" }, { id: "alp", name: "حلب" }, { id: "idl", name: "إدلب" }];
const areas = [
  { id: "a1", name: "المزة", province_id: "dam" }, { id: "a2", name: "مزة جبل", province_id: "dam" }, { id: "a3", name: "الحميدية", province_id: "dam" },
  { id: "a4", name: "باب توما", province_id: "dam" }, { id: "a5", name: "الحميدية", province_id: "hom" }, { id: "a6", name: "باب السباع", province_id: "hom" },
  { id: "a7", name: "قدسيا", province_id: "rif" }, { id: "a8", name: "ضاحية قدسيا", province_id: "rif" }, { id: "a9", name: "الحمدانية", province_id: "alp" },
  { id: "a10", name: "حلب الجديدة", province_id: "alp" }, { id: "a11", name: "أريحا", province_id: "idl" }, { id: "a12", name: "الزهراء", province_id: "hom" },
  { id: "a13", name: "الزهراء", province_id: "alp" },
];

test("typing ignores the letters Arabic writes two ways, diacritics, Arabic-Indic digits and extra spaces", () => {
  assert.equal(foldArabic("أإآٱ ة ى ؤ ئ").folded, "اااا ه ي و ي");
  assert.equal(foldArabic("المَزَّة").folded, "المزه");
  assert.equal(foldArabic("  المزة   ٨٦ ").folded, "المزه 86");
  const { folded, at } = foldArabic("المَزّة");
  assert.equal(folded.length, at.length, "each kept letter remembers where it was");
  assert.equal("المَزّة"[at[3]], "ز");
});

test("«حميديه» with a final ه finds «الحميدية» in each governorate, named under it, and marks the matched letters", () => {
  const found = searchPlaces("حميديه", provinces, areas);
  assert.deepEqual(found.areas.map((m) => [m.area.id, m.province?.name]), [["a5", "حمص"], ["a3", "دمشق"]], "same name: alphabetical by governorate");
  assert.equal(found.total, 2);
  assert.equal(found.provinceCount, 2);
  const [start, end] = found.areas[0].range!;
  assert.equal("الحميدية".slice(start, end), "حميدية", "the article is not highlighted when she did not type it");
  assert.equal(resultsLabel(found.total, found.provinceCount), "نتيجتان في محافظتين");
});

test("results rank the name's start first (after «ال»), then a word's start, then the inside of a name", () => {
  const found = searchPlaces("قدس", provinces, areas);
  assert.deepEqual(found.areas.map((m) => m.area.name), ["قدسيا", "ضاحية قدسيا"]);
  assert.deepEqual(found.areas.map((m) => m.rank), [0, 1]);
  assert.deepEqual(searchPlaces("سباع", provinces, areas).areas.map((m) => m.rank), [1], "a word after «ال» counts as a word's start");
  assert.deepEqual(searchPlaces("زهر", provinces, areas).areas.map((m) => [m.area.name, m.province?.name]), [["الزهراء", "حلب"], ["الزهراء", "حمص"]],
    "the same name in two governorates sorts by governorate");
  const inside = searchPlaces("مزه", provinces, areas).areas.map((m) => m.area.name);
  assert.deepEqual(inside, ["المزة", "مزة جبل"]);
});

test("one slip in a long word still finds the area, after every exact match and without a highlight", () => {
  const found = searchPlaces("الحمدنية", provinces, areas);
  assert.deepEqual(found.areas.map((m) => m.area.id), ["a9"]);
  assert.equal(found.areas[0].range, null);
  assert.equal(found.areas[0].rank, 3);
  assert.deepEqual(searchPlaces("حمدن", provinces, areas).areas, [], "a short query is never forgiven (too many false hits)");
});

test("a governorate's name is found too, and a search inside one governorate keeps to its areas", () => {
  const found = searchPlaces("حلب", provinces, areas);
  assert.deepEqual(found.provinces.map((m) => m.province.id), ["alp"]);
  assert.deepEqual(found.areas.map((m) => m.area.id), ["a10"]);
  assert.deepEqual(searchPlaces("دمشق", provinces, areas).provinces.map((m) => m.province.name), ["دمشق", "ريف دمشق"]);
  const scoped = searchPlaces("الحميدية", provinces, areas, { province: "hom" });
  assert.deepEqual(scoped.areas.map((m) => m.area.id), ["a5"]);
  assert.deepEqual(scoped.provinces, [], "inside a governorate only its areas are listed");
  assert.deepEqual(searchPlaces("   ", provinces, areas), { provinces: [], areas: [], total: 0, provinceCount: 0 });
});

test("a long result list is capped but still counted", () => {
  const many = Array.from({ length: 90 }, (_, i) => ({ id: "m" + i, name: "حي " + i, province_id: "dam" }));
  const found = searchPlaces("حي", provinces, many, { limit: 60 });
  assert.equal(found.areas.length, 60);
  assert.equal(found.total, 90);
});

test("places sort alphabetically without «ال», and a long list is grouped by that letter with every alef under «أ»", () => {
  assert.deepEqual(sortPlaces(provinces).map((p) => p.name), ["إدلب", "حلب", "حمص", "دمشق", "ريف دمشق"]);
  assert.ok(comparePlaceNames("المزة", "باب توما") > 0, "المزة files under م, after ب");
  assert.equal(letterOf("المزة"), "م");
  assert.equal(letterOf("إدلب"), "أ");
  assert.equal(letterOf("أريحا"), "أ");
  assert.equal(groupByLetter(areas.slice(0, 5)), null, "twelve or fewer places need no headers");
  const sections = groupByLetter(areas)!;
  assert.deepEqual(sections.map((s) => s.letter), ["أ", "ب", "ح", "ز", "ض", "ق", "م"]);
  assert.deepEqual(sections.find((s) => s.letter === "م")!.items.map((a) => a.name), ["المزة", "مزة جبل"]);
});

test("a name that does not start with an Arabic letter is listed under one «#» header, after the Arabic letters", () => {
  assert.equal(letterOf("Mezzeh Villas"), "#");
  assert.equal(letterOf("mezzeh"), "#", "never a lowercase Latin header");
  assert.equal(letterOf("17 نيسان"), "#");
  assert.equal(letterOf("٨ آذار"), "#");
  const mixed = [...areas, { id: "x1", name: "Mezzeh Villas", province_id: "dam" }, { id: "x2", name: "17 نيسان", province_id: "dam" },
    { id: "x3", name: "Dummar", province_id: "dam" }];
  const sections = groupByLetter(mixed)!;
  assert.equal(sections.at(-1)!.letter, "#");
  assert.equal(sections.filter((s) => s.letter === "#").length, 1);
  assert.deepEqual(sections.at(-1)!.items.map((a) => a.name).sort(), ["17 نيسان", "Dummar", "Mezzeh Villas"]);
});

test("counts read as Arabic counted nouns", () => {
  assert.deepEqual([0, 1, 2, 3, 10, 11, 34, 103, 111].map(areaCountLabel),
    ["لا مناطق بعد", "منطقة واحدة", "منطقتان", "3 مناطق", "10 مناطق", "11 منطقة", "34 منطقة", "103 مناطق", "111 منطقة"]);
  assert.deepEqual([1, 2, 5, 14].map(provinceCountLabel), ["محافظة واحدة", "محافظتان", "5 محافظات", "14 محافظة"]);
  assert.deepEqual([resultsLabel(0, 0), resultsLabel(1, 1), resultsLabel(3, 3), resultsLabel(12, 1), resultsLabel(4, 0)],
    ["لا نتائج", "نتيجة واحدة في محافظة واحدة", "3 نتائج في 3 محافظات", "12 نتيجة في محافظة واحدة", "4 نتائج"]);
});

test("suggestions name known areas once each; the customer's area wins over the same recent one", () => {
  const list = placeSuggestions([
    { area: "a1", tag: "منطقة الزبون", tone: "gold" }, { area: "a1", tag: "سابقاً" }, { area: "gone", tag: "سابقاً" }, { area: "a7", tag: "سابقاً" },
    { area: "a9", tag: "سابقاً" }, { area: "a4", tag: "سابقاً" }, { area: "a3", tag: "سابقاً" },
  ], areas);
  assert.deepEqual(list.map((s) => [s.area, s.tag]), [["a1", "منطقة الزبون"], ["a7", "سابقاً"], ["a9", "سابقاً"], ["a4", "سابقاً"]]);
});

const order = (id: string, at: string, phone: string, area: string | null): Order => ({ id, order_no: 1, status: "assigned", customer_name: "ريم", customer_address: "",
  customer_phone: phone, created_at: at, delivery_fee: 0, total: 0, assignment_reason: null, area_id: area, items: [] });

test("recent areas come from her newest orders, each area once; the customer's area from that customer's newest order", () => {
  const orders = [order("o1", "2026-12-01T10:00:00Z", "0933111222", "a1"), order("o2", "2026-12-03T10:00:00Z", "0944000111", "a7"),
    order("o3", "2026-12-02T10:00:00Z", "0933111222", "a9"), order("o4", "2026-11-30T10:00:00Z", "0955000000", "a1"),
    order("o5", "2026-11-29T10:00:00Z", "0955000001", null), order("o6", "2026-11-28T10:00:00Z", "0955000002", "a4")];
  assert.deepEqual(recentAreas(orders), ["a7", "a9", "a1"]);
  assert.deepEqual(recentAreas(orders, 5), ["a7", "a9", "a1", "a4"]);
  assert.equal(customerArea(orders, "+963 933 111 222"), "a9", "the same number however it is written");
  assert.equal(customerArea(orders, "0999999999"), undefined);
  assert.equal(customerArea(orders, "09"), undefined, "too short to be a customer");
});
