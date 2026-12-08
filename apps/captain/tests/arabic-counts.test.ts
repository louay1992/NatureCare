import { test } from "node:test";
import assert from "node:assert/strict";
import { countAr, PIECES, ORDERS, PRODUCTS } from "../src/domain/arabic.ts";
import { cleanAddress } from "../src/domain/location.ts";
import { cardTimes } from "../src/domain/model.ts";

test("Arabic counts agree with the number (one, two, three to ten, eleven and up)", () => {
  assert.equal(countAr(1, PIECES), "قطعة واحدة");
  assert.equal(countAr(2, PIECES), "قطعتان");
  assert.equal(countAr(3, PIECES), "3 قطع");
  assert.equal(countAr(10, PIECES), "10 قطع");
  assert.equal(countAr(11, PIECES), "11 قطعة");
  assert.equal(countAr(0, PIECES), "0 قطعة");
  assert.equal(countAr(1, ORDERS), "طلب واحد");
  assert.equal(countAr(2, ORDERS), "طلبان");
  assert.equal(countAr(5, ORDERS), "5 طلبات");
  assert.equal(countAr(12, ORDERS), "12 طلبًا");
  assert.equal(countAr(2, PRODUCTS), "منتجان");
  assert.equal(countAr(4, PRODUCTS), "4 منتجات");
  assert.equal(countAr(103, PRODUCTS), "103 منتجات");
  assert.equal(countAr(111, PIECES), "111 قطعة");
});

test("an address keeps one line: no line breaks and no repeated parts", () => {
  assert.equal(cleanAddress("Dubai\nDubai"), "Dubai");
  assert.equal(cleanAddress("  المزة \n شارع الجلاء  "), "المزة، شارع الجلاء");
  assert.equal(cleanAddress("المزة، المزة، شارع 8"), "المزة، شارع 8");
  assert.equal(cleanAddress("dubai Dubai"), "dubai");
  assert.equal(cleanAddress(""), "");
  assert.equal(cleanAddress(null), "");
  assert.equal(cleanAddress("مزة جبل 86"), "مزة جبل 86");
});

test("a card names its times and does not repeat an equal one", () => {
  const now = new Date("2026-12-09T10:00:00Z").getTime();
  const same = cardTimes({ created_at: "2026-12-09T09:28:00Z", status_at: "2026-12-09T09:28:30Z", status: "assigned" }, now);
  assert.deepEqual(same.map((t) => t.label), ["أُنشئ وأُسند"]);
  const later = cardTimes({ created_at: "2026-12-09T08:00:00Z", status_at: "2026-12-09T09:30:00Z", status: "in_delivery" }, now);
  assert.deepEqual(later.map((t) => t.label), ["أُنشئ", "بدأ التوصيل"]);
  const other = cardTimes({ created_at: "2026-12-09T08:00:00Z", status_at: "2026-12-09T09:30:00Z", status: "no_answer" }, now);
  assert.equal(other[1].label, "لم يتم الرد");
  assert.ok(other.every((t) => t.text.length > 0));
});

test("a fresh order says how long ago it came, an older one its time", async () => {
  const { cardAge } = await import("../src/domain/model.ts");
  const now = new Date("2026-12-09T10:00:00Z").getTime();
  assert.equal(cardAge("2026-12-09T09:59:40Z", now), "الآن");
  assert.equal(cardAge("2026-12-09T09:46:00Z", now), "منذ 14 د");
  assert.match(cardAge("2026-12-09T07:00:00Z", now), /\d{1,2}:\d{2}/);
  assert.equal(cardAge("", now), "");
});
