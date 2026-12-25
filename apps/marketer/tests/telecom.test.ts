import { test } from "node:test";
import assert from "node:assert/strict";
import { matches, quoteFor, readHistory, readHome, readTransfer, reservation, serviceCodes, statusCodes, type Transfer } from "../src/live/telecom/model.ts";
import { reserve } from "../src/live/telecom/reserve.ts";
import { readRoute, routeToParam } from "../src/live/web/routes.ts";
import { sellerWorkspace } from "../src/live/supervisor/storefront.ts";

const owner = "ba3e3cb9-7ff9-4bc6-958b-b902c88ae2ff";
const version = "ed4791dd-00ca-4595-8ca0-668fc3dbc617";
const id = "2fa6db3c-c229-4aa1-935b-425d7f9474e3";
const expiry = new Date(Date.now() + 3600000).toISOString();
const t = { service: "mtn", version, expires_at: expiry, amount: 100000, price: 110000 } as const;
const home = readHome({ available: 120000, held: 1000, tariffs: [t] });
const quote = quoteFor(home, "mtn", version, "٠٩٣٣ ۰۲۳ ٤٥٦")!;
const record: Transfer = {
  request_id: id, transfer_no: 123, service: t.service, amount: t.amount, price: t.price, status: "wait",
  phone: "09••••3456", balance_before: home.available, balance_after: 10000,
  created_at: expiry, updated_at: expiry, provider_order_id: "0009320", transfer_ref: null,
};
const ports: Parameters<typeof reserve>[2] = {
  current: () => true, verify: async () => true, next: () => id, home: async () => home,
  remembered: async () => null, remember: async () => {}, lookup: async () => null, send: async () => record,
};

test("account and home routes keep no transaction, cannot enter from Plus or bypass wallet lock", () => {
  for (const tab of ["home", "account"] as const) {
    const param = routeToParam({ tab, productsView: "home", layers: [{ k: "telecom" }] });
    assert.equal(param, tab + "/telecom");
    assert.deepEqual(readRoute("?s=" + param, { walletLocked: true })?.layers, []);
    assert.deepEqual(readRoute("?s=" + param + "/confirm", { walletLocked: false })?.layers, [{ k: "telecom" }]);
    assert.deepEqual(readRoute("?s=" + param + ":123", { walletLocked: false })?.layers, []);
  }
  assert.deepEqual(readRoute("?s=account/programme/telecom", { walletLocked: false })?.layers, [{ k: "programme" }]);
  assert.equal(sellerWorkspace(false, { role: "marketer", membership: "approved" }), true);
  assert.equal(sellerWorkspace(true, { role: "supervisor", supervision: { state: "active", teams: [{ id }] } }), true);
  assert.equal(sellerWorkspace(true, { role: "supervisor", supervision: { state: "disabled" } }), false);
  for (const variant of [true, false]) assert.equal(sellerWorkspace(variant, { role: "captain", membership: "approved" }), false);
});

test("only server-authorized SYP offers and strict Syrian mobile numbers can be confirmed", () => {
  assert.equal(quote.phone, "0933023456");
  for (const service of serviceCodes) {
    const value = { ...home, tariffs: [{ ...t, service }] };
    assert.equal(quoteFor(value, service, version, "+963933023456")?.phone, quote.phone);
    for (const phone of ["", "0912123456", "09330234567", "x0933023456", "+963933023456+"]) {
      assert.equal(quoteFor(value, service, version, phone), null);
    }
  }
  assert.equal(quoteFor(home, "syriatel", version, quote.phone), null);
  assert.equal(quoteFor(home, "mtn", version, quote.phone, Date.parse(expiry)), null);
  assert.equal(quoteFor({ ...home, available: t.price - 0.01 }, "mtn", version, quote.phone), null);
  assert.throws(() => readHome({ ...home, tariffs: [t, t] }));
  for (const price of [0, -1, 1.2, null, Infinity, "100", Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => readHome({ ...home, tariffs: [{ ...t, price }] }));
  }
});

