// The officer's shipping sheet: the pure helpers (grouping of moves, titles, due chip, receipts, upload timing) and the
// mapping of every move to its api call (shippingCall with a stub client).
import { test } from "node:test";
import assert from "node:assert/strict";
import { shippingOps, type ShippingOp } from "../src/domain/shipping.ts";
import {
  cancelReasons, contactQuickOps, curveProgress, dueChip, endLabel, groupOps, latestReceipt, needsReceiptUpdate, opFooterLabels, opTitles, primaryOp,
  receiptFileName, sharedNoticeName, uploadFailureMessage, uploadNotice, uploadTiming,
} from "../src/domain/shipping-flow.ts";
import { shippingCall, type ShippingApi } from "../src/ui/shippingActions.ts";
import { validateShippingReceipt, type ShippingReceipt } from "../src/domain/shipping-stock.ts";
import type { ShippingStage } from "../src/domain/types.ts";

const allOps = Object.keys(opTitles) as ShippingOp[];

test("every move has an Arabic title and footer label; return reads «تم إرجاعه، الزبون لم يستلم»", () => {
  for (const op of allOps) { assert.ok(opTitles[op]); assert.ok(opFooterLabels[op]); }
  assert.equal(allOps.length, 14);
  assert.equal(opTitles.receive_return, "تم إرجاعه، الزبون لم يستلم");
  assert.equal(opTitles.handoff, "تم التسليم للشركة");
});

test("the main move of each stage follows the owner's journey", () => {
  const main = (stage: ShippingStage, status: "assigned" | "in_delivery") => primaryOp(stage, shippingOps({ shipping_stage: stage, status }));
  assert.equal(main("awaiting_confirmation", "assigned"), "confirm");
  assert.equal(main("awaiting_handoff", "assigned"), "handoff");
  assert.equal(main("handed_to_carrier", "in_delivery"), "in_transit");
  assert.equal(main("in_transit", "in_delivery"), "arrived");
  assert.equal(main("arrived", "in_delivery"), "deliver");
  assert.equal(main("delivery_failed", "in_delivery"), "deliver");
  assert.equal(main("return_started", "in_delivery"), "receive_return");
  assert.equal(primaryOp("delivered_by_carrier", []), null);
});

test("grouping: quick contact outcomes, other moves, cancel, and reassign only when offered", () => {
  const ops = shippingOps({ shipping_stage: "awaiting_confirmation", status: "assigned" });
  const g = groupOps("awaiting_confirmation", ops);
  assert.equal(g.primary, "confirm");
  assert.deepEqual(g.quick, contactQuickOps);
  assert.deepEqual(g.others, []);
  assert.equal(g.cancel, true);
  assert.equal(g.reassign, false);

  const hand = shippingOps({ shipping_stage: "awaiting_handoff", status: "assigned" });
  assert.deepEqual(groupOps("awaiting_handoff", hand).others, ["reopen"]);
  assert.equal(groupOps("awaiting_handoff", hand, false).reassign, false);
  assert.equal(groupOps("awaiting_handoff", hand, true).reassign, true);
  assert.equal(groupOps("awaiting_handoff", shippingOps({ shipping_stage: "awaiting_handoff", status: "no_answer" }), true).reassign, false);

  const co = groupOps("arrived", shippingOps({ shipping_stage: "arrived", status: "in_delivery" }), true);
  assert.equal(co.primary, "deliver");
  assert.deepEqual(co.others, ["in_transit", "arrived", "delivery_failed", "start_return", "receive_return"]);
  assert.equal(co.cancel, false);
  // every offered move lands somewhere exactly once
  const seen = [co.primary, ...co.quick, ...co.others, ...(co.reassign ? ["reassign"] : [])];
  assert.equal(new Set(seen).size, seen.length);
});

test("the due chip says pickup or return with the whole days", () => {
  assert.equal(dueChip(null), null);
  assert.deepEqual(dueChip({ state: "pickup", days: 5 }), { label: "حان وقت الاستلام · منذ 5 أيام", tone: "warning" });
  assert.deepEqual(dueChip({ state: "return", days: 12 }), { label: "حان موعد استردادها · منذ 12 أيام", tone: "danger" });
  assert.equal(dueChip({ state: "pickup", days: 1 })?.label, "حان وقت الاستلام · منذ يوم");
  assert.equal(dueChip({ state: "pickup", days: 2 })?.label, "حان وقت الاستلام · منذ يومين");
  assert.equal(dueChip({ state: "pickup", days: 0 })?.label, "حان وقت الاستلام · اليوم");
});

test("the receipt to share is the newest confirmed one; names stay valid for the server", () => {
  const r = (id: string, at: string, kind: "handoff" | "updated" = "handoff"): ShippingReceipt => ({ id, kind, bucket: "shipping-receipts", path: id, created_at: at });
  assert.equal(latestReceipt([]), null);
  assert.equal(latestReceipt(null), null);
  assert.equal(latestReceipt([r("b", "2026-12-02T10:00:00Z", "updated"), r("a", "2026-12-01T10:00:00Z")])?.id, "b");
  const name = receiptFileName(12345, "handoff", "image/jpeg", 1764000000000);
  assert.equal(name, "shipping-notice-12345-handoff-1764000000000.jpg");
  assert.doesNotThrow(() => validateShippingReceipt({ name, mimeType: "image/jpeg", size: 1000 }));
  assert.equal(receiptFileName(7, "updated", "image/png", 1).endsWith(".png"), true);
  assert.equal(sharedNoticeName(7, "image/png"), "naturecare-notice-7.png");
  assert.equal(sharedNoticeName(7), "naturecare-notice-7.jpg");
  assert.equal(needsReceiptUpdate({ receipt_update_pending: true }), true);
  assert.equal(needsReceiptUpdate({}), false);
  assert.ok(cancelReasons.length >= 3);
});

