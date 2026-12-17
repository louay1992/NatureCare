// «معرض الزبائن», phase 3 of its rebuild (decisions ق16–ق20): her own offers and NatureCare's in her showcase. The kit
// mirrors the server's check so she sees what an offer leaves her while she writes it; the server's check, returned with
// every save, is what publishing follows.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Catalog, Product } from "../src/live/model.ts";
import { showcaseGallery } from "../src/live/showcase/showcaseGalleryModel.ts";
import {
  SHOWCASE_LIMITS, budgetProblem, freePieceNeed, giftBudget, giftChoices, holdingOffers, newOfferId, profitProblem, offerLine, offerStatus, offerTitle, offersOf, previewOffer, removeOffer,
  saveOffer, summaryLines, toggleCompanyOffer,
  type ShowcaseCompanyOffer, type ShowcaseDraft, type ShowcaseLine, type ShowcaseOffer, type ShowcaseOfferCheck,
} from "../../../packages/naturecare-ui/src/showcase.ts";

const line = (id: string, price: number, profit: number | null, extra: Partial<ShowcaseLine> = {}): ShowcaseLine => ({
  id, category_id: "c1", status: profit == null ? "no_profit" : "ready", live: false, price, max_profit: 22, profit,
  customer_price: profit == null ? null : price + profit, published_profit: null, live_price: null, offer: false, skus: [], ...extra,
});
const draft = (extra: Partial<ShowcaseDraft> = {}): ShowcaseDraft => ({
  identity: { display_name: "معرض ميرا", bio: "", welcome: "", cover: "leaf", reply_hours: {} },
  picks: [], hidden: [], collections: [], category_order: [], sections: ["picks", "collections", "offers", "categories"], pins: [],
  offers: [], hidden_offers: [], ...extra,
});
const names: Record<string, string> = { rose: "ماء الورد", oil: "زيت الأرغان" };
const name = (id: string) => names[id] ?? id;
const money = (n: number) => `${n.toLocaleString("en-US")} ل.س`;
const r_title = (view: { rails: { id?: string; title: string }[] }, id: string) => view.rails.find((r) => r.id === id)?.title;
const discount = (extra: Partial<ShowcaseOffer> = {}): ShowcaseOffer =>
  ({ id: "o-1", kind: "discount", product_id: "rose", discount_type: "amount", discount_value: 5, ends_at: null, ...extra });

test("each offer is named the way her customer reads it", () => {
  assert.equal(offerTitle(discount({ discount_type: "percent", discount_value: 10 }), name, money), "خصم 10%");
  assert.equal(offerTitle(discount({ discount_value: 5000 }), name, money), "خصم 5,000 ل.س");
  assert.equal(offerTitle({ id: "o", kind: "bundle", product_id: "rose", buy_qty: 2, ends_at: null }, name, money), "2+1");
  assert.equal(offerTitle({ id: "o", kind: "gift", product_id: "rose", buy_qty: 1, gift_product_id: "oil", ends_at: null }, name, money), "هدية");
  assert.equal(offerLine({ id: "o", kind: "bundle", product_id: "rose", buy_qty: 1, ends_at: null }, name), "قطعة مجانية مع كل قطعة");
  assert.equal(offerLine({ id: "o", kind: "bundle", product_id: "rose", buy_qty: 3, ends_at: null }, name), "قطعة مجانية مع كل 3 قطع");
  assert.equal(offerLine({ id: "o", kind: "gift", product_id: "rose", buy_qty: 2, gift_product_id: "oil", ends_at: null }, name),
    "زيت الأرغان هدية مع كل قطعتين");
});

test("the preview mirrors the server: a discount comes out of her profit, deeper than it is refused", () => {
  const rose = line("rose", 110, 10);
  assert.deepEqual(previewOffer(discount(), rose), { id: "o-1", kind: "discount", product_id: "rose", customer_price: 120, profit: 10,
    offer_price: 115, profit_after: 5, status: "ok" });
  assert.equal(previewOffer(discount({ discount_value: 15 }), rose).status, "too_deep");
  assert.equal(previewOffer(discount({ discount_type: "percent", discount_value: 5 }), rose).offer_price, 114);
  // An option she sells under its own price makes the whole discount too deep.
  const family = line("rose", 110, 10, { skus: [
    { id: "a", price: 110, max_profit: 22, profit: 10, customer_price: 120, published_profit: null, live_price: null, ok: true, live: false },
    { id: "b", price: 110, max_profit: 22, profit: 3, customer_price: 113, published_profit: null, live_price: null, ok: true, live: false }] });
  assert.equal(previewOffer(discount(), family).status, "too_deep");
});

