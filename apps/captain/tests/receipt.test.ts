// What a delivered order leaves him with: what he took and how, whose it is, and how far his round has come.
import { test } from "node:test";
import assert from "node:assert/strict";
import { custodyWord, receiptOf, receiptShare, roundWord } from "../src/domain/receipt.ts";
import type { Order } from "../src/domain/types.ts";

const order = (patch: object = {}) => ({ id: "o", order_no: 41, customer_name: "زبونة تجريبية", total: 142500, items_total: 122500, delivery_fee: 20000, status: "delivered", order_items: [], delivered_at: "2026-12-22T10:00:00Z", ...patch }) as unknown as Order;

test("cash: the amount in his hand, his wage in it, and the goods on his custody", () => {
  const it = receiptOf(order(), "ل.س");
  assert.deepEqual([it.amount, it.how], [142500, "نقداً"]);
  assert.deepEqual(it.facts, [{ key: "fee", label: "أجرتك", value: 20000 }]);
  assert.match(it.say, /ثمن المنتجات على عهدتك للإدارة/);
  assert.equal(it.offer, null);
  assert.equal(receiptOf(order({ payment_method: "shamcash_cod" }), "ل.س").how, "بشام كاش");
});

test("nothing taken: who was paid, and his wage is kept", () => {
  const admin = receiptOf(order({ tsa_managed: true, payment_method: "shamcash_cod", payment_status: "paid" }), "ل.س");
  assert.deepEqual([admin.amount, admin.how], [0, "مدفوع للإدارة"]);
  assert.deepEqual(admin.facts, [{ key: "paid", label: "دفعه للإدارة بشام كاش", value: 142500 }, { key: "fee", label: "أجرتك", value: 20000 }]);
  assert.match(admin.say, /استلمت الإدارة قيمة الفاتورة/);
  const wallet = receiptOf(order({ order_source: "personal_wallet" }), "ل.س");
  assert.deepEqual([wallet.amount, wallet.how], [0, "مدفوع من رصيد الزبون"]);
  assert.match(wallet.say, /خُصمت أجرتك من المبلغ المستحق عليك/);
  const early = receiptOf(order({ payment_method: "shamcash_prepaid", payment_status: "paid" }), "ل.س");
  assert.deepEqual([early.amount, early.how], [0, "مدفوع مسبقاً بشام كاش"]);
});

test("an offer of the administration is written with who bears it", () => {
  const it = receiptOf(order({ discount: 10000, offer: { id: "t", title: "هدية الشتاء", kind: "amount", value: 10000 } }), "ل.س");
  assert.deepEqual(it.facts[0], { key: "discount", label: "عرض الإدارة · هدية الشتاء", value: -10000 });
  assert.match(it.offer!, /الخصم على حساب الإدارة/);
  // Without a wage nothing is said about one.
  assert.deepEqual(receiptOf(order({ delivery_fee: 0 }), "ل.س").facts, []);
});

test("how far the round has come, said only while it is this round's", () => {
  assert.equal(roundWord({ delivered: 2, all: 8 }), "طلبان من 8 في جولتك");
  assert.equal(roundWord({ delivered: 1, all: 8 }), "طلب واحد من 8 في جولتك");
  assert.equal(roundWord({ delivered: 8, all: 8 }), "تفتّحت زهرة يومك كاملة");
  assert.equal(roundWord({ delivered: 1, all: 1 }), "");
  assert.equal(roundWord({ delivered: 0, all: 3 }), "");
});

test("the receipt he shares has the order, the amount and the time", () => {
  const text = receiptShare(order(), "كابتن تجريبي", "ل.س");
  for (const part of [/الطلب 41/, /زبونة تجريبية/, /المبلغ المحصّل: .*142,500/, /كابتن تجريبي/]) assert.match(text, part);
  assert.match(receiptShare(order({ tsa_managed: true, payment_method: "shamcash_cod", payment_status: "paid" }), "ك", "ل.س"), /مدفوع للإدارة بشام كاش: .*142,500/);
});

test("what the delivery did to his custody, from the two figures the server gave", () => {
  const word = (...args: Parameters<typeof custodyWord>) => custodyWord(...args).replace(/\u00a0/g, " ");
  assert.equal(word(order(), 35000, 157500, "ل.س"), "زادت بثمن المنتجات. أجرة التوصيل 20,000 ل.س لك");
  assert.equal(word(order({ payment_method: "shamcash_cod" }), 0, 122500, "ل.س"), "زادت بثمن المنتجات، والمال في حسابك بشام كاش. أجرة التوصيل 20,000 ل.س لك");
  assert.equal(word(order({ order_source: "personal_wallet" }), 35000, 15000, "ل.س"), "نقصت بأجرتك 20,000 ل.س، فتبقى معك");
  // Something else moved it as well: the figures stand, and no reason is given that would not add up.
  assert.equal(word(order(), 35000, 90000, "ل.س"), "أجرة التوصيل 20,000 ل.س لك");
  assert.equal(word(order({ delivery_fee: 0, total: 100 }), 0, 100, "ل.س"), "زادت بثمن المنتجات");
});
