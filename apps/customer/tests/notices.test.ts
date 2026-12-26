import { test } from "node:test";
import assert from "node:assert/strict";
import { bellName, joinNotices, kindOfNotice, noNotices, noticeDays, noticeRoute, noticeWords, shownNotices, unreadText, type Notice } from "../src/notices.ts";

const ORDER = "11111111-1111-4111-8111-111111111111", NOW = new Date("2026-12-25T12:00:00Z");
const n = (id: string, over: Partial<Notice> = {}): Notice => ({ id, event: "on_the_way", created_at: "2026-12-25T10:00:00+00:00", read_at: null, detail: null, order_id: ORDER, order_no: 1204, code: null, store: null, ...over });

test("a notice says what happened, with the order's number in Arabic numerals", () => {
  assert.equal(noticeWords(n("a"), NOW).heading, "طلبك رقم ١٢٠٤ في الطريق إليك");
  assert.equal(noticeWords(n("a", { event: "note", detail: { note: "أنا عند الباب" } }), NOW).detail, "أنا عند الباب");
  assert.match(noticeWords(n("a", { event: "note" }), NOW).detail!, /ملاحظة على طلبك رقم/, "a note that was withdrawn is not repeated");
  const window = { from: "2026-12-26T13:00:00Z", to: "2026-12-26T15:00:00Z" };
  assert.match(noticeWords(n("a", { event: "appointment", detail: { kind: "confirmed", ...window } }), NOW).heading, /^تأكَّد/);
  assert.match(noticeWords(n("a", { event: "appointment", detail: { kind: "proposed", ...window } }), NOW).heading, /^موعد مقترح/);
  assert.equal(noticeWords(n("a", { event: "message", store: "معرض سارة" }), NOW).heading, "رسالة جديدة من معرض سارة");
});

test("a tap leads to the order or the conversation, and nowhere when it is gone", () => {
  assert.deepEqual(noticeRoute(n("a")), { kind: "order", id: ORDER });
  assert.deepEqual(noticeRoute(n("a", { event: "message", order_id: null, code: "SARA25" })), { kind: "chat", code: "SARA25" });
  assert.equal(noticeRoute(n("a", { order_id: null })), null);
  assert.equal(noticeRoute(n("a", { event: "message", order_id: null })), null);
});

test("the filters by reading and by kind work together", () => {
  const list = [n("a"), n("b", { read_at: "2026-12-25T11:00:00Z" }), n("c", { event: "appointment" }), n("d", { event: "message" })];
  assert.deepEqual(list.map(kindOfNotice), ["orders", "orders", "appointments", "chat"]);
  assert.deepEqual(shownNotices(list, "unread", "orders").map((x) => x.id), ["a"]);
  assert.deepEqual(shownNotices(list, "read", null).map((x) => x.id), ["b"]);
  assert.equal(shownNotices(list, "all", null).length, 4);
});

test("days are Damascus days: today and yesterday by name", () => {
  const days = noticeDays([n("a"), n("b", { created_at: "2026-12-24T21:30:00Z" }), n("c", { created_at: "2026-12-24T20:30:00Z" }), n("d", { created_at: "2026-12-20T10:00:00Z" })], NOW);
  assert.deepEqual(days.map((d) => d.notices.map((x) => x.id)), [["a", "b"], ["c"], ["d"]]);
  assert.equal(days[0].label, "اليوم");
  assert.equal(days[1].label, "أمس");
});

test("older pages follow the newest list, each notice once", () => {
  const fresh = [n("a", { created_at: "2026-12-25T10:00:00+00:00" }), n("b", { created_at: "2026-12-25T09:00:00+00:00", read_at: "2026-12-25T09:30:00+00:00" })];
  const older = [n("b", { created_at: "2026-12-25T09:00:00+00:00" }), n("gone", { created_at: "2026-12-25T09:30:00+00:00" }), n("c", { created_at: "2026-12-24T09:00:00+00:00" })];
  const all = joinNotices(fresh, older);
  assert.deepEqual(all.map((x) => x.id), ["a", "b", "c"]);
  assert.ok(all[1].read_at, "the newer answer wins");
});

test("the counts and the empty centre are said properly", () => {
  assert.equal(unreadText(1), "إشعار واحد لم تقرأه");
  assert.equal(unreadText(2), "إشعاران لم تقرأهما");
  assert.equal(unreadText(3), "٣ إشعارات لم تقرأها");
  assert.equal(bellName(0), "الإشعارات");
  assert.equal(noNotices(0, "all", null).action, "shop");
  assert.equal(noNotices(4, "unread", null).action, "all");
  assert.match(noNotices(4, "all", "chat").body, /المحادثة/);
});
