import test from "node:test";
import assert from "node:assert/strict";
import { actOf, amountOf, ago, linesOf, roundSum, rowTone, sameBuilding, take, type Known } from "../src/domain/stand.ts";
import { objection } from "../src/domain/customerReply.ts";
import type { OrderReply } from "../../../packages/naturecare-ui/src/orderConfirmation.ts";
import type { Order } from "../src/domain/types.ts";

const now = Date.parse("2026-12-30T10:00:00Z");
const order = (no: number, more: Partial<Order> = {}) => ({ id: "o" + no, order_no: no, status: "in_delivery", total: 1000, customer_name: "زبون " + no, customer_phone: "0933000000", order_items: [], created_at: "2026-12-30T07:00:00Z", ...more }) as unknown as Order;
const reply = (more: Partial<OrderReply> = {}) => ({ approval: "confirmed", first_opened: null, last_opened: null, decision_at: null, issue: null, review: false, can_share: true, consent: true, required: false, revision: 1, ...more }) as OrderReply;
const money = (n: number) => String(n);
const f = (kind: "call" | "postpone", more: object) => ({ id: "f", order_id: "o1", kind, status: "open", version: 1, due_at: "2026-12-30T09:30:00Z", ...more }) as never;

test("what he takes: money only when the customer owes it to him, and a stop above every payment", () => {
  assert.deepEqual(take(order(1, { total: 90000 })), { kind: "cash", due: 90000, say: "حصّل", why: "نقداً", sham: false });
  assert.equal(take(order(1, { payment_method: "shamcash_cod" })).sham, true);
  assert.deepEqual(take(order(1), reply({ approval: "dispute" })), { kind: "stop", due: 0, say: "لا تسلّم", why: "اعتراض مفتوح", sham: false });
  assert.equal(take(order(1), reply({ approval: "unknown" })).why, "الزبون نفى الطلب، القرار للإدارة");
  assert.equal(take(order(1), reply({ review: true })).kind, "stop");
  assert.equal(take(order(1, { order_source: "personal_wallet" })).why, "مدفوع من رصيد الزبون");
  assert.equal(take(order(1, { tsa_managed: true, payment_method: "shamcash_cod", payment_status: "paid" })).why, "مدفوع للإدارة");
  assert.deepEqual([take(order(1, { tsa_managed: true, payment_method: "shamcash_cod", payment_status: "due" })).kind, take(order(1, { tsa_managed: true, tsa_review: true, payment_method: "shamcash_cod", payment_status: "due" })).why], ["wait", "حوالة الزبون قيد التحقق عند الإدارة"]);
  assert.deepEqual([take(order(1, { payment_method: "shamcash_prepaid", payment_status: "awaiting" })).say, take(order(1, { payment_method: "shamcash_prepaid", payment_status: "paid" })).kind], ["لا تحصّل بعد", "free"]);
  assert.equal(take(order(1, { fulfillment_type: "shipping" })).kind, "free");
  assert.equal(take(order(1, { total: 0 })).kind, "free", "nothing to pay is not an amount");
});

test("the word at the end of a row: the amount, or why there is none", () => {
  assert.deepEqual(amountOf(order(1, { total: 90000 }), {}, money), { text: "90000", tone: "" });
  assert.deepEqual(amountOf(order(1, { total: 90000 }), { hidden: true }, money), { text: "•••••", tone: "" });
  assert.deepEqual(amountOf(order(1), { reply: reply({ approval: "dispute" }) }, money), { text: "لا تسلّم", tone: "stop" });
  assert.deepEqual(amountOf(order(1, { order_source: "personal_wallet" }), {}, money), { text: "لا تحصّل", tone: "free" });
  assert.deepEqual(amountOf(order(1, { status: "delivered", total: 90000 }), {}, money), { text: "90000", tone: "done" });
  assert.deepEqual(amountOf(order(1, { status: "delivered", order_source: "personal_wallet" }), {}, money), { text: "سُلّم", tone: "done" });
  assert.deepEqual([amountOf(order(1, { status: "cancelled" }), {}, money).text, amountOf(order(1, { status: "returned" }), {}, money).text], ["ملغى", "مرتجع"]);
});

test("the number's tone follows what stops him first", () => {
  assert.equal(rowTone(order(1), {}), "");
  assert.equal(rowTone(order(1), { hold: true }), "wait");
  assert.equal(rowTone(order(1, { order_source: "personal_wallet" }), {}), "free");
  assert.equal(rowTone(order(1, { order_source: "personal_wallet" }), { reply: reply({ review: true }), hold: true }), "stop");
  assert.equal(rowTone(order(1, { status: "delivered" }), {}), "done");
});