test("a free piece costs her its company price out of her profit in the same order", () => {
  const rose = line("rose", 110, 10), oil = line("oil", 44, 4);
  const deal = previewOffer({ id: "o", kind: "bundle", product_id: "rose", buy_qty: 1, ends_at: null }, rose);
  // The owner (17 December 2026): no offer of hers may leave her below zero, a free piece no more than a gift.
  assert.deepEqual([deal.status, deal.pieces, deal.offer_price, deal.free_cost, deal.profit_after], ["free_over_profit", 2, 120, 110, -100]);
  assert.equal(offerStatus("free_over_profit").meaning, "problem");
  // What a free piece needs: her profit on the paid pieces at least its company price; above her ceiling, never.
  assert.deepEqual(freePieceNeed(line("rose", 110, 10), 3), { need: 37, possible: false });
  assert.deepEqual(freePieceNeed(line("rose", 60, 10, { max_profit: 30 }), 2), { need: 30, possible: true });
  const gift = previewOffer({ id: "o", kind: "gift", product_id: "rose", buy_qty: 2, gift_product_id: "oil", ends_at: null }, rose, oil);
  // The owner (17 December 2026): a gift dearer than her profit on the paid pieces is never offered.
  assert.deepEqual([gift.status, gift.pieces, gift.offer_price, gift.free_cost, gift.profit_after], ["gift_over_profit", 3, 240, 44, -24]);
  assert.equal(offerStatus("gift_over_profit").meaning, "problem");
  const generous = previewOffer({ id: "o", kind: "gift", product_id: "rose", buy_qty: 3, gift_product_id: "oil", ends_at: null },
    line("rose", 110, 20), oil);
  assert.deepEqual([generous.status, generous.profit_after], ["ok", 16]);
});

test("a gift stays within a budget she sets from her profit on the paid pieces, and only gifts within it are offered", () => {
  const rose = line("rose", 110, 20);
  const lines = [rose, line("oil", 44, 4), line("soap", 30, null), line("cream", 61, 5),
    line("family", 20, 3, { skus: [{ id: "f1" }, { id: "f2" }] as unknown as ShowcaseLine["skus"] })];
  // Her profit on one rose is 20; with every three roses, 60.
  assert.equal(giftBudget(rose, 1), 20);
  assert.equal(giftBudget(rose, 3), 60);
  assert.equal(giftBudget(line("rose", 110, null), 2), null);
  // Within 60: the dearest first; not the rose itself, nor a product with options, nor one above the budget.
  assert.deepEqual(giftChoices(lines, "rose", 60).map((l) => l.id), ["oil", "soap"]);
  assert.deepEqual(giftChoices(lines, "rose", 61).map((l) => l.id), ["cream", "oil", "soap"]);
  assert.deepEqual(giftChoices(lines, "rose", 10), []);
  // What she types for a budget: a whole amount, above zero, within her profit on the paid pieces.
  assert.deepEqual([budgetProblem("", 60), budgetProblem("0", 60), budgetProblem("61", 60), budgetProblem("45", 60)],
    ["اكتبي ميزانية الهدية", "الميزانية أكبر من صفر", "الميزانية أكبر من ربحكِ على القطع المدفوعة (60)", ""]);
  // Her profit typed in the editor: a whole amount, above zero, at most her ceiling on the product.
  assert.deepEqual([profitProblem("", rose), profitProblem("0", rose), profitProblem("23", rose), profitProblem("22", rose)],
    ["اكتبي ربحكِ في القطعة", "الربح أكبر من صفر", "أقصى ربح لكِ على هذا المنتج 22", ""]);
});

test("an offer waits for its product and ends on its date", () => {
  assert.equal(previewOffer(discount({ product_id: "oil" }), line("oil", 44, null)).status, "not_visible");
  assert.equal(previewOffer(discount({ ends_at: "2020-01-01T00:00:00Z" }), line("rose", 110, 10)).status, "ended");
});

test("every status tells her what it means and what to do", () => {
  for (const status of ["ok", "needs_order_profit", "too_deep", "gift_over_profit", "free_over_profit", "not_visible", "ended"] as const) {
    const badge = offerStatus(status);
    assert.ok(badge.label && badge.hint, status);
  }
  assert.equal(offerStatus("ok").meaning, "done");
  assert.equal(offerStatus("too_deep").meaning, "problem");
});

