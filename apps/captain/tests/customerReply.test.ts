import { strict as assert } from "node:assert";
import test from "node:test";
import {
  checkWatch,
  draftText,
  firstAct,
  replyClock,
  replySay,
  replyStamp,
  timeline,
  validReminder,
  whatsappBlock,
} from "../src/domain/customerReply.ts";

const reply: Parameters<typeof replyStamp>[0] = {
  revision: 3,
  approval: "pending",
  consent: false,
  required: true,
  review: false,
  can_share: true,
  issue: null,
  first_opened: null,
  last_opened: null,
  decision_at: null,
};
const start = "2026-12-22T10:03:00Z";
const last = "2026-12-22T10:36:00Z";
const end = "2026-12-22T11:20:00Z";

test("opening, preparing and confirming are distinct events", () => {
  assert.equal(replyStamp(reply).title, "التأكيد اختياري");
  assert.equal(whatsappBlock(reply), "");
  const seen = { ...reply, first_opened: start, last_opened: last };
  assert.equal(replyStamp(seen).title, "التأكيد اختياري");
  assert.match(replyStamp(seen).sub, /1:36/);
  const confirmed = { ...seen, approval: "confirmed" as const, decision_at: end };
  assert.equal(replyStamp(confirmed).title, "أكّد الزبون");
  assert.ok(whatsappBlock(confirmed));
  const settled = { ...confirmed, approval: "resolved" as const };
  assert.equal(replyStamp(settled).title, "تم حل الاعتراض");
  assert.doesNotMatch(whatsappBlock(settled), /وصل تأكيد/);
  assert.equal(replyStamp({ ...seen, decision_at: end }).title, "تأكيد هاتفي موثّق");
  assert.ok(whatsappBlock({ ...seen, decision_at: end }));
  assert.ok(whatsappBlock({ ...seen, can_share: false }));
});

test("objections and administrative review supersede every tentative green state", () => {
  for (const approval of ["unknown", "dispute"] as const) {
    for (const issue of [null, "both", "price", "items"] as const) {
      const row = { ...reply, approval, issue, decision_at: end, first_opened: start, review: true };
      assert.equal(replyStamp(row).tone, "danger");
      assert.ok(whatsappBlock(row));
    }
  }
  assert.equal(replyStamp({ ...reply, review: true, decision_at: end }).tone, "warning");
  assert.ok(whatsappBlock({ ...reply, review: true }));
});
test("chronology uses Damascus dates, never assumes a missing open or shows raw payloads", () => {
  const events = timeline({
    ...reply,
    approval: "confirmed",
    first_opened: start,
    last_opened: last,
    decision_at: end,
    timeline: [
      { event: "opened", at: start },
      { event: "confirmed", at: end },
      { event: "opened", at: last },
      { event: "whatsapp_draft", at: "2026-12-22T09:00:00Z" },
      { event: "private-text", at: end },
      { event: "registered", at: "invalid" },
    ],
  });
  assert.deepEqual(
    events.map((x) => x.title),
    ["أكّد الزبون", "آخر فتح للصفحة", "أول فتح للصفحة", "تجهيز رسالة التأكيد"],
  );
  assert.match(events[3].detail!, /لا يثبت/);
  assert.equal(timeline({ ...reply, first_opened: start, last_opened: start }).length, 1);
  assert.equal(replyClock("invalid"), "");
  assert.match(replyClock("2026-12-22T21:15:00Z", true, Date.parse(end)), /23\/12\/2026/);
  assert.equal(timeline(reply).length, 0);
});
test("the reminder reason is trimmed and bounded in Unicode code points", () => {
  assert.equal(validReminder("  نعم   "), false);
  assert.ok(validReminder("طلب الزبون نسخة"));
  assert.equal(validReminder("📱📱"), false);
  assert.ok(validReminder("س".repeat(160)));
  assert.equal(validReminder("س".repeat(161)), false);
});
test("draft includes delivery, clearly marks paid orders and has no customer URL", () => {
  const base = { number: 47, total: 358102, paid: false };
  assert.match(draftText(base), /رقم 47.*\nإجمالي الفاتورة 358,102 ل.س شامل التوصيل/);
  assert.doesNotMatch(draftText(base), /تم الدفع|https|ticket/);
  assert.match(draftText({ ...base, paid: true }), /لا تدفع عند الاستلام/);
});
test("read-only view rejects the wrong order, version, expiry and malformed totals or lines", () => {
  const page = {
    readonly: true as const,
    revision: 3,
    number: 47,
    amount: 358102,
    paid: false,
    until_at: end,
    products: [{ line: "1", name: "منتج", qty: 2 }],
  };
  const verify = (value: typeof page) => checkWatch(value, 3, 47, Date.parse(last));
  assert.equal(verify(page), page);
  for (const change of [
    { readonly: false },
    { revision: 2 },
    { number: 48 },
    { until_at: last },
    { until_at: "" },
    { amount: null },
    { amount: -1 },
    { amount: NaN },
    { products: [{}] },
    { products: [{ line: "1", name: "منتج", qty: 0 }] },
  ]) {
    assert.throws(() => verify({ ...page, ...change } as typeof page));
  }
});

