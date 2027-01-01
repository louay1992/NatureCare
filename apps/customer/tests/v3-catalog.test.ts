import test from "node:test";
import { phone } from "../../../packages/naturecare-ui/testing/screenRig.ts";
import assert from "node:assert/strict";
import { buildCatalog, isCatalogProduct, nameParts, shipsTo } from "../src/catalog.ts";
import { changeSection, otherSizes, search } from "../src/find.ts";
import type { StoreProduct } from "../src/model.ts";
import { framesFor, frameIndex } from "../src/v3/variants.ts";

const p = (id: string, name: string, extra?: Partial<StoreProduct>): StoreProduct =>
  ({ id, name, available: true, price: 250, tags: [], media: [], options: [], ...extra });

test("delivery follows verified SKU availability, never an exclusion or regional list in a title", () => {
  for (const note of ["غير متوفر دمشق حمص", "الساحل , حماة , حمص. دير الزور", "حماة ساحل دير", "غير متوفر حلبC", "دمشق فقط"]) {
    const product = p("a", "معجون / " + note);
    assert.deepEqual(nameParts(product.name), { short: "معجون", size: null, place: null });
    assert.equal(shipsTo(product, "دمشق"), true);
    assert.equal(shipsTo({ ...product, order_limit: 0 }, "دمشق"), false);
    assert.equal(shipsTo({ ...product, order_limit: 3 }, "دمشق"), true);
  }
  assert.equal(nameParts("شامبو / لون أحمر").short, "شامبو / لون أحمر");
});

test("explicit catalog metadata overrides legacy demo placeholders, without deleting products in storage", () => {
  const source = [p("a", "منتج تجريبي"), p("b", "منتج ٢"), p("c", "عبوة عادية", { is_demo: true }), p("d", "منتج ٢", { is_demo: false })];
  assert.deepEqual(buildCatalog(source).entries.map((e) => e.product.id), ["d"]);
  assert.equal(source.length, 4);
  assert.ok(isCatalogProduct(p("e", "منتج 2", { tags: ["مكمّلات"] })));
  assert.equal(nameParts("علبة ١٠ ظروف").size, "١٠ ظروف");
  assert.equal(nameParts("شامبو ٣٠مل").size, "٣٠ مل");
});

test("Arabic and Latin aliases and exact sizes give consistent results, with alternatives separately", () => {
  const source = [
    p("a", "سيروم السنتيلا ٣٠ مل", { tags: ["DEXE"] }),
    p("b", "سيروم السانتيلا 50ml", { summary: "عبوة أكبر من ٣٠ مل", tags: ["ديكسي"] }),
    p("c", "سيروم Centella 130 مل"),
    p("d", "سيروم 300 مل"),
    p("e", "سيروم ٣٠ غ"),
    p("f", "سيروم", { options: [{ id: "tiny", available: true, media: [], price: 300, value: "30ml" }] }),
  ];
  const catalog = buildCatalog(source);
  const ids = (q: string) => search(catalog, q).map((e) => e.product.id);
  for (const q of ["سيروم ٣٠ مل", "سيروم 30مل", "سيروم 30ml", "سيروم ۳۰ ML"]) assert.deepEqual(ids(q), ["a", "f"]);
  assert.deepEqual(ids("ديكسي"), ids("Dexe"));
  assert.deepEqual(ids("سنتيلا"), ids("Centella"));
  assert.deepEqual(ids("سنتيلا"), ["a", "b", "c"]);
  assert.deepEqual(otherSizes(catalog, "سيروم 30 مل").map((e) => e.product.id), ["b", "c", "d"]);
});

test("changing category retains sorting, price, location and availability and explains incompatible types", () => {
  const entries = buildCatalog([p("a", "شامبو", { category_id: "hair", tags: ["شامبو"] })]).entries;
  const common = { sort: "price_desc" as const, min: 20, max: 4000, near: true, avail: true };
  const { next, dropped } = changeSection({ ...common, type: "واقي شمس", sec: "all" }, { cat: "hair" }, entries);
  assert.equal(dropped, "واقي شمس");
  assert.deepEqual(next, { ...common, cat: "hair", sec: undefined, type: undefined });
  assert.equal(changeSection({ type: "شامبو" }, { cat: "hair" }, entries).next.type, "شامبو");
});

test("a variant can point at a photo without a swipe changing the chosen variant", () => {
  const picture = (url: string) => ({ kind: "image", url });
  const product = p("1", "Dexe", { media: [picture("brown"), picture("all")],
    options: ["black", "brown"].map((id) => ({ id, value: id, available: true, price: 1, media: [picture(id), picture("shared")] })) });
  const frames = framesFor(product);
  assert.equal(frames.length, 4);
  assert.equal(frames[frameIndex(frames, "brown")].media.url, "brown");
  assert.equal(frames[0].option, "black");
  assert.equal(frames.find((f) => f.media.url === "shared")?.option, undefined);
});

test("the favorite restores her exact option after a reload and removes it with the heart", () => {
  const { readMarks, toggled } = phone().use<typeof import("../src/marks.ts")>("apps/customer/src/marks");
  const saved = toggled(readMarks(null), "dexe", "brown");
  const restored = readMarks(JSON.stringify(saved));
  assert.equal(restored.options?.dexe, "brown");
  assert.deepEqual(toggled(restored, "dexe"), readMarks(null));
  assert.equal(readMarks('{"saved":["dexe"],"options":{"other":"black","dexe":17}}').options, undefined);
});
