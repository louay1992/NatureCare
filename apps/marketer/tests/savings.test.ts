// «توفير الزبونة بالعروض» (owner, 8 December 2026): the customer's usual price of every piece she receives, less what
// she pays for them after the offers, before the fees; one rule for the cart (src/live/storefront/savings.ts, from the
// catalogue) and the review (the server's quote, as tests/offers-deals.test.cjs and the 20261207050000 quotes shape it).
import { test } from "node:test";
import assert from "node:assert/strict";
import { customerSavings } from "../../../packages/naturecare-ui/src/savings.ts";
import { cartSavingLines, catalogRegular, quoteSavings } from "../src/live/storefront/savings.ts";
import type { Catalog, Item, Product } from "../src/live/model.ts";

const NOW = Date.parse("2026-12-08T10:00:00Z");
const product = (over: Partial<Product> = {}): Product => ({
  id: "keto", name: "كيتو سمارت", category_id: "c", description: "", price: 100000, max_profit: 20000, max_order_qty: null, media: [], ...over,
});
const free = (over: Record<string, unknown> = {}) => ({ id: "f1", kind: "bundle", title: "1+1 كيتو", description: "", buy_qty: 1, get_qty: 1,
  gift_product_id: "keto", gift_name: "كيتو سمارت", starts_at: "2026-12-01T00:00:00Z", ends_at: null, max_per_order: null, remaining: null, ...over });
const discount = (value: number, type: "amount" | "percent" = "amount") => ({ id: "d-" + value, kind: "discount", title: "خصم الكبسولات", description: "",
  discount_type: type, discount_value: value, ends_at: null, max_per_order: null, remaining: null });
const catalog = (products: Product[], extra: Partial<Catalog> = {}): Catalog => ({ categories: [], provinces: [], areas: [], products, ...extra });
const item = (product_id: string, qty: number, profit = 0, extra: Partial<Item> = {}): Item => ({ product_id, qty, profit, ...extra });

// The case in the owner's picture: «كيتو سمارت» 1+1 (one free piece, usual price 100,000) and the capsules 210 off.
const shop = catalog([
  product({ free_offer: free() as never }),
  product({ id: "caps", name: "كبسولات ماي ليزا", price: 3045, regular_price: 3255, offer: discount(210) as never }),
]);
// The server's quote for the same cart (paid 1+1 piece at its usual price, the free piece at 0 with a regular price of 0).
const keto = { id: "f1", kind: "bundle", title: "1+1 كيتو", buy_qty: 1, get_qty: 1, gift_product_id: "keto" };
const quoted = [
  { product_id: "keto", qty: 1, unit_price: 100000, offer: { ...keto, role: "paid", regular_unit_price: 100000 } },
  { product_id: "caps", qty: 1, unit_price: 3045, offer: { id: "d-210", kind: "discount", role: "discount", regular_unit_price: 3255 } },
  { product_id: "keto", qty: 1, unit_price: 0, offer: { ...keto, role: "free", for_product: "keto", regular_unit_price: 0 } },
];

test("a free piece of 1+1 and a discount on another product save 100,210 in the cart and in the review alike", () => {
  const cart = [item("keto", 1), item("caps", 1)];
  assert.equal(customerSavings(cartSavingLines(cart, shop, NOW), { regularOf: catalogRegular(shop, NOW) }), 100210, "the cart");
  assert.equal(quoteSavings({ items: quoted, discount: 0 }, shop, NOW), 100210, "the review");
  // Before this fix the review counted the discount alone: the free piece arrives at 0 with a regular price of 0.
  assert.equal(customerSavings(quoted.filter((l) => l.offer.role !== "free")), 210);
});

test("each benefit counts once: the paid piece of 1+1 saves nothing, the free piece once, whatever the offer's details say", () => {
  const twice = [...quoted.slice(0, 2), { ...quoted[2], offer: { ...quoted[2].offer, regular_unit_price: 100000 } }];
  assert.equal(customerSavings(twice), 100210, "a free line that also names its value is still one benefit");
  assert.equal(customerSavings(quoted.slice(0, 1)), 0, "the paid piece sells at its usual price");
});

test("her profit is part of the customer's usual price: the free piece is worth what the customer pays for one", () => {
  const cart = [item("keto", 1, 5000)];
  const lines = cartSavingLines(cart, shop, NOW);
  assert.equal(customerSavings(lines), 105000);
  const review = [{ ...quoted[0], unit_price: 105000, offer: { ...quoted[0].offer, regular_unit_price: 105000 } }, quoted[2]];
  assert.equal(quoteSavings({ items: review }, shop, NOW), 105000);
});

test("2+1, repeated groups within the per-order limit, a lower quantity and a removed offer", () => {
  const two = catalog([product({ free_offer: free({ buy_qty: 2, title: "2+1" }) as never })]);
  const at = (qty: number, extra: Partial<Item> = {}) => customerSavings(cartSavingLines([item("keto", qty, 0, extra)], two, NOW));
  assert.equal(at(1), 0, "below the condition nothing is free");
  assert.equal(at(2), 100000, "two paid, one free");
  assert.equal(at(4), 200000, "the offer repeats with every whole group");
  assert.equal(at(4, { offer: false }), 0, "«إزالة العرض»: no free piece, no saving");
  const capped = catalog([product({ free_offer: free({ max_per_order: 1 }) as never })]);
  assert.equal(customerSavings(cartSavingLines([item("keto", 5)], capped, NOW)), 100000, "the per-order limit holds");
});

