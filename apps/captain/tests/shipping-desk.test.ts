import test from "node:test";
import assert from "node:assert/strict";
import { areaOf, deskOf, figureParts, forName, leadWords, needOf, nextAt, nextStep, noDues, owedWords, roadOf, rowWords, stageWord, wasCancelled, visitWords, type DeskContext, type Dues } from "../src/domain/shipping-desk.ts";
import type { Order } from "../src/domain/types.ts";

const NOW = Date.parse("2026-12-20T09:00:00Z"), DAY = 86_400_000;
const at = (days: number) => new Date(NOW - days * DAY).toISOString();
const order = (no: number, stage: Order["shipping_stage"], over: Partial<Order> = {}): Order => ({
  id: "o" + no, order_no: no, customer_name: "زبون " + no, customer_phone: "0933000000", fulfillment_type: "shipping", shipping_company_id: "c1", shipping_stage: stage,
  status: ["awaiting_confirmation", "awaiting_handoff"].includes(stage!) ? "assigned" : stage === "delivered_by_carrier" ? "delivered" : ["return_received", "reassigned"].includes(stage!) ? "cancelled" : "in_delivery", total: 100000, items_total: 90000, delivery_fee: 10000, payment_method: "cash",
  created_at: at(3), status_at: at(1), waybill_no: ["awaiting_confirmation", "awaiting_handoff"].includes(stage!) ? null : "AM" + no, order_items: [], ...over,
} as unknown as Order);
const ctx = (over: Partial<DeskContext> = {}): DeskContext => ({
  due: {}, reminded: new Set(), matches: new Set(), companies: { c1: "الأمل للشحن", c2: "النورس" }, areas: [{ id: "a1", name: "الزهرة", province: "حمص" }], provinces: [], now: NOW, ...over,
});
const pickup = (o: Order, days = 9) => ({ [o.id]: { order_id: o.id, state: "pickup" as const, days, pickup_days: 7, return_days: 14 } });
const dues = (over: Partial<Dues>): Dues => ({ ...noDues, ...over });
const recall = (o: Order, days = 16) => ({ [o.id]: { order_id: o.id, state: "return" as const, days, pickup_days: 7, return_days: 14 } });

// The server closes a parcel that came back, and one that was given to another customer, as a cancelled order: neither was cancelled by its customer.
test("a parcel that came back can start again; one that another customer took cannot", () => {
  assert.deepEqual(nextStep(order(1, "return_received"), ctx()), { label: "أعده إلى العمل", act: "restore" });
  assert.equal(nextStep(order(1, "reassigned"), ctx()), null);
  // What ended leads to where its story goes on: the order that took it, the company's account, or the payment it was in.
  assert.deepEqual(nextStep(order(1, "reassigned", { reassigned_to: "o40" }), ctx({ orders: new Map([["o40", order(40, "arrived")]]) })), { label: "افتح الطلب 40", act: "given" });
  assert.deepEqual(nextStep(order(1, "delivered_by_carrier"), ctx()), { label: "حساب الأمل للشحن", act: "account" });
  assert.deepEqual(nextStep(order(1, "delivered_by_carrier"), ctx({ dues: dues({ paid: new Map([["o1", { id: "p1", no: 12 }]]) }) })), { label: "افتح الدفعة 12", act: "paid" });
  assert.equal(nextStep(order(1, "delivered_by_carrier", { payment_method: "shamcash_prepaid", payment_status: "paid" }), ctx()), null);
  assert.equal(stageWord(order(1, "return_received")), "رجع إلى مخزونك");
  assert.equal(wasCancelled(order(1, "return_received")), false);
  assert.equal(wasCancelled(order(1, "awaiting_handoff", { status: "cancelled" })), true);
});

