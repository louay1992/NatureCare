// «أعد الطلب» as pure rules (src/reorder.ts): each line's change in words, why a line cannot come, the headline, the
// totals, what the confirmation takes, and her cart with today's lines.
import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyCart, lineFor } from "../src/cart.ts";
import { quoteKey } from "../src/checkout.ts";
import { repeatKey, repeatInfo, repeatItems, repeatQuote, addToCart, changeLook, checkoutDraft, differenceWords, draftForm, headline, missingWords, piecesAt, placeNotes, totalRows,
  type ReorderLine, type ReorderOk } from "../src/reorder.ts";
import { depthOf, parseRoute, routePath } from "../src/route.ts";
import { OIL, ROSE, SOAP, store } from "./fixture.ts";

const ORDER = "69fa5f74-d6cf-4c38-8cdf-c33abfbfd873";
const line = (over: Partial<ReorderLine>): ReorderLine => ({ product_id: ROSE, option_id: "red", name: "كريم الورد", qty: 2, then_unit_price: 115,
  then_line_total: 230, now_unit_price: 115, now_line_total: 230, change: "same", ...over });
const answer = (over: Partial<ReorderOk> = {}): ReorderOk => ({
  status: "ok", order: { order_no: 8, created_at: "2026-12-16T10:00:00Z" },
  lines: [line({ change: "up", now_unit_price: 119, now_line_total: 238 }),
    line({ product_id: OIL, option_id: undefined, name: "زيت الأرغان", qty: 1, then_unit_price: 58, then_line_total: 58, now_unit_price: undefined,
      now_line_total: undefined, change: "missing", reason: "not_in_store" })],
  missing: [line({ product_id: OIL, option_id: undefined, name: "زيت الأرغان", qty: 1, change: "missing", reason: "not_in_store" })],
  area: { then: { id: "a1", name: "المزة", province_id: "p1", province: "دمشق" }, now: { id: "a1", name: "المزة", province_id: "p1", province: "دمشق" }, changed: false },
  store: { name: "معرض رنا", code: "RANA25", changed: false, then_name: "معرض رنا" },
  delivery: { then: "street", now: "street" },
  totals: { then_total: 288, now_total: 245, then_items: 288, now_items: 238, then_delivery: 0, now_delivery: 7 },
  request: { province: "p1", area: "a1", items: [{ qty: 2, product_id: ROSE, option_id: "red" }], options: { delivery_mode: "street", payment_method: "cash" } as never },
  contact: { name: "منى", phone: "0944300010", address: "المزة، شارع الجلاء", contact_phone: "0944300010" },
  quote: { status: "ok", lines: [], items_total: 238, discount: 0, total: 245, availability: [],
    delivery: { mode: "street", fulfillment: "delivery", area_fee: 7, door_fee: 0, officer_fee: 0, collection_fee: 0, discount: 0, fee: 7 },
    quote: { id: "q1", version: "v1", issued_at: "2026-12-22T10:00:00Z", expires_at: "2026-12-22T10:15:00Z" } },
  ...over,
});

test("each line's move is told in words, with an icon that only repeats them", () => {
  assert.deepEqual(changeLook({ change: "up" }), { label: "ارتفع السعر", meaning: "attention", icon: "up" });
  assert.deepEqual(changeLook({ change: "down" }), { label: "انخفض السعر", meaning: "done", icon: "down" });
  assert.deepEqual(changeLook({ change: "same" }), { label: "السعر نفسه", meaning: "info", icon: "same" });
  assert.equal(changeLook({ change: "missing", reason: "not_in_store" }).label, "لم يعد في المعرض");
  assert.equal(missingWords({ reason: "unavailable" }), "غير متوفر في منطقتك الآن");
  assert.equal(missingWords({ reason: "short", available: 2 }), "المتوفر قطعتان فقط في منطقتك الآن");
  assert.equal(piecesAt(2, 115), "٢ × ١١٥\u00a0ل.س");
});

