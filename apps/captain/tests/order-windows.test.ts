import { test } from "node:test";
import assert from "node:assert/strict";
import { askedPrice, bagWork, callAnswers, candidateNote, changeSays, offHours, postponeNeeds, priceNeeds, reminderMoment, revisionFacts, statusSaved } from "../src/domain/order-windows.ts";
import { messageProblem, readyMessage } from "../src/domain/whatsapp.ts";

const NOW = Date.parse("2026-12-30T13:20:00Z"), at = (h: number) => new Date(NOW + h * 3600_000);

test("a postponement names the one thing that is still missing, and where it is", () => {
  const all = { reason: "customer_request" as const, note: "", from: at(20), to: at(22), remind: at(19) };
  assert.equal(postponeNeeds(all, NOW), null);
  assert.deepEqual(postponeNeeds({ ...all, reason: null }, NOW), { at: "reason", say: "اختر السبب" });
  assert.deepEqual(postponeNeeds({ ...all, reason: "other", note: "  " }, NOW), { at: "note", say: "اكتب السبب" });
  assert.deepEqual(postponeNeeds({ ...all, from: null, to: null }, NOW), { at: "slot", say: "اختر موعد التوصيل" });
  assert.deepEqual(postponeNeeds({ ...all, from: at(-1), to: at(1) }, NOW), { at: "slot", say: "فات هذا الموعد، اختر موعداً لاحقاً" });
  assert.deepEqual(postponeNeeds({ ...all, remind: null }, NOW), { at: "remind", say: "اختر موعد التذكير" });
  assert.deepEqual(postponeNeeds({ ...all, remind: at(-1) }, NOW), { at: "remind", say: "اختر تذكيراً لم يفت وقته" });
  assert.deepEqual(postponeNeeds({ ...all, remind: at(21) }, NOW), { at: "remind", say: "اختر تذكيراً يسبق الموعد" });
});

test("a reminder outside his working hours is told, not refused", () => {
  assert.equal(offHours(new Date("2026-12-31T05:00:00Z"), { work_start: "09:00", work_end: "21:00" }), true);
  assert.equal(offHours(new Date("2026-12-31T06:00:00Z"), { work_start: "09:00", work_end: "21:00" }), false);
  assert.equal(offHours(new Date("2026-12-31T02:00:00Z"), {}), false, "without hours nothing is outside them");
});

test("a reminder after a result counts from the save, and a chosen time stays what it is", () => {
  assert.equal(reminderMoment(30, NOW).toISOString(), "2026-12-30T13:50:00.000Z");
  assert.equal(reminderMoment("2026-12-31T06:00:00.000Z", NOW).toISOString(), "2026-12-31T06:00:00.000Z");
});

test("what was recorded is said in the words he pressed", () => {
  assert.equal(statusSaved(3020, "no_answer"), "سُجّل «لم يرد» للطلب 3020");
  assert.equal(statusSaved(3020, "no_answer", "address_closed"), "سُجّل «العنوان مغلق» للطلب 3020");
  assert.equal(statusSaved(3020, "closed"), "سُجّل «هاتفه مغلق» للطلب 3020");
  assert.equal(statusSaved(3020, "other"), "حُفظ سبب تأخّر الطلب 3020");
});

const item = (product_id: string, name: string, qty: number) => ({ product_id, name, qty });
test("an edit tells him what to take out of the bag and what to put in", () => {
  const bag = bagWork([item("p1", "زيت الورد", 2), item("p2", "معجون", 1)], [item("p1", "زيت الورد", 1), item("p3", "كريم", 2)]);
  assert.deepEqual(bag, { out: [{ name: "زيت الورد", qty: 1 }, { name: "معجون", qty: 1 }], in: [{ name: "كريم", qty: 2 }] });
  assert.deepEqual(bagWork("x", null), { out: [], in: [] }, "an edit that is not a list of items asks nothing of the bag");
});