test("she adds, edits and removes her offers; one per product and twelve at most", () => {
  const first = saveOffer(draft(), discount());
  assert.equal(first.refused, undefined);
  assert.deepEqual(offersOf(first.draft).map((o) => o.id), ["o-1"]);
  const edited = saveOffer(first.draft, discount({ discount_value: 7 }));
  assert.equal(offersOf(edited.draft)[0].discount_value, 7);
  assert.match(saveOffer(first.draft, discount({ id: "o-2" })).refused ?? "", /عرض واحد منكِ لكل منتج/);
  const full = draft({ offers: Array.from({ length: SHOWCASE_LIMITS.offers }, (_, i) => discount({ id: "o" + i, product_id: "p" + i })) });
  assert.match(saveOffer(full, discount({ id: "new", product_id: "new" })).refused ?? "", /12/);
  assert.deepEqual(offersOf(removeOffer(first.draft, "o-1")), []);
  assert.deepEqual(offersOf({ ...draft(), offers: undefined }), []);
});

test("an offer's id is made for her, never typed", () => {
  const id = newOfferId(["o-a"], 1765800000000, 0.5);
  assert.match(id, /^[a-z0-9-]{1,40}$/);
  assert.notEqual(newOfferId([id], 1765800000000, 0.5), id);
});

test("she hides a NatureCare offer unless the administration shows it everywhere", () => {
  const company = (everywhere: boolean): ShowcaseCompanyOffer =>
    ({ id: "n-1", title: "خصم الزيت", kind: "discount", product_ids: ["oil"], everywhere, hidden: false });
  const hidden = toggleCompanyOffer(draft(), company(false));
  assert.deepEqual(hidden.draft.hidden_offers, ["n-1"]);
  assert.deepEqual(toggleCompanyOffer(hidden.draft, company(false)).draft.hidden_offers, []);
  assert.match(toggleCompanyOffer(draft(), company(true)).refused ?? "", /عند الجميع/);
});

test("only her offers that hold reach her customers", () => {
  const offers = [discount(), discount({ id: "o-2", product_id: "oil" })];
  const checks: ShowcaseOfferCheck[] = [
    { id: "o-1", kind: "discount", product_id: "rose", customer_price: 120, profit: 10, status: "ok" },
    { id: "o-2", kind: "discount", product_id: "oil", customer_price: null, profit: null, status: "not_visible" }];
  assert.deepEqual(holdingOffers(draft({ offers }), checks).map((o) => o.id), ["o-1"]);
});

test("the review names each offer kept back and why", () => {
  const lines = summaryLines({ identity: [], published: [], prices: [], withdrawn: [], arrangement: false, unpublished: 0,
    offers_blocked: [{ id: "o-2", status: "not_visible" }] }, name, money, (id) => (id === "o-2" ? "خصم 5 على زيت الأرغان" : id));
  const blocked = lines.find((l) => l.key === "offers_blocked");
  assert.equal(blocked?.title, "عرض واحد لن يظهر");
  assert.equal(blocked?.detail, "خصم 5 على زيت الأرغان · المنتج غير ظاهر");
  assert.equal(blocked?.meaning, "attention");
});

test("her customers see her offer on the card, and not a NatureCare offer she hid", () => {
  const product = (id: string, price: number, regular?: number): Product => ({ id, name: names[id], price, regular_price: regular,
    category_id: "c1", images: [], offer: regular ? { id: "n-1", kind: "discount", title: "خصم الزيت" } : null } as unknown as Product);
  const catalog = { products: [product("rose", 110), product("oil", 40, 50)], categories: [{ id: "c1", name: "عناية" }], collections: [] } as unknown as Catalog;
  const lines = [line("rose", 110, 10), line("oil", 44, 4, { offer: true })];
  const offers = [discount()];
  const checks: ShowcaseOfferCheck[] = [{ id: "o-1", kind: "discount", product_id: "rose", customer_price: 120, profit: 10, status: "ok" }];
  const company: ShowcaseCompanyOffer[] = [{ id: "n-1", title: "خصم الزيت", kind: "discount", product_ids: ["oil"], everywhere: false, hidden: true }];
  const view = showcaseGallery(catalog, lines, draft({ offers, hidden_offers: ["n-1"] }), "customer", "all", false,
    { checks, company, name });
  assert.equal(view.tiles.get("rose")?.lines.amount, "115 ل.س");
  assert.equal(view.tiles.get("rose")?.lines.note, "خصم 5 ل.س · بدلاً من 120 ل.س");
  assert.equal(view.tiles.get("oil")?.lines.note, "");
  assert.equal(view.home.products.find((p) => p.id === "oil")?.offer, null);
  assert.equal(view.home.products.find((p) => p.id === "rose")?.price, 115);
  assert.deepEqual(view.rails.find((r) => r.id === "offers")?.items.map((p) => [p.id, r_title(view, "offers")]), [["rose", "عروضي"]]);
});
