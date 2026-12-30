import { test } from "node:test";
import assert from "node:assert/strict";
import { billOf, changeBox, custodyOf, custodySay, decisionWord, historyWord, payName, replyWord } from "../src/domain/order-page.ts";
import type { Order } from "../src/domain/types.ts";

const order = (over: Record<string, unknown> = {}) => ({ id: "a", order_no: 48, status: "in_delivery", total: 87500, items_total: 67500, delivery_fee: 20000, payment_method: "cash", payment_status: "due", fulfillment_type: "delivery", order_items: [], ...over }) as unknown as Order;
const money = (n: number) => n.toLocaleString("en-US");
const now = Date.parse("2026-12-30T12:00:00Z");

test("how he is paid has one name everywhere", () => {
  assert.equal(payName(order()), "نقداً عند الاستلام");
  assert.equal(payName(order({ payment_method: "shamcash_cod" })), "شام كاش عند الاستلام");
  assert.equal(payName(order({ payment_method: "shamcash_prepaid" })), "شام كاش مسبقاً، بانتظار الدفع");
  assert.equal(payName(order({ payment_method: "shamcash_prepaid", payment_status: "paid" })), "مدفوع مسبقاً بشام كاش");
  assert.equal(payName(order({ payment_method: "shamcash_cod", tsa_managed: true })), "شام كاش للإدارة، بانتظار الدفع");
  assert.equal(payName(order({ payment_method: "shamcash_cod", tsa_managed: true, tsa_review: true })), "شام كاش للإدارة، قيد التحقق");
  assert.equal(payName(order({ payment_method: "shamcash_cod", tsa_managed: true, payment_status: "paid" })), "مدفوع للإدارة");
  assert.equal(payName(order({ order_source: "personal_wallet", payment_status: "paid" })), "رصيد الزبون");
});
test("the bill adds up: what the offers or the administration took off stands on its own line", () => {
  assert.deepEqual(billOf(order()), { goods: 67500, fee: 20000, door: 0, collection: 0, off: 0 });
  assert.deepEqual(billOf(order({ total: 80000 })), { goods: 67500, fee: 20000, door: 0, collection: 0, off: 7500 });
  assert.deepEqual(billOf(order({ total: 90000, door_fee: 5000 })), { goods: 67500, fee: 20000, door: 5000, collection: 0, off: -2500 });
  assert.deepEqual(billOf(order({ fulfillment_type: "shipping", total: 90000, collection_fee: 2500 })), { goods: 67500, fee: 20000, door: 0, collection: 2500, off: 0 });
});
test("what a delivery does to his custody", () => {
  assert.equal(custodyOf(order(), 67500), 67500);
  assert.equal(custodyOf(order()), 67500);
  assert.equal(custodyOf(order({ payment_method: "shamcash_prepaid", payment_status: "paid" }), 67500), 67500);
  assert.equal(custodyOf(order({ payment_method: "shamcash_cod", tsa_managed: true, payment_status: "paid" }), 0), -20000);
  assert.equal(custodyOf(order({ order_source: "personal_wallet", payment_status: "paid" }), 0), -20000);
  assert.equal(custodySay(order(), 67500, money), "زادت بثمن المنتجات. أجرة التوصيل 20,000 لك.");
  assert.equal(custodySay(order({ payment_method: "shamcash_cod" }), 67500, money), "زادت بثمن المنتجات، والمال في حسابك بشام كاش. أجرة التوصيل 20,000 لك.");
  assert.equal(custodySay(order({ order_source: "personal_wallet", payment_status: "paid" }), -20000, money), "نقصت بأجرتك 20,000، فتبقى معك. الزبون دفع من رصيده.");
});
test("what the customer said on his page, in the captain's words", () => {
  assert.equal(replyWord(undefined), null);
  assert.deepEqual(replyWord({ approval: "pending" } as never), { title: "لم يفتح الزبون صفحة الطلب", note: "التأكيد اختياري ولا يمنع التسليم" });
  assert.deepEqual(replyWord({ approval: "pending", first_opened: "x" } as never), { title: "فتح الزبون صفحة الطلب", note: "التأكيد اختياري ولا يمنع التسليم" });
  assert.deepEqual(replyWord({ approval: "confirmed" } as never), { title: "أكّد الزبون الطلب" });
  assert.equal(replyWord({ approval: "dispute" } as never)?.title, "اعترض الزبون");
  assert.equal(replyWord({ approval: "unknown" } as never)?.title, "نفى الزبون الطلب");
  assert.equal(replyWord({ approval: "dispute", review: true } as never)?.title, "قيد المراجعة");
  assert.equal(replyWord({ approval: "resolved" } as never)?.title, "حُلّ الاعتراض");
});
test("an edit he has not seen: who, when, what, and why", () => {
  const items = (list: [string, number][]) => list.map(([name, qty]) => ({ product_id: name, name, qty }));
  const box = changeBox({ order_id: "a", revision: 4, seen: 3, latest: { actor_kind: "admin", actor_name: "x", reason: "الزبون ألغى الفرشاة", changes: [], at: "2026-12-30T11:51:00Z" },
    changes: [{ field: "total", before: 250000, after: 215000 }, { field: "items", before: items([["فرشاة", 1], ["سيروم", 1]]), after: items([["سيروم", 2]]) }, { field: "address", before: "المزة", after: "المالكي" }] }, money, now);
  assert.equal(box?.title, "الإدارة عدّلت الطلب قبل 9 دقائق");
  assert.deepEqual(box?.facts, [{ label: "المبلغ", was: "250,000", is: "215,000" }, { label: "حُذف", is: "فرشاة ×1" }, { label: "أُضيف", is: "سيروم ×1" }, { label: "العنوان", was: "المزة", is: "المالكي" }, { label: "السبب", is: "الزبون ألغى الفرشاة" }]);
  assert.equal(changeBox({ order_id: "a", revision: 4, seen: 4, latest: null, changes: [] }, money, now), null);
  assert.equal(changeBox({ order_id: "a", revision: 4, seen: 3, latest: null, changes: [{ field: "note", before: null, after: "اتصل" }] }, money, now)?.title, "تغيّر الطلب");
});
test("one step of its history, in words", () => {
  assert.equal(historyWord("in_delivery"), "قيد التوصيل");
  assert.equal(historyWord("something_new"), "تحديث على الطلب");
});

test("a question to the administration stands on the order's page until its answer is read", () => {
  const now = Date.parse("2026-12-30T12:00:00Z"), ask = { id: "d", order_id: "o", reason: "price" as const, note: "الزبون يقول غير هذا", status: "open" as const, seen: true, created_at: "2026-12-30T11:50:00Z" };
  assert.equal(decisionWord(undefined, now), null);
  assert.deepEqual(decisionWord(ask, now), { title: "قرار الإدارة مطلوب: المبلغ أو السعر", text: "أُرسل قبل 10 دقائق، ولم يصل رد بعد.", stands: true });
  const answered = { ...ask, status: "answered" as const, answer: "أبقِ المبلغ كما هو", seen: false };
  assert.deepEqual(decisionWord(answered, now), { title: "ردّت الإدارة", text: "أبقِ المبلغ كما هو", stands: true });
  // Once he has read it, it is no longer in his way; the row below still opens it.
  assert.equal(decisionWord({ ...answered, seen: true }, now)!.stands, false);
  assert.equal(decisionWord({ ...answered, status: "closed" as const, answer: null }, now)!.text, "أُغلق السؤال دون رد مكتوب.");
});