test("what each parcel needs from him", () => {
  assert.equal(needOf(order(1, "awaiting_confirmation"), ctx()), "confirm");
  assert.equal(needOf(order(2, "awaiting_handoff"), ctx()), "hand");
  assert.equal(needOf(order(3, "awaiting_handoff", { payment_method: "shamcash_prepaid", payment_status: "awaiting" }), ctx()), "wait");
  assert.equal(needOf(order(3, "awaiting_handoff", { payment_method: "shamcash_prepaid", payment_status: "paid" }), ctx()), "hand");
  assert.equal(needOf(order(4, "in_transit", { receipt_update_pending: true }), ctx()), "rename");
  assert.equal(needOf(order(5, "return_started"), ctx()), "collect");
  const late = order(6, "arrived"); assert.equal(needOf(late, ctx({ due: recall(late) })), "recall");
  // The days have run out: even a failed attempt is asked back before anything else.
  const failedLate = order(7, "delivery_failed"); assert.equal(needOf(failedLate, ctx({ due: recall(failedLate) })), "recall");
  const waiting = order(8, "arrived"); assert.equal(needOf(waiting, ctx({ due: pickup(waiting) })), "remind");
  assert.equal(needOf(waiting, ctx({ due: pickup(waiting), reminded: new Set([waiting.id]) })), null);
  // A failed attempt stays a call to the customer, also when its pickup day has come.
  assert.equal(needOf(failedLate, ctx({ due: pickup(failedLate) })), "failed");
  assert.equal(needOf(order(9, "handed_to_carrier"), ctx()), null);
  assert.equal(needOf(order(10, "delivered_by_carrier"), ctx()), null);
  // A cancelled order asks for nothing, whatever stage it stopped at.
  assert.equal(needOf(order(11, "awaiting_confirmation", { status: "cancelled" }), ctx()), null);
  // What he marked with the company as lost or disputed waits for the end of that, and asks for nothing else.
  assert.equal(needOf(waiting, ctx({ due: pickup(waiting), dues: dues({ marked: new Map([[waiting.id, "lost"]]) }) })), null);
});

test("the list: calls first, one visit for each company, then what waits for a payment", () => {
  const remind = order(12, "arrived"), back = order(16, "return_started"), orders = [
    order(10, "awaiting_handoff"), order(11, "delivery_failed"), remind, order(13, "awaiting_confirmation"), order(14, "awaiting_confirmation", { created_at: at(9) }),
    order(15, "awaiting_handoff", { payment_method: "shamcash_prepaid", payment_status: "awaiting" }), back, order(17, "in_transit", { receipt_update_pending: true, shipping_company_id: "c2" }),
    order(18, "handed_to_carrier"), order(19, "in_transit", { shipping_company_id: "c2" }), order(20, "delivered_by_carrier"), order(21, "return_received"), order(22, "reassigned"),
    order(23, "awaiting_confirmation", { status: "cancelled" }), { ...order(24, "awaiting_confirmation"), fulfillment_type: "delivery" } as Order,
  ];
  const d = deskOf(orders, ctx({ due: pickup(remind) }));
  assert.deepEqual(d.calls.map((o) => o.order_no), [14, 13, 12, 11]);
  assert.deepEqual(d.visits.map((v) => [v.company, v.orders.map((o) => o.order_no)]), [["c1", [16, 10]], ["c2", [17]]]);
  assert.deepEqual(d.waiting.map((o) => o.order_no), [15]);
  assert.deepEqual(d.away.map((v) => [v.company, v.orders.map((o) => o.order_no)]), [["c1", [18]], ["c2", [19]]]);
  assert.deepEqual(d.done.map((g) => [g.key, g.orders.map((o) => o.order_no)]), [["delivered", [20]], ["returned", [21]], ["reassigned", [22]], ["cancelled", [23]]]);
  // The parcel that waits for its payment asks him for nothing yet: it is seen there, and not counted.
  assert.equal(d.counts.yours, 7);
  assert.equal(d.counts.away, 2);
  // Every shipping order stands in exactly one place.
  const all = [...d.calls, ...d.visits.flatMap((v) => v.orders), ...d.waiting, ...d.away.flatMap((v) => v.orders), ...d.done.flatMap((g) => g.orders)].map((o) => o.id);
  assert.equal(all.length, 14); assert.equal(new Set(all).size, 14);
});

