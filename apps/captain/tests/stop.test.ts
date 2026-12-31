import { test } from "node:test";
import assert from "node:assert/strict";
import { alikeOf, asRead, cashAnswer, changedSince, confirmWords, gateOf, keepHands, leafTone, mayShow, moneySay, whyHidden, type Hand } from "../src/domain/stop.ts";
import type { Order } from "../src/domain/types.ts";

const order = (over: Partial<Order> = {}) => ({ id: "a", order_no: 48, customer_name: "رغد الأتاسي", status: "in_delivery", total: 87500, items_total: 67500, delivery_fee: 20000, payment_method: "cash", payment_status: "due", fulfillment_type: "delivery", order_items: [{ id: "i1", qty: 1 }, { id: "i2", qty: 2 }], ...over }) as unknown as Order;
const calm = { out: 0, short: 0, alike: false, away: false };
const gate = (o = order(), known = {}, hand: Hand = {}, at = {}) => gateOf(o, known, hand, { ...calm, ...at });
const money = (n: number) => n.toLocaleString("en-US");

test("the step at the customer: what stops the order comes before what he still has to do, and the delivery comes last", () => {
  assert.equal(gate(), "give");
  assert.equal(gate(order({ status: "delivered" })), "done");
  assert.equal(gate(order({ status: "cancelled" })), "off");
  assert.equal(gate(order({ status: "returned" })), "off");
  assert.equal(gate(order(), { reply: { approval: "dispute" } }), "stop");
  assert.equal(gate(order({ status: "assigned" }), { reply: { review: true } }), "stop");
  assert.equal(gate(order(), { hold: true }), "hold");
  assert.equal(gate(order(), { wait: [{}] }), "hold");
  assert.equal(gate(order({ status: "assigned" })), "start");
  assert.equal(gate(order({ status: "no_answer" })), "start");
  assert.equal(gate(order(), {}, {}, { away: true }), "start");
  const changed = { revision: { revision: 4, seen: 3, changes: [{ field: "total", before: 1, after: 2 }] } };
  assert.equal(gate(order(), changed), "edit");
  assert.equal(gate(order(), {}, {}, { out: 1, short: 1 }), "out");
  assert.equal(gate(order(), {}, {}, { short: 1 }), "short");
  assert.equal(gate(order(), changed, {}, { out: 1 }), "edit", "he reads what changed before he takes the piece out");
  assert.equal(gate(order(), {}, {}, { moved: true }), "edit", "an amount that moved while he read the page is read before it is taken");
});
test("what he read at the customer: other money, pieces, payer or person stop the hand-over; a payment that arrives does not", () => {
  const line = { id: "i1", product_id: "p", qty: 2, unit_price: 100, products: { name: "صابون" } }, other = { ...line, id: "i2" };
  const o = order({ customer_address: "المزة", captain_id: "c", order_items: [line, other] as never }), read = asRead(o);
  assert.equal(changedSince(null, o), false);
  assert.equal(changedSince(read, order({ id: "b", total: 1 })), false, "another order is read for itself");
  assert.equal(changedSince(read, { ...o, tracking_revision: 17, delivery_note: "اتصل قبل الوصول" } as never), false);
  assert.equal(changedSince(read, { ...o, order_items: [other, line] as never }), false, "the same pieces in another order of the list");
  for (const patch of [{ total: 90000 }, { payment_method: "shamcash_cod" }, { customer_name: "سلمى الأتاسي" }, { customer_address: "المالكي" }, { fulfillment_type: "shipping" },
    { fulfillment_warehouse_id: "w2" }, { order_items: [line] }, { order_items: [{ ...line, qty: 3 }, other] }, { order_items: [{ ...line, unit_price: 120 }, other] }])
    assert.equal(changedSince(read, { ...o, ...patch } as never), true, JSON.stringify(patch));
  const sham = order({ payment_method: "shamcash_prepaid", tsa_managed: true }), waiting = asRead(sham);
  assert.equal(changedSince(waiting, { ...sham, tsa_review: true }), false, "the office looks into the transfer: the page says so itself");
  assert.equal(changedSince(waiting, { ...sham, payment_status: "paid" }), false, "the transfer arrived: he waited for it");
  assert.equal(changedSince(waiting, { ...sham, tsa_managed: false }), true, "the money now goes to another wallet");
});
test("an answer that never came back stands above everything until it is checked", () => {
  assert.equal(gate(order(), { unsure: true }), "unsure");
  assert.equal(gate(order({ status: "delivered" }), { unsure: true }), "done", "the server has it");
});
test("two bags with nearly one name: he says once which one is in his hand", () => {
  assert.equal(gate(order(), {}, {}, { alike: true }), "bag");
  assert.equal(gate(order(), {}, { bag: true }, { alike: true }), "give");
  const a = order({ customer_name: "سمر حمدان" }), b = order({ id: "b", customer_name: "سمر حمدون" }), c = order({ id: "c", customer_name: "هالة درويش" }), d = order({ id: "d", customer_name: "سمر حمدان", status: "assigned" });
  assert.deepEqual(alikeOf(a, [a, b, c, d]).map((o) => o.id), ["b"], "only those he carries now");
  assert.deepEqual(alikeOf(order({ customer_name: "أحمد" }), [order({ id: "x", customer_name: "احمد" })]).map((o) => o.id), ["x"], "the letters are the same to the eye");
  assert.deepEqual(alikeOf(order({ customer_name: "علي" }), [order({ id: "x", customer_name: "منى" })]).map((o) => o.id), [], "short names that differ are not alike");
});
test("money at the administration, a transfer to him, and the code of a fast order each wait for their own step", () => {
  assert.equal(gate(order({ payment_method: "shamcash_prepaid", payment_status: "due" })), "pay");
  assert.equal(gate(order({ payment_method: "shamcash_cod", tsa_managed: true } as never)), "pay");
  assert.equal(gate(order({ payment_method: "shamcash_prepaid", payment_status: "paid" })), "give");
  assert.equal(gate(order(), { reply: { pin_required: true } }), "code");
  assert.equal(gate(order(), { reply: { pin_required: true, verified: true } }), "give");
  const sham = order({ payment_method: "shamcash_cod" });
  assert.equal(gate(sham), "mine");
  assert.equal(gate(sham, {}, { saw: 87500 }), "give");
  assert.equal(gate(sham, {}, { saw: 80000 }), "mine", "the amount changed after he saw the transfer");
});
test("less than the bill is never a delivery, and a figure that is far too large is asked about once", () => {
  assert.deepEqual(cashAnswer(87500, {}), { typed: false, got: 0, miss: 0, back: 0, odd: false });
  assert.deepEqual(cashAnswer(87500, { took: 80000 }), { typed: true, got: 80000, miss: 7500, back: 0, odd: false });
  assert.deepEqual(cashAnswer(87500, { took: 100000 }), { typed: true, got: 100000, miss: 0, back: 12500, odd: false });
  assert.equal(cashAnswer(87500, { took: 875000 }).odd, true);
  assert.equal(cashAnswer(87500, { took: 875000, odd: 875000 }).odd, false);
  assert.equal(gate(order(), {}, { took: 80000 }), "lack");
  assert.equal(gate(order(), {}, { took: 875000 }), "odd");
  assert.equal(gate(order(), {}, { took: 100000 }), "give");
});
test("the customer sees an amount only when it is the final one", () => {
  const sees = (o: Order, known = {}, hand: Hand = {}, at = {}) => mayShow(gate(o, known, hand, at), o, hand);
  assert.equal(sees(order()), true);
  assert.equal(sees(order(), {}, {}, { short: 1 }), false);
  assert.equal(sees(order(), { hold: true }), false);
  assert.equal(sees(order(), { reply: { approval: "unknown" } }), false);
  assert.equal(sees(order({ payment_method: "shamcash_prepaid", payment_status: "due" })), true, "he shows his own account");
  assert.equal(sees(order({ payment_method: "shamcash_cod", tsa_managed: true } as never)), false, "the administration's code has its own page");
  const sham = order({ payment_method: "shamcash_cod" });
  assert.equal(sees(sham), true);
  assert.equal(sees(sham, {}, { saw: 80000 }), false, "he already received something else");
  assert.match(whyHidden("short"), /الكيس ناقص/);
  assert.match(whyHidden("stop"), /أعد الهاتف إليك/);
});
test("the leaf says how the order stands", () => {
  const tone = (o: Order, known = {}, face: "order" | "customer" = "order", at = {}) => leafTone(o, known, gate(o, known, {}, at), face);
  assert.equal(tone(order()), "");
  assert.equal(tone(order(), {}, "customer", { short: 1 }), "wait");
  assert.equal(tone(order(), {}, "order", { short: 1 }), "");
  assert.equal(tone(order(), { reply: { approval: "dispute" } }), "stop");
  assert.equal(tone(order({ payment_method: "shamcash_prepaid", payment_status: "paid" })), "free");
  assert.equal(tone(order({ payment_method: "shamcash_prepaid", payment_status: "due" })), "wait");
  assert.equal(tone(order({ status: "cancelled" })), "off");
  assert.equal(tone(order({ status: "delivered" })), "done");
  assert.equal(tone(order(), { unsure: true }), "wait");
});
test("the button that records a delivery says the amount he took, and what he gave back", () => {
  assert.deepEqual(confirmWords(order(), {}, money, false), { label: "سلّمت 48 وحصّلت 87,500", back: "" });
  assert.deepEqual(confirmWords(order(), { took: 100000 }, money, false), { label: "سلّمت 48 وحصّلت 87,500", back: "وأعدت 12,500" });
  assert.equal(confirmWords(order(), {}, money, true).label, "سلّمت 48 وحصّلت مبلغه");
  assert.equal(confirmWords(order({ payment_method: "shamcash_cod" }), { saw: 87500 }, money, false).label, "سلّمت 48 ووصلني 87,500");
  assert.equal(confirmWords(order({ payment_method: "shamcash_prepaid", payment_status: "paid" }), {}, money, false).label, "سلّمت 48 دون تحصيل");
});
test("one sentence about money that he does not take himself", () => {
  assert.match(moneySay(order({ payment_method: "shamcash_prepaid", payment_status: "paid" }), money), /ثمن المنتجات 67,500 عهدتك.*أجرتك 20,000 لك/);
  assert.match(moneySay(order({ payment_method: "shamcash_prepaid", payment_status: "due" }), money), /إلى حسابك أنت/);
  assert.match(moneySay(order({ payment_method: "shamcash_cod", tsa_managed: true, payment_status: "paid" } as never), money), /عند الإدارة، ولا تدخل عهدتك/);
  assert.match(moneySay(order({ order_source: "personal_wallet", payment_status: "paid" } as never), money), /رصيد/);
  assert.equal(moneySay(order(), money), "منتجات 67,500، توصيل 20,000");
});
test("what he wrote at a customer goes when the order leaves his hands, and stays while an answer is missing", () => {
  const hands = { a: { took: 5 }, b: { saw: 7 }, c: { sent: "2026-12-30T10:00:00Z" }, d: { memo: "2026-12-30T10:00:00Z" } };
  assert.deepEqual(Object.keys(keepHands(hands, [order(), order({ id: "c", status: "delivered" })])), ["a", "d"]);
  assert.deepEqual(Object.keys(keepHands(hands, [order({ id: "c" })])), ["c", "d"]);
  assert.deepEqual(Object.keys(keepHands(hands, [order({ status: "cancelled" })])), ["a", "c", "d"], "a cancelled order still says what he took, so that he gives it back");
  const same = { a: { took: 5 } };
  assert.equal(keepHands(same, [order()]), same, "nothing to write again");
});

test("a fast order whose time ended on the way is handed over only after its amount is put right", () => {
  assert.equal(gate(order(), {}, {}, { late: true }), "late");
  assert.equal(gate(order(), { reply: { approval: "dispute" } }, {}, { late: true }), "stop");
  assert.equal(gate(order(), {}, {}, { late: true, out: 1 }), "late", "the amount first: it may change what he reads next");
  assert.equal(mayShow("late", order(), {}), false);
  assert.match(whyHidden("late"), /انتهت مهلة السريع/);
});
