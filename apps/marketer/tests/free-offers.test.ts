// Free-piece offers (docs/offers-free-pieces.ar.md, phase 5; server 20261207050000): the kit's shared rules (tag,
// terms, free pieces, hint, arrival message, limits, a line's role) and the storefront's cart rules (the predicted free
// line, the bundle's paid pieces sold normally at her price with her profit (owner, 7 December 2026), removing and
// restoring the offer, the quote's free lines, the offers that ended between the catalogue and the quote). Figures
// follow tests/offers-bundles.test.cjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deliveryPitch, discountPitch, freePitch, halfPitch, offerNudge } from "../../../packages/naturecare-ui/src/offerPitch.ts";
import {
  freeAddedMessage, freeCap, freeHint, freeLimitNote, freeLineNote, freeLinesOf, freeNext, freeOfferLabel, freeOfferSpoken, freePerOrderLabel,
  freePieces, freeRoleTag, freeTerms, giftPromptCopy, isFreeLine, liveFreeOffer, readFreeLineOffer, readFreeOffer, soldLines,
} from "../../../packages/naturecare-ui/src/freeOffer.ts";
import {
  cartFree, discountLines, endedFree, giftToAsk, keepOfferChoice, linePreview, productFree, quoteParts, removeOffer, restoreOffer,
} from "../src/live/storefront/freeOffers.ts";
import { editChanges, editDraft, editPayload, editTotals, freeEditLines, undoEdit } from "../src/live/storefront/orderEdit.ts";
import type { Catalog, Item, Order, Product } from "../src/live/model.ts";
import { cartSavingsOf } from "../src/live/storefront/savings.ts";

const LRI = "⁦", PDI = "⁩";
const bundle = (over: Record<string, unknown> = {}) => ({
  id: "f1", kind: "bundle", title: "1+1 ماء الورد", description: "", buy_qty: 1, get_qty: 1, gift_product_id: "rose", gift_name: "ماء الورد",
  starts_at: "2026-12-01T00:00:00Z", ends_at: null, max_per_order: null, remaining: null, ...over,
});
const gift = (over: Record<string, unknown> = {}) => ({
  id: "g1", kind: "gift", title: "ماء ورد هدية مع الزيت", description: "", buy_qty: 2, get_qty: 1, gift_product_id: "rose", gift_name: "ماء الورد",
  ends_at: null, max_per_order: null, remaining: null, ...over,
});
const product = (over: Partial<Product> = {}): Product => ({
  id: "rose", name: "ماء الورد", category_id: "c", description: "", price: 110, max_profit: 10, max_order_qty: null, media: [], ...over,
});

test("the catalogue's free offer is read whole, or not at all", () => {
  const offer = readFreeOffer(bundle({ buy_qty: "2" }))!;
  assert.deepEqual([offer.kind, offer.buy_qty, offer.get_qty, offer.gift_product_id], ["bundle", 2, 1, "rose"]);
  assert.equal("unit_price" in readFreeOffer(bundle({ unit_price: 100 }))!, false, "an older server's console price is not read: the paid pieces sell at her price");
  assert.equal(readFreeOffer(bundle({ kind: "discount" })), undefined);
  assert.equal(readFreeOffer(bundle({ buy_qty: 0 })), undefined);
  assert.equal(readFreeOffer(bundle({ get_qty: 1.5 })), undefined);
  assert.equal(readFreeOffer(gift({ gift_name: "" })), undefined, "a gift needs its product");
  assert.equal(readFreeOffer(null), undefined);
  assert.equal(readFreeOffer(bundle({ remaining: -1 }))!.remaining, null);
  const now = Date.parse("2026-12-07T10:00:00Z");
  assert.equal(liveFreeOffer(bundle({ ends_at: "2026-12-07T09:00:00Z" }), now), undefined, "an ended offer is not drawn");
  assert.equal(liveFreeOffer(bundle({ remaining: 0 }), now), undefined, "nor a spent one");
  assert.ok(liveFreeOffer(bundle({ ends_at: "2026-12-08T00:00:00Z" }), now));
});

