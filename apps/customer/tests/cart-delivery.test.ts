import assert from "node:assert/strict";
import test from "node:test";
import { applyAddress, incompatibleProducts } from "../src/cartDelivery.ts";
import { checkContact, contactPayload, deliveryOptions } from "../src/checkout.ts";
import { store, ROSE, SOAP } from "./fixture.ts";

test("choosing a saved address keeps contact edits but replaces all door details, including old landmarks", () => {
  const form = { name: "سارة", phone: "0944123456", contactPhone: "0944123457", backupPhone: "", address: "السابق", note: "اتصل قبل الوصول",
    door: { street: "القديم", building: "1", floor: "2", apartment: "3", landmark: "الحديقة" } };
  const address = { kind: "home" as const, label: "المنزل", id: "1", province: "P", area: "A", provinceName: "دمشق", areaName: "المزة",
    detail: "شارع الجلاء", building: "8", floor: "الأول", apartment: "" };
  const selected = applyAddress(form, address);
  assert.deepEqual(contactPayload(selected), { ...contactPayload(form), address: address.detail });
  assert.deepEqual(selected.door, { street: address.detail, building: "8", floor: "الأول", apartment: "", landmark: "" });
  assert.deepEqual(checkContact(selected, { door: true, shipping: false }), {});
  assert.notDeepEqual(deliveryOptions(true, form), deliveryOptions(true, selected));
  assert.equal(form.address, "السابق");
  const detail = "شارع الجلاء " + "شارع ".repeat(35) + "قرب المركز التجاري، المدخل الخلفي";
  const expanded = applyAddress(form, { ...address, detail });
  assert.equal(expanded.address, detail);
  assert.equal(expanded.door.street + " " + expanded.door.landmark, detail);
  assert.ok(expanded.door.street.length <= 200 && expanded.door.landmark.length <= 200);
  const solid = applyAddress(form, { ...address, detail: "س".repeat(300) });
  assert.equal(solid.door.street.length, 200);
  assert.equal(solid.door.landmark.length, 100);
});

test("reorder and checkout reject excluded provinces once per product, respecting option and item selection", () => {
  const shop = store();
  shop.products[0].name += " / غير متوفر دمشق حمص";
  const items = [{ product_id: ROSE, option_id: "red", qty: 1 }, { product_id: ROSE, option_id: "pink", qty: 1 }];
  assert.deepEqual(incompatibleProducts(shop, items, "حمص"), ["كريم الورد"]);
  assert.deepEqual(incompatibleProducts(shop, items, "حلب"), []);
  assert.deepEqual(incompatibleProducts(shop, [{ product_id: SOAP, qty: 1 }], "دمشق"), []);
});
