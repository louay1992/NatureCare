import test from "node:test";
import assert from "node:assert/strict";
import { cashWrong, clearDeal, countDeal, dealAsk, dealChips, dealEvent, dealLead, dealOf, dealOfRequest, dealSays, dealTitle, disputeNote, draftSays, knownDeals, mergeDeals, requestStanding, segmentFor, splitDeals, toName, waitsOnMe, type Deal } from "../src/domain/peers.ts";
import type { PeerContext, PeerDraft, PeerTransfer, StockRequestRow } from "../src/domain/peer-transfers.ts";

const row = (part: Partial<PeerTransfer>): PeerTransfer => ({
  id: "t1", reference: "NC-STOCK-204", transfer_no: 204, kind: "stock", status: "pending", revision: 1, sender_id: "c2", receiver_id: "c1", sender_name: "سامر الحلبي", receiver_name: "رامي",
  source_name: "مستودع سامر", destination_name: "مستودع رامي", amount: null, currency: "ل.س", item_count: 2, units: 3, note: null, handed_over: true, created_at: "2026-12-29T10:00:00Z", updated_at: "2026-12-29T10:00:00Z", me_role: "receiver", is_sender: false, actions: ["accept", "dispute"], ...part,
});
const ask = (part: Partial<StockRequestRow>): StockRequestRow => ({
  id: "r1", request_no: 31, reference: "NC-REQ-31", requester_id: "c4", provider_id: "c1", requester_name: "خالد المصري", provider_name: "رامي", status: "requested", revision: 1, note: null, created_at: "2026-12-29T09:00:00Z", updated_at: "2026-12-29T09:00:00Z", item_count: 2, units: 7, transfer_id: null, me_role: "provider", actions: ["reject", "fulfill"], ...part,
});
const gives = { is_sender: true, me_role: "sender", sender_name: "رامي", receiver_name: "وائل درويش", handed_over: false, actions: ["handover", "cancel", "correct"] };
const cash = { kind: "cash" as const, amount: 150000, units: 0, item_count: 0, transfer_no: 80 };

