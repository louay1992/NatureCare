// One conversation as both apps hold it (packages/naturecare-ui/src/chat/thread.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { createThread, dayLabel, emptyThread, hourLabel, priceWords, received, rowsOf, statusOf, type ChatAttempt, type ChatMessage, type ChatRoom, type SendAnswer, type Waiting } from "../../../packages/naturecare-ui/src/chat/thread.ts";

const room = (over: Partial<ChatRoom> = {}): ChatRoom => ({ id: "r", seq: 0, unread: 0, peer_read: 0, my_read: 0, can_send: true, ...over });
const msg = (seq: number, mine: boolean, over: Partial<ChatMessage> = {}): ChatMessage => ({ id: `m${seq}`, seq, mine, at: `2026-12-25T10:0${seq % 10}:00Z`, body: `رسالة ${seq}`, key: mine ? `k${seq}` : null, ...over });
const attempt = (key: string): ChatAttempt => ({ key, body: "مرحباً", product: null, reply: null, at: "2026-12-25T10:09:00Z" });
const NOW = Date.parse("2026-12-25T12:00:00Z");

test("messages keep the room's order and never double, whatever order the answers come in", () => {
  let t = received(emptyThread, { room: room({ seq: 3 }), messages: [msg(1, true), msg(3, false)], more: true });
  t = received(t, { room: room({ seq: 4 }), messages: [msg(4, true), msg(2, false), msg(3, false)], delta: true });
  assert.deepEqual(t.messages.map((m) => m.seq), [1, 2, 3, 4]);
  assert.equal(t.more, true, "a delta says nothing about the older ones");
  t = received(t, { room: room({ seq: 90 }), messages: [msg(89, true), msg(90, false)], more: true });
  assert.deepEqual(t.messages.map((m) => m.seq), [89, 90], "a gap too wide starts again from the newest");
});

test("a read mark never goes back, even when an older answer comes late", () => {
  let t = received(emptyThread, { room: room({ seq: 2, peer_read: 2 }), messages: [msg(1, true), msg(2, true)] });
  t = received(t, { room: room({ seq: 2, peer_read: 1 }), messages: [], delta: true });
  assert.equal(statusOf(t.messages[1], t.room), "read");
});

test("a send whose answer is lost is asked again under the same key, and lands once", async () => {
  const calls: string[] = []; let lost = true;
  const store = createThread(async (a): Promise<SendAnswer> => {
    calls.push(a.key);
    if (lost) { lost = false; throw new Error("offline"); }
    return { ok: true, room: room({ seq: 1 }), message: msg(1, true, { key: a.key }), seq: 1 };
  });
  const sending = store.send(attempt("one"));
  assert.equal(store.get().waiting[0].state, "sending");
  await sending;
  assert.equal(store.get().waiting[0].state, "unsure", "it may have arrived: never said to have failed for good");
  await store.retry("one");
  assert.deepEqual(calls, ["one", "one"]);
  assert.equal(store.get().waiting.length, 0);
  assert.deepEqual(store.get().messages.map((m) => m.key), ["one"]);
});

test("the first answer was lost but the message is there: the next read settles it", async () => {
  const store = createThread(async () => { throw new Error("offline"); });
  await store.send(attempt("one"));
  store.received({ room: room({ seq: 1 }), messages: [msg(1, true, { key: "one" })] });
  assert.equal(store.get().waiting.length, 0);
  assert.equal(rowsOf(store.get(), { now: NOW, newFrom: null }).filter((r) => r.kind === "message").length, 1);
});

test("a refusal says why and is not sent again on its own", async () => {
  const store = createThread(async (): Promise<SendAnswer> => ({ ok: false, code: "product_gone" }));
  await store.send(attempt("one"));
  assert.deepEqual([store.get().waiting[0].state, store.get().waiting[0].code], ["refused", "product_gone"]);
});

test("signing out while a send is on its way leaves nothing, and its answer never lands", async () => {
  let land: (a: SendAnswer) => void = () => {};
  const kept: Waiting[][] = [];
  const store = createThread(() => new Promise((ok) => { land = ok; }), { keep: (w) => kept.push(w) });
  const on = store.send(attempt("one"));
  store.clear();
  land({ ok: true, room: room({ seq: 1 }), message: msg(1, true) });
  await on;
  assert.deepEqual(store.get(), emptyThread);
  assert.deepEqual(kept.at(-1), [], "nothing is kept for the next person either");
});

test("a page that was closed mid-send shows it as unanswered, never as sent", () => {
  const store = createThread(async () => { throw new Error("offline"); });
  store.resume([{ ...attempt("one"), state: "sending" }]);
  assert.equal(store.get().waiting[0].state, "unsure");
  store.received({ room: room({ seq: 1 }), messages: [msg(1, true, { key: "one" })] });
  assert.equal(store.get().waiting.length, 0);
});

test("days, the line of the new ones, and one word of state for the last read and the last sent", () => {
  const t = received(emptyThread, { room: room({ seq: 5, peer_read: 2 }), messages: [msg(1, true, { at: "2026-12-24T10:00:00Z" }), msg(2, true), msg(3, false), msg(4, false), msg(5, true)] });
  const rows = rowsOf(t, { now: NOW, newFrom: 3 });
  assert.deepEqual(rows.map((r) => (r.kind === "day" ? r.label : r.kind === "message" ? r.message.seq : r.kind)), ["أمس", 1, "اليوم", 2, "new", 3, 4, 5]);
  assert.deepEqual(rows.flatMap((r) => (r.kind === "message" && r.status ? [[r.message.seq, r.status]] : [])), [[2, "read"], [5, "sent"]]);
  assert.deepEqual(rows.flatMap((r) => (r.kind === "message" && r.joined ? [r.message.seq] : [])), [3]);
});

test("the clock is that of Damascus", () => {
  assert.equal(hourLabel("2026-12-25T21:07:00Z"), "12:07 ص");
  assert.equal(dayLabel("2026-12-25T21:07:00Z", Date.parse("2026-12-26T06:00:00Z")), "اليوم");
  assert.equal(dayLabel("2026-12-25T20:59:00Z", Date.parse("2026-12-26T06:00:00Z")), "أمس");
  assert.equal(dayLabel("2026-12-20T10:00:00Z", NOW), "الأحد");
  assert.equal(dayLabel("2025-12-01T10:00:00Z", NOW), "1 كانون الأول 2025");
});

test("a card says the price then and the price now only when they differ", () => {
  const card = { product_id: "p", option_id: null, name: "كريم", option: null, image: null, price: 1180, from: false };
  const money = (n: number) => `${n} ل.س`;
  assert.deepEqual(priceWords({ ...card, now: { state: "available", price: 1180 } }, money), { then: "1180 ل.س", now: null, note: null });
  assert.deepEqual(priceWords({ ...card, now: { state: "sold_out", price: 1250 } }, money), { then: "1180 ل.س", now: "1250 ل.س", note: "نفد حالياً" });
  assert.deepEqual(priceWords({ ...card, now: { state: "hidden", price: null } }, money), { then: "1180 ل.س", now: null, note: "لم يعد معروضاً" });
});
