import test from "node:test";
import assert from "node:assert/strict";
import { areaLeaves, walkRound, type Walk, byPlan } from "../src/domain/round-route.ts";
import { needsOf, type NeedsInput } from "../src/domain/needs.ts";
import type { OrderReply } from "../../../packages/naturecare-ui/src/orderConfirmation.ts";
import type { Order } from "../src/domain/types.ts";

const now = Date.parse("2026-12-30T10:00:00Z");
const order = (no: number, more: Partial<Order> = {}) => ({ id: "o" + no, order_no: no, status: "in_delivery", total: 1000, customer_name: "زبون " + no, customer_phone: "0933000000", order_items: [], created_at: "2026-12-30T07:00:00Z", ...more }) as unknown as Order;
const reply = (more: Partial<OrderReply> = {}) => ({ approval: "confirmed", first_opened: null, last_opened: null, decision_at: null, issue: null, review: false, can_share: true, consent: true, required: false, revision: 1, ...more }) as OrderReply;
const a = order(45), b = order(46), c = order(51), d = order(3020);
const groups = [{ key: "mezzeh", orders: [a, b, c] }, { key: "kafar", orders: [d] }];
const walk = (more: Partial<Parameters<typeof walkRound>[0]> = {}): Walk => walkRound({ groups, signals: {}, now, manual: new Map(), pin: "", ...more });
const nos = (list: Order[]) => list.map((o) => o.order_no);

test("the round goes area by area, and what may not be handed over stands last", () => {
  const w = walk({ signals: { replies: { o45: reply({ approval: "dispute" }) } } });
  assert.equal(w.lead?.order_no, 46);
  assert.deepEqual(nos(w.list), [46, 51, 3020, 45]);
  assert.deepEqual(nos(w.stopped), [45]);
});

test("the order he fixed as the next comes first, from any area; one that may not be handed over cannot be fixed", () => {
  assert.deepEqual(nos(walk({ pin: "o3020" }).list), [3020, 45, 46, 51]);
  assert.equal(walk({ pin: "o3020" }).pinned, "o3020");
  const w = walk({ pin: "o51", signals: { hasBlock: (o) => o.id === "o51" } });
  assert.deepEqual([w.pinned, w.lead?.order_no], ["", 45]);
});

test("the customer he is on his way to stays when a time comes near elsewhere in the area, and gives way once it is stopped or done", () => {
  const near = order(46, { captain_eta: "2026-12-30T10:05:00Z" }), later = [{ key: "mezzeh", orders: [a, near, c] }, groups[1]];
  assert.equal(walk({ groups: later }).lead?.order_no, 46, "a time that is near leads when he sets out");
  const kept = { ids: ["o45", "o46", "o51", "o3020"], lead: "o45" };
  assert.equal(walk({ groups: later, kept }).lead?.order_no, 45);
  assert.equal(walk({ groups: later, kept, signals: { replies: { o45: reply({ approval: "unknown" }) } } }).lead?.order_no, 46);
  assert.equal(walk({ groups: [{ key: "mezzeh", orders: [near, c] }, groups[1]], kept }).lead?.order_no, 46);
});

test("new orders join the end of their own area, and the rest keep their places", () => {
  const e = order(60), w = walk({ groups: [{ key: "mezzeh", orders: [e, c, b, a] }, groups[1]], kept: { ids: ["o45", "o46", "o51", "o3020"], lead: "o45" } });
  assert.deepEqual(nos(w.list), [45, 46, 51, 60, 3020]);
});

test("an area he leaves says who waits there", () => {
  const signals = { replies: { o45: reply(), o46: reply(), o51: reply({ approval: "dispute" }) }, dueCall: (o: Order) => o.id === "o46" };
  assert.deepEqual(areaLeaves([a, b, c], signals), { orders: 3, confirmed: 2, calls: 1, stopped: 1 });
  assert.equal(areaLeaves([d], {}), null, "nobody waits there");
});

const nothing: NeedsInput = { postponedDue: [], incoming: [], calls: [], ready: [], waiting: 0, held: 0, now };
const titles = (more: Partial<NeedsInput>) => needsOf({ ...nothing, ...more }).map((n) => [n.key, n.title, n.note ?? ""]);
const f = (more: object) => ({ id: "f", order_id: "o1", kind: "call", status: "open", version: 1, due_at: "2026-12-30T08:00:00Z", ...more }) as never;

