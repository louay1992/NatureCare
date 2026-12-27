import assert from "node:assert/strict";
import test from "node:test";
import { readStorefrontOptions } from "../src/live/storefront/preferences.ts";
import { storefrontFields } from "../src/live/storefront/draftFields.ts";
import { campaignsCount, productsCount } from "../src/live/invest/labels.ts";
import { campaignStanding, matchingProducts, productStanding } from "../src/live/invest/gallery.ts";
import type { Campaign, InvestProduct } from "../src/live/invest/types.ts";

const product: InvestProduct = {
  product_id: "prod-argan", name: "كريم الأرغان المغربي", image: null, category: "العناية بالبشرة", terms_id: "t1", terms_version: 3,
  unit_cost: 60000, unit_profit: 9000, min_pieces: 2, max_pieces: 20, my_open_pieces: 0, cap_remaining: 20, fundable: 12, can_invest: true,
  reason: null, team_policy: "exclude", warehouses: ["مستودع دمشق"],
};
const campaign: Campaign = {
  id: "cmp-1", campaign_no: 7, reference: "NC-CMP-7", title: "دفعة مجموعة العناية لموسم الشتاء", note: null, status: "open", status_label: "الاكتتاب مفتوح",
  product: { id: "prod-rose", name: "ماء الورد", image: null }, currency: "ل.س", batch_qty: 60, shares_total: 60, share_price: 25000, unit_cost: 20000,
  unit_profit: 5000, min_shares: 1, max_shares: 10, subscribed_shares: 18, remaining_shares: 42, my_shares: 0, opens_at: null, closes_at: null,
  activated_at: null, closed_at: null, sold_units: 0, settled_units: 0, revision: 1,
};

test("the investment screens open with the cards for a new account and for one with no saved choice", () => {
  assert.equal(readStorefrontOptions().investLayout, "cards");
  assert.equal(readStorefrontOptions({}).investLayout, "cards");
  // Saved before this release: every other preference, the rewards' view included, but not this one.
  assert.equal(readStorefrontOptions({ rewardsLayout: "list", orderDensity: "detailed" }).investLayout, "cards");
  assert.equal(readStorefrontOptions({ investLayout: "list" }).investLayout, "list");
  // Each surface keeps its own choice.
  assert.equal(readStorefrontOptions({ investLayout: "list" }).rewardsLayout, "cards");
  assert.equal(readStorefrontOptions({ investLayout: "grid" as never }).investLayout, "cards");
});

test("the investment view reads in «مراجعة التغييرات» under its own name", () => {
  const field = storefrontFields([]).find((one) => one.key === "investLayout");
  assert.ok(field, "the preferences list the investment view");
  assert.equal(field.label, "طريقة عرض الاستثمار");
  assert.equal(field.show(readStorefrontOptions({ investLayout: "list" })), "قائمة");
  assert.equal(field.show(readStorefrontOptions()), "بطاقات");
});

test("the toggle counts products and opportunities in Arabic, with Latin digits", () => {
  assert.equal(productsCount(1), "منتج واحد");
  assert.equal(productsCount(3), "3 منتجات");
  assert.equal(campaignsCount(1), "فرصة واحدة");
  assert.equal(campaignsCount(2), "فرصتان");
  assert.equal(campaignsCount(3), "3 فرص");
  assert.equal(campaignsCount(10), "10 فرص");
  assert.equal(campaignsCount(11), "11 فرصة");
  assert.equal(campaignsCount(103), "103 فرص");
});

test("Arabic search matches the investment catalogue in server order and preserves the exact terms", () => {
  const products = [product, { ...product, name: "جيل Aloe Vera", product_id: "gel" }];
  assert.equal(matchingProducts(products, "  "), products);
  assert.deepEqual(matchingProducts(products, "الارغَان"), [product]);
  assert.deepEqual(matchingProducts(products, "aloe"), [products[1]]);
  assert.deepEqual(matchingProducts(products, "العنايه بالبشره"), products);
  assert.deepEqual(matchingProducts(products, product.product_id), []);
});

test("a product card says how many pieces she can fund now, or why not, in the server's words", () => {
  assert.deepEqual(productStanding(product), { text: "يمكنكِ تمويل 12 قطعة", tone: "success" });
  // Her own cap bounds it: the card says what she can take, and never reads as the stock the list and the details call
  // «المتاح للتمويل الآن».
  assert.deepEqual(productStanding({ ...product, cap_remaining: 5 }), { text: "يمكنكِ تمويل 5 قطع", tone: "success" });
  assert.deepEqual(productStanding({ ...product, fundable: 0, can_invest: false, reason: "لا مخزون متاح للتمويل الآن" }), { text: "لا مخزون متاح للتمويل الآن", tone: "warning" });
  assert.deepEqual(productStanding({ ...product, fundable: 1 }), { text: "غير متاح للمشاركة الآن", tone: "warning" }, "less than the minimum is not fundable");
  assert.deepEqual(productStanding({ ...product, my_open_pieces: 4 }), { text: "يمكنكِ تمويل 12 قطعة", tone: "success" });
});

test("an opportunity card says her shares first, then what is left to subscribe", () => {
  assert.deepEqual(campaignStanding(campaign), { text: "متبقٍّ 42 حصة", tone: "success" });
  assert.deepEqual(campaignStanding({ ...campaign, my_shares: 3 }), { text: "لكِ 3 حصص", tone: "gold" });
  assert.deepEqual(campaignStanding({ ...campaign, remaining_shares: 0, subscribed_shares: 60 }), { text: "اكتملت الحصص", tone: "soft" });
  assert.deepEqual(campaignStanding({ ...campaign, status: "active" }), { text: "الاكتتاب مغلق", tone: "soft" });
  assert.deepEqual(campaignStanding({ ...campaign, status: "active", my_shares: 2 }), { text: "لكِ حصتان", tone: "gold" });
});
