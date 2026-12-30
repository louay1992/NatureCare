// The captain's own sales as he reads them: which wait to be handed over, how a sale is named, the days they stand
// under, his profit day by day, and what a failed sending means.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cartNotes, othersText, profitDays, saleDays, saleFigures, saleFind, saleFirst, saleOutcome, saleState, salesOf, SALES, settleCart } from "../src/domain/sales.ts";
import { countAr } from "../src/domain/arabic.ts";
import type { CatalogProduct, Order } from "../src/domain/types.ts";

const free = { id: "f", kind: "gift", title: "هدية", buy_qty: 1, get_qty: 1, gift_product_id: "g", gift_name: "عينة", ends_at: null, role: "free", regular_unit_price: 0, for_product: "a" };
const item = (id: string, qty: number, unit: number, list = unit, over = {}) => ({ id: "i" + id, product_id: id, qty, unit_price: unit, list_price: list, price: unit, products: { name: "صنف " + id }, ...over });
const sale = (no: number, over = {}) => ({ id: "s" + no, order_no: no, order_source: "captain_sale", status: "assigned", total: 100, created_at: "2026-12-30T08:00:00Z", order_items: [item("a", 2, 50, 40)], ...over }) as unknown as Order;

test("a sale waits until it is handed over or cancelled, and only his own sales are listed, the newest first", () => {
  assert.equal(saleState(sale(1)), "open");
  assert.equal(saleState(sale(1, { status: "in_delivery" })), "open");
  assert.equal(saleState(sale(1, { status: "delivered" })), "done");
  assert.equal(saleState(sale(1, { status: "cancelled" })), "off");
  assert.equal(saleState(sale(1, { status: "returned" })), "off");
  const older = sale(1, { created_at: "2026-12-29T08:00:00Z" }), order = sale(5, { order_source: "marketer_app" });
  assert.deepEqual(salesOf([older, order, sale(2)]).map((o) => o.order_no), [2, 1]);
});

test("a sale is named by its first sold product, with every piece counted and the others told", () => {
  const o = sale(3, { order_items: [item("g", 1, 0, 0, { offer: free }), item("a", 2, 50), item("b", 1, 10), item("c", 1, 10)] });
  const { first, pieces, others } = saleFirst(o);
  assert.equal(first?.product_id, "a");
  assert.equal(pieces, 5);
  assert.equal(others, 2);
  assert.deepEqual([0, 1, 2, 3, 11].map(othersText), ["", "مع صنف آخر", "مع صنفين آخرين", "مع 3 أصناف أخرى", "مع 11 صنفاً آخر"]);
  assert.deepEqual([1, 2, 3, 12].map((n) => countAr(n, SALES)), ["بيع واحد", "بيعان", "3 مبيعات", "12 بيعاً"]);
});

test("what he owes and what he earns come from the sale's own lines and its total after a discount", () => {
  assert.deepEqual(saleFigures(sale(1)), { profit: 20, owed: 80 });
  // A discount on the cart comes off what he owes, never off his profit.
  assert.deepEqual(saleFigures(sale(1, { total: 90 })), { profit: 20, owed: 70 });
  // A piece without a price in the catalogue brings no profit out of nothing.
  assert.deepEqual(saleFigures(sale(1, { order_items: [item("a", 2, 50, undefined as never, { list_price: null })] })), { profit: 0, owed: 100 });
});

test("sales stand under their day in Damascus: the delivered one under the day it was handed over", () => {
  const now = Date.parse("2026-12-30T10:00:00Z");
  const days = saleDays([sale(9), sale(8, { status: "delivered", created_at: "2026-12-27T08:00:00Z", delivered_at: "2026-12-29T22:30:00Z" }),
    sale(7, { status: "delivered", delivered_at: "2026-12-29T10:00:00Z", total: 40 }), sale(6, { status: "cancelled", created_at: "2026-12-25T10:00:00Z" })], now);
  assert.deepEqual(days.map((d) => [d.title, d.rows.map((o) => o.order_no), d.count, d.sum]), [
    ["اليوم", [9, 8], 2, 200], ["أمس", [7], 1, 40], ["الجمعة 25 كانون الأول", [6], 0, 0],
  ]);
});

