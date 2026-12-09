import assert from "node:assert/strict";
import test from "node:test";
import { canonicalSyrianMobile, normalizeSyrianMobileInput, validateSyrianMobile } from "../src/live/syrianMobile.ts";
import { checkoutCustomer, localPhone, phoneProblem, registerProblems, type Order } from "../src/live/model.ts";
import { deliveredCustomers } from "../src/live/storefront/orderHistory.ts";

const equivalent = [
  "0941234567", "٠٩٤١٢٣٤٥٦٧", "+963 941-234-567", "+٩٦٣ ٩٤١-٢٣٤-٥٦٧", "٠9٤12٣٤5٦7",
  "\u200f+٩٦٣\u00a0٩٤١\u2011٢٣٤\u2011٥٦٧\u200e", "\u061c\u2066+963941234567\u2069",
  "۰۹۴۱۲۳۴۵۶۷", "+963\u202f941\u2009234\u3000567",
];
test("requested ASCII, Arabic, mixed and WhatsApp-style clipboard forms have one identity", () => {
  for (const raw of equivalent) {
    assert.equal(canonicalSyrianMobile(raw), "+963941234567", raw);
    assert.equal(validateSyrianMobile(raw).local, "0941234567", raw);
    assert.equal(localPhone(raw), "0941234567", raw);
    assert.equal(phoneProblem(raw), "", raw);
  }
});

test("2026 assigned ranges pass; unused allocations are not accepted as new numbers", () => {
  for (const prefix of ["090", "093", "094", "095", "096", "098", "099"]) {
    assert.equal(validateSyrianMobile(prefix + "1234567").valid, true, prefix);
    assert.equal(validateSyrianMobile("+963" + prefix.slice(1) + "1234567").valid, true, prefix);
  }
  for (const prefix of ["091", "092", "097"])
    assert.equal(validateSyrianMobile(prefix + "1234567").error, "prefix", prefix);
});

test("malformed input stays editable and never becomes a silently repaired identity", () => {
  const cases: Array<[string, string]> = [
    ["", "required"], ["\u200f  ", "required"], ["0", "too_short"], ["+96", "too_short"],
    ["094123456", "too_short"], ["09412345678", "too_long"],
    ["+96394123456", "too_short"], ["+9639412345678", "too_long"],
    ["+964941234567", "prefix"], ["+9630941234567", "prefix"], ["0111234567", "prefix"],
    ["09412a34567", "characters"], ["094١٢س34567", "characters"], ["(094)1234567", "characters"],
    ["0941.234567", "characters"], ["0941\u200b234567", "characters"],
    ["0941+234567", "direction"], ["++963941234567", "direction"], ["963941234567+", "direction"],
    ["7654321490", "prefix"], ["00963941234567", "prefix"], ["963941234567", "prefix"], ["941234567", "prefix"],
  ];
  for (const [raw, error] of cases) {
    const result = validateSyrianMobile(raw);
    assert.equal(result.error, error, raw);
    assert.equal(result.canonical, null, raw);
    assert.equal(result.local, null, raw);
    assert.ok(result.message, raw);
  }
  assert.equal(normalizeSyrianMobileInput("09412a34567"), "09412a34567");
  assert.equal(normalizeSyrianMobileInput("7654321490"), "7654321490", "never reverse actual digits");
});

test("old accounts retain exactly their local Auth alias in both input forms", () => {
  for (const prefix of ["090", "091", "092", "093", "094", "095", "096", "097", "098", "099"]) {
    const local = prefix + "1234567";
    for (const raw of [local, "+963" + local.slice(1)]) {
      const parsed = validateSyrianMobile(raw, { allowLegacyPrefix: true });
      assert.equal(parsed.local + "@sales.naturecare.local", local + "@sales.naturecare.local");
    }
  }
  for (const raw of ["00963941234567", "963941234567", "941234567"]) {
    assert.equal(canonicalSyrianMobile(raw), null, "new fields do not silently infer omitted prefixes");
    assert.equal(canonicalSyrianMobile(raw, { allowLegacyFormat: true }), "+963941234567");
  }
});

test("checkout and registration validate original input before writing the legacy local representation", () => {
  const c = { name: "زبون اختبار", phone: "", address: "عنوان اختبار", note: "" };
  for (const phone of equivalent) assert.equal(checkoutCustomer({ ...c, phone }).phone, "0941234567");
  for (const phone of ["09412a34567", "094123456", "09412345678", "0911234567", "963941234567"])
    assert.throws(() => checkoutCustomer({ ...c, phone }));
  const form = { name: "مسوقة اختبار", phone: "0941234567", province: "p", password: "fixture-pass", confirm: "fixture-pass", code: "TEAM123" };
  for (const phone of equivalent) assert.deepEqual(registerProblems({ ...form, phone }), {});
  assert.ok(registerProblems({ ...form, phone: "0911234567" }).phone);
});

test("equivalent historical customer phones produce one customer without changing old orders", () => {
  const orders = equivalent.map((customer_phone, index) => ({
    id: String(index), order_no: index + 1, status: "delivered", customer_name: "زبون اختبار", customer_phone,
    customer_address: "عنوان اختبار", created_at: "2026-12-09T10:00:00Z", status_at: "2026-12-09T11:00:00Z",
    delivered_at: "2026-12-09T11:00:00Z", items: [],
  } as unknown as Order));
  const customers = deliveredCustomers(orders);
  assert.equal(customers.length, 1);
  assert.equal(customers[0].phone, "0941234567");
  assert.equal(customers[0].delivered, equivalent.length);
  assert.deepEqual(orders.map((order) => order.customer_phone), equivalent);
});
