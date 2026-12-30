import test from "node:test";
import assert from "node:assert/strict";
import { leadPlace, rowPlace, whereOf } from "../src/domain/where.ts";

const home = { door_address: { street: "شارع الجلاء", building: "الياسمين 14", floor: "3", apartment: "2", landmark: "قرب الصيدلية" }, customer_address: "المزة", area_id: "a" };
const written = { customer_address: "جانب الحديقة،  مقابل المدرسة", area_id: "a" };

test("a home delivery says the building first, then the way up to the customer", () => {
  assert.equal(whereOf(home, "المزة").head, "بناء الياسمين 14");
  assert.equal(rowPlace(home, "المزة"), "الطابق 3، شقة 2، بناء الياسمين 14");
  assert.equal(rowPlace(home, "المزة", { withArea: true }), "الطابق 3، شقة 2، بناء الياسمين 14، المزة");
  assert.deepEqual(leadPlace(home, "المزة"), ["الطابق 3، شقة 2", "شارع الجلاء"]);
});
test("a word he already wrote is not said twice", () => {
  assert.equal(whereOf({ door_address: { building: "بناء النور", floor: "الطابق الأرضي" } }, "المزة").head, "بناء النور");
  assert.equal(whereOf({ door_address: { building: "بناء النور", floor: "الطابق الأرضي" } }, "المزة").up, "الطابق الأرضي");
  assert.equal(whereOf({ door_address: { building: "البناء الأبيض" } }).head, "البناء الأبيض");
});
test("an address without parts stands as it was written, under its area", () => {
  assert.equal(whereOf(written, "المزة").head, "المزة");
  assert.equal(rowPlace(written, "المزة"), "جانب الحديقة، مقابل المدرسة");
  assert.deepEqual(leadPlace(written, "المزة"), ["جانب الحديقة، مقابل المدرسة"]);
});
test("an address typed over two lines, or with the city twice, is one line that says each part once", () => {
  const typed = { customer_address: "دبي\nدبي، شارع  النور", area_id: "a" };
  assert.equal(whereOf(typed, "المزة").written, "دبي، شارع النور");
  assert.equal(rowPlace(typed, "المزة"), "دبي، شارع النور");
});
test("nothing known still says something, once", () => {
  assert.equal(whereOf({}, null).head, "عنوان الزبون");
  assert.equal(rowPlace({ governorate: "دمشق" }, null), "دمشق");
  assert.equal(rowPlace({ customer_address: "المزة" }, "المزة", { withArea: true }), "المزة");
  assert.deepEqual(leadPlace({ customer_address: "المزة" }, "المزة"), []);
});
test("in the same building only the way up is said, and a captain who hides addresses reads areas", () => {
  assert.equal(rowPlace(home, "المزة", { inBuilding: true }), "الطابق 3، شقة 2، البناء نفسه");
  assert.equal(rowPlace(home, "المزة", { short: true }), "المزة");
});