test("the customer's answer says what the captain does now", () => {
  const said = (over: object, order?: object) => replySay({ ...reply, ...over }, order as never);
  const stop = said({ approval: "dispute", issue: "price", can_settle: true });
  assert.deepEqual([stop.tone, stop.title, stop.text], ["bad", "اعتراض على المبلغ", "لا تسلّم ولا تحصّل الآن. اتصل بالزبون واتفق معه، ثم سجّل كيف حُلّ."]);
  assert.match(said({ approval: "dispute", issue: "price" }).text, /تراجعه الإدارة/, "he is not asked for a resolution the server would refuse");
  assert.deepEqual([said({ approval: "unknown" }).tone, said({ approval: "unknown" }).title], ["bad", "قال إن الطلب لا يخصّه"]);
  assert.match(said({ approval: "unknown" }).text, /القرار للإدارة وحدها\. لا تسلّم ولا تحصّل/);
  assert.equal(said({ review: true, first_opened: start }).tone, "bad", "a review stops the order as an objection does");
  assert.match(said({ review: true }).text, /لا تسلّم ولا تحصّل قبل ردها/);
  const opened = said({ first_opened: start }, { status: "in_delivery" });
  assert.deepEqual([opened.tone, opened.title], ["plain", "فتح صفحة الطلب ولم يؤكد"]);
  assert.match(opened.text, /ولا يمنع عدمه التسليم\. رابط الطلب يُرسل قبل بدء التوصيل فقط/);
  assert.doesNotMatch(said({}, { status: "new" }).text, /قبل بدء التوصيل فقط/, "a new order can still be sent its link");
  assert.equal(said({}).title, "لم يفتح صفحة الطلب بعد");
  assert.deepEqual([said({ approval: "confirmed", decision_at: last }).tone, said({ approval: "confirmed", decision_at: last }).title], ["good", "أكّد الزبون الطلب"]);
  assert.equal(said({ decision_at: last }).title, "تأكيد هاتفي موثّق");
  assert.equal(said({ approval: "resolved", resolved_at: end }).title, "حُلّ الاعتراض");
});

// «أول إجراء عند الضغط المطوّل»: only for an order whose customer has not answered yet, and only what can be done with it now.
test("the act he chose stands first in the menu of an order its customer has not confirmed", () => {
  const order = { status: "assigned", customer_phone: "0900000000" } as Parameters<typeof firstAct>[0];
  assert.deepEqual((["log", "whatsapp", "page"] as const).map((quick) => firstAct(order, reply, quick)), ["log", "whatsapp", "page"]);
  assert.equal(firstAct(order, { ...reply, can_share: false }, "page"), "log", "a link that cannot be sent leaves the reply and its log");
  assert.equal(firstAct({ ...order, status: "in_delivery" }, reply, "page"), "log", "a link belongs to a new order");
  assert.equal(firstAct({ ...order, customer_phone: "" }, reply, "whatsapp"), "log", "nobody to write to");
  for (const said of [undefined, { ...reply, approval: "confirmed" as const }, { ...reply, approval: "dispute" as const }, { ...reply, approval: "resolved" as const }, { ...reply, review: true }])
    assert.equal(firstAct(order, said, "log"), undefined);
  for (const status of ["delivered", "cancelled", "returned"]) assert.equal(firstAct({ ...order, status } as typeof order, reply, "log"), undefined);
});
