import { test } from "node:test";
import assert from "node:assert/strict";
import { cardPrice, offerProgress, optionPrice, pictureOf, productOffers, searchProducts, sortProducts, storeSections, type StoreDeal } from "../src/model.ts";
import { money } from "../src/format.ts";
import { OIL, ROSE, SOAP, store } from "./fixture.ts";

test("Arabic search forgives how the customer types", () => {
  const s = store();
  assert.deepEqual(searchProducts(s.products, "زيت").map((p) => p.id), [OIL]);
  assert.deepEqual(searchProducts(s.products, "الارغان").map((p) => p.id), [OIL], "أ typed as ا");
  assert.deepEqual(searchProducts(s.products, "مغربى").map((p) => p.id), [OIL], "ي typed as ى, found in the summary");
  assert.deepEqual(searchProducts(s.products, "وردي").map((p) => p.id), [ROSE], "an option's value");
  assert.deepEqual(searchProducts(s.products, "ترطيب كريم").map((p) => p.id), [ROSE], "a tag and a word of the name");
  assert.deepEqual(searchProducts(s.products, "   ").length, 3);
  assert.deepEqual(searchProducts(s.products, "شامبو"), []);
});

test("a card shows the price now and the one before an offer", () => {
  const s = store();
  const byId = (id: string) => s.products.find((p) => p.id === id)!;
  assert.deepEqual(cardPrice(s, byId(OIL)), { price: 52.2, was: 58, offer: "خصم ١٠٪" }, "her discount");
  assert.deepEqual(cardPrice(s, byId(SOAP)), { price: 30, was: 40, offer: "خصم ٢٥٪" }, "NatureCare's offer");
  assert.deepEqual(cardPrice(s, byId(ROSE)), { price: 115, was: null, offer: null });
  const ended = store({ offers: [{ ...s.offers[0], ends_at: "2020-01-01T00:00:00Z" }] });
  assert.equal(cardPrice(ended, byId(OIL)).price, 58, "an offer that ended no longer cuts");
  assert.equal(optionPrice(s, byId(ROSE), byId(ROSE).options[1]), 120);
});

test("every offer on a product says what the customer gets and what it saves, at a glance and in the store's figures", () => {
  const s = store({ offers: [
    { id: "o1", kind: "discount", product_id: OIL, discount_type: "percent", discount_value: 10, offer_price: 52.2 },
    { id: "o2", kind: "gift", product_id: ROSE, buy_qty: 1, gift_product_id: SOAP },
  ] });
  const byId = (id: string) => s.products.find((p) => p.id === id)!;
  // Her discount: the size in the tag, what it saves under the price.
  assert.deepEqual(productOffers(s, byId(OIL)).map((o) => [o.key, o.label, o.terms]), [["own", "خصم ١٠٪", `وفّر ${money(5.8)}`]]);
  // Her gift: «معه هدية» (never «هدية» alone, which read as if the rose were free), the gift by name and its worth.
  const [gift] = productOffers(s, byId(ROSE));
  assert.deepEqual([gift.label, gift.terms, gift.saving], ["معه هدية", "مع كل قطعة، «صابونة الغار» هدية مجانية", `قيمة الهدية ${money(30)}`]);
  // NatureCare's discount: its size from the prices when the offer does not say it.
  assert.deepEqual(productOffers(s, byId(SOAP)).map((o) => [o.key, o.label, o.terms]), [["company", "خصم ٢٥٪", `وفّر ${money(10)}`]]);
  // NatureCare's other offers, each in its own words; one that ended says nothing.
  const deals: StoreDeal[] = [
    { id: "b", kind: "bundle", title: "1+1", buy_qty: 1, get_qty: 1, gift_name: "زيت" },
    { id: "m", kind: "multibuy", title: "الثالثة بنصف السعر", buy_qty: 2, get_qty: 1, discount_value: 50 },
    { id: "d", kind: "delivery", title: "توصيل" },
    { id: "x", kind: "delivery", title: "انتهى", ends_at: "2020-01-01T00:00:00Z" },
  ];
  const plain = { ...byId(OIL), id: "plain", deals };
  assert.deepEqual(productOffers(s, plain).map((o) => [o.key, o.label, o.terms]), [
    ["b", "\u2066١+١\u2069", "اشترِ قطعة وخذ الثانية مجاناً"],
    ["m", "\u2066٢+١\u2069 بنصف السعر", "اشترِ قطعتين وخذ الثالثة بنصف السعر"],
    ["d", "توصيل مجاني", "توصيل مجاني لطلبك مع هذا المنتج"]]);
  // The card shows the first, and the threshold leaves out any product that carries one.
  assert.equal(cardPrice(s, plain).offer, "\u2066١+١\u2069");
  assert.equal(cardPrice(s, byId(ROSE)).offer, "معه هدية");
});

