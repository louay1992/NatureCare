import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesDeposit, followPayment, canProceed, paymentTitle, transactionDigits, type TsaIntent } from "../../../packages/naturecare-ui/src/shamCash.ts";
import { paymentTags, orderPaymentMessage } from "../src/live/storefront/checkoutOptions.ts";
import { walletRecords, type WalletStatement } from "../src/live/storefront/walletRecords.ts";
import { courierRecovery } from "../src/live/invest/courierRecovery.ts";
import { depositPreview } from "../src/live/screens/wallet/deposit.ts";
import { rawAmountText } from "../src/live/screens/wallet/amountInput.ts";

test("the notice needs both acknowledgements, irrespective of their order", () => {
  assert.equal(canProceed(9999, true), false);
  assert.equal(canProceed(20000, false), false);
  assert.equal(canProceed(10000, true), true);
  assert.equal(canProceed(0, true), false);
});

test("transaction ids remain strings and invalid input is never silently reinterpreted", () => {
  assert.equal(transactionDigits(" ۰۰2١٤٣ "), "002143");
  assert.equal(transactionDigits("١-٢ ۳"), "1-2 3");
});

test("a deposit can exceed the available balance, including zero, independently of pickup fees", () => {
  assert.equal(depositPreview(0, "").valid, false);
  assert.equal(depositPreview(0, "0.01").valid, true);
  assert.equal(depositPreview(9999, "1").projected, 10000);
  assert.equal(depositPreview(0, rawAmountText("۱۲٬۳۴۵٫٦٧")).projected, 12345.67);
  assert.equal(depositPreview(0.1, "1.2").projected, 1.3);
  assert.equal(depositPreview(0, "9999999999.99").valid, true);
  assert.equal(depositPreview(0, "10000000000").valid, false);
  assert.equal(depositPreview(0, "-1").valid, false);
  assert.equal(depositPreview(0, "4.123").valid, false);
});

test("a verified transfer is an independent deposit, not order profit", () => {
  const snapshot: WalletStatement = { balance: 1000, held: 0, settings: { min: 0, enabled: false, note: "" },
    entries: [{ kind: "shamcash_deposit", id: 21, at: "2026-12-25T12:00Z", amount: 1000 }], withdrawals: [] };
  assert.equal(walletRecords(snapshot, "sales").length, 0);
  assert.equal(walletRecords(snapshot, "deposits")[0].label, "إيداع عبر شام كاش");
});

test("both electronic methods mark the sale paid to the administration, with no second collection", () => {
  for (const method of ["shamcash_cod", "shamcash_prepaid"] as const) {
    const order = { method, delivery_mode: "street" as const, door_fee: 0, tsa_managed: true };
    assert.equal(paymentTags({ ...order, status: "paid" })[0].label, paymentTitle({ status: "paid", kind: "sale" } as TsaIntent));
    assert.equal(paymentTags({ ...order, status: "awaiting", tsa_review: true })[0].meaning, "attention");
  }
  const lines = orderPaymentMessage(450, "1,000 ل.س", "TEST-ADDRESS", "TEST-NOTE").split("\n");
  assert.equal(lines[1], "TEST-ADDRESS");
  assert.equal(lines[3], "TEST-NOTE");
  assert.match(lines[2], /ملاحظات الحوالة/);
});

test("live receipts coalesce bursts during a save and a read, retain fallback and detach", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0, closed = 0, writing = true;
  let signal!: () => void, resolve!: () => void;
  const stop = followPayment(() => new Promise<void>(done => { calls++; resolve = done; }),
    () => writing, () => 6000, notify => { signal = notify; return () => { closed++; }; });
  for (let i = 0; i < 100; i++) signal();
  t.mock.timers.tick(500);
  assert.equal(calls, 0);
  writing = false;
  t.mock.timers.tick(500);
  assert.equal(calls, 1);
  for (let i = 0; i < 100; i++) signal();
  t.mock.timers.tick(10000);
  assert.equal(calls, 1);
  resolve(); await Promise.resolve();
  t.mock.timers.tick(150);
  assert.equal(calls, 2);
  resolve(); await Promise.resolve();
  t.mock.timers.tick(6000);
  assert.equal(calls, 3);
  stop(); signal(); resolve(); await Promise.resolve();
  t.mock.timers.tick(60000);
  assert.equal(calls, 3);
  assert.equal(closed, 1);
});

test("deposit recovery requires the canonical id or the server-bound key and original amount", () => {
  const row = { id: "original", request_id: "retry", kind: "deposit", amount: 125 } as TsaIntent;
  assert.equal(matchesDeposit(row, "original"), true);
  assert.equal(matchesDeposit(row, "retry", 125), true);
  assert.equal(matchesDeposit(row, "other", 125), false);
  assert.equal(matchesDeposit(row, "retry", 126), false);
  assert.equal(matchesDeposit(row, "original", 126), false);
  assert.equal(matchesDeposit(row, "retry"), false);
  assert.equal(matchesDeposit({ ...row, kind: "captain" }, "retry", 125), false);
});

test("a reopened courier deposit only reads the saved key and preserves it across outages", async () => {
  const saved = new Map<string, unknown>();
  const store = {
    get: async <T>(key: string) => (saved.get(key) ?? null) as T | null,
    set: async (key: string, value: unknown) => { saved.set(key, value); },
    remove: async (key: string) => { saved.delete(key); },
  };
  const lost = courierRecovery(store, async () => { throw Error("offline"); });
  await lost.remember("Mira", "alternate");
  await assert.rejects(lost.restore("Mira"), /offline/);
  const reopened = courierRecovery(store, async id => {
    assert.equal(id, "alternate");
    return { id: "canonical", status: "confirmed" };
  });
  assert.equal(await reopened.restore("Huda"), null);
  await reopened.clear("Mira", "stale-key");
  assert.deepEqual(await reopened.restore("Mira"), { id: "alternate", order: { id: "canonical", status: "confirmed" } });
  await reopened.clear("Mira", "alternate");
  assert.equal(await reopened.restore("Mira"), null);
});
