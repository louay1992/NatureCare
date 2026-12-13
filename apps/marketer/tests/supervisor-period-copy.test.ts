// The team lists name their period with the right Arabic count (NC355-85): Android screenshot 23-orders-7 on 0b0e61f
// read «أُنشئت في آخر 7 يوماً» under the orders list, and each team row labelled its count «طلبات 7 يوماً».
import assert from "node:assert/strict";
import test from "node:test";
import { memberPeriodLabel, ordersRule } from "../src/live/supervisor/periodCopy.ts";

test("the orders list rule counts its days in correct Arabic for every period and state", () => {
  assert.equal(ordersRule("all", 7), "أُنشئت في آخر 7 أيام، دون الملغاة");
  assert.equal(ordersRule("all", 30), "أُنشئت في آخر 30 يوماً، دون الملغاة");
  assert.equal(ordersRule("all", 90), "أُنشئت في آخر 90 يوماً، دون الملغاة");
  assert.equal(ordersRule("delivered", 7), "سُلّمت في آخر 7 أيام، مهما كان تاريخ إنشائها");
  assert.equal(ordersRule("delivered", 90), "سُلّمت في آخر 90 يوماً، مهما كان تاريخ إنشائها");
  assert.equal(ordersRule("cancelled", 7), "ملغاة أو مرتجعة، أُنشئت في آخر 7 أيام");
  assert.equal(ordersRule("cancelled", 30), "ملغاة أو مرتجعة، أُنشئت في آخر 30 يوماً");
  assert.equal(ordersRule("open", 7), "مفتوحة الآن، مهما كان تاريخ إنشائها");
});

test("a team row labels its order count with the period in correct Arabic", () => {
  assert.equal(memberPeriodLabel(7), "طلبات 7 أيام");
  assert.equal(memberPeriodLabel(30), "طلبات 30 يوماً");
  assert.equal(memberPeriodLabel(90), "طلبات 90 يوماً");
});