test("a parcel he marked with the company stands apart from those that walk alone", () => {
  const orders = [order(1, "in_transit"), order(2, "arrived"), order(3, "return_started"), order(4, "delivered_by_carrier")], marked = dues({ marked: new Map([["o2", "lost"], ["o3", "disputed"], ["o4", "disputed"]]) });
  const d = deskOf(orders, ctx({ dues: marked }));
  assert.deepEqual(d.away.map((v) => v.orders.map((o) => o.order_no)), [[1]]);
  assert.deepEqual(d.stopped.map((o) => o.order_no), [2, 3]);
  assert.equal(d.counts.away, 3); assert.equal(d.counts.yours, 0);
  // Its customer received it: it has ended, whatever he settles with the company.
  assert.deepEqual(d.done.map((g) => g.orders.map((o) => o.order_no)), [[4]]);
  const w = (n: number) => rowWords(orders[n - 1], ctx({ dues: marked }), String);
  assert.deepEqual([w(2).stub, w(2).say, w(2).why?.text], ["stop", { icon: "flag", text: "ضائع عند الشركة", tone: "bad" }, "بوليصة AM2، منذ يوم"]);
  assert.equal(w(3).say.text, "متنازع عليه مع الشركة");
  assert.equal(leadWords(orders[1], ctx({ dues: marked }), String).tone, "stop");
  assert.equal(leadWords(orders[1], ctx({ dues: marked }), String).say, "لا يُحسب مع ما عند الشركة، ولا يظهر في «عليك»، حتى تزيل العلامة.");
  assert.equal(stageWord(orders[1], "lost"), "ضائع"); assert.equal(stageWord(orders[2], "disputed"), "متنازع عليه");
  assert.equal(nextStep(orders[1], ctx({ dues: marked }))?.act, "events");
});

test("his order and his filter change the list, never the counts of the parts", () => {
  const orders = [order(1, "awaiting_confirmation", { total: 5, created_at: at(1), area_id: "a1" }), order(2, "awaiting_confirmation", { total: 9, created_at: at(5), shipping_company_id: "c2", shipping_contact: "no_answer" })];
  assert.deepEqual(deskOf(orders, ctx()).calls.map((o) => o.order_no), [2, 1]);
  assert.deepEqual(deskOf(orders, ctx(), { sort: "new" }).calls.map((o) => o.order_no), [1, 2]);
  assert.deepEqual(deskOf(orders, ctx(), { sort: "amount" }).calls.map((o) => o.order_no), [2, 1]);
  const only = deskOf(orders, ctx(), { company: "c1" });
  assert.deepEqual(only.calls.map((o) => o.order_no), [1]); assert.equal(only.counts.yours, 2);
  assert.deepEqual(deskOf(orders, ctx(), { area: "a1" }).calls.map((o) => o.order_no), [1]);
  assert.deepEqual(deskOf(orders, ctx(), { state: "confirm:no_answer" }).calls.map((o) => o.order_no), [2]);
  // A choice whose orders have all moved on hides nothing.
  assert.equal(deskOf(orders, ctx(), { company: "gone" }).calls.length, 2);
  assert.equal(deskOf(orders, ctx(), { area: "gone" }).calls.length, 2);
});