test("an operation says who gives what to whom", () => {
  assert.equal(dealTitle(dealOf(row({})), "3 قطع"), "سامر الحلبي يعطيك 3 قطع");
  assert.equal(dealTitle(dealOf(row({ status: "accepted" })), "3 قطع"), "سامر الحلبي أعطاك 3 قطع");
  assert.equal(dealTitle(dealOf(row(gives)), "3 قطع"), "تعطي وائل درويش 3 قطع");
  assert.equal(dealTitle(dealOf(row({ ...gives, status: "accepted" })), "3 قطع"), "أعطيت وائل درويش 3 قطع");
  assert.equal(dealTitle(dealOfRequest(ask({})), "7 قطع"), "خالد المصري يطلب منك 7 قطع");
  assert.equal(dealTitle(dealOfRequest(ask({ me_role: "requester", provider_name: "سامر الحلبي" })), "قطعتين"), "طلبت من سامر الحلبي قطعتين");
});
test("its line says what it stands on, for goods and for money", () => {
  const today = "2026-12-29";
  assert.equal(dealSays(dealOf(row({})), today), "سلّمك القطع. عدّها ثم أكّد");
  assert.equal(dealSays(dealOf(row({ ...cash })), today), "سلّمك المبلغ. عدّه ثم أكّد");
  assert.equal(dealSays(dealOf(row({ handed_over: false })), today), "حجزها لك، ولم يسلّمها بعد");
  assert.equal(dealSays(dealOf(row(gives)), today), "محجوزة له، وما زالت معك");
  assert.equal(dealSays(dealOf(row({ ...gives, ...cash })), today), "محجوز له، وما زال معك");
  assert.equal(dealSays(dealOf(row({ ...gives, handed_over: true, actions: [] })), today), "سلّمتها، بانتظار أن يعدّها");
  assert.equal(dealSays(dealOf(row({ ...gives, status: "disputed", handed_over: true, actions: [] })), today), "فرق مسجّل، والقرار للإدارة");
  assert.equal(dealSays(dealOf(row({ ...gives, status: "disputed", actions: ["correct", "cancel"] })), today), "أبلغ عن فرق. صحّح العدد");
  assert.equal(dealSays(dealOf(row({ status: "accepted" })), today), "تم الاستلام اليوم");
  assert.equal(dealSays(dealOf(row({ status: "rejected" })), today), "رفضتها، ولم تستلم شيئاً");
  assert.equal(dealSays(dealOf(row({ ...gives, status: "rejected" })), today), "رفضها، ولم يستلم شيئاً");
  assert.equal(dealSays(dealOf(row({ status: "cancelled" })), today), "أُلغيت");
  assert.equal(dealSays(dealOf(row({ status: "reversed" })), today), "عكستها الإدارة بقيد");
  assert.equal(dealSays(dealOfRequest(ask({})), today), "راجع المتاح عندك ثم جهّزها");
  assert.equal(dealSays(dealOfRequest(ask({ me_role: "requester" })), today), "بانتظار رده");
  assert.equal(dealSays(dealOfRequest(ask({ status: "fulfilled", transfer_id: "t9" })), today), "صارت مناقلة");
  assert.equal(dealSays(dealOfRequest(ask({ status: "rejected" })), today), "اعتذرت عنها");
  assert.equal(dealSays(dealOfRequest(ask({ status: "rejected", me_role: "requester" })), today), "اعتذر عنها");
  assert.equal(dealSays(dealOfRequest(ask({ status: "cancelled", me_role: "requester" })), today), "ألغيت طلبك");
});
test("what waits for him is what he alone can move on, the newest first", () => {
  const mine = dealOf(row({})), sent = dealOf(row({ ...gives, id: "t2", updated_at: "2026-12-29T12:00:00Z" })), wants = dealOfRequest(ask({ updated_at: "2026-12-29T11:00:00Z" })), asked = dealOfRequest(ask({ id: "r2", me_role: "requester" }));
  const gap = dealOf(row({ id: "t3", status: "disputed", actions: ["dispute"] })), wrong = dealOf(row({ ...gives, id: "t4", status: "disputed", actions: ["correct"] }));
  assert.deepEqual([mine, sent, wants, asked, gap, wrong].map(waitsOnMe), [true, false, true, false, false, true]);
  const all = mergeDeals([row({}), row({ ...gives, id: "t2", updated_at: "2026-12-29T12:00:00Z" })], [ask({ updated_at: "2026-12-29T11:00:00Z" })]);
  assert.deepEqual(all.map((x) => x.id), ["t2", "r1", "t1"]);
  const parts = splitDeals(all);
  assert.deepEqual([parts.me.map((x) => x.id), parts.sent.map((x) => x.id)], [["r1", "t1"], ["t2"]]);
});
test("a filter on a state opens the part of the page where that state stands", () => {
  assert.equal(segmentFor("accepted", "me"), "log");
  assert.equal(segmentFor("reversed", undefined), "log");
  assert.equal(segmentFor("pending", "log"), undefined);
  assert.equal(segmentFor("disputed", "sent"), "sent");
  assert.equal(segmentFor("all", "log"), "log");
});
test("the page of an operation leads with what is to be done", () => {
  assert.deepEqual(dealLead(dealOf(row({}))), { word: "عُدّ 3 قطع", sentence: "علّم ما وصل كاملاً، أو المس الصنف لتكتب ما وصلك." });
  assert.equal(dealLead(dealOf(row({ ...cash }))).word, "كتب سامر الحلبي أنه سلّمك");
  assert.equal(dealLead(dealOf(row({ ...cash, handed_over: false }))).word, "كتب سامر الحلبي أنه يعطيك");
  assert.deepEqual(dealLead(dealOf(row(gives))), { word: "محجوزة له، وما زالت معك", sentence: "سجّل التسليم حين تعطيه القطع بيدك." });
  assert.equal(dealLead(dealOf(row({ ...gives, handed_over: true }))).word, "بانتظار أن يعدّها وائل درويش");
  assert.equal(dealLead(dealOf(row({ ...gives, status: "accepted" }))).word, "خرجت من مخزونك");
  assert.equal(dealLead(dealOf(row({ ...cash, status: "accepted" }))).word, "دخل عهدتك");
  assert.equal(dealLead(dealOf(row({ status: "disputed" }))).word, "وصل عدد مختلف");
  assert.equal(dealLead(dealOf(row({ status: "reversed" }))).word, "عكست الإدارة العملية");
  assert.match(dealLead(dealOf(row({ status: "cancelled" }))).sentence!, /لم يتغيّر رصيد أي منكما/);
});
test("counting what came: nothing is agreed until every line is counted", () => {
  const items = [{ product_id: "p1", qty: 1 }, { product_id: "p2", qty: 2 }];
  assert.deepEqual(countDeal(items, {}), { counted: 0, of: 2, all: false, same: false, off: [], came: 0 });
  assert.deepEqual(countDeal(items, { p1: 1 }), { counted: 1, of: 2, all: false, same: false, off: [], came: 1 });
  assert.deepEqual(countDeal(items, { p1: 1, p2: 2 }), { counted: 2, of: 2, all: true, same: true, off: [], came: 3 });
  assert.deepEqual(countDeal(items, { p1: 1, p2: 0 }), { counted: 2, of: 2, all: true, same: false, off: ["p2"], came: 1 });
  assert.deepEqual(countDeal(items, { p1: 4, p2: 2 }).off, ["p1"]);
});
test("what a request finds with him", () => {
  assert.deepEqual(requestStanding([{ qty: 3, available: 10 }, { qty: 4, available: 2 }]), { has: 5, of: 7, word: "عندك 5 من 7", whole: false });
  assert.deepEqual(requestStanding([{ qty: 3, available: 3 }]), { has: 3, of: 3, word: "عندك كل ما طلبه", whole: true });
  assert.deepEqual(requestStanding([{ qty: 3, available: 0 }]), { has: 0, of: 3, word: "لا يتوفر عندك شيء منه", whole: false });
});
test("an amount he may not give says why, in the words of its limit", () => {
  const context = { cash: { available: 200000 }, max_amount: 150000, daily_remaining: 120000 } as unknown as PeerContext, m = (n: number) => `${n} ل.س`;
  assert.equal(cashWrong("", context, m), "");
  assert.equal(cashWrong("100000", context, m), "");
  assert.equal(cashWrong("250000", context, m), "المتاح للتحويل 200000 ل.س");
  assert.equal(cashWrong("180000", context, m), "الحد في المرة الواحدة 150000 ل.س");
  assert.equal(cashWrong("130000", context, m), "بقي من حدك اليوم 120000 ل.س");
  assert.equal(cashWrong("250000", context, m, true), "الحد في المرة الواحدة 150000 ل.س");
  assert.equal(cashWrong("130000", context, m, true), "");
  assert.match(cashWrong("1.234", context, m), /منزلتين/);
});
test("what happened is told from his side", () => {
  const from = dealOf(row({})), to = dealOf(row(gives)), money = dealOf(row({ ...cash }));
  assert.equal(dealEvent(to, "send"), "أرسلتها وحجزتها");
  assert.equal(dealEvent(from, "send"), "حجزها لك");
  assert.equal(dealEvent(money, "send"), "حجزه لك");
  assert.equal(dealEvent(from, "accept"), "عددتها واستلمتها");
  assert.equal(dealEvent(to, "accept"), "عدّها واستلمها");
  assert.equal(dealEvent(from, "dispute"), "أبلغت عن فرق");
  assert.equal(dealEvent(to, "dispute"), "أبلغ عن فرق");
  assert.equal(dealEvent(to, "admin_return"), "أثبتت الإدارة الإرجاع");
  assert.equal(dealEvent(dealOfRequest(ask({})), "request"), "طلب منك");
  assert.equal(dealEvent(dealOfRequest(ask({})), "fulfill"), "جهّزت الطلب");
});
test("a reason and his own words make one note", () => {
  assert.equal(disputeNote("نقص في العدد", ""), "نقص في العدد");
  assert.equal(disputeNote("نقص في العدد", " عبوة مفتوحة "), "نقص في العدد، عبوة مفتوحة");
  assert.equal(disputeNote("", "عبوة مفتوحة"), "عبوة مفتوحة");
  assert.equal(disputeNote("نقص في العدد", "x".repeat(600)).length, 500);
});
test("a draft says whom it is for and what is in it", () => {
  const draft: PeerDraft = { id: "a", request: "b", kind: "stock", receiverId: "c2", amount: "", quantities: { p1: 2, p2: 1 }, note: "" };
  assert.equal(draftSays(draft, "عمر الزعبي", String), "عمر الزعبي، 3 قطع");
  assert.equal(draftSays({ ...draft, quantities: {} }, undefined, String), "لم تختر شيئاً بعد");
  assert.equal(draftSays({ ...draft, kind: "cash", quantities: {}, amount: "75000" }, "عمر الزعبي", (n) => `${n} ل.س`), "عمر الزعبي، 75000 ل.س");
});
test("«ل» joins a name as it is written", () => {
  assert.equal(toName("عمر الزعبي"), "لعمر الزعبي");
  assert.equal(toName("الياس خوري"), "لالياس خوري");
  assert.equal(toName("الحاج عمر"), "للحاج عمر");
});
const typed: Deal = dealOf(row({}));
test("a number is said without the server's letters", () => assert.equal(typed.no, 204));

