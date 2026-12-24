import assert from "node:assert/strict";
import test from "node:test";
import { orderStatusLabel } from "../src/live/model.ts";
import { createOrderReadQueue } from "../src/live/storefront/orderReadQueue.ts";
import { deliveryWindow, followupConfirmation, optionalOrderResult, readOrderFollowup, readOrderRevisions, reviewDate, revisionActor, revisionLines } from "../src/live/storefront/orderReview.ts";

const followup = { postponed: true, deliver_from: "2026-12-03T08:00:00Z", deliver_to: "2026-12-03T10:00:00Z", confirmed: true, shared_note: "المدخل من الباب الشرقي" };

test("followup exposes only shared fields and handles null or malformed optional contracts", () => {
  const read = readOrderFollowup({ ...followup, internal_note: "not shared", captain_id: "private", call_at: "bad-date" });
  assert.deepEqual(read, { ...followup, call_at: null, customer_available: false, suits_from: null, suits_to: null });
  assert.equal("internal_note" in read!, false);
  for (const value of [null, undefined, [], {}, "", { postponed: "true" }, { postponed: false }]) assert.equal(readOrderFollowup(value), null);
  const malformed = readOrderFollowup({ postponed: true, confirmed: "false", shared_note: { private: true }, deliver_from: "2026-12-03T08:00:00" });
  assert.equal(malformed?.confirmed, false);
  assert.equal(malformed?.shared_note, null);
  assert.equal(malformed?.deliver_from, null, "a time without a zone is not interpreted as the device's zone");
});

test("delivery window uses Damascus, Latin digits and explicit confirmed/proposed text", () => {
  const read = readOrderFollowup(followup)!;
  assert.equal(deliveryWindow(read), "التوصيل الخميس \u202A11:00–13:00\u202C", "the whole numeric range stays LTR inside Arabic text");
  assert.equal(followupConfirmation(read), "مؤكد مع الزبون");
  assert.equal(followupConfirmation({ ...read, confirmed: false }), "موعد مقترح — يحتاج تنسيقاً");
  assert.equal(reviewDate(read.deliver_from), "2026/12/03 · 11:00");
  assert.equal(deliveryWindow({ ...read, deliver_from: "2026-12-02T21:00:00Z", deliver_to: "2026-12-02T22:30:00Z" }), "التوصيل الخميس \u202A00:00–01:30\u202C");
  assert.equal(deliveryWindow({ ...read, deliver_from: "2026-12-03T20:30:00Z", deliver_to: "2026-12-03T22:00:00Z" }), "التوصيل الخميس \u202A23:30\u202C–الجمعة \u202A01:00\u202C");
});

test("missing or reversed delivery end does not invent a delivery window", () => {
  const read = readOrderFollowup(followup)!;
  for (const deliver_to of [null, read.deliver_from, "2026-12-03T07:00:00Z", "broken"]) assert.equal(deliveryWindow({ ...read, deliver_to }), "التوصيل الخميس \u202A11:00\u202C");
  assert.equal(deliveryWindow({ ...read, deliver_from: null }), "موعد التوصيل لم يُحدد بعد");
  assert.equal(reviewDate(null), "الوقت غير متاح");
});

test("PGRST202 and null are unavailable; permission and connection failures remain retryable to the UI", async () => {
  assert.equal(await optionalOrderResult(async () => ({ data: followup, error: { code: "PGRST202" } }), readOrderFollowup), null);
  assert.equal(await optionalOrderResult(async () => ({ data: null, error: null }), readOrderFollowup), null);
  assert.deepEqual(await optionalOrderResult(async () => ({ data: followup, error: null }), readOrderFollowup), readOrderFollowup(followup));
  for (const code of ["42501", "500", "P0001"]) await assert.rejects(optionalOrderResult(async () => ({ data: null, error: { code } }), readOrderFollowup), /أعيدي المحاولة/);
  await assert.rejects(optionalOrderResult(async () => { throw Error("offline"); }, readOrderFollowup), /offline/);
});

