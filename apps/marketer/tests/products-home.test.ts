import assert from "node:assert/strict";
import test from "node:test";
import type { Catalog, Product } from "../src/live/model.ts";
import { categoryRow, illustration, homeBanner, categoryMark, homeLayout, homeProducts, imageFit, matchCategories, railEdges, searchScope, sectionTitle } from "../src/live/storefront/productsHome.ts";
import { priceLines } from "../src/live/storefront/pricing.ts";
import { productsCount, resultsCount } from "../src/live/invest/labels.ts";

const image = (url: string, extra: Partial<Product["media"][number]> = {}) => ({ kind: "image", url, ...extra });
const product = (id: string, name: string, category: string, media: Product["media"] = [], extra: Partial<Product> = {}): Product =>
  ({ id, name, category_id: category, description: "", price: 100000, max_profit: 30000, max_order_qty: 5, media, ...extra });

const catalog: Catalog = {
  provinces: [], areas: [],
  categories: [
    { id: "slim", name: "التنحيف" }, { id: "teeth", name: "العناية بصحة الفم والاسنان" }, { id: "food", name: "المتممات الغذائية" },
    { id: "makeup", name: "المكياج", image_url: "https://cdn.test/makeup.png" }, { id: "sun", name: "الواقي الشمسي" }, { id: "serum", name: "سيرومات البشرة" },
  ],
  products: [
    product("caps", "كبسولات ماي ليزا للتنحيف 60 كبسولة", "slim", [image("http://insecure.test/a.jpg"), image("https://cdn.test/caps.jpg", { thumb: "https://cdn.test/caps-thumb.jpg" })], { summary: "كبسولات عشبية" }),
    product("keto", "كيتو سمارت", "slim", [image("https://cdn.test/keto.png")]),
    product("bare", "منتج بلا صورة", "food"),
  ],
};

test("the strip keeps all categories in order and uses dedicated art only", () => {
  const row = categoryRow(catalog);
  assert.deepEqual(row.items.map(item => item.id), catalog.categories.map(item => item.id));
  assert.equal(row.items[0].image, undefined);
  assert.equal(row.items[3].image, "https://cdn.test/makeup.png");
  assert.deepEqual(row.items.map(item => item.count), [2, 0, 1, 0, 0, 0]);
  const names = ["العناية بالفم والأسنان","الوقاية من الشمس","تنظيف البشرة وتقشيرها","سيرومات البشرة","كريمات الوجه ومحيط العين","مجموعات البشرة","الشعر وفروة الرأس","المكياج والأظافر","العناية بالجسم","المكمّلات الغذائية","إدارة الوزن","العناية الخاصة","الصحة والعافية"];
  assert.deepEqual(names.map(illustration), ["teeth","sun","cleanse","serum","cream","set","hair","makeup","body","supplements","slim","private","health"]);
});

test("large catalogue search reuses the index but never returns a previous catalogue", () => {
  const products = Array.from({length: 638}, (_, i) => product(String(i), "منتج " + i, i % 2 ? "skin" : "sun"));
  const all = { ...catalog, products };
  assert.equal(homeProducts(all, "sun", "").length, 319);
  assert.equal(homeProducts(all, "", "٦٣٧")[0].id, "637");
  assert.deepEqual(homeProducts({...all, products: products.slice(0, 4)}, "", "637"), []);
});