test("what the page asks of the server: what is open, or what is over, of the kinds he chose", () => {
  const all = { kind: "all", status: "all" } as const;
  assert.deepEqual(dealAsk(all, "open", ""), { transfers: { kind: "all", direction: "all", status: "open", search: "" }, requests: { direction: "all", status: "open", search: "" } });
  assert.deepEqual(dealAsk(all, "log", "سامر"), { transfers: { kind: "all", direction: "history", status: "all", search: "سامر" }, requests: { direction: "history", status: "all", search: "سامر" } });
  assert.deepEqual(Object.keys(dealAsk({ ...all, kind: "cash" }, "open", "")), ["transfers"]);
  assert.deepEqual(Object.keys(dealAsk({ ...all, kind: "ask" }, "open", "")), ["requests"]);
  // A state that is over is not looked for among what is open, and the other way round.
  assert.deepEqual(dealAsk({ ...all, status: "accepted" }, "open", ""), {});
  assert.deepEqual(dealAsk({ ...all, status: "pending" }, "log", ""), {});
  assert.equal(dealAsk({ ...all, status: "pending" }, "open", "").transfers?.status, "pending");
  assert.equal(dealAsk({ ...all, status: "pending" }, "open", "").requests?.status, "requested");
  assert.equal(dealAsk({ ...all, status: "accepted" }, "log", "").requests?.status, "fulfilled");
  // A request has no difference and nothing to reverse.
  assert.equal(dealAsk({ ...all, status: "disputed" }, "open", "").requests, undefined);
  assert.equal(dealAsk({ ...all, status: "reversed" }, "log", "").requests, undefined);
  const some = dealAsk({ ...all, captain_id: "c2", from: "2026-12-01", to: "2026-12-29" }, "log", "");
  assert.equal(some.transfers?.captain_id, "c2"); assert.equal(some.requests?.from, "2026-12-01"); assert.equal(some.requests?.captain_id, "c2");
});

