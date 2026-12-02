import { test } from "node:test";
import assert from "node:assert/strict";
import { shippingBadgeLabel, currentReceipt, isShippingOutcome, readShippingNotice, readShippingOrders, receiptExpired, ReceiptError, returnedUnclaimedText,
  reassignedText, safeTrackingUrl, shippingEventLabel, shippingById, shippingMeaning, shippingMessage, shippingStageLabel, signedReceiptUrl, stageLabels } from "../src/live/storefront/shipping.ts";

const id = "00112233-4455-4677-8899-aabbccddeeff", id2 = "10112233-4455-4677-8899-aabbccddeeff";
const row = { order_id: id, stage: "in_transit", company: "الأمل", waybill_no: "AB123", has_notice: true, update_pending: false, returned_unclaimed: false, reassigned: false };

test("every stage reads in plain Arabic", () => {
  assert.equal(stageLabels.awaiting_confirmation, "بانتظار التأكيد مع الزبون");
  assert.equal(stageLabels.awaiting_handoff, "جاهز للتسليم للشركة");
  assert.equal(stageLabels.handed_to_carrier, "تم التسليم للشركة");
  assert.equal(stageLabels.in_transit, "في الطريق");
  assert.equal(stageLabels.arrived, "تم الوصول");
  assert.equal(stageLabels.delivery_failed, "تعذّر التسليم");
  assert.equal(stageLabels.delivered_by_carrier, "تم التسليم");
  assert.equal(stageLabels.return_started, "قيد الرجوع");
  assert.equal(shippingStageLabel({ stage: "return_received", returned_unclaimed: true, reassigned: false }), "تم إرجاع الطلب — الزبون لم يستلم الشحنة");
  assert.equal(shippingStageLabel({ stage: "reassigned", returned_unclaimed: false, reassigned: true }), reassignedText);
  assert.equal(shippingStageLabel({ stage: null, returned_unclaimed: false, reassigned: false }), "قيد المعالجة");
});

test("outcomes are calm information and flagged for hiding amounts", () => {
  const back = readShippingOrders([{ ...row, stage: "return_received", returned_unclaimed: true }])[0];
  assert.equal(shippingMeaning(back), "info");
  assert.equal(isShippingOutcome(back), true);
  assert.equal(shippingStageLabel(back), returnedUnclaimedText);
  assert.equal(isShippingOutcome(readShippingOrders([row])[0]), false);
  assert.equal(shippingMeaning({ stage: "delivered_by_carrier", returned_unclaimed: false, reassigned: false }), "done");
  assert.equal(shippingMeaning({ stage: "delivery_failed", returned_unclaimed: false, reassigned: false }), "attention");
});

test("shipping orders are read defensively and merged by order id", () => {
  const rows = readShippingOrders([row, { ...row }, { ...row, order_id: "bad" }, null, { ...row, order_id: id2, stage: "weird", reassigned: true }]);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].stage, null);
  const map = shippingById(rows);
  assert.equal(map.get(id)?.company, "الأمل");
  assert.equal(map.get(id2)?.reassigned, true);
  assert.equal(map.get("x"), undefined);
  assert.deepEqual(readShippingOrders(undefined), []);
});

test("notice reading keeps only safe tracking links and safe storage paths", () => {
  const notice = readShippingNotice({ order_id: id, stage: "in_transit", company: "الأمل", waybill_no: "AB123", tracking_url: "http://evil.test/x", update_pending: false,
    receipts: [{ id: "r1", kind: "handoff", bucket: "shipping-receipts", path: "o/1.jpg", created_at: "2026-12-02T10:00:00Z" }, { id: "r2", path: "../x.jpg" }] });
  assert.equal(notice?.tracking_url, null);
  assert.equal(notice?.receipts.length, 1);
  assert.equal(safeTrackingUrl("https://t.example/AB123"), "https://t.example/AB123");
  assert.equal(safeTrackingUrl("javascript:alert(1)"), null);
  assert.equal(readShippingNotice(null), null);
});