test("the upload waiting thresholds: nothing, the slow hint at 8s, give up at 45s", () => {
  assert.equal(uploadNotice(0), "none");
  assert.equal(uploadNotice(uploadTiming.slowHint - 1), "none");
  assert.equal(uploadNotice(uploadTiming.slowHint), "slow");
  assert.equal(uploadNotice(uploadTiming.giveUp - 1), "slow");
  assert.equal(uploadNotice(uploadTiming.giveUp), "stalled");
  assert.match(uploadFailureMessage(new Error("STALLED")), /الاتصال بطيء/);
  assert.equal(uploadFailureMessage(new Error("الصورة كبيرة")), "الصورة كبيرة");
  assert.match(uploadFailureMessage(undefined), /أعد المحاولة/);
  // What the phone's own network says is not for him.
  for (const raw of ["Failed to fetch", "Network request failed", "TIMEOUT"]) assert.equal(uploadFailureMessage(new Error(raw)), "انقطع الاتصال قبل أن تصل. محفوظة هنا، ولن تتكرر إن أعدت رفعها.");
});

test("the way-back curve of the journey: half while returning, whole once received", () => {
  assert.equal(curveProgress("return_started"), 0.5);
  assert.equal(curveProgress("return_received"), 1);
  for (const st of ["in_transit", "arrived", "delivered_by_carrier", "reassigned"] as ShippingStage[]) assert.equal(curveProgress(st), 0);
  assert.equal(endLabel("delivered_by_carrier"), "تم التسليم");
  assert.equal(endLabel("return_received"), "رجعت");
  assert.equal(endLabel("reassigned"), "حُوّلت");
});

// ---- shippingCall ----
type Call = [string, ...unknown[]];
function stub() {
  const calls: Call[] = [];
  const rec = (name: string) => async (...a: unknown[]) => { calls.push([name, ...a]); return { ok: true }; };
  const client = {
    shippingContact: rec("contact"), shippingHandoff: rec("handoff"), shippingProgress: rec("progress"), shippingDeliver: rec("deliver"),
    shippingStartReturn: rec("start_return"), shippingReceiveReturn: rec("receive_return"),
  } as unknown as ShippingApi;
  return { calls, client };
}

test("shippingCall maps every move to the right api call", async () => {
  const { calls, client } = stub();
  const run = (op: ShippingOp, p: Partial<Parameters<typeof shippingCall>[2]> = {}) => shippingCall("o1", op, { note: "ن", ...p }, client);
  await run("contact_no_answer");
  await run("contact_closed");
  await run("contact_other");
  await run("confirm", { infoOk: true, amountOk: true });
  await run("cancel_by_customer");
  await run("reopen");
  await run("handoff", { waybill: " ab-12٣ ", receiptId: "r1" });
  await run("in_transit");
  await run("arrived");
  await run("delivery_failed");
  await run("deliver");
  await run("start_return");
  await run("receive_return", { bearer: "captain", loss: 2500 });
  assert.deepEqual(calls, [
    ["contact", "o1", "no_answer", "ن"],
    ["contact", "o1", "closed", "ن"],
    ["contact", "o1", "other", "ن"],
    ["contact", "o1", "confirmed", "ن", true, true],
    ["contact", "o1", "cancel", "ن"],
    ["contact", "o1", "reopen", "ن"],
    ["handoff", "o1", "AB-123", "r1", "ن"],
    ["progress", "o1", "in_transit", "ن"],
    ["progress", "o1", "arrived", "ن"],
    ["progress", "o1", "delivery_failed", "ن"],
    ["deliver", "o1", "ن"],
    ["start_return", "o1", "ن"],
    ["receive_return", "o1", "captain", 2500, "ن"],
  ]);
});

test("shippingCall defaults and refusals: a confirm without both checks, a handoff without a receipt, reassign", async () => {
  const { calls, client } = stub();
  await shippingCall("o2", "confirm", { note: "", infoOk: true }, client);
  assert.deepEqual(calls[0], ["contact", "o2", "confirmed", "", true, false]);
  await shippingCall("o2", "receive_return", { note: "" }, client);
  assert.deepEqual(calls[1], ["receive_return", "o2", "naturecare", 0, ""]);
  await assert.rejects(() => shippingCall("o2", "handoff", { note: "", waybill: "ABC" }, client), /صوّر إشعار الشحن/);
  await assert.rejects(() => shippingCall("o2", "handoff", { note: "", waybill: "ABC", receiptId: null }, client), /صوّر إشعار الشحن/);
  await assert.rejects(() => shippingCall("o2", "reassign", { note: "" }, client), /شاشة التحويل/);
  assert.equal(calls.length, 2);
});

test("shippingCall passes the server's Arabic refusal through", async () => {
  const client = { shippingDeliver: async () => { throw new Error("الشحنة ليست عند الشركة"); } } as unknown as ShippingApi;
  await assert.rejects(() => shippingCall("o3", "deliver", { note: "" }, client), /ليست عند الشركة/);
});