test("the tag reads «1+1», «2+1» or «معه هدية», and the terms say at a glance what comes free (the owner, 17 December 2026)", () => {
  assert.equal(freeOfferLabel({ kind: "bundle", buy_qty: 1, get_qty: 1 }), `${LRI}1+1${PDI}`);
  assert.equal(freeOfferLabel({ kind: "bundle", buy_qty: 2, get_qty: 1 }), `${LRI}2+1${PDI}`);
  // «هدية» alone read as if the product itself were free: the tag says it comes with one.
  assert.equal(freeOfferLabel({ kind: "gift", buy_qty: 2, get_qty: 1 }), "معه هدية");
  assert.equal(freeTerms(readFreeOffer(bundle())!), "اشترِ قطعة وخذ الثانية مجاناً");
  assert.equal(freeTerms(readFreeOffer(bundle({ buy_qty: 2 }))!), "اشترِ قطعتين وخذ الثالثة مجاناً");
  assert.equal(freeTerms(readFreeOffer(bundle({ buy_qty: 3, get_qty: 2 }))!), "مع كل 3 قطع، قطعتان مجانيتان من المنتج نفسه");
  assert.equal(freeTerms(readFreeOffer(bundle({ buy_qty: 12, get_qty: 1 }))!), "مع كل 12 قطعة، قطعة مجانية من المنتج نفسه");
  assert.equal(freeTerms(readFreeOffer(gift())!), "مع كل قطعتين، «ماء الورد» هدية مجانية");
  assert.equal(freeTerms(readFreeOffer(gift({ buy_qty: 1, get_qty: 2 }))!), "مع كل قطعة، قطعتان من «ماء الورد» هدية مجانية");
  assert.equal(freeOfferSpoken(readFreeOffer(bundle({ buy_qty: 2 }))!), "عرض 2 زائد 1، اشترِ قطعتين وخذ الثالثة مجاناً");
  assert.equal(freeOfferSpoken(readFreeOffer(gift())!), "عرض هدية، مع كل قطعتين، «ماء الورد» هدية مجانية");
});

test("every offer kind has one tag and one line of terms a customer reads at a glance", () => {
  const money = (n: number) => `${n.toLocaleString("en-US")} ل.س`;
  assert.deepEqual(discountPitch({ discount_type: "percent", discount_value: 10 }, 5800, money),
    { label: "خصم 10%", spoken: "خصم 10%، وفّر 5,800 ل.س", terms: "وفّر 5,800 ل.س", icon: "percent", tone: "deal" });
  // An amount already says its figure (on the tag and in the struck price): its line says it holds on every piece.
  assert.deepEqual(discountPitch({ discount_type: "amount", discount_value: 5000 }, 5000, money),
    { label: "خصم 5,000 ل.س", spoken: "خصم 5,000 ل.س، الخصم على كل قطعة", terms: "الخصم على كل قطعة", icon: "percent", tone: "deal" });
  assert.deepEqual(discountPitch({ discount_type: "amount", discount_value: 5000 }, null, money),
    { label: "خصم 5,000 ل.س", spoken: "خصم 5,000 ل.س", terms: "", icon: "percent", tone: "deal" });
  assert.deepEqual(freePitch({ kind: "gift", buy_qty: 1, get_qty: 1, gift_name: "منتج 2" }),
    { label: "معه هدية", spoken: "عرض هدية، مع كل قطعة، «منتج 2» هدية مجانية", terms: "مع كل قطعة، «منتج 2» هدية مجانية", icon: "gift", tone: "deal" });
  assert.deepEqual(freePitch({ kind: "bundle", buy_qty: 1, get_qty: 1, gift_name: "" }).terms, "اشترِ قطعة وخذ الثانية مجاناً");
  assert.equal(freePitch({ kind: "bundle", buy_qty: 1, get_qty: 1, gift_name: "" }).icon, "free");
  assert.deepEqual(halfPitch({ buy_qty: 2, get_qty: 1, discount_value: 50 }),
    { label: `${LRI}2+1${PDI} بنصف السعر`, spoken: "اشترِ قطعتين وخذ الثالثة بنصف السعر", terms: "اشترِ قطعتين وخذ الثالثة بنصف السعر", icon: "half", tone: "deal" });
  assert.deepEqual(deliveryPitch,
    { label: "توصيل مجاني", spoken: "توصيل مجاني لطلبك مع هذا المنتج", terms: "توصيل مجاني لطلبك مع هذا المنتج", icon: "truck", tone: "brand" });
});