test("revision baseline is omitted, malformed entries cannot crash, newest revisions remain first", () => {
  const response = readOrderRevisions({ revision: 3, revisions: [null, { revision: 1, changes: [] },
    { revision: 2, actor_kind: "captain", actor_name: "أحمد", at: "2026-12-01T07:00:00Z", reason: "اتفاق الزبون", changes: [null, { field: "address", before: "المزة", after: "كفرسوسة" }] },
    { revision: 3, actor_kind: "__proto__", changes: [{ field: "total", before: 200, after: 0 }] }] });
  assert.deepEqual(response?.revisions.map((row) => row.revision), [3, 2]);
  assert.equal(revisionActor(response!.revisions[0]), "مستخدم");
  assert.equal(revisionActor(response!.revisions[1]), "أحمد · الكابتن");
  assert.equal(response!.revisions[1].reason, "اتفاق الزبون");
  assert.equal(response!.revisions[1].changes.length, 1);
  for (const value of [null, [], {}, { revisions: null }]) assert.equal(readOrderRevisions(value), null);
});

test("scalar revisions preserve zero, clear values, Arabic labels and unknown-field fallback", () => {
  assert.deepEqual(revisionLines({ field: "delivery_fee", before: "5000", after: 0 }), [{ label: "الأجرة", before: "5,000 ل.س", after: "0 ل.س", money: true }]);
  assert.deepEqual(revisionLines({ field: "address", before: "المزة", after: null }), [{ label: "العنوان", before: "المزة", after: "غير محدد", money: false }]);
  assert.equal(revisionLines({ field: "__proto__", before: { secret: true }, after: "new" })[0].label, "حقل إضافي");
  assert.equal(revisionLines({ field: "future", before: { secret: true }, after: "new" })[0].before, "قيمة غير مدعومة");
});

test("product revisions explain add, remove, quantity and price independently", () => {
  const a = { product_id: "a", name: "كريم", qty: 2, unit_price: 10000 };
  const b = { product_id: "b", name: "سيروم", qty: 1, unit_price: 20000 };
  const c = { product_id: "c", name: "صابون", qty: 3, unit_price: 0 };
  assert.deepEqual(revisionLines({ field: "items", before: [a, b], after: [{ ...a, qty: 1, unit_price: 9000 }, c] }), [
    { label: "تغيّرت الكمية · كريم", before: "2", after: "1" },
    { label: "تغيّر السعر · كريم", before: "10,000 ل.س", after: "9,000 ل.س", money: true },
    { label: "حُذف · سيروم", before: "1 قطعة · 20,000 ل.س", after: "غير موجود", money: true },
    { label: "أضيف · صابون", before: "غير موجود", after: "3 قطعة · 0 ل.س", money: true },
  ]);
  assert.deepEqual(revisionLines({ field: "items", before: [a, b], after: [b, a] }), [], "reordering is not an add/remove");
});

test("duplicate items and malformed values are represented without silently overwriting rows", () => {
  const row = { product_id: "a", name: "كريم", qty: 1, unit_price: 10 };
  assert.equal(revisionLines({ field: "items", before: [row, row], after: [row] })[0].label, "حُذف · كريم");
  assert.equal(revisionLines({ field: "items", before: [], after: [null, { name: "كريم" }] })[0].after, "كمية غير متاحة · سعر غير متاح");
  assert.equal(revisionLines({ field: "items", before: null, after: [] })[0].before, "تفاصيل المقارنة غير متاحة");
});

test("unknown, empty and prototype-named order statuses use an Arabic fallback", () => {
  assert.equal(orderStatusLabel("in_delivery"), "قيد التوصيل");
  for (const value of ["future_status", "__proto__", "constructor", "toString", "", null, {}]) assert.equal(orderStatusLabel(value), "حالة غير معروفة");
});

test("mounted card requests obey the concurrency budget and cancelled queued reads never start", async () => {
  const run = createOrderReadQueue(2), starts: number[] = [], resolvers: (() => void)[] = [];
  const read = (id: number) => () => new Promise<number>((resolve) => { starts.push(id); resolvers.push(() => resolve(id)); });
  const first = run(read(1)), second = run(read(2));
  const abort = new AbortController();
  const cancelled = run(read(3), abort.signal);
  const cancellation = assert.rejects(cancelled, { name: "AbortError" });
  const fourth = run(read(4));
  abort.abort();
  await Promise.resolve();
  assert.deepEqual(starts, [1, 2]);
  resolvers[0](); await first;
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(starts, [1, 2, 4]);
  resolvers[1](); resolvers[2]();
  assert.deepEqual(await Promise.all([first, second, fourth]), [1, 2, 4]);
  await cancellation;
});