test("one line says what to do, and one why", () => {
  const m = (n: number) => n + " ل.س", w = (o: Order, over: Partial<DeskContext> = {}) => rowWords(o, ctx(over), m);
  assert.deepEqual(w(order(1, "awaiting_confirmation")).say, { icon: "phone", text: "أكّد مع الزبون 100000 ل.س", tone: "" });
  assert.deepEqual(w(order(1, "awaiting_confirmation")).why, { icon: "clock", text: "أُسند إليك أمس", tone: "quiet" });
  assert.equal(w(order(1, "awaiting_confirmation", { shipping_contact: "no_answer" })).why?.text, "لم يرد أمس");
  assert.equal(w(order(1, "awaiting_confirmation", { shipping_contact: "closed", status_at: new Date(NOW - 3 * 3_600_000).toISOString() })).why?.text, "كان هاتفه مغلقاً قبل 3 ساعات");
  assert.equal(w(order(1, "awaiting_confirmation", { shipping_contact: "other", status_at: new Date(NOW - 60_000).toISOString() })).why?.text, "تواصلت معه قبل قليل");
  assert.deepEqual(w(order(2, "awaiting_handoff")).say, { icon: "truck", text: "سلّمه إلى الأمل للشحن", tone: "" });
  assert.equal(w(order(2, "awaiting_handoff")).why?.text, "تحصّل الشركة 100000 ل.س");
  const wait = w(order(3, "awaiting_handoff", { payment_method: "shamcash_prepaid", payment_status: "awaiting" }));
  assert.equal(wait.say.text, "لا تسلّمه للشركة"); assert.equal(wait.stub, "stop"); assert.deepEqual(wait.why, { icon: "hourglass", text: "لم يصل دفعه 100000 ل.س", tone: "warn" });
  assert.equal(w(order(3, "awaiting_handoff", { payment_method: "shamcash_prepaid", payment_status: "paid" })).why?.text, "دفعه الزبون للإدارة، لا تحصّل الشركة شيئاً");
  assert.equal(w(order(4, "in_transit", { receipt_update_pending: true })).say.text, "غيّر اسم المستلم");
  // The amount the company collects now, beside what it had on the notice of the customer it was taken from.
  const from = order(40, "reassigned"), took = (over: Partial<Order>) => w(order(4, "in_transit", { receipt_update_pending: true, reassigned_from: "o40", ...over }), { orders: new Map([["o40", from]]) }).why;
  assert.deepEqual(took({ total: 92000 }), { icon: "cash", text: "والمبلغ صار 92000 ل.س", tone: "warn" });
  assert.deepEqual(took({}), { icon: "cash", text: "المبلغ عند الشركة كما هو", tone: "quiet" });
  assert.equal(took({ payment_method: "shamcash_prepaid", payment_status: "paid" })?.text, "دفعه الزبون للإدارة، لا تحصّل الشركة شيئاً");
  assert.equal(w(order(4, "in_transit", { receipt_update_pending: true })).why?.text, "والمبلغ صار 100000 ل.س");
  assert.equal(w(order(5, "return_started")).say.text, "استلم الطرد الراجع");
  assert.deepEqual(w(order(5, "return_started")).why, { icon: "clock", text: "عند الشركة منذ يوم", tone: "warn" });
  const o = order(6, "arrived", { shipping_handed_at: at(9), area_id: "a1" } as Partial<Order>);
  assert.equal(w(o, { due: recall(o) }).say.text, "اطلب إرجاعه إليك");
  assert.equal(w(o, { due: pickup(o) }).say.text, "ذكّر الزبون باستلام طرده");
  assert.equal(w(o, { due: pickup(o) }).why?.text, "عند الشركة منذ 9 أيام");
  assert.deepEqual(w(o, { due: pickup(o, 13) }).why, { icon: "clock", text: "يُسترد غداً إن لم يستلمه", tone: "warn" });
  assert.deepEqual(w(o, { due: recall(o) }).why, { icon: "clock", text: "عند الشركة منذ 16 يوماً", tone: "warn" });
  const told = w(o, { due: pickup(o), reminded: new Set([o.id]) });
  assert.equal(told.say.text, "في فرع حمص، ينتظر الزبون"); assert.equal(told.why?.text, "ذكّرته اليوم"); assert.equal(told.stub, "free");
  assert.equal(w(order(7, "delivery_failed", { captain_note: "رفض الاستلام" })).say.text, "اتصل به، رفض الاستلام");
  assert.equal(w(order(7, "delivery_failed")).say.text, "اتصل به، تعذّر تسليمه");
  assert.equal(w(order(8, "handed_to_carrier")).say.text, "عند الأمل للشحن");
  assert.equal(w(order(8, "handed_to_carrier")).why?.text, "بوليصة AM8، منذ يوم");
  assert.equal(w(order(8, "handed_to_carrier", { status_at: new Date(NOW - 5 * 3_600_000).toISOString() })).why?.text, "بوليصة AM8، منذ 5 ساعات");
  assert.equal(w(order(8, "handed_to_carrier", { status_at: new Date(NOW - 60_000).toISOString() })).why?.text, "بوليصة AM8، منذ قليل");
  assert.equal(w(order(7, "delivery_failed", { captain_note: "رفض الاستلام", status_at: at(5) })).why?.text, "بوليصة AM7، منذ 5 أيام");
  assert.equal(w(order(9, "delivered_by_carrier")).say.text, "استلمه الزبون"); assert.equal(w(order(9, "delivered_by_carrier")).stub, "done");
  // The server settles its own side on delivery; what the company still owes him is only in his accounts with the companies.
  const owes = (late: number) => ({ dues: dues({ unpaid: new Map([["o9", { net: 96000, late }]]), companies: { c1: { count: 3, net: 280000, late: 1 } } }) }), unpaid = ctx(owes(0));
  assert.deepEqual([w(order(9, "delivered_by_carrier", { cod_state: "settled" }), owes(0)).say.text, w(order(9, "delivered_by_carrier"), owes(0)).why], ["لم تقبض ثمنه من الشركة", { icon: "cash", text: "تدفع لك 96000 ل.س", tone: "quiet" }]);
  assert.deepEqual(w(order(9, "delivered_by_carrier"), owes(2)).why, { icon: "clock", text: "متأخرة يومين، تدفع لك 96000 ل.س", tone: "warn" });
  assert.equal(w(order(9, "delivered_by_carrier"), { dues: dues({ paid: new Map([["o9", { id: "p1", no: 12 }]]) }) }).say.text, "استلمه الزبون وقبضت ثمنه");
  assert.equal(w(order(9, "delivered_by_carrier", { cod_state: "settled" })).say.text, "استلمه الزبون");
  assert.equal(w(order(9, "delivered_by_carrier", { payment_method: "shamcash_prepaid", payment_status: "paid" })).say.text, "استلمه الزبون، ودفعه للإدارة");
  assert.equal(visitWords([order(1, "awaiting_handoff")], unpaid, unpaid.dues!.companies.c1.count), "سلّم طرداً، اقبض ثمن 3 طلبات");
  assert.equal(visitWords([order(1, "awaiting_handoff")], unpaid, 1), "سلّم طرداً، اقبض ثمن طلب واحد");
  assert.equal(w(order(10, "return_received")).say.text, "رجع إلى مخزونك");
  assert.equal(w(order(11, "reassigned")).say.text, "أُعطي طرده لزبون آخر");
  assert.equal(w(order(11, "reassigned", { reassigned_to: "o40" }), { orders: new Map([["o40", from]]) }).say.text, "أُعطي طرده للطلب 40");
  // Whatever ended stands calm in green with a check, and only what the customer cancelled with a cross.
  const ends = [order(9, "delivered_by_carrier"), order(10, "return_received"), order(11, "reassigned"), order(12, "awaiting_confirmation", { status: "cancelled" })].map((o) => { const x = w(o); return [x.stub, x.say.icon, x.say.tone]; });
  assert.deepEqual(ends, [["done", "check", ""], ["done", "check", ""], ["done", "check", ""], ["done", "x", ""]]);
  assert.equal(w(order(12, "awaiting_confirmation", { status: "cancelled" })).say.text, "ألغاه الزبون");
});

