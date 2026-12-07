import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cardOf, cardSwatches, familyLine, familyOptions, inCartIds, initialOption, optionAvailable, optionDoc, optionsCount, outNotice, productIndex, unavailableNote,
} from "../src/live/storefront/options.ts";
import { catalogueResults } from "../src/live/storefront/catalogue.ts";
import type { Catalog, Product } from "../src/live/model.ts";

// commerce_catalog since 20261207030000: one card per family (the root's document named after the family), carrying
// `family` and `options`, each a full product document with option_value, option_swatch and available (boolean).
const doc = (id: string, patch: Partial<Product> & Record<string, unknown> = {}): Product => ({
  id, name: "منتج " + id, category_id: "c1", description: "", price: 30000, max_profit: 6000, max_order_qty: null,
  media: [{ kind: "image", url: `https://img/${id}.png` }], ...patch,
} as Product);
const option = (id: string, value: string, patch: Record<string, unknown> = {}) =>
  doc(id, { name: `ماء الورد · ${value}`, option_value: value, option_swatch: null, available: true, ...patch } as never);
const family = doc("rose", {
  name: "ماء الورد",
  family: { id: "rose", name: "ماء الورد", option_name: "الحجم" },
  options: [
    option("rose", "100 مل", { available: false }),
    option("rose-250", "250 مل"),
    option("rose-500", "500 مل", { media: [] }),
  ],
} as never);
const colours = doc("lip", {
  name: "أحمر شفاه",
  family: { id: "lip", name: "أحمر شفاه", option_name: "اللون" },
  options: [
    option("lip", "وردي", { name: "أحمر شفاه · وردي", option_swatch: "#E8A0B4" }),
    option("lip-2", "أحمر", { name: "أحمر شفاه · أحمر", option_swatch: "#B3261E" }),
    option("lip-3", "بني", { name: "أحمر شفاه · بني", option_swatch: "#6D4C41" }),
    option("lip-4", "نود", { name: "أحمر شفاه · نود", option_swatch: "#D7B49E" }),
    option("lip-5", "خوخي", { name: "أحمر شفاه · خوخي", option_swatch: "not-a-colour" }),
    option("lip-6", "بنفسجي", { name: "أحمر شفاه · بنفسجي", option_swatch: "#6A1B9A", available: 0 }),
  ],
} as never);
const single = doc("soap", { name: "صابون الغار" });
const catalog: Catalog = { products: [family, colours, single], categories: [], provinces: [], areas: [] };

test("a family card reads its options in order; a single product or a malformed list has none", () => {
  assert.deepEqual(familyOptions(family).map((o) => o.id), ["rose", "rose-250", "rose-500"]);
  assert.deepEqual(familyOptions(single), []);
  assert.deepEqual(familyOptions(doc("x", { family: { id: "x", name: "x", option_name: "الحجم" }, options: [{ id: 3 }, null] } as never)), []);
});

test("an option is unavailable when the server says false or a count at or below zero", () => {
  assert.equal(optionAvailable(familyOptions(family)[0]), false);
  assert.equal(optionAvailable(familyOptions(family)[1]), true);
  assert.equal(optionAvailable(familyOptions(colours)[5]), false);
  assert.equal(optionAvailable({ ...familyOptions(family)[1], available: undefined }), true);
});

test("the chosen option is a whole product: its own id, «العنوان · القيمة», its own images (the family's when it has none)", () => {
  const [, big, huge] = familyOptions(family);
  const chosen = optionDoc(family, big);
  assert.equal(chosen.id, "rose-250");
  assert.equal(chosen.name, "ماء الورد · 250 مل");
  assert.equal(chosen.media[0].url, "https://img/rose-250.png");
  assert.equal(optionDoc(family, huge).media[0].url, "https://img/rose.png", "no images of its own: the family's");
  assert.equal(optionDoc(family, { ...big, name: "ماء الورد" }).name, "ماء الورد · 250 مل", "a name without its value is composed");
  assert.equal(chosen.options, undefined, "an option is not a family card");
});

test("the screen opens on the option already in the cart, else the first available one", () => {
  assert.equal(initialOption(family)?.id, "rose-250", "the first (100 مل) is out of stock");
  assert.equal(initialOption(family, new Set(["rose-500"]))?.id, "rose-500");
  assert.equal(initialOption(colours)?.id, "lip");
  assert.equal(initialOption(single), undefined);
});

test("cart and order lines find their option by its id with the composed name; screens open on the family's card", () => {
  const index = productIndex(catalog);
  assert.equal(index.get("rose")?.name, "ماء الورد · 100 مل", "the root as an option keeps its value");
  assert.equal(index.get("rose-500")?.name, "ماء الورد · 500 مل");
  assert.equal(index.get("soap")?.name, "صابون الغار");
  assert.equal(cardOf(catalog, "rose-500")?.id, "rose");
  assert.equal(cardOf(catalog, "rose")?.name, "ماء الورد");
  assert.equal(cardOf(catalog, "soap")?.id, "soap");
  assert.equal(cardOf(catalog, "missing"), undefined);
});

test("a card says how many options in Arabic and shows up to four valid colours, then how many more", () => {
  assert.equal(optionsCount(2), "خياران");
  assert.equal(optionsCount(3), "3 خيارات");
  assert.equal(optionsCount(10), "10 خيارات");
  assert.equal(optionsCount(11), "11 خياراً");
  assert.equal(optionsCount(1), "");
  assert.deepEqual(cardSwatches(colours), { swatches: ["#E8A0B4", "#B3261E", "#6D4C41", "#D7B49E"], more: 2 });
  assert.deepEqual(cardSwatches(family), { swatches: [], more: 0 }, "a family without colours shows the count alone");
});

test("a card's family line says when every option is out of stock", () => {
  assert.equal(familyLine(family), "3 خيارات");
  assert.equal(familyLine(single), "");
  const gone = doc("scrub", { family: { id: "scrub", name: "مقشر", option_name: "الملمس" },
    options: [option("scrub", "ناعم", { available: false }), option("scrub-2", "خشن", { available: 0 })] } as never);
  assert.equal(familyLine(gone), "خياران · نفد حالياً");
  assert.equal(unavailableNote(familyOptions(gone)), "نفدت كل الخيارات حالياً");
  assert.equal(outNotice(familyOptions(gone)), "لا يمكن طلب هذا المنتج الآن. عودي إليه لاحقاً.");
  assert.equal(outNotice(familyOptions(family)), "هذا الخيار نفد حالياً من المخزون. اختاري خياراً آخر، أو عودي إليه لاحقاً.");
});

test("the picker says which options are out of stock, in words", () => {
  assert.equal(unavailableNote(familyOptions(family)), "نفد حالياً: 100 مل");
  assert.equal(unavailableNote(familyOptions(colours)), "نفد حالياً: بنفسجي");
  assert.equal(unavailableNote(familyOptions(colours).slice(0, 2)), "");
});

test("the catalogue search finds a family by one of its option values", () => {
  const found = catalogueResults(catalog, "", "500", { onlyFavorites: false }, "default", new Set());
  assert.deepEqual(found.map((p) => p.id), ["rose"]);
  assert.deepEqual(catalogueResults(catalog, "", "بني", { onlyFavorites: false }, "default", new Set()).map((p) => p.id), ["lip"]);
});

test("a family card reads «in the cart» when any of its options is", () => {
  const ids = inCartIds([{ product_id: "rose-500" }, { product_id: "soap" }], catalog);
  assert.ok(ids.has("rose") && ids.has("rose-500") && ids.has("soap"));
  assert.ok(!ids.has("lip"));
});
