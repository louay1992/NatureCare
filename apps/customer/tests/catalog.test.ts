import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCatalog, nameParts, reaches } from "../src/catalog.ts";
import { arDigits } from "../src/format.ts";
import { distance, filterCount, filterEntries, priceSteps, search, suggest } from "../src/find.ts";
import type { StoreProduct } from "../src/model.ts";

const product = (id: string, name: string, price: number, tags: string[] = [], more: Partial<StoreProduct> = {}): StoreProduct =>
  ({ id, name, price, tags, media: [], options: [], available: true, category_id: "face", ...more });

test("a name gives the card a short name, its size and its place, and claims nothing", () => {
  // Names as the catalogue writes them.
  assert.deepEqual(nameParts("زيت الشعر بخلاصة اللوز من فاتيكا / دمشق وريفها فقط"), { short: "زيت الشعر بخلاصة اللوز من فاتيكا", size: null, place: "دمشق وريفها فقط" });
  assert.deepEqual(nameParts("سبراي زيت الزيتون مغذي وملمع 420مل / دمشق وريفها"), { short: "سبراي زيت الزيتون مغذي وملمع", size: "420 مل", place: "دمشق وريفها" });
  assert.deepEqual(nameParts("اعشاب الاقلاع عن التدخين/ حمص حماة دمشق").place, "حمص حماة دمشق");
  assert.deepEqual(nameParts("غسول هارت ليف لتنظيف المسام العميق من Anua (🛡️ضمان الاصالة)", "Anua"), { short: "غسول هارت ليف لتنظيف المسام العميق", size: null, place: null });
  assert.deepEqual(nameParts("بخاخ واقي شمسي نيفيا ( NIVEA ) - off 50%", "NIVEA"), { short: "بخاخ واقي شمسي نيفيا", size: null, place: null });
  assert.equal(nameParts("بكج الحلزون التوفيري المتكامل من COSRX (4 قطع) 📌50% خصم").short.includes("50"), false);
  assert.deepEqual(nameParts("جل منظف رغوي لحب الشباب لاروشيه 400 مل (✅ ضمان الجودة)"), { short: "جل منظف رغوي لحب الشباب لاروشيه", size: "400 مل", place: null });
  assert.deepEqual(nameParts("ظروف شاي التنحيف (20 ظرف)").size, "20 ظرف");
  assert.equal(nameParts("امبولة الشعر ( عدد 1 )").size, null, "one piece says nothing");
  assert.equal(nameParts("سيروم نياسيناميد 10 من لاروش بوزيه - ME").short, "سيروم نياسيناميد 10 من لاروش بوزيه");
  // What is not a note stays: a colour, a percentage of an ingredient, a name that is only its brand.
  assert.equal(nameParts("شامبو الصبغة 425 مل Dexe / لون اسود").short, "شامبو الصبغة Dexe / لون اسود");
  assert.equal(nameParts("جنتل مان مينوكسيديل 5% للرجال والنساء").short, "جنتل مان مينوكسيديل 5% للرجال والنساء");
  assert.equal(nameParts("بلسم 355 مل MIELLE (🛡️ضمان الاصالة)", "Mielle").short, "بلسم MIELLE");
  assert.equal(nameParts("كريم الورد").short, "كريم الورد");
});

const list = [
  product("1", "بخاخ واقي شمسي نيفيا ( NIVEA ) - off 50%", 1180, ["بخاخات شمس", "NIVEA"]),
  product("2", "كريم واقي الشمس من Anua", 1600, ["واقيات شمس", "Anua", "أنوا"]),
  product("3", "غسول هارت ليف من Anua", 900, ["غسول ومنظفات", "Anua", "أنوا"]),
  product("4", "تونر الأرز من anua", 1236, ["تونر ووسادات", "anua", "أنوا"], { available: false }),
  product("5", "سيروم المسام من Anua", 700, ["سيروم ومصل", "Anua"]),
  product("6", "زيت الشعر / دمشق وريفها فقط", 300, ["زيوت"], { category_id: "hair" }),
  product("7", "مشط خشبي", 120, [], { category_id: "hair", summary: "للشعر الكثيف" }),
  product("8", "ليفة طبيعية", 90, ["زيوت"], { category_id: "body" }),
];
const catalog = buildCatalog(list);
const ids = (q: string) => search(catalog, q).map((e) => e.product.id);