test("a line is cut where its figures stand, so that they are read first", () => {
  assert.deepEqual(figureParts("بوليصة AM88164، منذ 5 أيام"), ["بوليصة ", "AM88164", "، منذ 5 أيام"]);
  assert.deepEqual(figureParts("تحصّل الشركة 118,000 ل.س"), ["تحصّل الشركة ", "118,000 ل.س"]);
  assert.deepEqual(figureParts("متأخرة يومين، تدفع لك 96,000 ل.س"), ["متأخرة يومين، تدفع لك ", "96,000 ل.س"]);
  assert.deepEqual(figureParts("عند الشركة منذ 9 أيام"), ["عند الشركة منذ 9 أيام"]);
  assert.deepEqual(figureParts("تحصّل الشركة •••• ل.س"), ["تحصّل الشركة •••• ل.س"]);
});

test("what a company owes him, under the visit to it", () => {
  const m = (n: number) => n + " ل.س";
  assert.deepEqual(owedWords({ count: 1, net: 117500, late: 0 }, m), { title: "طلب واحد استلمه الزبون", say: "تدفع لك الشركة 117500 ل.س" });
  assert.deepEqual(owedWords({ count: 2, net: 200000, late: 0 }, m), { title: "طلبان استلمهما الزبائن", say: "تدفع لك الشركة 200000 ل.س" });
  assert.deepEqual(owedWords({ count: 3, net: 342500, late: 1 }, m), { title: "3 طلبات استلمها الزبائن", say: "تدفع لك الشركة 342500 ل.س، وفيها متأخر" });
});