test("version, tariff, expiry or balance changes require review. No client price is ever sent", () => {
  assert.deepEqual(reservation(owner, id, quote, home), {
    p_request: id, p_owner: owner, p_version: version, p_service: "mtn", p_amount: t.amount, p_phone: quote.phone,
  });
  for (const patch of [{ version: id }, { price: 109999 }, { amount: 1100 }, { expires_at: "2000-01-01" }]) {
    assert.equal(reservation(owner, id, quote, { ...home, tariffs: [{ ...t, ...patch }] }), null);
  }
  assert.equal(reservation(owner, id, quote, { ...home, available: 200000 }), null);
  assert.equal(reservation("", id, quote, home), null);
});

test("device denial, account closure, stale review, or unavailable encrypted storage block writing", async () => {
  let sent = false;
  for (const patch of [{ current: () => false }, { verify: async () => false }, { home: async () => ({ ...home, tariffs: [] }) },
    { remember: async () => { throw Error(); } }, { remembered: async () => "corrupt" }]) {
    const outcome = await reserve(owner, quote, { ...ports, ...patch, send: async () => { sent = true; } });
    assert.ok(["cancel", "stale", "unavailable"].includes(outcome.kind));
  }
  assert.equal(sent, false);
});

test("connection loss after committing only reads status. An unresolved attempt reuses its durable key", async () => {
  let saved: string | null = null, sends = 0;
  const task = { ...ports, remember: async (value: string) => { saved = value; }, remembered: async () => saved };
  const lost = await reserve(owner, quote, { ...task, send: async args => {
    assert.equal(args.p_request, saved); sends++; throw Error("timeout");
  } });
  assert.deepEqual(lost, { kind: "uncertain", id });
  const found = await reserve(owner, quote, { ...task, lookup: async () => record, send: async () => { sends++; } });
  assert.equal(found.kind, "record");
  assert.equal(sends, 1);
  const recovered = await reserve(owner, quote, { ...task, next: () => { throw Error(); }, send: async args => {
    assert.equal(args.p_request, id); return record;
  } });
  assert.equal(recovered.kind, "record");
  const unverified = await reserve(owner, quote, { ...ports, send: async () => ({ ...record, request_id: version }) });
  assert.equal(unverified.kind, "uncertain");
});

test("history preserves prefixes and leading zeroes, filters Arabic digits, rejects raw phones and impossible balances", () => {
  for (const status of statusCodes) {
    const [row] = readHistory([{ ...record, status, transfer_ref: "000123" }]);
    assert.equal(row.transfer_ref, "000123");
    assert.ok(matches(row, status, "۰۱۲۳"));
    assert.ok(matches(row, null, "٣٤٥٦"));
    assert.ok(!matches(row, null, "555555"));
  }
  for (const patch of [{ balance_after: 15000 }, { phone: quote.phone }, { transfer_ref: 234 }, { status: "success" }]) {
    assert.throws(() => readTransfer({ ...record, ...patch }));
  }
});

test("postpaid and prepaid rejections explain the opposite choice without guessing or exposing free text", async () => {
  const { issueText, lineHint, isBill } = await import("../src/live/telecom/model.ts");
  for (const service of ["mtn", "syriatel", "mtn_bill", "syriatel_bill"] as const) {
    const row = { ...record, service, status: "reject" as const };
    assert.match(issueText(row), isBill(service) ? /إذا كان خطّك مسبق الدفع اختاري رصيد/ : /إذا كان خطّك فاتورة اختاري فاتورة/);
    assert.match(lineHint(service), isBill(service) ? /لاحق الدفع/ : /مسبقة الدفع/);
    assert.match(issueText({ ...row, issue: "line" }), /هذا الخط/);
    assert.doesNotMatch(issueText({ ...row, issue: "unsent" }), /فاتورة/);
    assert.equal(issueText({ ...row, status: "accept" }), "");
    assert.match(issueText({ ...row, status: "wait", issue: "verification" }), /لا تعيدي الطلب/);
  }
  assert.doesNotMatch(issueText({ ...record, service: "mtn_cash", status: "reject" }), /فاتورة/);
});

test("a blocked amount can be displayed but never quoted or sent after the review", async () => {
  const fresh = readHome({ ...home, tariffs: [], unavailable: [{ ...t, internal: 42 }] });
  assert.deepEqual(fresh.unavailable, [{ service: "mtn", amount: t.amount }]);
  assert.equal(quoteFor(fresh, t.service, version, quote.phone), null);
  const result = await reserve(owner, quote, {
    ...ports,
    home: async () => fresh,
    send: async () => assert.fail("blocked offer must not reserve"),
  });
  assert.equal(result.kind, "stale");
});