test("free pieces follow the server: whole sets only, within the per-order and total limits", () => {
  const one = readFreeOffer(bundle())!, two = readFreeOffer(bundle({ buy_qty: 2 }))!;
  assert.equal(freePieces(one, 3), 3, "three paid pieces bring three");
  assert.equal(freePieces(two, 5), 2, "2+1: five paid pieces bring two");
  assert.equal(freePieces(two, 1), 0, "below the condition nothing comes");
  assert.equal(freePieces({ ...one, max_per_order: 4 }, 6), 4, "four free pieces at most in one order");
  assert.equal(freeCap({ ...one, max_per_order: 4 }, 6), "order");
  assert.equal(freePieces({ ...one, remaining: 2 }, 6), 2);
  assert.equal(freeCap({ ...one, remaining: 2, max_per_order: 4 }, 6), "remaining");
  assert.equal(freeCap(one, 6), null);
  assert.equal(freePieces(one, 0), 0);
  assert.equal(freeLimitNote({ ...one, max_per_order: 4 }, 6), "حد العرض 4 قطع مجانية في الطلب الواحد");
  assert.equal(freeLimitNote({ ...one, remaining: 2 }, 6), "بقي من العرض قطعتان مجانيتان فقط");
  assert.equal(freeLimitNote(one, 6), "");
  assert.equal(freePerOrderLabel(1), "حتى قطعة مجانية في الطلب الواحد");
  assert.equal(freePerOrderLabel(11), "حتى 11 قطعة مجانية في الطلب الواحد");
});

test("below the condition a hint says what is missing, in her words or his; a whole set asks for nothing more", () => {
  const one = readFreeOffer(bundle())!, two = readFreeOffer(bundle({ buy_qty: 2 }))!, three = readFreeOffer(bundle({ buy_qty: 3, get_qty: 2 }))!;
  assert.equal(freeHint(two, 1), `أضيفي قطعة لتحصل الزبونة على قطعة مجانية بعرض ${LRI}2+1${PDI}`);
  assert.equal(freeHint(two, 1, "him"), `أضف قطعة ليحصل الزبون على قطعة مجانية بعرض ${LRI}2+1${PDI}`);
  assert.equal(freeHint(two, 3), `أضيفي قطعة لتحصل الزبونة على قطعة مجانية أخرى بعرض ${LRI}2+1${PDI}`, "part way to the next set");
  assert.equal(freeHint(two, 4), null, "a whole set");
  assert.equal(freeHint(one, 1), null, "a 1+1 line is always a whole set");
  assert.equal(freeHint(three, 1), `أضيفي قطعتين لتحصل الزبونة على قطعتين مجانيتين بعرض ${LRI}3+2${PDI}`);
  assert.equal(freeHint({ ...two, max_per_order: 1 }, 3), null, "the per-order limit is reached");
  assert.deepEqual(freeNext(two, 3), { missing: 1, gain: 1 });
  const present = readFreeOffer(gift())!;
  assert.equal(freeHint(present, 1), "أضيفي قطعة لتحصل الزبونة على «ماء الورد» هدية");
  assert.equal(freeHint(present, 3), "أضيفي قطعة لتحصل الزبونة على قطعة أخرى من «ماء الورد» هدية");
  assert.equal(freeHint(readFreeOffer(gift({ buy_qty: 1, get_qty: 2 }))!, 0, "him"), "أضف قطعة ليحصل الزبون على قطعتين من «ماء الورد» هدية");
});

test("the arrival message names the pieces and the offer", () => {
  const one = readFreeOffer(bundle())!;
  assert.equal(freeAddedMessage(one, 1), `أُضيفت قطعة مجانية بعرض ${LRI}1+1${PDI}`);
  assert.equal(freeAddedMessage(one, 2), `أُضيفت قطعتان مجانيتان بعرض ${LRI}1+1${PDI}`);
  assert.equal(freeAddedMessage(one, 3), `أُضيفت 3 قطع مجانية بعرض ${LRI}1+1${PDI}`);
  assert.equal(freeAddedMessage(one, 12), `أُضيفت 12 قطعة مجانية بعرض ${LRI}1+1${PDI}`);
  assert.equal(freeAddedMessage(readFreeOffer(gift())!, 1), "أُضيفت قطعة من «ماء الورد» هدية");
  assert.equal(freeAddedMessage(readFreeOffer(gift())!, 2), "أُضيفت قطعتان من «ماء الورد» هدية");
  assert.equal(freeAddedMessage(one, 0), "");
});