test("one visit to a company, in one sentence", () => {
  assert.equal(visitWords([order(1, "awaiting_handoff"), order(2, "awaiting_handoff"), order(3, "return_started"), order(4, "in_transit", { receipt_update_pending: true })], ctx()), "سلّم طردين، استلم الراجع، غيّر اسم مستلم");
  assert.equal(visitWords([1, 2, 3].map((n) => order(n, "return_started")), ctx()), "استلم 3 طرود راجعة");
  const o = order(1, "arrived"); assert.equal(visitWords([o], ctx({ due: recall(o) })), "اطلب إرجاع طرد");
});

test("the next step of a parcel, and its own second way", () => {
  const n = (o: Order, over: Partial<DeskContext> = {}) => { const s = nextStep(o, ctx(over)); return s && [s.label, s.act, s.second ?? null]; };
  assert.deepEqual(n(order(1, "awaiting_confirmation")), ["اتصل وأكّد مع الزبون", "call", { label: "وافق؟ سجّل موافقته", act: "confirm" }]);
  assert.deepEqual(n(order(2, "awaiting_handoff")), ["سلّم الطرد للشركة", "handoff", null]);
  // The server refuses the hand-over until the administration has confirmed the payment: it is not offered.
  assert.deepEqual(n(order(3, "awaiting_handoff", { payment_method: "shamcash_prepaid", payment_status: "awaiting" })), ["تابع دفع الزبون للإدارة", "payment", null]);
  assert.deepEqual(n(order(4, "in_transit", { receipt_update_pending: true })), ["صوّر الإشعار بالاسم الجديد", "receipt", null]);
  assert.deepEqual(n(order(5, "return_started")), ["استلم الطرد الراجع", "receive_return", null]);
  const o = order(6, "arrived");
  assert.deepEqual(n(o, { due: recall(o) }), ["رجع إليّ، أعده إلى مخزوني", "receive_return", { label: "سجّل ما حدث للطرد", act: "events" }]);
  assert.deepEqual(n(o, { due: pickup(o) }), ["ذكّر الزبون باستلامه", "remind", { label: "سجّل ما حدث للطرد", act: "events" }]);
  assert.deepEqual(n(o), ["سجّل ما حدث للطرد", "events", null]);
  assert.deepEqual(n(order(7, "delivery_failed")), ["اتصل بالزبون", "call", { label: "سجّل ما حدث للطرد", act: "events" }]);
  assert.deepEqual(n(order(8, "delivered_by_carrier")), ["حساب الأمل للشحن", "account", null]);
  assert.deepEqual(n(order(9, "awaiting_confirmation", { status: "cancelled" })), ["أعده إلى العمل", "restore", null]);
  // A customer without a phone cannot be called: what he can record leads.
  assert.deepEqual(n(order(1, "awaiting_confirmation", { customer_phone: "" })), ["سجّل موافقته", "confirm", null]);
});

