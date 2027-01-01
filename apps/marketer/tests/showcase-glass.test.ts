import test from "node:test";
import assert from "node:assert/strict";
import type { Catalog, Product, ProductOption } from "../src/live/model.ts";
import type { ShowcaseDraft, ShowcaseLine, ShowcaseOffer, ShowcaseState } from "../../../packages/naturecare-ui/src/showcase.ts";
import { customerPreview } from "../src/live/showcase/customerPreview.ts";
import { displayCatalog, displayOptions, selectedPrice, publicPreviewKey, readCustomerThresholds } from "../src/live/showcase/customerDisplay.ts";
import { showcaseGallery } from "../src/live/showcase/showcaseGalleryModel.ts";

const now = Date.parse("2027-01-01T10:00:00Z");
const item = (id: string, extra: Partial<Product> = {}): Product => ({
  id, name: "كريم العناية / متوفر في دمشق", category_id: "face", unit: "٥٠ مل", max_order_qty: 10,
  price: 100, max_profit: 100, description: "", media: [{ kind: "image", url: "https://img.test/" + id }], ...extra,
});
const row = (id: string, edits: Partial<ShowcaseLine> = {}): ShowcaseLine => ({
  id, category_id: "face", status: "ready", live: true, price: 100, profit: 30, max_profit: 120, customer_price: 130,
  published_profit: 70, live_price: 170, offer: false, skus: [], ...edits,
});
const draft: ShowcaseDraft = {
  identity: { display_name: "ليلى", bio: "", welcome: "", cover: "leaf", reply_hours: {} }, hidden: [],
  picks: [], sections: ["picks", "routines", "collections", "offers", "categories"], category_order: [], collections: [],
};
const catalog = (products: Product[]): Catalog => ({
  products, provinces: [], areas: [], categories: [{ id: "face", name: "عناية" }], order_offers: [{ id: "seller-only" }],
});
const snapshot = (lines: ShowcaseLine[], edits: Partial<ShowcaseDraft> = {}) => ({
  products: lines, draft_revision: 6, draft: { ...draft, ...edits },
  offer_checks: edits.offers?.map(o => ({ ...o, status: "ok", profit_after: 13 })),
}) as unknown as ShowcaseState;
const project = (products: Product[], state: ShowcaseState) =>
  customerPreview(catalog(products), state, false, undefined, undefined, {}, undefined, undefined, now).store;

test("the first SKU can be rejected while cheaper sellable options remain. The editor still has all choices", () => {
  const option = (id: string, value: string, available: boolean): ProductOption => ({ ...item(id), option_value: value, available });
  const options = [option("a", "أسود", true), option("b", "بني", true), option("c", "أشقر", false)];
  const card = item("a", { family: { id: "tones", name: "عبوة ديكسي / غير متوفر", option_name: "اللون" }, options });
  const line = row("tones", { status: "partial", customer_price: null, skus: options.map((o, i) => ({
    id: o.id, price: 100, max_profit: 60, profit: i ? 30 : null, customer_price: [null, 145, 130][i], ok: i !== 0,
    live: false, published_profit: null, live_price: null,
  })) });
  const state = snapshot([line], { picks: ["tones", "a"] });
  const view = project([card], state);
  assert.deepEqual(view.picks, ["a"]);
  assert.deepEqual(view.products.map(p => [p.name, p.price, p.unit]), [["عبوة ديكسي", 130, "٥٠ مل"]]);
  assert.deepEqual(view.products[0].options.map(o => [o.value, o.price, o.available]), [["بني", 145, true], ["أشقر", 130, false]]);
  assert.equal(view.products[0].available, true);
  assert.equal(showcaseGallery(catalog([card]), [line], draft, "customer", "all", false).home.products[0].price, 130);
  assert.deepEqual(displayOptions(options, line, false).map(o => o.id), ["b", "c"]);
  assert.equal(displayOptions(options, line, true).length, 3);
  const discount: ShowcaseOffer = { id: "d", kind: "discount", discount_type: "percent", discount_value: 10, product_id: "tones", ends_at: null };
  assert.equal(selectedPrice(line, "a", discount), null);
  assert.equal(selectedPrice(line, "b", discount), 130.5);
  assert.equal(selectedPrice(line, "c", discount), 117);
  assert.equal(selectedPrice(line, "b"), 145);
  assert.equal(project([{ ...card, options: [options[0]] }], state).products.length, 0);
  assert.equal(displayCatalog(catalog([card])).products[0].options![1].name, "عبوة ديكسي · بني");
  assert.equal(card.family!.name, "عبوة ديكسي / غير متوفر");
  assert.equal(line.customer_price, null);
});

