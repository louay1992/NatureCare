import assert from "node:assert/strict";
import test from "node:test";
import { allowedChoice, blankChoice, doorProblems, doorSentence, hasChoices, isShipping, optionsPacket, paymentTags, prepaidMessage, shippingLine,
  whatsappLink, type CheckoutOptions } from "../src/live/storefront/checkoutOptions.ts";
import { offlineEstimate } from "../src/live/storefront/outboxModel.ts";
import { checkoutCustomer, type Catalog } from "../src/live/model.ts";

const on: CheckoutOptions = { door_enabled: true, door_fee: 1500, shamcash_enabled: true, prepaid_ready: true };

test("choices appear only when the administration turned an option on", () => {
  assert.equal(hasChoices(null), false);
  assert.equal(hasChoices({ ...on, door_enabled: false, shamcash_enabled: false }), false);
  assert.equal(hasChoices({ ...on, shamcash_enabled: false }), true);
});

test("a choice the administration no longer allows falls back to street and cash on delivery", () => {
  const c = { ...blankChoice(), mode: "door" as const, payment: "shamcash_prepaid" as const };
  assert.deepEqual([allowedChoice(c, on).mode, allowedChoice(c, on).payment], ["door", "shamcash_prepaid"]);
  assert.deepEqual([allowedChoice(c, { ...on, door_enabled: false }).mode], ["street"]);
  assert.equal(allowedChoice(c, { ...on, prepaid_ready: false }).payment, "shamcash_cod");
  assert.equal(allowedChoice(c, { ...on, shamcash_enabled: false }).payment, "cash");
  assert.deepEqual([allowedChoice(c, null).mode, allowedChoice(c, null).payment], ["street", "cash"]);
});

test("door address: required parts, one sentence for the captain, and what the server receives", () => {
  const door = { street: "المزة، شارع الفيلات", building: "12", floor: "3", apartment: "", landmark: "قرب الفرن" };
  assert.deepEqual(Object.keys(doorProblems({ ...door, street: "مز", floor: " " })), ["street", "floor"]);
  assert.equal(doorSentence(door), "المزة، شارع الفيلات، بناء 12، الطابق 3 — قرب الفرن");
  assert.deepEqual(optionsPacket({ mode: "door", door, payment: "shamcash_cod" }),
    { delivery_mode: "door", payment_method: "shamcash_cod", door_address: { street: "المزة، شارع الفيلات", building: "12", floor: "3", landmark: "قرب الفرن" } });
  assert.deepEqual(optionsPacket({ mode: "street", door, payment: "cash" }), { delivery_mode: "street", payment_method: "cash" });
});

test("order tags: door delivery, Sham Cash on delivery, prepaid waiting or paid; nothing for street cash", () => {
  assert.deepEqual(paymentTags({ delivery_mode: "street", door_fee: 0, method: "cash", status: "due" }), []);
  assert.deepEqual(paymentTags({ delivery_mode: "door", door_fee: 1500, method: "shamcash_prepaid", status: "awaiting" }).map((t) => [t.label, t.meaning]),
    [["لباب المنزل", "info"], ["بانتظار الدفع · شام كاش", "attention"]]);
  assert.deepEqual(paymentTags({ delivery_mode: "street", door_fee: 0, method: "shamcash_prepaid", status: "paid" }).map((t) => t.meaning), ["done"]);
  assert.deepEqual(paymentTags({ delivery_mode: "street", door_fee: 0, method: "shamcash_cod", status: "due" }).map((t) => t.label), ["شام كاش عند الاستلام"]);
});

test("the customer message carries the amount, the order and the code; WhatsApp gets an international number", () => {
  const text = prepaidMessage({ order_no: 812, customer_name: "سلمى", code: "SC-9988-77", account_name: "سامي" }, "1,747 ل.س");
  assert.match(text, /طلبك رقم 812/); assert.match(text, /1,747 ل.س/); assert.match(text, /SC-9988-77/); assert.match(text, /باسم: سامي/);
  const link = whatsappLink("0933 111 222", text);
  assert.ok(link.startsWith("https://wa.me/963933111222?text="));
  assert.equal(decodeURIComponent(link.split("text=")[1]), text);
});

test("an offline door order adds the saved door fee; an unknown fee is left to the server", () => {
  const catalog: Catalog = { categories: [], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1", delivery_fee: 5000 }],
    products: [{ id: "p1", name: "كريم", category_id: "c", description: "", price: 45000, max_profit: 5000, max_order_qty: 5, media: [] }] };
  const cart = [{ product_id: "p1", qty: 1, profit: 0 }];
  assert.deepEqual([offlineEstimate(catalog, cart, "pr1", "a1", 1500).delivery_fee, offlineEstimate(catalog, cart, "pr1", "a1", 1500).total], [6500, 51500]);
  assert.equal(offlineEstimate(catalog, cart, "pr1", "a1", null).total, null);
  assert.equal(offlineEstimate(catalog, cart, "pr1", "a1").delivery_fee, 5000);
});

test("a shipping area: no choices, street and cash to the server, and no street address needed", () => {
  const ship: CheckoutOptions = { door_enabled: false, door_fee: 0, shamcash_enabled: false, prepaid_ready: false, fulfillment: "shipping", shipping_company: "زاجل" };
  assert.equal(isShipping(ship), true);
  assert.equal(isShipping(on), false);
  assert.equal(isShipping(null), false);
  assert.equal(hasChoices(ship), false, "no delivery or payment choice in a shipping area");
  assert.equal(shippingLine(ship), "شحن عبر زاجل");
  assert.equal(shippingLine({ shipping_company: " " }), "شحن");
  // A door or Sham Cash choice left from a delivery area falls back to street and cash: what v2 accepts for shipping.
  const left = { ...blankChoice(), mode: "door" as const, payment: "shamcash_cod" as const };
  assert.deepEqual(optionsPacket(allowedChoice(left, ship)), { delivery_mode: "street", payment_method: "cash" });
  const c = { name: " عادل ", phone: "0933 111 111", address: "قدسيا، قرب الساحة", note: " اتصلي قبل " };
  assert.deepEqual(checkoutCustomer({ ...c, address: "" }, true), { name: "عادل", phone: "0933111111", address: "", note: "اتصلي قبل" });
  assert.equal(checkoutCustomer(c, true).address, "", "a stale street address is not sent with a shipping order");
  assert.throws(() => checkoutCustomer({ ...c, address: "" }), /عنواناً/, "a delivery order still needs its address");
  assert.throws(() => checkoutCustomer({ ...c, phone: "12" }, true), /موبايل/);
});