test("a failed read releases the queue and an already-aborted card never contacts the server", async () => {
  const run = createOrderReadQueue(1);
  const failure = run(async () => { throw Error("offline"); });
  const next = run(async () => "next");
  await assert.rejects(failure, /offline/);
  assert.equal(await next, "next");
  const controller = new AbortController(); controller.abort();
  await assert.rejects(run(async () => assert.fail("cancelled read started"), controller.signal), { name: "AbortError" });
});

test("recycling a card cancels its active transport and frees the slot for the next card", async () => {
  const run = createOrderReadQueue(1);
  const controller = new AbortController();
  const first = run((signal) => new Promise((_, reject) => {
    assert.equal(signal, controller.signal);
    signal?.addEventListener("abort", () => reject(Object.assign(Error("read cancelled"), { name: "AbortError" })), { once: true });
  }), controller.signal);
  const cancellation = assert.rejects(first, { name: "AbortError" });
  const second = run(async () => "next order");
  await Promise.resolve();
  controller.abort();
  await cancellation;
  assert.equal(await second, "next order");
});

test("her customer's «أنا متاح الآن» reaches the seller, with the time that suits her, and never as a window", async () => {
  const { customerAvailableWords } = await import("../src/live/storefront/orderReview.ts");
  const asked = readOrderFollowup({ postponed: false, customer_available: true, call_at: "2026-12-23T10:00:00+00:00",
    suits_from: "2026-12-23T12:00:00+00:00", suits_to: "2026-12-23T14:00:00+00:00", shared_note: "private?" })!;
  assert.equal(asked.postponed, false);
  assert.equal(asked.customer_available, true);
  assert.equal(asked.deliver_from, null, "a time that suits her is not the order's window");
  assert.equal(asked.shared_note, null);
  // Beside the «الزبون متاح» badge: the time that suits, or that the captain's call is awaited, never the badge twice.
  assert.match(customerAvailableWords(asked)!, /^يناسبه .*15:00.*17:00/);
  assert.equal(customerAvailableWords(readOrderFollowup({ postponed: false, customer_available: true })!), "ينتظر اتصال الكابتن الآن");
  assert.equal(readOrderFollowup({ postponed: false, customer_available: false }), null);
});

test("closed is the customer's phone, and an address nobody opened says so", async () => {
  const { orderStatusLabel } = await import("../src/live/model.ts");
  const { trackingPresentation } = await import("../src/live/storefront/orderTracking.ts");
  assert.equal(orderStatusLabel("closed"), "الهاتف مغلق");
  assert.equal(orderStatusLabel("no_answer"), "لم يردّ الزبون");
  assert.equal(orderStatusLabel("no_answer", "address_closed"), "العنوان مغلق");
  const row = { id: "x", order_no: 1, revision: 1, updated_at: "2026-12-23T10:00:00Z", started: true, profit: null, profit_recorded: false };
  assert.equal(trackingPresentation({ ...row, status: "closed" } as never).title, "هاتف الزبون مغلق");
  assert.equal(trackingPresentation({ ...row, status: "no_answer", attempt_result: "address_closed" } as never).title, "العنوان مغلق");
  assert.equal(trackingPresentation({ ...row, status: "no_answer" } as never).title, "بانتظار ردّ الزبون");
});

test("the tracking route's active stop says what the attempt came to, as its title does", async () => {
  const { trackingRoute } = await import("../src/live/storefront/orderTracking.ts");
  const active = (attempt?: "address_closed" | "no_answer") => trackingRoute("no_answer", undefined, attempt).stops.find((s) => s.active)!.label;
  assert.equal(active("address_closed"), "العنوان مغلق");
  assert.equal(active("no_answer"), "لم يردّ");
  assert.equal(active(), "لم يردّ");
  assert.equal(trackingRoute("closed").stops.find((s) => s.active)!.label, "الهاتف مغلق");
});
