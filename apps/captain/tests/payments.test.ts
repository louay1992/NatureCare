import { test } from "node:test";
import assert from "node:assert/strict";
import { awaitingPayment, canChangePayment, cashDue, collectLabel, doorLine, orderShareText, paymentPills, whatsapp } from "../src/domain/model.ts";
import type { Order } from "../src/domain/types.ts";

const base = { id: "o1", order_no: 812, captain_id: "c", status: "in_delivery", customer_name: "سلمى", customer_phone: "0933111222", items_total: 240, delivery_fee: 1507,
  total: 1747, created_at: "2026-12-02T10:00:00Z", order_source: "marketer_app", order_items: [{ id: "i", qty: 2, unit_price: 120, list_price: 120, products: { name: "Rose" } }] } as Order;

test("nothing is collected at the door for a paid prepaid order; Sham Cash on delivery still collects", () => {
  assert.equal(cashDue({ ...base, payment_method: "shamcash_prepaid", payment_status: "paid" }), 0);
  assert.equal(cashDue({ ...base, payment_method: "shamcash_prepaid", payment_status: "awaiting" }), 1747);
  assert.equal(cashDue({ ...base, payment_method: "shamcash_cod", payment_status: "due" }), 1747);
  assert.equal(cashDue(base), 1747, "an older server without payment fields: cash as before");
});

test("a waiting prepaid order asks for the confirmation; the method changes only while open and unpaid", () => {
  assert.equal(awaitingPayment({ ...base, payment_method: "shamcash_prepaid", payment_status: "awaiting" }), true);
  assert.equal(awaitingPayment({ ...base, status: "delivered", payment_method: "shamcash_prepaid", payment_status: "awaiting" }), false);
  assert.equal(canChangePayment({ ...base, payment_method: "cash", payment_status: "due" }), true);
  assert.equal(canChangePayment({ ...base, payment_method: "shamcash_prepaid", payment_status: "paid" }), false);
  assert.equal(canChangePayment({ ...base, order_source: "personal_wallet", payment_method: "cash", payment_status: "due" }), false);
  assert.equal(canChangePayment(base), false, "no payment fields: no change offered");
});

test("card words, tags, door address, share text and the customer message follow the method", () => {
  assert.equal(collectLabel({ ...base, payment_method: "shamcash_prepaid", payment_status: "paid" }, true), "مدفوع مسبقاً · لا تحصيل");
  assert.equal(collectLabel({ ...base, payment_method: "shamcash_cod", payment_status: "due" }, true), "للتحصيل بشام كاش");
  assert.deepEqual(paymentPills({ delivery_mode: "door", payment_method: "shamcash_prepaid", payment_status: "awaiting" }).map((p) => p.key), ["door", "awaiting"]);
  assert.deepEqual(paymentPills({ delivery_mode: "street", payment_method: "cash", payment_status: "due" }), []);
  assert.equal(doorLine({ street: "المزة", building: "12", floor: "3", landmark: "قرب الفرن" }), "المزة، بناء 12، الطابق 3 — قرب الفرن");
  assert.equal(doorLine({ street: "شارع الجلاء", building: "بناء الياسمين 14", floor: "الطابق الأرضي", apartment: "شقة 2" }), "شارع الجلاء، بناء الياسمين 14، الطابق الأرضي، شقة 2", "a word he wrote himself is not said twice");
  const paid = { ...base, payment_method: "shamcash_prepaid" as const, payment_status: "paid" as const };
  assert.match(orderShareText(paid, "ل.س"), /المطلوب: 0/); assert.match(orderShareText(paid, "ل.س"), /مدفوع مسبقاً بشام كاش/);
  assert.match(decodeURIComponent(whatsapp(paid, "سامي", "", "ل.س", "963")), /مدفوع مسبقاً بشام كاش/);
});