test("the facts of an edit are read from what he last saw to what stands now", () => {
  const money = (n: number) => `${n.toLocaleString("en-US")} ل.س`;
  const rev = (revision: number, changes: object[], reason?: string) => ({ revision, actor_kind: "admin", actor_name: "الإدارة", at: at(-1).toISOString(), reason, changes }) as never;
  const data = { revision: 3, seen: 1, revisions: [rev(3, [{ field: "total", before: 80, after: 70 }], "خصم"), rev(2, [{ field: "total", before: 90, after: 80 }, { field: "items", before: [item("p1", "زيت", 2)], after: [item("p1", "زيت", 1)] }]), rev(1, [{ field: "total", before: 1, after: 90 }])] };
  const it = revisionFacts(data, money);
  assert.deepEqual(it.facts, [{ field: "total", label: "المطلوب", before: "90 ل.س", after: "70 ل.س" }, { field: "items", label: "المنتجات", before: "زيت ×2", after: "زيت ×1" }]);
  assert.deepEqual(it.bag, { out: [{ name: "زيت", qty: 1 }], in: [] });
  assert.equal(it.by, "الإدارة عدّلت الطلب");
  assert.deepEqual(it.reasons, ["خصم"]);
  assert.equal(it.fresh, true);
  assert.equal(revisionFacts({ ...data, seen: 3 }, money).fresh, false);
});

test("a price request names what is missing, and a marketer's order can only go down", () => {
  const ask = { mode: "request" as const, total: "70000", now: 87500, marketer: false, reason: "عبوة ناقصة", changed: 0, bad: false };
  assert.equal(priceNeeds(ask), null);
  assert.deepEqual(priceNeeds({ ...ask, total: "" }), { at: "total", say: "اكتب الإجمالي المطلوب" });
  assert.deepEqual(priceNeeds({ ...ask, reason: " " }), { at: "reason", say: "اكتب السبب" });
  assert.deepEqual(priceNeeds({ ...ask, marketer: true, total: "90000" }), { at: "total", say: "يمكن طلب تخفيض الإجمالي فقط بعد مراجعة الإدارة" });
  assert.deepEqual(priceNeeds({ ...ask, mode: "direct" }), { at: "prices", say: "لم تغيّر أي سعر" });
  assert.deepEqual(priceNeeds({ ...ask, mode: "direct", changed: 1, bad: true }), { at: "prices", say: "اكتب السعر بالأرقام" });
  assert.equal(priceNeeds({ ...ask, mode: "direct", changed: 1 }), null);
});

test("the difference of an asked total is said in words", () => {
  const money = (n: number) => `${n.toLocaleString("en-US")} ل.س`;
  assert.equal(askedPrice(70000, 87500, money), "أقل من الآن بـ 17,500 ل.س");
  assert.equal(askedPrice(90000, 87500, money), "أكثر من الآن بـ 2,500 ل.س");
  assert.equal(askedPrice(87500, 87500, money), "الإجمالي نفسه");
  assert.equal(askedPrice(null, 87500, money), "");
});

test("the message for the customer is ready in his own words, and says what stops it", () => {
  const order = { customer_name: "دينا", customer_phone: "0955 889 900", order_no: 53 };
  const it = readyMessage(order, "no_answer", { captain: "محمد", country: "", settings: { wa_no_answer: "مرحباً {اسم_الزبون}، طلبك {رقم_الطلب} مع {اسم_الكابتن}" } });
  assert.deepEqual(it, { text: "مرحباً دينا، طلبك 53 مع محمد", number: "963955889900", problem: "" });
  assert.match(readyMessage(order, "phone_off", { captain: "محمد", country: "963" }).text, /هاتفك مغلق/);
  assert.equal(readyMessage({ ...order, customer_phone: "" }, "no_answer", { captain: "", country: "963" }).problem, "رقم الزبون غير صالح لواتساب");
  assert.equal(messageProblem("  ", "963955889900"), "الرسالة فارغة");
  assert.equal(messageProblem("مرحباً {اسم}", "963955889900"), "في الرسالة متغير لم يُستبدل");
});

