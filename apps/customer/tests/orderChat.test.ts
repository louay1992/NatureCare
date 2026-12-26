import { test } from "node:test";
import assert from "node:assert/strict";
import { orderLabel, orderPrompts, productPrompts, rememberOrder, takeOrder } from "../src/orderChat.ts";

test("chat takes only the order number and public stage, once, only for this account and seller", () => {
  const order = { order_no: 1523, stage: "scheduled" as const, recipient: { phone: "PRIVATE" }, delivery: { address: "PRIVATE" } };
  rememberOrder("SHOP", "me", order);
  assert.equal(takeOrder("OTHER", "me"), null);
  rememberOrder("SHOP", "me", order);
  assert.equal(takeOrder("SHOP", "another"), null);
  rememberOrder("SHOP", "me", order);
  const context = takeOrder("SHOP", "me");
  assert.deepEqual(context, { number: "1523", stage: "scheduled" });
  assert.equal(takeOrder("SHOP", "me"), null);
  assert.equal(orderLabel(context!), "الطلب رقم ١٥٢٣");
  assert.match(orderPrompts(context!).join(" "), /الموعد/);
  assert.match(orderPrompts({ ...context!, stage: "returned" }).join(" "), /الإرجاع/);
  assert.match(orderPrompts({ ...context!, stage: "ship_waiting" }).join(" "), /الشحنة/);
});

test("questions follow the product and chosen option without assuming every variant is colour", () => {
  assert.match(productPrompts({ option: null }, "اللون", true).join(" "), /الألوان/);
  assert.match(productPrompts({ option: null }, "الحجم", true).join(" "), /الأحجام/);
  assert.match(productPrompts({ option: "كبير" }, "الحجم", true)[0], /الحجم «كبير»/);
  assert.doesNotMatch(productPrompts({ option: "بمضخّة" }, "العبوة", true).join(" "), /لون|ألوان|البشرة/);
  assert.match(productPrompts(null).join(" "), /التوصيل/);
});