test("where the parcel goes", () => {
  assert.deepEqual(areaOf(order(1, "arrived", { area_id: "a1" }), ctx()), { province: "حمص", area: "الزهرة" });
  assert.deepEqual(areaOf(order(1, "arrived", { governorate: "حلب" }), ctx()), { province: "حلب", area: "" });
});

test("the head of a parcel: what now, one sentence, and how much it needs him", () => {
  const m = (n: number) => n + " ل.س", l = (o: Order, over: Partial<DeskContext> = {}) => leadWords(o, ctx(over), m);
  assert.deepEqual(l(order(1, "awaiting_confirmation")), { icon: "phone", title: "أكّد مع الزبون 100000 ل.س", say: "يبدأ بعد أن يوافق الزبون على معلوماته والمبلغ.", tone: "" });
  assert.equal(l(order(2, "awaiting_handoff")).title, "سلّمه إلى الأمل للشحن");
  assert.equal(l(order(3, "awaiting_handoff", { payment_method: "shamcash_prepaid", payment_status: "awaiting" })).tone, "stop");
  const o = order(4, "arrived"), waits = l(o, { due: pickup(o) });
  assert.equal(waits.tone, "wait"); assert.equal(waits.title, "ذكّر الزبون باستلام طرده");
  // The day comes from the officer's own settings: 14 days in all, 9 have passed.
  assert.equal(waits.say, "إن لم يستلمه الزبون حتى الجمعة 25 كانون الأول، تسترده من الشركة.");
  const failed = order(4, "delivery_failed"); assert.equal(l(failed, { due: pickup(failed) }).say, "موعد استرداده الجمعة 25 كانون الأول. قبله تستطيع إقناع الزبون أو إعطاءه لزبون آخر.");
  assert.equal(l(failed).say, "لم تستطع الشركة تسليمه. اتصل به واتفق معه، ثم سجّل ما حدث.");
  assert.equal(l(o, { due: recall(o) }).say, "مضى عليه 16 يوماً عند الشركة، وانتهت مهلة استلامه.");
  assert.equal(l(order(5, "handed_to_carrier")).say, "يصير «في الطريق» وحده بعد 24 ساعة من تسليمه للشركة. سجّله قبل ذلك إن عرفت.");
  assert.equal(l(order(5, "in_transit")).say, "يصير «وصل» وحده بعد أيام الاستلام التي حدّدتها لمنطقته. سجّله قبل ذلك إن عرفت.");
  assert.equal(l(order(5, "handed_to_carrier")).tone, "free");
  assert.equal(l(order(6, "delivered_by_carrier", { delivered_at: at(3) })).say, "استلمه الزبون الخميس 17 كانون الأول.");
  assert.equal(l(order(7, "return_received", { status_at: at(2) })).say, "لم يستلمه الزبون. استلمته الجمعة 18 كانون الأول.");
  assert.equal(l(order(7, "reassigned", { reassigned_to: "o40" }), { orders: new Map([["o40", order(40, "arrived")]]) }).say, "أخذ طرده الطلب 40، بلا إرجاع ولا خسارة.");
  assert.equal(l(order(6, "delivered_by_carrier")).tone, "done");
  assert.equal(l(order(7, "return_received")).tone, "done"); assert.equal(l(order(7, "reassigned")).tone, "off");
  // On its page an end has a picture of its own.
  assert.deepEqual([order(9, "delivered_by_carrier"), order(9, "return_received"), order(9, "reassigned"), order(9, "awaiting_confirmation", { status: "cancelled" })].map((x) => l(x).icon), ["checkc", "boxes", "tag", "xc"]);
  assert.equal(l(order(8, "awaiting_confirmation", { status: "cancelled", captain_note: "غيّر رأيه" })).title, "ألغاه الزبون، غيّر رأيه");
});