test("one next act for every order, in the words of its button", () => {
  const act = (o: Order, k: Known = {}) => actOf(o, { now, ...k })?.key;
  assert.equal(act(order(1)), "customer");
  assert.equal(actOf(order(1), { now })?.label, "أنا عند الزبون");
  assert.equal(act(order(1, { status: "assigned" })), "start");
  assert.equal(act(order(1, { status: "no_answer" })), "retry");
  assert.equal(act(order(1, { status: "no_answer" }), { call: f("call", {}) }), "call", "a call that is due comes before another try");
  assert.equal(act(order(1), { call: f("call", { due_at: "2026-12-30T11:00:00Z" }) }), "customer");
  assert.equal(act(order(1), { reply: reply({ approval: "dispute" }), hold: true }), "stopped");
  assert.equal(act(order(1), { hold: true }), "hold");
  assert.equal(act(order(1), { postpone: f("postpone", { deliver_from: "2026-12-30T12:00:00Z", due_at: "2026-12-30T11:00:00Z" }) }), "resume");
  assert.equal(act(order(1), { postpone: f("postpone", { deliver_from: "2026-12-30T12:00:00Z" }) }), "call");
  assert.equal(act(order(1, { status: "assigned" }), { express: "offered" }), "offer");
  assert.equal(act(order(1, { payment_method: "shamcash_prepaid", payment_status: "awaiting" })), "payment");
  assert.equal(act(order(1), { revision: { order_id: "o1", revision: 3, seen: 2, latest: { actor_kind: "admin", actor_name: "", at: "2026-12-30T09:51:00Z", changes: [] }, changes: [{ field: "total", before: 2000, after: 1000 }] } as never }), "review");
  assert.equal(act(order(1, { status: "delivered" })), "receipt");
  assert.equal(act(order(1, { status: "returned" })), undefined);
  assert.equal(act(order(1, { status: "cancelled" })), "restore");
});

test("an order to follow up says what the last attempt came to, and when", () => {
  const first = (over: object) => linesOf(order(1, { status_at: "2026-12-30T09:40:00Z", ...over }), { now }, money)[0]?.text;
  assert.equal(first({ status: "no_answer", attempt_result: "no_answer" }), "لم يتم الرد قبل 20 دقيقة");
  assert.equal(first({ status: "no_answer", attempt_result: "address_closed" }), "العنوان مغلق قبل 20 دقيقة", "nobody at the address is not «لم يتم الرد»");
  assert.equal(first({ status: "closed" }), "الهاتف مغلق قبل 20 دقيقة");
  assert.equal(first({ status: "no_answer", attempt_result: "no_answer", attempt_at: "2026-12-30T09:50:00Z" }), "لم يتم الرد قبل 10 دقائق", "tried again in the same state: the time is the last attempt's");
  assert.equal(first({ status: "in_delivery" }), undefined);
});

test("what else is to be known, under the name: the change first, then what waits, then his own note", () => {
  const revision = { order_id: "o1", revision: 3, seen: 2, latest: { actor_kind: "admin", actor_name: "", at: "2026-12-30T09:51:00Z", changes: [] }, changes: [{ field: "total", before: 2000, after: 1000 }] } as never;
  const o = order(1, { captain_eta: "2026-12-30T13:45:00Z", captain_note: "بعد العصر", note: "الجرس معطّل", delivery_mode: "door" });
  const keys = (k: Known, x = o) => linesOf(x, { now, ...k }, money).map((l) => l.key);
  assert.deepEqual(keys({ revision }), ["revision", "plan", "door"]);
  assert.deepEqual(keys({ note: true }), ["plan", "door", "note"]);
  const lines = linesOf(o, { now, revision, note: true }, money);
  assert.equal(lines[0].text, "كان 2000، قبل 9 دقائق");
  assert.equal(lines[1].text, "4:45 م، بعد العصر");
  assert.equal(linesOf(o, { now, revision, hidden: true }, money)[0].text, "تغيّر المبلغ قبل 9 دقائق");
  assert.deepEqual(keys({ bag: { have: 2, all: 3 }, hold: true }, order(1)), ["hold", "bag"]);
  assert.equal(linesOf(order(1), { now, bag: { have: 2, all: 3 } }, money)[0].text, "في الكيس 2 من 3");
  assert.deepEqual(keys({ bag: { have: 3, all: 3 } }, order(1)), [], "a full bag says nothing");
  assert.deepEqual(keys({ bag: { have: 0, all: 3 } }, order(1)), [], "and a bag nobody touched is not a missing one");
  assert.equal(linesOf(order(1, { duplicates: [{ order_no: 7 }] }), { now }, money)[0].text, "يشبه الطلب 7: الهاتف نفسه والمنتجات نفسها");
  assert.equal(linesOf(order(1), { now, call: f("call", {}) }, money)[0].text, "حان الاتصال، 9:30 ص".replace("9:30 ص", "12:30 م"));
});