test("every company deal remains alongside her own qualified offer. No private term crosses the preview", () => {
  const base = { ends_at: null, title: "عرض", description: "", max_per_order: 8, remaining: 90 };
  const product = item("a", {
    regular_price: 120, offer: { ...base, id: "1", kind: "discount", discount_type: "amount", discount_value: 20 },
    free_offer: { ...base, id: "2", kind: "gift", buy_qty: 2, get_qty: 1, gift_product_id: "sample", gift_name: "عينة - متوفر" },
    deal_offer: { ...base, id: "3", kind: "multibuy", buy_qty: 2, get_qty: 1, discount_value: 50, team_price: 27 },
    delivery_offer: { ...base, id: "4", kind: "delivery" },
  });
  const own: ShowcaseOffer = { id: "own", kind: "bundle", product_id: "a", buy_qty: 2, ends_at: null };
  const state = snapshot([row("a", { offer: true })], { offers: [own] });
  const view = project([product], state);
  assert.deepEqual(view.products[0].deals.map(d => d.kind), ["gift", "multibuy", "delivery"]);
  assert.deepEqual([view.products[0].price, view.products[0].regular_price, view.products[0].offer?.id], [130, 150, "1"]);
  assert.deepEqual(view.offers.map(o => o.id), ["own"]);
  assert.doesNotMatch(JSON.stringify(view), /team_price|profit|sample|remaining|max_per_order|seller-only|متوفر/);
  state.draft.hidden_offers = ["1", "2", "3", "4"];
  state.company_offers = [{ id: "2", everywhere: true, product_ids: ["a"], kind: "gift", title: "عرض", hidden: false }];
  const masked = project([product], state).products[0];
  assert.equal(masked.offer, null);
  assert.equal(masked.regular_price, null);
  assert.deepEqual(masked.deals.map(d => d.id), ["2"]);
  state.draft.hidden_offers = [];
  const past = new Date(now - 1).toISOString();
  const ended = project([{ ...product, offer: { ...product.offer!, ends_at: past }, free_offer: { ...product.free_offer!, remaining: 0 },
    deal_offer: { ...base, kind: "multibuy", id: "3", remaining: 0, buy_qty: 2, get_qty: 1, discount_value: 50 },
    delivery_offer: { ...base, id: "4", ends_at: past } }], state).products[0];
  assert.equal(ended.offer, null);
  assert.deepEqual(ended.deals, []);
});

test("draft copies, expired or paused offers and missing gifts cannot displace valid offers after an edit", () => {
  const offer: ShowcaseOffer = { id: "o", product_id: "a", kind: "gift", gift_product_id: "b", buy_qty: 2, ends_at: null };
  const rows = [row("a"), row("b")];
  const cards = [item("a"), item("b")];
  for (const edit of [{ paused: true as const }, { draft: true as const }, { ends_at: new Date(now).toISOString() }]) {
    assert.equal(project(cards, snapshot(rows, { offers: [{ ...offer, ...edit }] })).offers.length, 0);
  }
  assert.equal(project(cards, snapshot(rows, { offers: [offer], hidden: ["b"] })).offers.length, 0);
  assert.equal(project(cards, snapshot(rows, { offers: [offer] })).offers[0].gift_product_id, "b");
  const scoped = snapshot(rows, { offers: [offer] });
  scoped.offer_checks![0].status = "gift_over_profit";
  assert.equal(project(cards, scoped).offers.length, 0);
});

test("draft banners, sections and links obey publish visibility and the Damascus window", () => {
  const ad = { id: "banner", type: "product" as const, dest: "a", title: "عناية", brand: "", button: "فتح", image: "oil" as const, x: 50, y: 50 };
  const state = snapshot([row("a"), row("b"), row("c")], {
    hidden: ["b"], studio: {
      cats: [{ id: "face", title: "عناية" }, { id: "orphan", title: "فارغ" }],
      sections: [{ id: "ok", title: "", style: "cards", products: ["b", "a"] }, { id: "empty", title: "", style: "cards", category: "orphan" }],
      ads: [ad, { ...ad, dest: "b" }, { ...ad, dest: "c" }, { ...ad, hide: true },
        { ...ad, start: "2027-01-01T13:01" }, { ...ad, end: "2027-01-01T13:00" }, { ...ad, type: "set", dest: "empty" }],
    },
  });
  const view = project([item("a"), item("b"), item("c", { available: false })], state);
  assert.deepEqual(view.studio?.ads.map(a => a.dest), ["a"]);
  assert.deepEqual(view.studio?.cats.map(a => a.id), ["face"]);
  assert.deepEqual(view.studio?.sections?.map(s => s.products), [["a"]]);
  assert.equal(view.products[1].available, false);
});

test("customer thresholds never use seller tiers or another store's answer, and paused showcases send no read", () => {
  const shop = { code: "ABC123", published_revision: 7, status: "active" as const };
  const key = publicPreviewKey(shop)!;
  assert.equal(key, "ABC123:7");
  assert.equal(publicPreviewKey({ ...shop, status: "paused" }), null);
  assert.equal(publicPreviewKey({ ...shop, published_revision: 0 }), null);
  const tier = { title: "توصيل مجاني", min: 2500, value: 0, kind: "none", free_delivery: true };
  const payload = { status: "open", store: { code: shop.code, revision: 7 }, thresholds: [{ ...tier, private: "seller-only" }] };
  for (const other of ["ABC123:8", "DIFF88:7"]) assert.equal(readCustomerThresholds(payload, other), undefined);
  assert.equal(readCustomerThresholds({ ...payload, status: "closed" }, key), undefined);
  assert.equal(readCustomerThresholds({ ...payload, thresholds: [{ ...tier, min: -5 }] }, key), undefined);
  const data = customerPreview(catalog([item("a")]), snapshot([row("a")]), false, undefined, undefined, {}, undefined, readCustomerThresholds(payload, key));
  assert.deepEqual(data.store.thresholds, [tier]);
  assert.doesNotMatch(JSON.stringify(data), /seller-only|ABC123/);
});