test("as she chooses a quantity, the offer says what is missing, then what comes with her order and what she saves", () => {
  const s = store({ offers: [{ id: "o2", kind: "gift", product_id: ROSE, buy_qty: 2, gift_product_id: SOAP },
    { id: "o3", kind: "bundle", product_id: OIL, buy_qty: 1 }] });
  const byId = (id: string) => s.products.find((p) => p.id === id)!;
  assert.equal(offerProgress(s, byId(ROSE), 0).nudge, null);
  assert.deepEqual(offerProgress(s, byId(ROSE), 1), { nudge: { text: "أضف قطعة واحدة لتحصل على «صابونة الغار» هدية مجانية", reached: false }, saving: 0 });
  assert.deepEqual(offerProgress(s, byId(ROSE), 4), { nudge: { text: "تصلك قطعتان من «صابونة الغار» هدية مجانية مع طلبك", reached: true }, saving: 60 });
  assert.deepEqual(offerProgress(s, byId(OIL), 2), { nudge: { text: "تصلك قطعتان مجانيتان مع طلبك", reached: true }, saving: 116 });
  // A discount saves on every piece, with nothing to reach.
  const d = store();
  // The meter shows whole liras, as the store's prices read (5.8 × 3 is 17.4, shown 17).
  assert.deepEqual(offerProgress(d, d.products.find((p) => p.id === OIL)!, 3), { nudge: null, saving: 17 });
});

test("a product's own name keeps its digits, and a gift of several pieces is worth all of them", () => {
  const named = store();
  named.products = named.products.map((p) => (p.id === SOAP ? { ...p, name: "صابون 3 في 1" } : p));
  const s = { ...named, offers: [{ id: "o2", kind: "gift" as const, product_id: ROSE, buy_qty: 2, gift_product_id: SOAP, gift_qty: 2 }] };
  const [gift] = productOffers(s, s.products.find((p) => p.id === ROSE)!);
  // The terms' own figures in the store's digits; the name between «» as the catalogue writes it.
  assert.equal(gift.terms, "مع كل قطعتين، قطعتان من «صابون 3 في 1» هدية مجانية");
  assert.equal(gift.saving, `قيمة الهدية ${money(60)}`);
  assert.match(offerProgress(s, s.products.find((p) => p.id === ROSE)!, 1).nudge!.text, /«صابون 3 في 1»/);
});

test("sort by price puts unpriced products last both ways", () => {
  const s = store();
  s.products.push({ id: "x", name: "بلا سعر", media: [], tags: [], options: [], price: null, available: true });
  assert.deepEqual(sortProducts(s.products, "price_asc", s).map((p) => p.id), [SOAP, OIL, ROSE, "x"]);
  assert.deepEqual(sortProducts(s.products, "price_desc", s).map((p) => p.id), [ROSE, OIL, SOAP, "x"]);
  assert.deepEqual(sortProducts(s.products, "featured", s).map((p) => p.id), [ROSE, OIL, SOAP, "x"]);
});

test("sections follow her order and drop what is empty", () => {
  const sections = storeSections(store());
  assert.deepEqual(sections.map((x) => x.key), ["picks", "routine:r1", "collection:c1", "offers", "category:cat2", "category:cat1"]);
  assert.deepEqual(sections.find((x) => x.key === "offers")!.ids, [OIL, SOAP]);
  // A product with only one of NatureCare's other offers (here free delivery) belongs in «العروض» too; an ended one not.
  const delivered = store();
  delivered.products[0] = { ...delivered.products[0], deals: [{ id: "dl", kind: "delivery", title: "توصيل مجاني", ends_at: null }] };
  assert.deepEqual(storeSections(delivered).find((x) => x.key === "offers")!.ids, [ROSE, OIL, SOAP]);
  delivered.products[0] = { ...delivered.products[0], deals: [{ id: "dl", kind: "delivery", title: "توصيل مجاني", ends_at: "2020-01-01T00:00:00Z" }] };
  assert.deepEqual(storeSections(delivered).find((x) => x.key === "offers")!.ids, [OIL, SOAP]);
  const thin = storeSections(store({ routines: [{ id: "r2", name: "خطوة", steps: [{ product_id: ROSE, label: "" }, { product_id: "gone", label: "" }] }], picks: [] }));
  assert.ok(!thin.some((x) => x.kind === "routines"), "a routine left with one step is not drawn");
  assert.ok(!thin.some((x) => x.key === "picks"));
});

test("a card's picture is the chosen option's when it has one", () => {
  const rose = store().products[0];
  assert.equal(pictureOf(rose), "https://img/rose.jpg");
  assert.equal(pictureOf(rose, rose.options[0]), "https://img/red.jpg");
  assert.equal(pictureOf(rose, rose.options[1]), "https://img/rose.jpg");
});

test("a card draws the small copy of a picture when there is one", () => {
  const rose = store().products[0];
  assert.equal(pictureOf({ ...rose, media: [{ kind: "image", url: "https://img/large.jpg", thumb: "https://img/small.webp" }] }), "https://img/small.webp");
  assert.equal(pictureOf({ ...rose, media: [{ kind: "image", url: "https://img/large.jpg", thumb: "" }] }), "https://img/large.jpg");
});