test("the banner shows a published collection with its cover, else a real product with a picture, else nothing", () => {
  const withCollection: Catalog = { ...catalog, collections: [
    { id: "empty", name: "فارغة", kind: "curated", product_ids: [] },
    { id: "summer", name: "مختارات الصيف", description: "عناية خفيفة للأيام الحارة", kind: "campaign", cover: "https://cdn.test/summer.jpg", product_ids: ["keto", "caps"] },
  ] };
  assert.deepEqual(homeBanner(withCollection), { kind: "collection", id: "summer", title: "مختارات الصيف", body: "عناية خفيفة للأيام الحارة",
    image: "https://cdn.test/summer.jpg", action: "اكتشفي المجموعة", eyebrow: "حملة" });
  // A collection without a cover borrows its first product's picture.
  const bare: Catalog = { ...catalog, collections: [{ id: "picks", name: "مختارات الإدارة", kind: "curated", product_ids: ["bare", "keto"] }] };
  assert.equal(homeBanner(bare)?.image, "https://cdn.test/keto.png");
  assert.equal(homeBanner(bare)?.eyebrow, "مختارات");
  // No collection: the first product with a safe picture, its own name and summary, and «عرض المنتج».
  assert.deepEqual(homeBanner(catalog), { kind: "product", id: "caps", title: "كبسولات ماي ليزا للتنحيف 60 كبسولة", body: "كبسولات عشبية",
    image: "https://cdn.test/caps.jpg", action: "عرض المنتج", eyebrow: "التنحيف" });
  assert.equal(homeBanner({ ...catalog, products: [catalog.products[2]] }), undefined);
});

test("the section is named after what it shows: a category, the administration's collection, or «المنتجات»", () => {
  const picks: Catalog = { ...catalog, collections: [{ id: "picks", name: "مختارات الإدارة", kind: "curated", product_ids: ["keto", "missing"] }] };
  assert.deepEqual(sectionTitle(catalog, ""), { title: "المنتجات", collection: undefined });
  assert.deepEqual(sectionTitle(picks, ""), { title: "مختارات الإدارة", collection: "picks" });
  assert.deepEqual(sectionTitle(picks, "slim"), { title: "التنحيف", collection: undefined });
  // The grid follows the title, in the catalogue's own order.
  assert.deepEqual(homeProducts(picks, "", "").map((item) => item.id), ["keto"]);
  assert.deepEqual(homeProducts(catalog, "slim", "").map((item) => item.id), ["caps", "keto"]);
  assert.deepEqual(homeProducts(catalog, "", "").map((item) => item.id), ["caps", "keto", "bare"]);
  assert.deepEqual(homeProducts(catalog, "slim", "كيتو").map((item) => item.id), ["keto"]);
});

test("the search field names where it searches: every product at the entry, a category's products inside it", () => {
  assert.deepEqual(searchScope(catalog, ""), { kind: "catalogue", placeholder: "ابحثي عن منتج" });
  assert.deepEqual(searchScope(catalog, "slim"), { kind: "category", placeholder: "ابحثي في التنحيف" });
});

test("searching at the entry finds products in the whole catalogue, by name, summary or category, not only the collection shown", () => {
  const picks: Catalog = { ...catalog, collections: [{ id: "picks", name: "مختارات الإدارة", kind: "curated", product_ids: ["keto"] }] };
  // The grid under the collection's title holds only its product; the search looks past it.
  assert.deepEqual(homeProducts(picks, "", "كبسولات").map((item) => item.id), ["caps"]);
  assert.deepEqual(homeProducts(picks, "", "عشبيه").map((item) => item.id), ["caps"]);
  // A category's name finds its products (accents and letter forms folded).
  assert.deepEqual(homeProducts(catalog, "", "التنحيف").map((item) => item.id), ["caps", "keto"]);
  assert.deepEqual(homeProducts(catalog, "", "المتممات").map((item) => item.id), ["bare"]);
  assert.deepEqual(homeProducts(catalog, "", "غير موجود"), []);
  // Inside a category the search stays in it.
  assert.deepEqual(homeProducts(catalog, "food", "كيتو"), []);
});

test("tall packaging is contained on a soft backdrop; wide or unknown pictures fill the frame", () => {
  assert.equal(imageFit({ width: 1080, height: 1437 }), "contain");
  assert.equal(imageFit({ width: 1500, height: 1500 }), "contain");
  assert.equal(imageFit({ width: 1600, height: 1000 }), "cover");
  assert.equal(imageFit({}), "contain");
  assert.equal(imageFit({ width: null, height: 0 }), "contain");
});