test("a sale is found by its number or by a product in it, however the letters are written", () => {
  const list = [sale(12, { order_items: [item("a", 1, 5, 5, { products: { name: "صابونة الغار" } })] }), sale(3)];
  assert.deepEqual(saleFind(list, "12").map((o) => o.order_no), [12]);
  assert.deepEqual(saleFind(list, "١٢").map((o) => o.order_no), [12]);
  assert.deepEqual(saleFind(list, "صابونه").map((o) => o.order_no), [12]);
  assert.deepEqual(saleFind(list, " ").length, 2);
  assert.deepEqual(saleFind(list, "1").map((o) => o.order_no), []);
});

test("the days of profit end today, keep the empty ones, and never go past what he asked for", () => {
  const now = Date.parse("2026-12-30T10:00:00Z"), by = [{ day: "2026-12-29", orders: 1, profit: 500 }, { day: "2026-11-01", orders: 1, profit: 9 }];
  const month = profitDays(by, 30, now);
  assert.equal(month.length, 14);
  assert.deepEqual(month.slice(-2), [{ day: "2026-12-29", number: "29", title: "أمس", profit: 500 }, { day: "2026-12-30", number: "30", title: "اليوم", profit: 0 }]);
  assert.equal(profitDays(by, 7, now).length, 7);
  assert.equal(profitDays([], 7, now).every((d) => d.profit === 0), true);
});

test("a lost line leaves the sale unknown; a word from the server is a refusal", () => {
  class NetworkError extends Error {}
  assert.equal(saleOutcome(new NetworkError("تعذّر الاتصال بالخادم"), (e) => e instanceof NetworkError), "lost");
  assert.equal(saleOutcome(new Error("المتاح لا يكفي"), (e) => e instanceof NetworkError), "refused");
});

const product = (over: Partial<CatalogProduct> = {}): CatalogProduct => ({ id: "p", name: "كريم", available: 10, admin_price: 100, profit_cap: null, ...over }) as CatalogProduct;
test("the cart says each thing that stops it with the way to mend it, and a price that moved is accepted once", () => {
  const [short] = cartNotes([{ product: product({ available: 4 }), qty: 9, profit: 0 }], false);
  assert.deepEqual([short.id, short.title, short.fix], ["p", "المتاح من كريم 4 قطع فقط", { label: "اجعلها 4", qty: 4 }]);
  const [gone] = cartNotes([{ product: product({ available: 0 }), qty: 1, profit: 0 }], false);
  assert.deepEqual([gone.title, gone.fix], ["نفد كريم من مخزونك", { label: "احذفه", qty: 0 }]);
  const [moved] = cartNotes([{ product: product(), qty: 1, profit: 0, was: 80 }], false);
  assert.deepEqual([moved.title, moved.from, moved.to, moved.fix], ["تغيّر سعر كريم", 80, 100, { label: "اعتمد السعر الجديد", price: true }]);
  const [gain] = cartNotes([{ product: product(), qty: 1, profit: NaN }], true);
  assert.deepEqual([gain.title, gain.fix], ["راجع ربحك في كريم", { label: "راجع الربح", profit: true }]);
  assert.deepEqual(cartNotes([{ product: product(), qty: 1, profit: NaN }], false), []);
  assert.deepEqual(cartNotes([{ product: product(), qty: 3, profit: 5 }], true), []);
});