test("a line's role gives its tag: the paid pieces, the product that brings a gift, and the free piece", () => {
  const raw = { id: "f1", kind: "bundle", title: "1+1 ماء الورد", buy_qty: 1, get_qty: 1, gift_product_id: "rose", gift_name: "ماء الورد", ends_at: null };
  const paid = readFreeLineOffer({ ...raw, role: "paid", regular_unit_price: 110 })!;
  assert.deepEqual([paid.role, paid.regular_unit_price], ["paid", 110]);
  assert.deepEqual(freeRoleTag(paid), { label: "1+1 ماء الورد", spoken: "قطع مدفوعة في عرض «1+1 ماء الورد»", tone: "gold" }, "a title that names the offer is enough");
  assert.equal(freeRoleTag({ ...paid, title: "عرض الصيف" }).label, `${LRI}1+1${PDI} · عرض الصيف`);
  const free = readFreeLineOffer({ ...raw, role: "free", regular_unit_price: 0, for_product: "rose" })!;
  // Every free piece carries the gold «هدية» tag, whatever the offer (owner, 7 December 2026); its note says which offer.
  assert.deepEqual(freeRoleTag(free), { label: "هدية", spoken: "هدية مجانية بعرض «1+1 ماء الورد»", tone: "gold" });
  assert.equal(freeLineNote(free), "بعرض «1+1 ماء الورد»", "a title that names the offer is enough");
  assert.equal(freeLineNote({ ...free, title: "عرض الصيف" }), `بعرض ${LRI}1+1${PDI} · «عرض الصيف»`, "otherwise the note names 1+1");
  assert.equal(freeLineNote({ ...free, buy_qty: 2, title: "عرض الصيف" }), `بعرض ${LRI}2+1${PDI} · «عرض الصيف»`);
  const present = readFreeLineOffer({ ...raw, kind: "gift", title: "هدية الزيت", buy_qty: 2, role: "trigger" })!;
  assert.equal(freeRoleTag(present).label, "يجلب هدية · هدية الزيت");
  assert.equal(freeLineNote(present, "زيت الأرغان"), "هدية مع زيت الأرغان");
  assert.deepEqual(freeRoleTag({ ...present, role: "free" }), { label: "هدية", spoken: "هدية مجانية بعرض «هدية الزيت»", tone: "gold" });
  // A seller's own offer (her showcase) stores its free piece with her offer's id and a «seller_» kind: still a gift.
  const hers = readFreeLineOffer({ seller_offer_id: "o-1", kind: "seller_gift", title: "اشترِ قطعتين واحصل على «عيّنة» هدية مجانية",
    role: "free", for_product: "oil", buy_qty: 2, get_qty: 1, funded_by: "seller", regular_unit_price: 4000 })!;
  assert.deepEqual([hers.id, hers.kind, hers.role, hers.regular_unit_price, hers.seller], ["o-1", "gift", "free", 4000, true]);
  assert.equal(freeRoleTag(hers).label, "هدية");
  assert.equal(readFreeLineOffer({ seller_offer_id: "o-2", kind: "seller_bundle", title: "1+1", role: "free", buy_qty: 1, get_qty: 1 })?.kind, "bundle");
  assert.equal(readFreeLineOffer({ seller_offer_id: "o-3", kind: "seller_discount", title: "خصم", role: "free", buy_qty: 1, get_qty: 1 }), undefined);
  assert.equal(readFreeLineOffer({ ...raw, role: "discount" }), undefined, "a discount is read by readLineOffer");
  assert.equal(readFreeLineOffer({ id: "d", kind: "discount", title: "خصم", discount_type: "percent", discount_value: 10, role: "free" }), undefined);
});