test("price lines follow the display choice, hidden amounts, a valid saved profit (zero included) and the profit cap", () => {
  const item = product("keto", "كيتو سمارت", "slim", [], { price: 161700, max_profit: 80850 });
  assert.deepEqual(priceLines(item, "piece", false), { amount: "161,700 ل.س", note: "+ ربح حتى 80,850 ل.س", noteTone: "success", label: "قبل ربحك" });
  assert.deepEqual(priceLines(item, "piece", false, 10000), { amount: "171,700 ل.س", note: "+ ربحك 10,000 ل.س", noteTone: "success", label: "للزبون" });
  assert.deepEqual(priceLines(item, "piece", false, 0), { amount: "161,700 ل.س", note: "+ ربحك 0 ل.س", noteTone: "success", label: "للزبون" });
  assert.deepEqual(priceLines(item, "piece", false, 90000), { amount: "161,700 ل.س", note: "راجعي الربح المحفوظ", noteTone: "warning", label: "قبل ربحك" });
  assert.deepEqual(priceLines(item, "piece", true, 10000), { amount: "السعر مخفي", note: "+ ربح ••••", noteTone: "soft", label: "" });
  const range = priceLines(item, "customer", false);
  assert.equal(range.label, "سعر الزبون");
  assert.match(range.amount, /161,700 – 242,550/);
  assert.equal(range.note, "");
  assert.deepEqual(priceLines(item, "customer", false, 0), { amount: "161,700 ل.س", note: "ربحك المحفوظ 0 ل.س", noteTone: "success", label: "سعر الزبون" });
  assert.deepEqual(priceLines(item, "customer", true, 5000), { amount: "166,700 ل.س", note: "ربحك مخفي", noteTone: "success", label: "سعر الزبون" });
  assert.equal(priceLines(item, "customer", false, -1).noteTone, "warning");
});

test("the entry is sized from the window: the banner near the edges at about 1.6:1 unless the height is short, two columns", () => {
  // 390 × 844 (the owner's check): the banner keeps a quarter of the height so two cards with their buttons stay above the bar.
  const phone = homeLayout(390, 844, 1);
  assert.equal(phone.columns, 2);
  assert.equal(phone.gutter, 12);
  assert.equal(phone.banner, 211);
  assert.ok((390 - 24) / phone.banner < 1.8);
  assert.equal(phone.circle, 60);
  // A tall phone reaches the full 1.6:1.
  assert.equal(homeLayout(390, 1000, 1).banner, Math.round(366 / 1.6));
  // 360 dp: tighter margins, the same order.
  const small = homeLayout(360, 780, 1);
  assert.equal(small.gutter, 10);
  assert.equal(small.columns, 2);
  // One column on a very narrow window and at large text.
  assert.equal(homeLayout(320, 640, 1).columns, 1);
  assert.equal(homeLayout(390, 844, 1.3).columns, 1);
  // A foldable opened: three columns, and the banner stays a banner (not a strip).
  const open = homeLayout(673, 841, 1);
  assert.equal(open.columns, 3);
  assert.ok(open.banner >= 220 && open.banner <= 280);
  // A phone turned sideways: a short window still leaves the banner room for its title and button (never under 140).
  assert.equal(homeLayout(740, 410, 1).banner, 140);
  assert.equal(homeLayout(1024, 768, 1).banner, 230);
});

test("searching at the entry looks in the category names, accents and letter forms folded", () => {
  assert.deepEqual(matchCategories(catalog, "التنحيف").map((item) => item.id), ["slim"]);
  assert.deepEqual(matchCategories(catalog, "البشره").map((item) => item.id), ["serum"]);
  assert.deepEqual(matchCategories(catalog, "  ").map((item) => item.id), []);
  assert.deepEqual(matchCategories(catalog, "غير موجود"), []);
});