test("fresh prices are laid over the cart and the ones that moved are remembered until he accepts them", () => {
  const lines = [{ product: product(), qty: 1, profit: 0 }, { product: product({ id: "q" }), qty: 2, profit: 0 }, { product: product({ id: "r" }), qty: 1, profit: 0, was: 90 }];
  const next = settleCart(lines, [product({ admin_price: 120 }), product({ id: "q", available: 1 }), product({ id: "r", admin_price: 90 })]);
  assert.deepEqual(next.map((l) => [l.product.id, l.product.admin_price, l.was]), [["p", 120, 100], ["q", 100, undefined], ["r", 90, undefined]]);
  assert.equal(settleCart(lines, [])[0].product.available, 0);
});

const goods = (over: object = {}) => ({ id: "p1", name: "مرطّب", image: null, admin_price: 20000, available: 16, max_order_qty: null, ...over }) as never;
test("a product's offer is said in the seller's words, beside what is left of it", async () => {
  const { offerWords, leftWords } = await import("../src/domain/sales.ts");
  const end = new Date(Date.now() + 7.5 * 3600_000).toISOString();
  const offer = { id: "o1", title: "عرض", discount_type: "percent", discount_value: 20, ends_at: end, max_per_order: null, remaining: null };
  assert.deepEqual(offerWords(goods({ regular_admin_price: 25000, offer })), { was: 25000, gold: "خصم 20%", quiet: "", ends: end });
  assert.deepEqual(offerWords(goods({ regular_admin_price: 25000, offer: { ...offer, discount_type: "amount", discount_value: 5000 } })).gold, "خصم 5,000");
  const free = { id: "f1", title: "1+1", kind: "bundle", buy_qty: 1, get_qty: 1, gift_product_id: null, gift_name: "", max_per_order: 4, remaining: null, ends_at: null };
  assert.equal(offerWords(goods({ free_offer: free })).gold, "اشترِ 1 وخذ 1");
  assert.equal(offerWords(goods({ free_offer: { ...free, kind: "gift", gift_product_id: "g", gift_name: "صابونة" } })).gold, "معه هدية");
  assert.deepEqual(offerWords(goods()), { was: undefined, gold: "", quiet: "", ends: undefined });
  assert.equal(leftWords(goods(), 0), "متاح 16");
  assert.equal(leftWords(goods(), 6), "متاح 10");
  assert.equal(leftWords(goods(), 16), "كلها في السلة");
  assert.equal(leftWords(goods({ available: 0 }), 0), "نفد");
  assert.equal(leftWords(goods({ offer: { ...offer, max_per_order: 3 } }), 3), "بلغت حد العرض");
});

test("today's offer says how long it still runs", async () => {
  const { dealLeft } = await import("../src/domain/sales.ts"), now = Date.parse("2026-12-30T08:00:00Z"), at = (hours: number) => new Date(now + hours * 3600_000).toISOString();
  assert.equal(dealLeft(at(7.5), now), "بقي 7 ساعات");
  assert.equal(dealLeft(at(2), now), "بقيت ساعتان");
  assert.equal(dealLeft(at(1.2), now), "بقيت ساعة واحدة");
  assert.equal(dealLeft(at(0.5), now), "بقيت 30 دقيقة");
  assert.equal(dealLeft(at(15), now), "بقيت 15 ساعة");
  assert.equal(dealLeft(at(-1), now), "انتهى العرض");
});

test("the gift that comes with a line is said by its pieces", async () => {
  const { freeWords, priceShift } = await import("../src/domain/sales.ts");
  assert.equal(freeWords({ kind: "bundle", pieces: 2, qty: 2, name: "معجون" }), "معها قطعتان مجاناً، فيأخذ 4");
  assert.equal(freeWords({ kind: "bundle", pieces: 1, qty: 1, name: "معجون" }), "معها قطعة مجاناً، فيأخذ 2");
  assert.equal(freeWords({ kind: "gift", pieces: 1, qty: 3, name: "صابونة" }), "معها هدية: صابونة");
  assert.equal(freeWords({ kind: "gift", pieces: 2, qty: 3, name: "صابونة" }), "معها قطعتان هدية: صابونة");
  assert.equal(priceShift(20000, 20000, "ل.س"), "السعر كما هو");
  assert.equal(priceShift(18000, 20000, "ل.س"), "كان 18,000، وصار 20,000\u00A0ل.س");
});