// The quote of tests/offers-bundles.test.cjs: three roses on 1+1 and one oil, then three free roses.
const quote = [
  { product_id: "rose", name: "ماء الورد", qty: 3, unit_price: 115, profit: 5, offer: { id: "f1", kind: "bundle", role: "paid", title: "1+1 ماء الورد", buy_qty: 1, get_qty: 1, gift_product_id: "rose", gift_name: "ماء الورد", ends_at: null, regular_unit_price: 115 } },
  { product_id: "oil", name: "زيت الأرغان", qty: 1, unit_price: 57, profit: 2, offer: null },
  { product_id: "rose", name: "ماء الورد", qty: 3, unit_price: 0, profit: 0, offer: { id: "f1", kind: "bundle", role: "free", title: "1+1 ماء الورد", buy_qty: 1, get_qty: 1, gift_product_id: "rose", gift_name: "ماء الورد", ends_at: null, regular_unit_price: 0, for_product: "rose" } },
];

test("the quote's free lines stand apart, each with its message; the sold lines are what an order names", () => {
  assert.equal(isFreeLine(quote[2]), true);
  assert.equal(isFreeLine(quote[0]), false);
  assert.deepEqual(soldLines(quote).map((l) => l.product_id), ["rose", "oil"]);
  const parts = quoteParts(quote);
  assert.deepEqual(parts.sold.map((l) => l.qty), [3, 1]);
  assert.equal(parts.free.length, 1);
  assert.equal(parts.free[0].message, `أُضيفت 3 قطع مجانية بعرض ${LRI}1+1${PDI}`);
  assert.equal(parts.free[0].note, "بعرض «1+1 ماء الورد»");
  const giftQuote = [
    { product_id: "oil", name: "زيت الأرغان", qty: 4, unit_price: 51.5, offer: { id: "d", kind: "discount", role: "discount", title: "خصم الزيت", discount_type: "percent", discount_value: 10 } },
    { product_id: "rose", name: "ماء الورد", qty: 2, unit_price: 0, offer: { id: "g1", kind: "gift", role: "free", title: "هدية", buy_qty: 2, get_qty: 1, gift_product_id: "rose", gift_name: "ماء الورد", ends_at: null, for_product: "oil" } },
  ];
  const free = freeLinesOf(giftQuote);
  assert.deepEqual([free[0].forName, free[0].note, free[0].message], ["زيت الأرغان", "هدية مع زيت الأرغان", "أُضيفت قطعتان من «ماء الورد» هدية"]);
});

test("the cart predicts the free line, the hint and the limits from the catalogue", () => {
  const rose = product({ free_offer: bundle({ buy_qty: 2 }) as never });
  const at = cartFree(rose, { qty: 4 })!;
  assert.deepEqual([at.free, at.bundle, at.hint, at.line], [2, true, null, { product_id: "rose", name: "ماء الورد", qty: 2 }]);
  assert.equal(at.message, `أُضيفت قطعتان مجانيتان بعرض ${LRI}2+1${PDI}`);
  const below = cartFree(rose, { qty: 1 })!;
  assert.deepEqual([below.free, below.bundle, below.line], [0, false, null]);
  assert.equal(below.hint, `أضيفي قطعة لتحصل الزبونة على قطعة مجانية بعرض ${LRI}2+1${PDI}`);
  const removed = cartFree(rose, { qty: 4, offer: false })!;
  assert.deepEqual([removed.free, removed.bundle, removed.hint, removed.removed, removed.line], [0, false, null, true, null], "a removed offer brings nothing");
  const option = product({ id: "lip-red", name: "أحمر شفاه · أحمر", free_offer: bundle() as never });
  assert.equal(cartFree(option, { qty: 1 })!.line!.name, "أحمر شفاه · أحمر", "an option is named in full");
  const oil = product({ id: "oil", name: "زيت الأرغان", price: 50, free_offer: gift() as never });
  assert.deepEqual(cartFree(oil, { qty: 4 })!.line, { product_id: "rose", name: "ماء الورد", qty: 2 });
  assert.equal(cartFree(oil, { qty: 4 })!.bundle, false, "a gift's product keeps its price");
  assert.equal(cartFree(product(), { qty: 3 }), undefined);
  assert.equal(productFree(product({ free_offer: bundle({ ends_at: "2026-01-01T00:00:00Z" }) as never })), undefined);
});