test("a gift product with a discount on the product that brings it: both benefits, the gift at its catalogue price", () => {
  const gifts = catalog([
    product({ id: "oil", name: "زيت", price: 40000, regular_price: 50000, offer: discount(20, "percent") as never,
      free_offer: free({ id: "g1", kind: "gift", title: "هدية مع الزيت", buy_qty: 2, gift_product_id: "rose", gift_name: "ماء الورد" }) as never }),
    product({ id: "rose", name: "ماء الورد", price: 15000 }),
  ]);
  const cart = customerSavings(cartSavingLines([item("oil", 2)], gifts, NOW), { regularOf: catalogRegular(gifts, NOW) });
  assert.equal(cart, 2 * 10000 + 15000);
  const review = [
    { product_id: "oil", qty: 2, unit_price: 40000, offer: { id: "d", kind: "discount", role: "discount", regular_unit_price: 50000 } },
    { product_id: "rose", qty: 1, unit_price: 0, offer: { id: "g1", kind: "gift", role: "free", for_product: "oil", regular_unit_price: 0 } },
  ];
  assert.equal(quoteSavings({ items: review }, gifts, NOW), cart);
});

test("half price and a bundle count their own reduced pieces once, as the server prices them", () => {
  const deals = catalog([
    product({ id: "rose", price: 110, deal_offer: { kind: "multibuy", id: "m", title: "2+1 نصف", description: "", buy_qty: 2, get_qty: 1, discount_value: 50, ends_at: null,
      max_per_order: null, remaining: null } }),
    product({ id: "oil", price: 55 }),
  ], { combos: [{ id: "cb", title: "باقة", description: "", price: 176, regular_price: 220, ends_at: null, remaining: null,
    parts: [{ product_id: "rose", name: "ورد", image: null, qty: 1, price: 88, regular_price: 110 }, { product_id: "oil", name: "زيت", image: null, qty: 2, price: 44, regular_price: 55 }] }] });
  const cart = customerSavings(cartSavingLines([item("rose", 4, 5), item("oil", 2, 1)], deals, NOW));
  // The server's quote for the same cart (tests/offers-deals.test.cjs): one set of the bundle, then 2+1 on three roses.
  const review = [
    { product_id: "rose", qty: 2, unit_price: 115, offer: { kind: "multibuy", role: "paid", regular_unit_price: 115 } },
    { product_id: "rose", qty: 1, unit_price: 60, offer: { kind: "multibuy", role: "half", regular_unit_price: 115 } },
    { product_id: "rose", qty: 1, unit_price: 93, offer: { kind: "combo", role: "combo", regular_unit_price: 115 } },
    { product_id: "oil", qty: 2, unit_price: 45, offer: { kind: "combo", role: "combo", regular_unit_price: 56 } },
  ];
  assert.equal(quoteSavings({ items: review }, deals, NOW), 55 + 22 + 22, "the half piece 55, the bundle 44 in its parts' prices");
  assert.equal(cart, 99, "the cart says the same");
});

test("a team multibuy uses the server's whole price per reduced option, then adds the personal profit once", () => {
  const deal = { kind: "multibuy", id: "m", title: "2+1 نصف", buy_qty: 2, get_qty: 1, discount_value: 50 };
  const rose = product({ id: "rose", price: 111, deal_offer: { ...deal, team_price: 55 } });
  const options = [{ ...rose, option_value: "صغير" }, { ...rose, id: "large", option_value: "كبير", deal_offer: { ...deal, team_price: 56 } }];
  const shop = catalog([{ ...rose, family: { id: "rose", name: "ورد", option_name: "الحجم" }, options }]);
  const cart = [item("rose", 6, 3.25), item("large", 3, 5)];
  const lines = cartSavingLines(cart, shop, NOW);
  assert.deepEqual(lines.map(l => [l.product_id, l.qty, l.unit_price]), [
    ["rose", 4, 114.25], ["rose", 2, 58.25], ["large", 2, 116], ["large", 1, 61],
  ]);
  assert.equal(customerSavings(lines), 167);
  assert.equal(customerSavings(cartSavingLines([item("rose", 6, 3.25, { offer: false })], shop, NOW)), 0);
  assert.equal(customerSavings(cartSavingLines([item("rose", 2)], shop, NOW)), 0);

  // Supervisor personal sales have no team_price. Ignore malformed amounts on a cached offer too.
  for (const team_price of [undefined, null, 0, -1, 41.5, "invalid"]) {
    const personal = catalog([{ ...rose, deal_offer: { ...deal, team_price } }]);
    assert.equal(cartSavingLines([item("rose", 3, 3.25)], personal, NOW)[1].unit_price, 58.75);
  }
});

test("the basket tier's order discount counts, its free delivery does not; a gift dropped from the quote saves nothing", () => {
  assert.equal(quoteSavings({ items: quoted, discount: 5000, delivery_discount: 25000 }, shop, NOW), 105210);
  const basketGift = { product_id: "caps", qty: 1, unit_price: 0, offer: { kind: "basket", role: "free", regular_unit_price: 0 } };
  const plain = [{ product_id: "keto", qty: 2, unit_price: 100000, offer: { kind: "basket", role: "basket", regular_unit_price: 100000 } }];
  assert.equal(quoteSavings({ items: [...plain, basketGift] }, shop, NOW), 3255, "the basket gift at its usual price (the catalogue's, the product sells in no line)");
  assert.equal(quoteSavings({ items: plain }, shop, NOW), 0, "once the order no longer earns the gift");
});