test("the newest receipt wins and nothing shows while the notice is being updated", () => {
  const receipts = [{ id: "a", kind: "handoff", bucket: "shipping-receipts", path: "a", created_at: "2026-12-01T10:00:00Z" },
    { id: "b", kind: "updated", bucket: "shipping-receipts", path: "b", created_at: "2026-12-02T10:00:00Z" }];
  assert.equal(currentReceipt({ receipts, update_pending: false })?.id, "b");
  assert.equal(currentReceipt({ receipts, update_pending: true }), null);
  assert.equal(currentReceipt({ receipts: [], update_pending: false }), null);
});

test("the share message carries company, waybill and tracking link, waybill isolated left-to-right", () => {
  const m = shippingMessage({ name: "سارة", orderNo: 42, company: "الأمل", waybill: "AB123", trackingUrl: "https://t.example/AB123" });
  assert.match(m, /مرحباً سارة،/);
  assert.match(m, /طلبك رقم 42 عبر شركة الأمل/);
  assert.match(m, /رقم البوليصة: \u202AAB123\u202C/);
  assert.match(m, /https:\/\/t\.example\/AB123/);
  const bare = shippingMessage({ company: null, waybill: null, trackingUrl: "ftp://x" });
  assert.doesNotMatch(bare, /البوليصة|ftp/);
});

test("signed url helper maps storage answers with a stub", async () => {
  const calls: unknown[][] = [];
  const stub = (result: unknown, boom = false) => ({ from: (bucket: string) => ({ createSignedUrl: async (path: string, ttl: number) => {
    calls.push([bucket, path, ttl]); if (boom) throw Error("offline"); return result as never; } }) });
  const ok = await signedReceiptUrl(stub({ data: { signedUrl: "https://s.example/x?token=1" }, error: null }), { bucket: "shipping-receipts", path: "o/1.jpg" }, 1000, 60);
  assert.deepEqual(calls[0], ["shipping-receipts", "o/1.jpg", 60]);
  assert.equal(ok.expiresAt, 61000);
  assert.equal(receiptExpired(ok, 1000), false);
  assert.equal(receiptExpired(ok, 50000), true);
  const problem = async (s: ReturnType<typeof stub>, bucket = "shipping-receipts") =>
    signedReceiptUrl(s, { bucket, path: "p" }).then(() => "ok", (e) => (e as ReceiptError).problem);
  assert.equal(await problem(stub({ data: null, error: { message: "Object not found" } })), "missing");
  assert.equal(await problem(stub({ data: null, error: { message: "new row violates row-level security policy" } })), "forbidden");
  assert.equal(await problem(stub({ data: null, error: { message: "fetch failed" } })), "network");
  assert.equal(await problem(stub(null, true)), "network");
  assert.equal(await problem(stub({ data: { signedUrl: "http://x" }, error: null })), "network");
  assert.equal(await problem(stub({ data: { signedUrl: "https://x" }, error: null }), "other-bucket"), "forbidden");
});

test("a returned or reassigned order keeps a short badge; the full sentence lives in the outcome box", () => {
  assert.equal(shippingBadgeLabel({ stage: "return_received", returned_unclaimed: true, reassigned: false }), "تم الإرجاع · لم يُستلم");
  assert.equal(shippingBadgeLabel({ stage: "reassigned", returned_unclaimed: false, reassigned: true }), "حُوّلت لطلب آخر");
  assert.equal(shippingBadgeLabel({ stage: "in_transit", returned_unclaimed: false, reassigned: false }), "في الطريق");
});

test("the timeline of a shipping order speaks of the shipping officer and the company, not a captain at the door", () => {
  assert.equal(shippingEventLabel("assigned"), "عند مسؤول الشحن");
  assert.equal(shippingEventLabel("in_delivery"), "سُلّمت لشركة الشحن");
  assert.equal(shippingEventLabel("delivered"), "استلمها الزبون من الشركة");
  assert.equal(shippingEventLabel("returned", { returned_unclaimed: true, reassigned: false }), returnedUnclaimedText);
  assert.equal(shippingEventLabel("cancelled", { returned_unclaimed: false, reassigned: true }), reassignedText);
  assert.equal(shippingEventLabel("cancelled", { returned_unclaimed: false, reassigned: false }), null);
});