test("at a bundle's condition the paid pieces sell normally, at her price with her profit; removed, the same without the free pieces", () => {
  const rose = product({ free_offer: bundle({ buy_qty: 2 }) as never });
  const at = linePreview(rose, 4, "5");
  assert.deepEqual([at.unit, at.total, at.profit, at.line?.profit], [115, 460, 5, 5], "the paid pieces keep her profit");
  const below = linePreview(rose, 1, "5");
  assert.deepEqual([below.unit, below.total, below.profit], [115, 115, 5]);
  const removed = linePreview(rose, 4, "5", true);
  assert.deepEqual([removed.unit, removed.total, removed.profit, removed.line?.offer], [115, 460, 5, false]);
  // A product on a discount and a 1+1: removing the offer drops the discount too (the server's `offer: false`).
  const both = product({ price: 88, regular_price: 110, max_profit: 8, offer: { id: "d", kind: "discount", title: "خصم", description: "", discount_type: "percent", discount_value: 20, ends_at: null, max_per_order: null, remaining: null }, free_offer: bundle() as never });
  assert.equal(linePreview(both, 1, "5").unit, 115, "the 1+1 takes the place of the discount: the regular price with her profit");
  assert.equal(linePreview(both, 1, "5", true).unit, 115);
  const oil = product({ id: "oil", price: 50, free_offer: gift() as never });
  assert.deepEqual([linePreview(oil, 4, "2").unit, linePreview(oil, 4, "2").profit], [52, 2], "a gift's product keeps her profit");
  assert.equal(linePreview(rose, 4, "x").problem, "أدخلي مبلغ ربح صالحاً بخانتين عشريتين على الأكثر.");
});

test("removing and restoring the offer, and keeping her choice when the line is saved again", () => {
  const item = { product_id: "rose", qty: 2, profit: 5 };
  assert.deepEqual(removeOffer(item), { ...item, offer: false });
  assert.deepEqual(restoreOffer(removeOffer(item)), item);
  assert.equal("offer" in restoreOffer(removeOffer(item)), false, "the key itself goes, so the server applies the offer");
  assert.deepEqual(keepOfferChoice({ offer: false }, { ...item, qty: 3 }), { ...item, qty: 3, offer: false });
  assert.deepEqual(keepOfferChoice(undefined, item), item);
});

test("a free offer below its condition or removed is not an ended offer; one the quote dropped is", () => {
  const catalog: Catalog = { categories: [], provinces: [], areas: [], products: [product({ free_offer: bundle() as never }), product({ id: "oil", name: "زيت الأرغان", price: 50 })] };
  const cart = [{ product_id: "rose", qty: 3, profit: 5 }, { product_id: "oil", qty: 1, profit: 2 }];
  assert.deepEqual(endedFree(cart, catalog, quote), [], "the quote brought the free pieces");
  assert.deepEqual(endedFree(cart, catalog, [quote[1]]), [{ product_id: "rose", name: "ماء الورد", title: "1+1 ماء الورد" }]);
  assert.deepEqual(endedFree([{ ...cart[0], offer: false }], catalog, []), [], "she removed it");
  const before = [quote[0], quote[1], { product_id: "oil2", name: "x", offer: { title: "خصم" } }];
  assert.deepEqual(discountLines(before, cart)!.map((l) => l.product_id), ["oil", "oil2"], "the paid line of a bundle is compared by endedFree");
  assert.deepEqual(discountLines([{ product_id: "oil2", offer: { title: "خصم" } }], [{ product_id: "oil2", offer: false }]), [], "a removed offer did not end");
  assert.equal(discountLines(null, cart), null);
});

// An order as working_orders and the marketer's orders read it: the paid roses, the oil, then the free roses.
const order: Order = {
  id: "o1", order_no: 501, status: "new", customer_name: "ميرا", customer_address: "المزة", customer_phone: "0933111111", created_at: "2026-12-07T10:00:00Z",
  delivery_fee: 7, total: 409, assignment_reason: null, items_total: 402,
  items: quote.map((line) => ({ ...line, offer: line.offer as never })),
};