test("the headline says what moved and what cannot come, and that nothing is ordered yet", () => {
  assert.equal(headline(answer()), "ارتفع سعر منتج واحد، ومنتج واحد غير متاح الآن. لن يُسجَّل طلب قبل أن تؤكد.");
  assert.equal(headline({ lines: [line({}), line({ product_id: OIL })], missing: [] }), "الأسعار اليوم كما دفعتها في طلبك السابق. لن يُسجَّل طلب قبل أن تؤكد.");
  assert.equal(headline({ lines: [line({ change: "down" }), line({ change: "down" })], missing: [line({ change: "missing" }), line({ change: "missing" })] }),
    "انخفض سعر منتجين، ومنتجان غير متاحين الآن. لن يُسجَّل طلب قبل أن تؤكد.");
  const gone = (n: number) => Array.from({ length: n }, () => line({ change: "missing" }));
  assert.match(headline({ lines: [], missing: gone(3) }), /^٣ منتجات غير متاحة الآن\./);
  assert.match(headline({ lines: [], missing: gone(11) }), /^١١ منتجاً غير متاح الآن\./);
});

test("another area, a door delivery the area no longer offers, and another store are each said", () => {
  assert.deepEqual(placeNotes(answer()), []);
  const moved = placeNotes(answer({ area: { then: { id: "a1", name: "المزة", province_id: "p1", province: "دمشق" },
    now: { id: "a2", name: "كفرسوسة", province_id: "p1", province: "دمشق" }, changed: true }, delivery: { then: "door", now: "street" },
    store: { name: "معرض رنا", code: "RANA25", changed: true, then_name: "معرض سارة" } }));
  assert.equal(moved.length, 3);
  assert.match(moved[0], /إلى كفرسوسة، بدلاً من المزة/);
  assert.match(moved[1], /باب البيت غير متاح/);
  assert.match(moved[2], /كان من معرض سارة.*من معرض رنا/);
});

test("the totals then and now, and the difference in words", () => {
  assert.deepEqual(totalRows(answer().totals).map((r) => [r.key, r.then, r.now]), [["items", 288, 238], ["delivery", 0, 7], ["total", 288, 245]]);
  // A line left out is not a saving: the total is lower because the oil does not come, while the rose's price rose.
  assert.deepEqual(differenceWords(answer()), { meaning: "attention",
    text: "الإجمالي أقل لأن منتجاً واحداً لن يدخل الطلب الجديد. أسعار ما يدخله أكثر بـ ٨\u00a0ل.س." });
  const all = (then_total: number, now_total: number) => ({ lines: [line({})], missing: [], totals: { ...answer().totals, then_total, now_total } });
  assert.deepEqual(differenceWords(all(288, 245)), { text: "أقل بـ ٤٣\u00a0ل.س من طلبك السابق", meaning: "done" });
  assert.deepEqual(differenceWords(all(237, 245)), { text: "أكثر بـ ٨\u00a0ل.س من طلبك السابق", meaning: "attention" });
  assert.deepEqual(differenceWords(all(237, 237)), { text: "المبلغ نفسه كطلبك السابق", meaning: "none" });
});

test("the confirmation takes the quoted request as it is, and the old order's recipient fills its form", () => {
  const a = answer({ request: { province: "p1", area: "a1", items: [{ qty: 2, product_id: ROSE, option_id: "red" }],
    options: { delivery_mode: "door", door_address: { street: "الجلاء", building: "4", floor: "2" } } } });
  const draft = checkoutDraft(ORDER, a);
  assert.deepEqual([draft.order, draft.code, draft.area, draft.items, draft.quote.quote.id], [ORDER, "RANA25", "a1", a.request.items, "q1"]);
  const form = draftForm(draft);
  assert.deepEqual([form.name, form.phone, form.contactPhone, form.address], ["منى", "0944300010", "", "المزة، شارع الجلاء"]);
  assert.deepEqual(form.door, { street: "الجلاء", building: "4", floor: "2", apartment: "", landmark: "" });
  // The checkout's request for the same lines, place and door is the quote's: shown at once, not asked again.
  assert.equal(quoteKey("p1", "a1", draft.items, true, form.door), quoteKey(draft.province, draft.area, a.request.items, true, form.door));
  assert.equal(checkoutDraft(ORDER, answer()).door, null);
});

test("«تعديل السلة» puts today's lines in her cart, at least at their count, and says what it could not add", () => {
  const s = store();
  const soap = lineFor(s, s.products.find((p) => p.id === SOAP)!, null, 1)!;
  const red = lineFor(s, s.products.find((p) => p.id === ROSE)!, "red", 3)!;
  const cart = { ...emptyCart("SARA25", 1), lines: [soap, red] };
  const out = addToCart(cart, s, [{ product_id: ROSE, option_id: "red", qty: 2 }, { product_id: OIL, qty: 2 }, { product_id: "gone", qty: 1 }], 2);
  assert.deepEqual(out.cart.lines.map((l) => [l.product_id, l.option_id, l.qty]), [[SOAP, null, 1], [ROSE, "red", 3], [OIL, null, 2]]);
  assert.deepEqual([out.added, out.skipped], [2, 1]);
});