test("two lists read by pages are shown only as far as both are known", () => {
  const t = (id: string, at: string) => row({ id, updated_at: at }), r = (id: string, at: string) => ask({ id, updated_at: at });
  const transfers = [t("t1", "2026-12-29T10:00:00Z"), t("t2", "2026-12-20T10:00:00Z")], requests = [r("r1", "2026-12-28T10:00:00Z"), r("r2", "2026-12-10T10:00:00Z")];
  assert.deepEqual(knownDeals(transfers, requests, {}).map((x) => x.id), ["t1", "r1", "t2", "r2"]);
  // More transfers may stand between t2 and r2, so r2 waits for them.
  assert.deepEqual(knownDeals(transfers, requests, { transfers: true }).map((x) => x.id), ["t1", "r1", "t2"]);
  assert.deepEqual(knownDeals(transfers, requests, { requests: true }).map((x) => x.id), ["t1", "r1", "t2", "r2"]);
});

test("each filter that is on is a chip that says itself and can be taken off", () => {
  const people = [{ id: "c2", name: "سامر الحلبي" }], day = "2026-12-29";
  assert.deepEqual(dealChips({ kind: "all", status: "all" }, people, day), []);
  const on = { kind: "cash", status: "disputed", captain_id: "c2", from: day, to: day } as const;
  assert.deepEqual(dealChips(on, people, day).map((x) => [x.key, x.label]), [["kind", "نقد"], ["status", "فيها فرق"], ["period", "اليوم"], ["captain", "سامر الحلبي"]]);
  assert.deepEqual(clearDeal(on, "kind"), { ...on, kind: "all" });
  assert.deepEqual(clearDeal(on, "status"), { ...on, status: "all" });
  assert.deepEqual(clearDeal(on, "period"), { kind: "cash", status: "disputed", captain_id: "c2" });
  assert.deepEqual(clearDeal(on, "captain"), { kind: "cash", status: "disputed", from: day, to: day });
  assert.deepEqual(clearDeal(on, "all"), { kind: "all", status: "all" });
});