test("what waits for him, the most pressing first", () => {
  assert.deepEqual(needsOf(nothing), []);
  assert.deepEqual(needsOf({ ...nothing, exchanges: 4, waiting: 2, calls: [{ order: a, call: f({}) }], incoming: [{ id: "h", order_no: 61, from: "سامر الحلبي" }], postponedDue: [{ order: b, postpone: f({ kind: "postpone", deliver_from: "2026-12-30T09:00:00Z", deliver_to: "2026-12-30T12:00:00Z" }) }] }).map((n) => n.key),
    ["postponed", "handoffs", "calls", "exchanges", "waiting"]);
});

test("one thing is called by its name, several by their count", () => {
  const one = { order: a, call: f({}) }, two = { order: b, call: f({}) };
  assert.deepEqual(titles({ calls: [one] }), [["calls", "حان الاتصال: زبون 45", "الطلب 45، كان موعده 11:00 ص"]]);
  assert.deepEqual(titles({ calls: [one, two] }), [["calls", "اتصالان حان موعدهما", "الطلبان 45 و46"]]);
  assert.deepEqual(titles({ calls: [{ order: a, call: f({ requested_by: "customer", requested_at: "2026-12-30T09:50:00Z", due_at: "2026-12-30T09:50:00Z" }) }] }), [["calls", "اتصل بـ زبون 45", "الطلب 45، طلب اتصالاً قبل 10 دقائق"]]);
  assert.deepEqual(titles({ incoming: [{ id: "h", order_no: 61, from: "سامر" }] }), [["handoffs", "سامر يعرض عليك الطلب 61", "اقبله أو ارفضه بعد أن تراجعه"]]);
  assert.deepEqual(titles({ incoming: [{ id: "h", order_no: 61, from: "سامر" }, { id: "i", order_no: 62, from: "سامر" }] }), [["handoffs", "طلبان معروضان عليك", "اقبل كل طلب أو ارفضه بعد أن تراجعه"]]);
  assert.deepEqual(titles({ postponedDue: [{ order: b, postpone: f({ kind: "postpone", deliver_from: "2026-12-30T09:00:00Z", deliver_to: "2026-12-30T12:00:00Z" }) }] }), [["postponed", "حان موعد الطلب 46", "زبون 46، حتى 3:00 م"]]);
});

test("the rest of his work: stock on its way, exchanges, colleagues, cash to hand out and to take", () => {
  assert.deepEqual(titles({ waiting: 2, products: 3 }), [["waiting", "طلبان بانتظار التوفّر", "3 منتجات تستلمها. اعرف من أين"]]);
  assert.deepEqual(titles({ waiting: 1 }), [["waiting", "طلب واحد بانتظار التوفّر", "اعرف ما ينقص ومن أين يصل"]]);
  assert.deepEqual(titles({ held: 1 }), [["held", "طلب واحد ينقصه مخزون", "اعرف ما ينقص واطلبه من التوريد"]]);
  assert.deepEqual(titles({ ready: [a] }), [["ready", "وصلت منتجات الطلب 45", "تستطيع بدء توصيله الآن"]]);
  assert.deepEqual(titles({ exchanges: 1, peers: 2, withdrawals: 1, deposits: 3 }), [["exchanges", "مهمة واحدة في التبديل والإرجاع", "افتحها لتعرف ما تستلم وما تسلّم"], ["peers", "عمليتان من زملائك تنتظرانك", "راجع القطع أو المبلغ ثم اقبل أو ارفض"],
    ["withdrawals", "طلب قبض واحد معك", "سلّم صاحبه المبلغ نقداً وأثبت التسليم"], ["deposits", "3 إيداعات محفظة تستلمها", "استلم المبلغ نقداً ثم أكّده"]]);
});

test("what comes later is said last, quietly", () => {
  assert.deepEqual(titles({ later: { today: 2, tomorrow: 0 } }), [["later", "طلبان مؤجلان لهذا اليوم", ""]]);
  assert.deepEqual(titles({ later: { today: 0, tomorrow: 1 } }), [["later", "طلب واحد مؤجل ليوم غد", ""]]);
  assert.deepEqual(titles({ later: { today: 1, tomorrow: 3 } }), [["later", "4 طلبات مؤجلة لليوم وغد", ""]]);
});

test("the time he planned for a customer comes before those without one, and the one he was given first before the later", () => {
  const at = (id: string, created: string, eta?: string) => ({ id, order_no: 1, created_at: created, captain_eta: eta }) as never;
  const list = [at("late", "2026-12-30T08:00:00Z"), at("early", "2026-12-30T07:00:00Z"), at("noon", "2026-12-30T09:00:00Z", "2026-12-30T12:00:00Z"), at("ten", "2026-12-30T09:30:00Z", "2026-12-30T10:00:00Z")];
  assert.deepEqual([...list].sort(byPlan).map((o) => (o as { id: string }).id), ["ten", "noon", "early", "late"]);
});