test("a sale is repeated at today's prices, and what is short is said and may be left out", async () => {
  const { repeatRows } = await import("../src/domain/sales.ts"), { repeatCart } = await import("../src/domain/salePreset.ts");
  const o = sale(26, { order_items: [item("a", 2, 60, 50), item("b", 4, 10), item("c", 1, 30), item("g", 1, 0, 0, { offer: free })] });
  const products = [goods({ id: "a", name: "أ", admin_price: 55, available: 9 }), goods({ id: "b", name: "ب", admin_price: 10, available: 3 }), goods({ id: "c", name: "ج", admin_price: 30, available: 0 })] as CatalogProduct[];
  const { rows, short, part } = repeatRows(o, products);
  assert.deepEqual(rows.map((r) => [r.id, r.want, r.can, r.was, r.now]), [["a", 2, 2, 50, 55], ["b", 4, 3, 10, 10], ["c", 1, 0, 30, 30]]);
  assert.equal(short, true);
  const cart = repeatCart(part, products, { privateProfit: false, saleMargin: "manual" } as never);
  assert.equal(cart.problem, null);
  assert.deepEqual(cart.lines.map((l) => [l.product.id, l.qty]), [["a", 2], ["b", 3]]);
  assert.equal(repeatRows(o, products.slice(0, 1)).rows[1].can, 0);
  assert.equal(repeatRows(sale(1, { order_items: [item("a", 2, 60, 50)] }), products).short, false);
});

test("the bill he shares holds what was taken and what was paid, never his profit", async () => {
  const { saleShareText, saleItemWords } = await import("../src/domain/sales.ts");
  const o = sale(27, { status: "delivered", delivered_at: "2026-12-30T09:30:00Z", total: 105, discount: 5, order_items: [item("a", 2, 50, 40), item("g", 1, 0, 0, { offer: { ...free, role: "free" } }), item("b", 1, 10, 7)] });
  const text = saleShareText(o, "ل.س");
  assert.equal(text, ["إيصال البيع 27 من NatureCare", "صنف a، قطعتان: 100\u00A0ل.س", "صنف g، هدية", "صنف b، قطعة واحدة: 10\u00A0ل.س", "الخصم: 5\u00A0ل.س", "المدفوع نقداً: 105\u00A0ل.س"].join("\n"));
  assert.ok(!/ربح|30|الإدارة/.test(text));
  assert.deepEqual(saleItemWords(o.order_items[0], "ل.س"), { free: false, text: "50\u00A0ل.س للقطعة" });
  assert.deepEqual(saleItemWords(o.order_items[1], "ل.س"), { free: true, text: "هدية العرض" });
  assert.deepEqual(saleItemWords(item("g", 1, 0, 0, { offer: { ...free, kind: "basket", min_total: 100 } }) as never, "ل.س"), { free: true, text: "هدية السلة" });
});

test("only a request that left the phone changes what is known about a sale", async () => {
  const { saleAfter } = await import("../src/domain/sales.ts");
  assert.equal(saleAfter("idle", { sent: true, answered: false }), "lost");
  assert.equal(saleAfter("idle", { sent: true, answered: true }), "idle");
  assert.equal(saleAfter("idle", { sent: false, answered: true }), "idle");
  // Asked again while the phone is offline or busy: nothing was learned, so the cart stays closed.
  assert.equal(saleAfter("lost", { sent: false, answered: true }), "lost");
  assert.equal(saleAfter("lost", { sent: true, answered: false }), "lost");
  assert.equal(saleAfter("lost", { sent: true, answered: true }), "idle");
});