test("a reviewed change says what it does to the order", () => {
  assert.equal(changeSays({ key: "line:p1", before: "× 1", after: "× 2" }), "1 ← 2");
  assert.equal(changeSays({ key: "line:p1", before: "× 3", after: "أُزيل" }), "تُزال كلها");
  assert.equal(changeSays({ key: "line:p1", before: "× 1", after: "أُزيل" }), "يُزال");
  assert.equal(changeSays({ key: "line:p9", before: "غير موجود", after: "جديد × 2" }), "جديد ×2");
  assert.equal(changeSays({ key: "gifts", before: "ماء الورد ×2", after: "تُزال" }), "تُزال");
});
test("a captain he may hand the order to is told apart by what matters for it", () => {
  const base = { id: "c", name: "سامر", covers_area: false, same_warehouse: false, open_orders: 0 };
  assert.equal(candidateNote({ ...base, covers_area: true, same_warehouse: true, open_orders: 4, warehouse: "المزة" }), "يغطي منطقة الطلب، مستودعك نفسه، 4 طلبات معه الآن");
  assert.equal(candidateNote({ ...base, open_orders: 2, warehouse: "المزة" }), "مستودع المزة، طلبان معه الآن");
  assert.equal(candidateNote(base), "لا طلبات معه الآن");
});

test("coming back from a call, the answers are those of the order as it stands", () => {
  const now = Date.parse("2026-12-30T10:00:00Z"), ask = (over: object = {}) => ({ now, canPlan: true, ...over }), reply = (over: object) => ({ approval: "pending", review: false, revision: 1, ...over }) as never;
  assert.deepEqual(callAnswers({ status: "in_delivery" }, ask()), ["plan", "no_answer", "closed", "postpone", "remind"]);
  assert.deepEqual(callAnswers({ status: "assigned" }, ask()), ["start", "no_answer", "closed", "postpone", "remind"], "an order he has not started is started, not given a time");
  assert.deepEqual(callAnswers({ status: "in_delivery" }, ask({ canPlan: false })), ["plan", "no_answer", "closed"], "without the follow-ups of the server there is nothing to put off");
  // The customer pressed «اتصل بي» on his page: the call he made answers it.
  assert.equal(callAnswers({ status: "assigned" }, ask({ reply: reply({ readiness: "call" }) }))[0], "ack");
  assert.equal(callAnswers({ status: "assigned" }, ask({ reply: reply({ readiness: "call", ready_seen: true }) }))[0], "start");
  // An open objection is settled in its own window, unless the office has it already.
  assert.equal(callAnswers({ status: "in_delivery" }, ask({ reply: reply({ approval: "dispute" }) }))[0], "settle");
  assert.equal(callAnswers({ status: "in_delivery" }, ask({ reply: reply({ approval: "dispute", review: true }) }))[0], "plan");
  assert.equal(callAnswers({ status: "in_delivery" }, ask({ reply: reply({ approval: "dispute", can_settle: false }) }))[0], "plan");
  // A postponed order is asked about its time, and what is written belongs to that follow-up.
  const put = { deliver_from: "2026-12-30T14:00:00Z" };
  assert.deepEqual(callAnswers({ status: "in_delivery" }, ask({ postpone: put })), ["kept", "resume", "postpone", "missed"]);
  assert.deepEqual(callAnswers({ status: "in_delivery" }, ask({ postpone: { deliver_from: "2026-12-30T09:00:00Z" } })), ["resume", "postpone", "missed"], "a time that has gone by cannot stay as it was");
  assert.equal(callAnswers({ status: "in_delivery" }, ask({ postpone: put, reply: reply({ approval: "dispute" }) }))[0], "settle", "what stops an order comes before its time");
});
