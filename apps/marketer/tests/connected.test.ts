import test from "node:test";
import assert from "node:assert/strict";
import {
  lineFor,
  localPhone,
  checkoutCustomer,
  type Product,
} from "../src/live/model.ts";
const p = { id: "real-id", max_profit: 20, max_order_qty: 2 } as Product;
test("dashboard phones normalize to the managed identity", () => {
  for (const n of ["+963 944 123 456", "٠٩٤٤١٢٣٤٥٦", "00963944123456"])
    assert.equal(localPhone(n), "0944123456");
});
test("the checkout uses the catalogue quantity and per-unit margin constraints", () => {
  assert.deepEqual(lineFor(p, "٢", "١٩٫٥"), {
    product_id: "real-id",
    qty: 2,
    profit: 19.5,
  });
  for (const [q, x] of [
    ["3", "1"],
    ["1", "20.1"],
    ["1.1", "1"],
  ])
    assert.throws(() => lineFor(p, q, x));
});
test("validate customer and preserve the delivery address on submission", () => {
  const c = {
    name: "زبون",
    phone: "٠٩٤٤١٢٣٤٥٦",
    address: "العنوان ٥",
    note: "الطابق ٢",
  };
  assert.deepEqual(checkoutCustomer(c), { ...c, phone: "0944123456" });
  assert.throws(() => checkoutCustomer({ ...c, address: " " }));
});
import { resolveServer } from "../src/live/config.ts";
const url = "https://abcdefghijklmnopqrst.supabase.co";
const key = "sb_publishable_ABCDEFGHIJKLMNOPQRSTUVWX";
test("production is the default and keeps the stored session", () => {
  const s = resolveServer({});
  assert.equal(s.production, true);
  assert.equal(s.label, "");
  assert.equal(s.sessionKey, "naturecare-marketer-session");
  assert.match(s.url, /^https:\/\/kppfaheorfkpifihjcpw\.supabase\.co$/);
});
test("an acceptance server is labelled and never reuses a production session", () => {
  const s = resolveServer({
    EXPO_PUBLIC_SUPABASE_URL: url + "/",
    EXPO_PUBLIC_SUPABASE_KEY: key,
  });
  assert.equal(s.production, false);
  assert.equal(s.url, url);
  assert.notEqual(s.sessionKey, "naturecare-marketer-session");
  assert.match(s.sessionKey, /abcdefghijklmnopqrst$/);
  assert.match(s.label, /قبول/);
});
test("a half-set, unsafe or mismatched server is refused at start", () => {
  const bad = (env: Record<string, string>) =>
    assert.throws(() => resolveServer(env));
  bad({ EXPO_PUBLIC_SUPABASE_URL: url });
  bad({ EXPO_PUBLIC_SUPABASE_KEY: key });
  bad({
    EXPO_PUBLIC_SUPABASE_URL: "http://abcdefghijklmnopqrst.supabase.co",
    EXPO_PUBLIC_SUPABASE_KEY: key,
  });
  bad({
    EXPO_PUBLIC_SUPABASE_URL: "https://example.com",
    EXPO_PUBLIC_SUPABASE_KEY: key,
  });
  bad({
    EXPO_PUBLIC_SUPABASE_URL: url,
    EXPO_PUBLIC_SUPABASE_KEY: "sb_secret_ABCDEFGHIJKLMNOPQRSTUVWX",
  });
  bad({
    EXPO_PUBLIC_SUPABASE_URL: url,
    EXPO_PUBLIC_SUPABASE_KEY: "eyJhbGciOiJIUzI1NiJ9.service.role",
  });
  bad({
    EXPO_PUBLIC_SUPABASE_URL: "https://kppfaheorfkpifihjcpw.supabase.co",
    EXPO_PUBLIC_SUPABASE_KEY: key,
  });
});
import { orderProfit } from "../src/live/model.ts";
test("the order profit shows what remains, what was taken and what it was before", () => {
  const items = [
    { name: "ا", qty: 3, unit_price: 118.33, profit: 8.33 },
    { name: "ب", qty: 1, unit_price: 60, profit: 5 },
  ];
  assert.deepEqual(orderProfit({ items }), {
    profit: 29.99,
    discount: 0,
    before: 29.99,
  });
  assert.deepEqual(
    orderProfit({
      items,
      adjustments: [
        {
          amount: 4,
          reason: "اتفق الكابتن مع الزبون",
          decided_at: "2026-11-29T10:00:00Z",
        },
        { amount: 1.01, reason: "ثان", decided_at: "2026-11-29T11:00:00Z" },
      ],
    }),
    { profit: 29.99, discount: 5.01, before: 35 },
  );
  assert.deepEqual(orderProfit({ items: [], adjustments: [] }), {
    profit: 0,
    discount: 0,
    before: 0,
  });
});

test("a local acceptance stack is accepted only by an explicitly flagged acceptance build", () => {
  const local = { EXPO_PUBLIC_SUPABASE_URL: "http://10.0.2.2:54321", EXPO_PUBLIC_SUPABASE_KEY: "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH" };
  assert.throws(() => resolveServer(local), "without the flag an http address is refused");
  const s = resolveServer({ ...local, EXPO_PUBLIC_ACCEPTANCE_LOCAL: "1" });
  assert.equal(s.production, false);
  assert.match(s.label, /قبول/);
  assert.notEqual(s.sessionKey, resolveServer({}).sessionKey, "never reuses the production session");
  assert.throws(() => resolveServer({ ...local, EXPO_PUBLIC_SUPABASE_URL: "http://evil.example:54321", EXPO_PUBLIC_ACCEPTANCE_LOCAL: "1" }));
  assert.throws(() => resolveServer({ ...local, EXPO_PUBLIC_SUPABASE_KEY: "sb_secret_x0123456789012345678901", EXPO_PUBLIC_ACCEPTANCE_LOCAL: "1" }));
});