test("the comparison and the confirmation of a reorder have their own addresses", () => {
  assert.deepEqual(parseRoute(`/orders/${ORDER}/reorder`), { kind: "reorder", id: ORDER });
  assert.deepEqual(parseRoute(`/orders/${ORDER.toUpperCase()}/reorder`, "?tab=completed"), { kind: "reorder", id: ORDER, tab: "completed" });
  assert.equal(routePath({ kind: "reorder", id: ORDER, tab: "completed" }), `/orders/${ORDER}/reorder?tab=completed`);
  assert.deepEqual(parseRoute("/s/RANA25/checkout", `?reorder=${ORDER}`), { kind: "checkout", code: "RANA25", reorder: ORDER });
  assert.deepEqual(parseRoute("/s/RANA25/checkout", "?reorder=nope"), { kind: "checkout", code: "RANA25" });
  assert.equal(routePath({ kind: "checkout", code: "RANA25", reorder: ORDER }), `/s/RANA25/checkout?reorder=${ORDER}`);
  assert.equal(parseRoute(`/orders/${ORDER}/other`).kind, "unknown");
  assert.ok(depthOf({ kind: "reorder", id: ORDER }) > depthOf({ kind: "order", id: ORDER }), "the comparison is a step in from its order");
});

test("repeat choices match variants and cart counts independently without editing the original quote", () => {
  const shop = store(), initial = emptyCart(shop.store.code);
  const cart = addToCart(initial, shop, [{ product_id: ROSE, option_id: "red", qty: 2 }, { product_id: OIL, qty: 3 }]).cart;
  const red = line({}), pink = line({ option_id: "pink", change: "missing" });
  const a = repeatInfo(red, cart, shop), b = repeatInfo(pink, cart, shop);
  assert.equal(a.option, "أحمر");
  assert.equal(a.existing, 2);
  assert.equal(b.option, "وردي");
  assert.equal(b.soldOut, true);
  assert.equal(b.existing, 0);
  assert.equal(b.max, 0);
  const oil = repeatInfo(line({ product_id: OIL, option_id: undefined }), cart, shop);
  assert.equal(oil.max, 3);
  assert.equal(oil.atLimit, true);
  const base = answer(), items = base.request.items;
  assert.deepEqual(repeatItems(items, { [repeatKey(red)]: 0 }), []);
  assert.deepEqual(repeatItems(items, { [repeatKey(pink)]: 3 }), items);
  assert.deepEqual(repeatItems(items, { [repeatKey(red)]: 1 }), [{ product_id: ROSE, option_id: "red", qty: 1 }]);
  assert.equal(items[0].qty, 2);
});

test("an edited repeat can be confirmed only with the matching, available quote and recalculated fees", () => {
  const original = answer();
  const items = repeatItems(original.request.items, { [repeatKey(line({}))]: 1 });
  const q = { ...original.quote, total: 130, items_total: 125, discount: 5,
    lines: [{ product_id: "red", name: "ورد", qty: 1, unit_price: 125, line_total: 125 }] };
  const reviewed = repeatQuote(original, items, q);
  assert.ok(reviewed);
  assert.equal(reviewed.totals.now_total, 130);
  assert.equal(reviewed.totals.now_items, 120);
  assert.equal(reviewed.totals.now_delivery, 10);
  assert.equal(reviewed.lines[0].change, "up");
  assert.equal(reviewed.lines[0].qty, 1);
  assert.deepEqual(checkoutDraft(ORDER, reviewed).items, items);
  assert.equal(checkoutDraft(ORDER, reviewed).quote, q);
  assert.equal(repeatQuote(original, items, { ...q, lines: [{ ...q.lines[0], product_id: "pink" }] }), null);
  assert.equal(repeatQuote(original, items, { ...q, lines: [{ ...q.lines[0], qty: 2 }] }), null);
  assert.equal(repeatQuote(original, items, { ...q, availability: [{ product_id: "red", qty: 1, name: "ورد", state: "no_coverage" }] }), null);
  assert.equal(repeatQuote(original, [], q), null);
  assert.equal(original.request.items[0].qty, 2);
});
