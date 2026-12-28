import assert from "node:assert/strict";
import test from "node:test";
import type { Submission } from "../src/live/model.ts";
import type { PersonalPacket } from "../src/live/personalOrders.ts";
import { needsPaymentCheck, recoverSubmission, submissionBody } from "../src/live/submissionRecovery.ts";

const shared = { p_request: "request", p_revision: "quote", p_area: "area", p_customer: { name: "سلمى", phone: "0900000000", address: "منطقة", note: "" } };
const sale: Submission = { ...shared, p_province: "province", p_items: [{ product_id: "one", qty: 1, profit: 10 }] };
const prepaid: Submission = { ...sale, p_options: { delivery_mode: "street", payment_method: "shamcash_prepaid" }, basket_gift: "gift", reward_voucher: "sv:v" };
const wallet: PersonalPacket = { ...shared, p_team: "team", p_items: [{ product_id: "one", qty: 1 }], basket_gift: "gift", reward_voucher: "v" };

test("the recorded packet includes exactly the original items, gifts, voucher kind and channel options", () => {
  assert.deepEqual(submissionBody(sale, false), sale);
  assert.deepEqual(submissionBody(sale, true), { ...sale, p_options: {} });
  assert.deepEqual(submissionBody(wallet, true), { ...shared, p_team: "team", p_items: [...wallet.p_items, { basket_gift: "gift" }, { reward_voucher: "v" }] });
  assert.deepEqual(submissionBody(prepaid, false), { ...sale, p_options: prepaid.p_options, p_items: [...sale.p_items, { basket_gift: "gift" }, { supervisor_voucher: "v" }] });
});

for (const [kind, packet] of [["wallet", wallet], ["prepaid", prepaid]] as const) {
  test(kind + " recovery after a lost reply, including restart: lookup first and never debit twice", async () => {
    const restored = JSON.parse(JSON.stringify(packet));
    for (const automatic of [true, false]) for (const supervisor of [true, false]) {
      let reads = 0;
      const id = await recoverSubmission(restored, supervisor, automatic, async (name, args) => {
        reads++;
        assert.equal(name, "seller_submission_result");
        assert.deepEqual(args, { p_packet: submissionBody(packet, supervisor), p_supervisor: supervisor });
        return "00000000-0000-4000-8000-000000000501";
      }, async () => assert.fail("known attempt must not be resubmitted"));
      assert.equal(reads, 1);
      assert.equal(id, "00000000-0000-4000-8000-000000000501");
    }
  });
  test(kind + " recovery: only an explicit press after an empty success can retry the same attempt", async () => {
    const events: string[] = [];
    const absent = async () => { events.push("read"); return null; };
    const send = async () => { events.push("send"); return "order-2"; };
    await assert.rejects(recoverSubmission(packet, false, true, absent, send), /تأكيد/);
    assert.deepEqual(events, ["read"]);
    assert.equal(await recoverSubmission(packet, false, false, absent, send), "order-2");
    assert.deepEqual(events, ["read", "read", "send"]);
  });
  test(kind + " recovery: lookup errors and malformed responses cannot become a refusal of the original order", async () => {
    let sends = 0;
    const failed = async () => { throw Object.assign(new Error("lookup failed"), { definitive: true }); };
    for (const automatic of [true, false]) for (const lookup of [failed, async () => undefined, async () => "", async () => "invalid", async () => ({}), async () => false]) {
      await assert.rejects(recoverSubmission(packet, true, automatic, lookup, async () => { sends++; return "duplicate"; }),
        (error: unknown) => error instanceof Error && !("definitive" in error));
    }
    assert.equal(sends, 0);
  });
}

test("ordinary cash and Sham Cash on delivery retain the exact request for automatic resubmission", async () => {
  for (const packet of [sale, { ...sale, p_options: { delivery_mode: "street", payment_method: "shamcash_cod" } } as Submission]) {
    assert.equal(needsPaymentCheck(packet), false);
    assert.equal(await recoverSubmission(packet, false, true, async () => assert.fail("ordinary sale"), async () => packet.p_request), "request");
  }
});

test("a legacy payment or mismatched ID is held for review and cannot block the next ordinary sale", async () => {
  const { newEntry, outboxCounts, readOutbox } = await import("../src/live/storefront/outboxModel.ts");
  const draft = newEntry(sale, {items_total: 100, delivery_fee: 5, total: 105, profit: 10, lines: [], missing: [], place: "area"}, 1);
  const rows = readOutbox([
    { ...draft, state: "sending", packet: prepaid }, { ...draft, packet: wallet },
    { ...draft, id: "different" }, { ...draft, state: "sending" },
    { ...draft, state: "sent", packet: prepaid, sentAt: 10, orderId: "paid" },
  ], 20);
  assert.deepEqual(rows.map(row => row.state), ["blocked", "blocked", "blocked", "queued", "sent"]);
  assert.deepEqual(outboxCounts(rows), { waiting: 1, attention: 3, sent: 1, open: 4 });
});