test("a category without any picture gets a mark that fits its name, else a leaf (never a made-up photo)", () => {
  assert.equal(categoryMark("التنحيف"), "slim");
  assert.equal(categoryMark("العناية بصحة الفم والاسنان"), "teeth");
  assert.equal(categoryMark("المتممات الغذائية"), "supplements");
  assert.equal(categoryMark("المكياج"), "makeup");
  assert.equal(categoryMark("الواقي الشمسي"), "sun");
  assert.equal(categoryMark("سيرومات البشرة"), "skin");
  assert.equal(categoryMark("العناية بالشعر"), "hair");
  assert.equal(categoryMark("عطور"), "leaf");
});

test("the entry's counts agree with their number in Arabic (the section title, the search, the circles' spoken names)", () => {
  assert.equal(productsCount(1), "منتج واحد");
  assert.equal(productsCount(2), "منتجان");
  assert.equal(productsCount(4), "4 منتجات");
  assert.equal(productsCount(11), "11 منتجاً");
  assert.equal(resultsCount(0), "0 نتيجة");
  assert.equal(resultsCount(1), "نتيجة واحدة");
  assert.equal(resultsCount(2), "نتيجتان");
  assert.equal(resultsCount(7), "7 نتائج");
  assert.equal(resultsCount(12), "12 نتيجة");
  assert.equal(resultsCount(1003), "1,003 نتائج");
});

test("the home rail's edge fades change only when an edge flips, not on every scroll event", () => {
  const none = { moved: false, more: false };
  // Not measured yet, or everything fits: no fade at either edge.
  assert.equal(railEdges(none, 0, 0, 0), none);
  assert.equal(railEdges(none, 0, 360, 360), none);
  // More products beyond the left edge before she swipes.
  const start = railEdges(none, 0, 360, 900);
  assert.deepEqual(start, { moved: false, more: true });
  // Mid-swipe: both fades, and the same object on every later event while neither edge flips (React skips the render).
  const middle = railEdges(start, 120, 360, 900);
  assert.deepEqual(middle, { moved: true, more: true });
  for (const x of [121, 180, 260, 400, 538]) assert.equal(railEdges(middle, x, 360, 900), middle);
  // Web reports RTL offsets as negative numbers; only the distance counts.
  assert.equal(railEdges(middle, -260, 360, 900), middle);
  // At the far end the left fade goes; back at the start the right fade goes.
  assert.deepEqual(railEdges(middle, 540, 360, 900), { moved: true, more: false });
  assert.deepEqual(railEdges(middle, 0, 360, 900), start);
  // A new measurement re-decides the end edge at the same offset (the rail grew wider than its products).
  assert.deepEqual(railEdges(middle, 120, 1000, 900), { moved: true, more: false });
});

test("home category counts preserve the first item, even without a photo, in one pass", async () => {
  const { categorySummary } = await import("../src/live/storefront/productsHome.ts");
  let reads = 0;
  const items = Array.from({ length: 5000 }, (_, i) => ({ get category_id() { reads++; return String(i % 100); } }));
  const counts = categorySummary(items);
  assert.equal(reads, 5000);
  assert.equal(counts.get("51")?.first, items[51]);
  assert.equal(counts.get("51")?.count, 50);
  assert.equal(counts.get("missing"), undefined);
});

test("thumbnail size respects aspect ratio, screen density, and missing metadata", async () => {
  const { previewUrl } = await import("../src/live/storefront/productsHome.ts");
  const media = { kind:"image", url:"https://example.test/large.jpg", thumb:"https://example.test/480.webp", width:2000, height:1000 };
  const p = { media:[media] } as unknown as Product;
  assert.equal(previewUrl(p, 200, 200, true), media.thumb);
  assert.equal(previewUrl(p, 400, 400, true), undefined);
  assert.equal(previewUrl(p, 400, 400, false), media.thumb);
  assert.equal(previewUrl(p, 900, 600, true), undefined);
  media.width = 0;
  assert.equal(previewUrl(p, 40, 40, true), undefined);
});