test("what the customer asks for from the page of his order stands under his name until it is answered", () => {
  const said = (more: Partial<OrderReply>, known: Known = {}) => linesOf(order(1), { now, reply: reply(more), ...known }, money).map((l) => l.text);
  assert.deepEqual(said({ readiness: "call" }), ["الزبون يريد اتصالاً منك"]);
  assert.deepEqual(said({ readiness: "hour" }), ["الزبون يريده بعد ساعة"]);
  assert.deepEqual(said({ readiness: "later" }), ["الزبون يحتاج وقتاً إضافياً"]);
  assert.deepEqual(said({ readiness: "now", ready_seen: "2026-12-30T09:00:00Z" }), ["الزبون جاهز لاستلامه الآن"]);
  assert.deepEqual(said({ readiness: "call", ready_seen: "2026-12-30T09:00:00Z" }), [], "he called him");
  assert.deepEqual(said({ readiness: "hour", ready_seen: "2026-12-30T09:00:00Z" }), [], "he agreed to the time");
  assert.deepEqual(said({ readiness: "call" }, { call: f("call", { requested_by: "customer" }) }), ["الزبون يريد اتصالاً منك"], "said once, not twice");
  assert.deepEqual(said({ readiness: "call", approval: "dispute", issue: "price" }), [], "an order that is not handed over waits for the answer to his objection first");
  assert.equal(objection(reply({ approval: "dispute", issue: "price" })), "اعتراض على المبلغ");
  assert.equal(objection(reply({ approval: "unknown" })), "القرار عند الإدارة");
});

test("time that has passed is said in whole words", () => {
  const before = (minutes: number) => ago(now - minutes * 60_000, now);
  assert.deepEqual([before(0), before(1), before(2), before(9), before(11), before(60), before(130), before(300), before(1500), before(3000), before(5000)],
    ["الآن", "قبل دقيقة", "قبل دقيقتين", "قبل 9 دقائق", "قبل 11 دقيقة", "قبل ساعة", "قبل ساعتين", "قبل 5 ساعات", "أمس", "قبل يومين", "قبل 3 أيام"]);
});

test("the round's sum holds only what he takes, and names what stays outside it", () => {
  const list = [order(45, { total: 200 }), order(46, { total: 300, payment_method: "shamcash_cod" }), order(50, { order_source: "personal_wallet", total: 90 }), order(51, { total: 400 })];
  const sum = roundSum(list, { o51: reply({ approval: "dispute" }) });
  assert.deepEqual({ total: sum.total, cash: sum.cash, sham: sum.sham, outside: sum.outsideTotal }, { total: 500, cash: 200, sham: 300, outside: 490 });
  assert.deepEqual([sum.inside.map((o) => o.order_no), sum.outside.map((o) => o.order_no)], [[45, 46], [50, 51]]);
});

test("the same building is the same area, street and building; an order without a building has no neighbour", () => {
  const at = (no: number, building: string, floor = "1", area = "m") => order(no, { area_id: area, door_address: { street: "الجلاء", building, floor } } as Partial<Order>);
  const list = [at(1, "14"), at(2, "14", "5"), at(3, "7"), at(4, "14", "1", "k"), order(5, { area_id: "m" }), order(6, { area_id: "m" })];
  assert.deepEqual(sameBuilding(list[0], list).map((o) => o.order_no), [2]);
  assert.deepEqual(sameBuilding(list[4], list), []);
});

test("a fast order says its own time in its row, and only «توصيل سريع» while the time is not known", () => {
  const o = order(1), line = (known: object) => linesOf(o, known, money).find((l) => l.key === "express");
  assert.equal(line({ express: "rapid", fast: "سريع، سلّمه قبل 5:20 م" })?.text, "سريع، سلّمه قبل 5:20 م");
  assert.equal(line({ express: "rapid" })?.text, "توصيل سريع");
  assert.equal(line({ fast: "انتهت مهلة السريع" })?.text, "انتهت مهلة السريع", "it is said after the phase has changed too");
  assert.equal(line({}), undefined);
});