test("the five leaves of its road", () => {
  const j = (stage: Order["shipping_stage"], over: Partial<Order> = {}) => roadOf(order(1, stage, over)).map((p) => p.name + ":" + p.state).join(" ");
  assert.equal(j("awaiting_confirmation"), "التأكيد:start الشركة:next الطريق:next الوصول:next الاستلام:next");
  assert.equal(j("awaiting_handoff"), "التأكيد:now الشركة:next الطريق:next الوصول:next الاستلام:next");
  assert.equal(j("handed_to_carrier"), "التأكيد:done الشركة:now الطريق:next الوصول:next الاستلام:next");
  assert.equal(j("in_transit"), "التأكيد:done الشركة:done الطريق:now الوصول:next الاستلام:next");
  assert.equal(j("arrived"), "التأكيد:done الشركة:done الطريق:done الوصول:now الاستلام:next");
  assert.equal(j("delivered_by_carrier"), "التأكيد:done الشركة:done الطريق:done الوصول:done الاستلام:done");
  assert.equal(j("delivery_failed"), "التأكيد:done الشركة:done الطريق:done تعذّر:bad الاستلام:next");
  assert.equal(j("return_started"), "التأكيد:done الشركة:done لم يُستلم:done راجع إليك:now مخزونك:next");
  assert.equal(j("return_received"), "التأكيد:done الشركة:done لم يُستلم:done راجع إليك:done مخزونك:done");
});

test("«ل» before a name", () => {
  assert.equal(forName("رنا"), "لرنا"); assert.equal(forName("الأمل للشحن"), "للأمل للشحن");
});

test("an amount that changed after he agreed: nothing leaves his hand before he agrees again", () => {
  const o = order(1, "awaiting_handoff", { shipping_confirmed_total: 90000 }), m = (n: number) => String(n);
  assert.equal(needOf(o, ctx()), "again");
  assert.equal(needOf(order(1, "awaiting_handoff", { shipping_confirmed_total: 100000 }), ctx()), "hand");
  assert.equal(needOf(order(1, "awaiting_handoff", { shipping_confirmed_total: null }), ctx()), "hand");
  assert.deepEqual(deskOf([o], ctx()).calls.map((x) => x.id), ["o1"]);
  const w = rowWords(o, ctx(), m); assert.equal(w.say.text, "أكّد المبلغ الجديد 100000"); assert.deepEqual(w.why, { icon: "edit", text: "كان 90000 حين وافق", tone: "warn" }); assert.equal(w.stub, "stop");
  assert.equal(leadWords(o, ctx(), m).tone, "stop");
  // The server refuses the hand-over until he agrees again: the window of his agreement brings the order back to its confirmation first.
  assert.deepEqual(nextStep(o, ctx()), { label: "اتصل وأكّد المبلغ الجديد", act: "call", second: { label: "وافق على المبلغ الجديد", act: "confirm" } });
  assert.deepEqual(nextStep({ ...o, customer_phone: "" }, ctx()), { label: "وافق على المبلغ الجديد", act: "confirm" });
  assert.equal(roadOf(o)[0].state, "start");
});

test("where it stands, in the head of its page", () => {
  assert.equal(stageWord(order(1, "awaiting_handoff")), "مؤكد، والكيس معك");
  assert.equal(stageWord(order(1, "arrived")), "وصل فرع الشركة");
  assert.equal(stageWord(order(1, "awaiting_confirmation", { status: "cancelled" })), "ألغاه الزبون");
});

test("after one parcel, the next at the same company", () => {
  const all = [order(1, "handed_to_carrier"), order(2, "awaiting_handoff", { shipping_company_id: "c2" }), order(3, "awaiting_confirmation"), order(4, "return_started"), order(5, "awaiting_handoff")];
  assert.deepEqual(nextAt(all[0], all, ctx()), { order: all[3], label: "التالي عند الأمل: استلم الراجع 4" });
  assert.equal(nextAt(all[1], all, ctx()), null);
});