test("an edit names the sold lines only; the free pieces stay read-only and follow the paid quantity on the server", () => {
  const draft = editDraft(order);
  assert.deepEqual(draft.lines.map((l) => [l.product_id, l.qty, l.min]), [["rose", 3, 1], ["oil", 1, 1]]);
  assert.deepEqual(freeEditLines(order).map((l) => [l.name, l.qty, l.note]), [["ماء الورد", 3, "بعرض «1+1 ماء الورد»"]]);
  const raised = { ...draft, lines: draft.lines.map((l) => (l.product_id === "rose" ? { ...l, qty: 4 } : l)) };
  assert.deepEqual(editPayload(raised).items, [{ product_id: "rose", qty: 4 }, { product_id: "oil", qty: 1 }], "the free line is never sent");
  assert.deepEqual(editChanges(order, raised).map((c) => [c.label, c.before, c.after]), [["ماء الورد", "× 3", "× 4"]]);
  assert.deepEqual(undoEdit(order, raised, "line:rose").lines.map((l) => l.qty), [3, 1]);
  assert.equal(editTotals(order, draft).items_total, 402, "the free pieces add nothing to the total");
  const twoForOne: Order = { ...order, items: order.items.map((line) => (line.offer ? { ...line, offer: { ...(line.offer as object), buy_qty: 2 } as never } : line)) };
  assert.equal(editDraft(twoForOne).lines[0].min, 2, "the paid pieces never drop below the offer's condition");
});

test("the cart's saving: the discount below a bundle's condition, the free piece at it, nothing sold without the offer", () => {
  const discount = { id: "d", kind: "discount", title: "خصم", description: "", discount_type: "percent" as const, discount_value: 20, ends_at: null, max_per_order: null, remaining: null };
  const catalog: Catalog = { categories: [], provinces: [], areas: [], products: [
    product({ price: 88, regular_price: 110, offer: discount, free_offer: bundle({ buy_qty: 2 }) as never }),
    product({ id: "oil", price: 40, regular_price: 50, offer: discount }),
  ] };
  const saving = (items: Item[]) => cartSavingsOf(items, catalog);
  assert.equal(saving([{ product_id: "rose", qty: 1, profit: 0 }, { product_id: "oil", qty: 2, profit: 0 }]), 22 + 20, "below the condition the discount applies");
  assert.equal(saving([{ product_id: "rose", qty: 2, profit: 0 }, { product_id: "oil", qty: 2, profit: 0 }]), 110 + 20, "the 2+1 takes the discount's place: the free piece at its usual price");
  assert.equal(saving([{ product_id: "rose", qty: 1, profit: 0, offer: false }]), 0, "sold without the offer");
});

test("the gift window names the product she added and the gift, in her words or his (owner, 7 December 2026)", () => {
  const offer = readFreeOffer(gift())!;
  const one = giftPromptCopy(offer, "زيت الأرغان", 1);
  assert.equal(one.body, "منتج «زيت الأرغان» الذي أضفتِه للسلة مؤهل للحصول على منتج «ماء الورد» بشكل مجاني.");
  assert.equal(one.title, "«ماء الورد» مجاناً");
  assert.deepEqual([one.eyebrow, one.add, one.ignore], ["هدية مجانية", "إضافة للسلة", "تجاهل العرض"]);
  assert.deepEqual([one.addHint, one.ignoreHint, one.close], ["تُضاف الهدية إلى الطلب بلا مقابل", "يبقى المنتج في السلة بسعره العادي، بلا هدية",
    "إغلاق مع إبقاء الهدية"], "closing the window keeps the gift: only «تجاهل العرض» leaves it out");
  assert.equal(one.note, "الهدية بلا ربح ولا نقاط.");
  assert.equal(one.added, "أُضيفت «ماء الورد» هدية إلى السلة");
  assert.deepEqual([one.ignored, one.ignoredBody], ["تجاهلتِ عرض الهدية", "يبقى «زيت الأرغان» في السلة بسعره العادي، بلا هدية."]);
  const two = giftPromptCopy(offer, "زيت الأرغان", 2, "him");
  assert.equal(two.body, "منتج «زيت الأرغان» الذي أضفتَه للسلة مؤهل للحصول على قطعتين من «ماء الورد» بشكل مجاني.");
  assert.equal(two.title, "قطعتان من «ماء الورد» مجاناً");
  assert.equal(two.added, "أُضيفت قطعتان من «ماء الورد» هدية إلى السلة");
  assert.equal(two.ignored, "تجاهلتَ عرض الهدية");
  assert.equal(giftPromptCopy(offer, "زيت الأرغان", 3).title, "3 قطع من «ماء الورد» مجاناً");
});

