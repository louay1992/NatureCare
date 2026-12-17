import { test } from "node:test";
import assert from "node:assert/strict";
import { cardPrice, dealLine, liveDeals, optionPrice, pictureOf, searchProducts, sortProducts, storeSections, type StoreDeal } from "../src/model.ts";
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
  assert.deepEqual(cardPrice(s, byId(OIL)), { price: 52.2, was: 58, offer: "خصم 10%" }, "her discount");
  assert.deepEqual(cardPrice(s, byId(SOAP)), { price: 30, was: 40, offer: "عرض" }, "NatureCare's offer");
  assert.deepEqual(cardPrice(s, byId(ROSE)), { price: 115, was: null, offer: null });
  const ended = store({ offers: [{ ...s.offers[0], ends_at: "2020-01-01T00:00:00Z" }] });
  assert.equal(cardPrice(ended, byId(OIL)).price, 58, "an offer that ended no longer cuts");
  assert.equal(optionPrice(s, byId(ROSE), byId(ROSE).options[1]), 120);
});

test("a card names NatureCare's other offers when nothing else does, and the product page explains each", () => {
  const s = store();
  const rose = s.products.find((p) => p.id === ROSE)!;
  const withDeals = (deals: StoreDeal[]) => ({ ...rose, deals });
  const bundle: StoreDeal = { id: "b", kind: "bundle", title: "1+1 الورد", buy_qty: 1, get_qty: 1, gift_name: "ورد" };
  const gift: StoreDeal = { id: "g", kind: "gift", title: "هدية", buy_qty: 2, get_qty: 1, gift_name: "صابون" };
  const third: StoreDeal = { id: "m", kind: "multibuy", title: "الثالثة بنصف السعر", buy_qty: 2, get_qty: 1, discount_value: 50 };
  const free: StoreDeal = { id: "d", kind: "delivery", title: "توصيل مجاني مع الورد" };
  assert.deepEqual(cardPrice(s, withDeals([bundle, free])), { price: 115, was: null, offer: "1+1" });
  assert.equal(cardPrice(s, withDeals([gift])).offer, "هدية");
  assert.equal(cardPrice(s, withDeals([third])).offer, "2+1 بخصم 50%");
  assert.equal(cardPrice(s, withDeals([free])).offer, "توصيل مجاني");
  const ended = { ...free, ends_at: "2020-01-01T00:00:00Z" };
  assert.equal(cardPrice(s, withDeals([ended])).offer, null, "an offer that ended is not named");
  // Her own discount keeps the card's label; the page still lists NatureCare's.
  const oil = { ...s.products.find((p) => p.id === OIL)!, deals: [free] };
  assert.equal(cardPrice(s, oil).offer, "خصم 10%");
  assert.deepEqual([bundle, gift, third, free, ended].map((d) => dealLine(d)),
    ["قطعة مجانية مع كل قطعة", "صابون هدية مع كل 2", "اشترِ 2 والقطعة التالية بخصم 50%", "توصيل مجاني لطلبك مع هذا المنتج", "توصيل مجاني لطلبك مع هذا المنتج"]);
  assert.deepEqual(liveDeals(withDeals([bundle, ended])).map((d) => d.id), ["b"]);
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