test("a search finds a brand in either script, any alef, and the words of a sun screen however they are said", () => {
  assert.deepEqual(ids("anua").sort(), ["2", "3", "4", "5"]);
  assert.deepEqual(ids("انوا").sort(), ["2", "3", "4", "5"], "the product whose tags leave the Arabic name out is found too");
  assert.deepEqual(ids("واقي شمس").sort(), ["1", "2"]);
  assert.deepEqual(ids("الواقي الشمسي").sort(), ["1", "2"]);
  assert.deepEqual(ids("الكثيف"), ["7"], "the summary");
  assert.deepEqual(ids("شعر")[0], "6", "the name before the summary");
  assert.deepEqual(ids("  ").length, list.length);
  assert.deepEqual(ids("أحمر شفاه"), []);
});

test("a word typed wrong gets a suggestion that finds something, and nothing is suggested otherwise", () => {
  assert.deepEqual(suggest(catalog, "واقي شمسس"), { text: "واقي شمس", count: 2 });
  assert.deepEqual(suggest(catalog, "غسوول انوا"), { text: "غسول انوا", count: 1 });
  assert.equal(suggest(catalog, "niva")?.text, "nivea");
  assert.equal(suggest(catalog, "قلم كحل"), null);
  assert.equal(suggest(catalog, "شمس شعر"), null, "every word is known: the two together find nothing, and no word is wrong");
  assert.equal(distance("شمسس", "شمس", 1), 1);
  assert.equal(distance("abdc", "abcd", 1), 1, "a swap is one slip");
  assert.equal(distance("سيروم", "تونر", 1), 2);
});

test("the filters: brand, type, price, what is on sale, and what the catalogue says does not reach her", () => {
  const store = { products: list, offers: [] };
  const left = (f: Parameters<typeof filterEntries>[2], province?: string) => filterEntries(store, catalog.entries, f, province).map((e) => e.product.id);
  assert.deepEqual(left({ brand: "anua" }), ["2", "3", "4", "5"]);
  assert.deepEqual(left({ brand: "anua", avail: true, max: 1000 }), ["3", "5"]);
  assert.deepEqual(left({ type: "زيوت" }), ["6", "8"]);
  assert.deepEqual(left({ cat: "hair", near: true }, "حلب"), ["7"]);
  assert.deepEqual(left({ cat: "hair", near: true }, "ريف دمشق"), ["6", "7"]);
  assert.equal(filterCount({ cat: "hair", brand: "anua", min: 5, max: 9 }), 2);
  assert.deepEqual(catalog.brands.map((b) => [b.name, b.count]), [["Anua", 4]], "one spelling, and only brands with two products or more");
  assert.deepEqual(catalog.types.map((t) => t.name), ["زيوت"]);
  const steps = priceSteps(store, catalog.entries);
  assert.ok(steps.length > 0 && steps.every((s, i) => i === 0 || s > steps[i - 1]));
});

test("a place the catalogue names covers the governorates it says", () => {
  assert.equal(reaches(null, "حلب"), null, "it says nothing: nothing is claimed");
  assert.equal(reaches("دمشق وريفها فقط", "دمشق"), true);
  assert.equal(reaches("دمشق وريفها فقط", "ريف دمشق"), true);
  assert.equal(reaches("دمشق وريفها فقط", "حلب"), false);
  assert.equal(reaches("حماة فقط", "دمشق"), false);
  assert.equal(reaches("ساحل فقط", "اللاذقية"), true);
});

test("the store's digits leave a Latin word's own number alone", () => {
  assert.equal(arDigits("كريم واقي الشمس SPF50+ عبوة 50 مل"), "كريم واقي الشمس SPF50+\u200e عبوة ٥٠ مل");
  assert.equal(arDigits("SPF 30 و Q10 و 3D"), "SPF 30 و Q10 و 3D");
  assert.equal(arDigits("5% · 1180"), "٥٪ · ١١٨٠");
});