test("the gift window opens when a line first reaches its gift; never for a bundle, an ignored offer or a gift already there", () => {
  const now = Date.parse("2026-12-07T10:00:00Z");
  const oil = (over: Record<string, unknown> = {}) => product({ id: "oil", name: "زيت الأرغان", free_offer: gift({ buy_qty: 1, ...over }) as Product["free_offer"] });
  const line = (qty: number, offer?: false) => ({ product_id: "oil", qty, profit: 5, ...(offer === false ? { offer } : {}) });
  const asked = giftToAsk(oil(), undefined, line(1), now)!;
  assert.deepEqual([asked.offer.id, asked.pieces, asked.paidName, asked.line.qty], ["g1", 1, "زيت الأرغان", 1]);
  assert.equal(giftToAsk(oil(), line(1), line(2), now), null, "the gift was already there: more pieces ask nothing");
  assert.equal(giftToAsk(oil(), line(1, false), line(2, false), now), null, "she ignored it: saving the line again keeps her choice");
  assert.equal(giftToAsk(oil(), line(1, false), line(1), now), null, "bringing the offer back («إعادة العرض») is her own choice already");
  const pair = oil({ buy_qty: 2 });
  assert.equal(giftToAsk(pair, undefined, line(1), now), null, "below the condition the hint speaks, not the window");
  assert.equal(giftToAsk(pair, line(1), line(2), now)?.pieces, 1, "reaching the condition in the cart opens it");
  assert.equal(giftToAsk(pair, undefined, line(4), now)?.pieces, 2);
  assert.equal(giftToAsk(pair, line(3), line(2), now), null, "fewer pieces never ask");
  assert.equal(giftToAsk(product({ id: "oil", free_offer: bundle() as Product["free_offer"] }), undefined, line(1), now), null, "a 1+1 adds itself");
  assert.equal(giftToAsk(oil({ remaining: 0 }), undefined, line(1), now), null, "no gift left");
  assert.equal(giftToAsk(oil({ ends_at: "2026-12-07T09:00:00Z" }), undefined, line(1), now), null, "an ended offer");
  assert.equal(giftToAsk(product({ id: "oil" }), undefined, line(1), now), null, "no offer");
});

test("the offer speaks to the customer from what is in the cart: what is missing, then what comes with the order", () => {
  const one = { kind: "bundle" as const, buy_qty: 1, get_qty: 1, gift_name: "" };
  const two = { kind: "bundle" as const, buy_qty: 2, get_qty: 1, gift_name: "" };
  const gift = { kind: "gift" as const, buy_qty: 2, get_qty: 1, gift_name: "منتج 2" };
  const half = { kind: "half" as const, buy_qty: 2, get_qty: 1, discount_value: 50 };
  assert.equal(offerNudge(two, 0), null, "nothing chosen yet: the terms say it");
  assert.deepEqual(offerNudge(two, 1), { text: "أضف قطعة واحدة وخذ الثالثة مجاناً", reached: false });
  assert.deepEqual(offerNudge(two, 2), { text: "تصلك قطعة مجانية مع طلبك", reached: true });
  assert.deepEqual(offerNudge(one, 3), { text: "تصلك 3 قطع مجانية مع طلبك", reached: true });
  assert.deepEqual(offerNudge(gift, 1), { text: "أضف قطعة واحدة لتحصل على «منتج 2» هدية مجانية", reached: false });
  assert.deepEqual(offerNudge(gift, 2), { text: "يصلك «منتج 2» هدية مجانية مع طلبك", reached: true });
  assert.deepEqual(offerNudge(gift, 4), { text: "تصلك قطعتان من «منتج 2» هدية مجانية مع طلبك", reached: true });
  assert.deepEqual(offerNudge(half, 1), { text: "أضف قطعتين لتأخذ الثالثة بنصف السعر", reached: false });
  assert.deepEqual(offerNudge(half, 2), { text: "أضف قطعة واحدة لتأخذ الثالثة بنصف السعر", reached: false });
  assert.deepEqual(offerNudge(half, 3), { text: "قطعة بنصف السعر في طلبك", reached: true });
});
