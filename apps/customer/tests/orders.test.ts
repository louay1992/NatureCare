// «طلباتي» and the order screen as pure rules (src/orders.ts): the card's words and its one action, the window told as
// proposed or confirmed in Damascus time, the newer answer, the sentence a change is announced with, and the receipt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cardTiles, summaryLines, stageNote, stageStep, stageTag, appendPage, appointmentWords, availableFailure, availableOffer, availableWords, suitsOptions, cardAction, changeSentence, deliveryWords, emptyWords, isNewer, moneyRows, orderLink, receiptLines,
  nextWords, returnsBadge, signedOutError, stageLook, summaryText, timelineSteps, NO_APPOINTMENT, RETURN_POLICY, type OrderCard, type OrderDetail } from "../src/orders.ts";
import { damascusDate, damascusDay, damascusMoment, damascusTime } from "../src/format.ts";

// 22 December 2026, 15:00 in Damascus (UTC+3).
const NOW = new Date("2026-12-22T12:00:00Z");

const card = (over: Partial<OrderCard> = {}): OrderCard => ({
  id: "69fa5f74-d6cf-4c38-8cdf-c33abfbfd873", order_no: 11, created_at: "2026-12-22T10:00:00Z", stage: "scheduled", stage_label: "تمت جدولة طلبك",
  tab: "active", revision: 2, updated_at: "2026-12-22T10:01:00Z", total: 231, net: 231, returns: "none", partly_returned: false,
  appointment: { kind: "confirmed", from: "2026-12-23T14:00:00+00:00", to: "2026-12-23T17:00:00+00:00" },
  summary: { pieces: 3, lines: 2, names: ["زيت الأرغان النقي", "كريم الورد المرطّب"] }, ...over,
});

const detail = (over: Partial<OrderDetail> = {}): OrderDetail => ({
  ...card(), seller: { name: "معرض سارة" }, courier: { name: "Sami", phone: "0944000001" },
  recipient: { name: "ليلى", phone: "0944300009", contact_phone: null },
  delivery: { mode: "street", kind: "delivery", address: "المزة", door_address: null, shipping_stage: null },
  payment: { method: "cash", method_label: "نقداً عند الاستلام" },
  money: { items_total: 288, discount: 0, area_fee: 7, door_fee: 0, delivery_discount: 7, total: 288, returned: 0, net: 288 },
  lines: [
    { product_id: "oil", name: "زيت الأرغان النقي", image: null, qty: 1, returned_qty: 0, unit_price: 58, list_price: 58, line_total: 58, free: false },
    { product_id: "rose", name: "كريم الورد المرطّب", image: null, qty: 2, returned_qty: 0, unit_price: 115, list_price: 115, line_total: 230, free: false },
  ],
  timeline: [{ stage: "placed", at: "2026-12-22T10:00:00Z", label: "استلمنا طلبك" }], delivered_at: null, ...over,
});

test("Damascus time, whatever the device's zone, with today and tomorrow named", () => {
  assert.equal(damascusTime("2026-12-23T14:00:00Z"), "٥:٠٠ م");
  assert.equal(damascusDay("2026-12-23T14:00:00Z", NOW), "غداً، الأربعاء، ٢٣ كانون الأول");
  assert.equal(damascusDay("2026-12-22T20:59:00Z", NOW), "اليوم، الثلاثاء، ٢٢ كانون الأول", "23:59 in Damascus is still today");
  assert.equal(damascusDay("2026-12-22T21:00:00Z", NOW), "غداً، الأربعاء، ٢٣ كانون الأول", "midnight in Damascus is tomorrow, though UTC says today");
  assert.equal(damascusDay("2026-12-26T09:00:00Z", NOW), "السبت، ٢٦ كانون الأول");
  assert.equal(damascusDate("2026-11-15T12:00:00Z", NOW), "١٥ تشرين الثاني");
  assert.equal(damascusDate("2025-11-15T12:00:00Z", NOW), "١٥ تشرين الثاني ٢٠٢٥", "another year names its year");
  assert.doesNotMatch(damascusMoment("2026-12-22T10:00:00Z", NOW), /·/, "no middle dot beside Arabic digits");
});

test("the window is told as confirmed or proposed, and never invented", () => {
  const confirmed = appointmentWords(card().appointment, NOW)!;
  assert.equal(confirmed.confirmed, true);
  assert.equal(confirmed.title, "موعد التوصيل مؤكَّد");
  assert.equal(confirmed.when, "غداً، الأربعاء، ٢٣ كانون الأول، من ٥:٠٠ م إلى ٨:٠٠ م");
  const proposed = appointmentWords({ kind: "proposed", from: "2026-12-25T13:00:00Z", to: "2026-12-25T16:00:00Z" }, NOW)!;
  assert.equal(proposed.confirmed, false);
  assert.match(proposed.title, /مقترح.*لم يُؤكَّد/);
  assert.match(proposed.short, /^موعد مقترح: الجمعة، ٢٥ كانون الأول، من ٤:٠٠ م إلى ٧:٠٠ م$/);
  assert.equal(appointmentWords(null, NOW), null);
  assert.equal(appointmentWords({ kind: "confirmed", from: null, to: null }, NOW), null, "no hour from the server, no hour shown");
  assert.equal(NO_APPOINTMENT, "لم يُحدّد وقت الوصول بعد");
});

test("a card says what is in the order, and offers one action for its state", () => {
  assert.equal(summaryText({ pieces: 1, lines: 1, names: ["كريم الورد"] }), "كريم الورد");
  assert.equal(summaryText({ pieces: 3, lines: 2, names: ["زيت", "كريم"] }), "زيت وكريم");
  assert.equal(summaryText({ pieces: 5, lines: 3, names: ["زيت", "كريم", "صابون"] }), "زيت ومنتجان آخران");
  assert.equal(summaryText({ pieces: 9, lines: 5, names: ["زيت", "a", "b", "c", "d"] }), "زيت و٤ منتجات أخرى");
  assert.equal(summaryText({ pieces: 2, lines: 1, names: [] }), "قطعتان", "a product no longer named still counts its pieces");
  assert.equal(cardAction({ tab: "active", stage: "scheduled" }).label, "تتبّع الطلب");
  assert.equal(cardAction({ tab: "completed", stage: "delivered" }).label, "عرض الإيصال");
  assert.equal(cardAction({ tab: "cancelled", stage: "cancelled" }).label, "تفاصيل الطلب");
  assert.equal(returnsBadge({ returns: "partial" }), "أُرجع جزء منه");
  assert.equal(returnsBadge({ returns: "full" }), "أُرجع كاملاً");
  assert.equal(returnsBadge({ returns: "none" }), null);
});

test("every stage has an icon and a meaning, beside its words", () => {
  for (const stage of ["placed", "awaiting_captain", "preparing", "scheduled", "postponed", "on_the_way", "missed_call", "phone_off", "in_progress",
    "ship_waiting", "ship_moving", "ship_branch", "ship_failed", "delivered", "returning", "returned", "cancelled"] as const) {
    const look = stageLook(stage);
    assert.ok(look.icon && look.tone, stage);
  }
  assert.equal(stageLook("delivered").tone, "done");
  assert.equal(stageLook("missed_call").tone, "attention");
  assert.equal(stageLook("cancelled").tone, "problem");
});

test("an older answer never replaces a newer one; the same revision may", () => {
  assert.equal(isNewer(null, card()), true);
  assert.equal(isNewer(card({ revision: 3 }), card({ revision: 2 })), false);
  assert.equal(isNewer(card({ revision: 3 }), card({ revision: 3 })), true);
  assert.equal(isNewer(card({ revision: 3 }), card({ revision: 4 })), true);
});

test("a change is announced as one sentence she cares about, never bare numbers", () => {
  const before = detail();
  assert.equal(changeSentence(before, detail({ stage: "on_the_way", stage_label: "طلبك قيد التوصيل" }), NOW), "تغيّرت حالة طلبك: طلبك قيد التوصيل.");
  assert.equal(changeSentence(before, detail({ appointment: { kind: "proposed", from: "2026-12-25T13:00:00Z", to: "2026-12-25T16:00:00Z" } }), NOW),
    "اقترح الكابتن موعداً: الجمعة، ٢٥ كانون الأول، من ٤:٠٠ م إلى ٧:٠٠ م.");
  assert.equal(changeSentence(before, detail({ appointment: null }), NOW), "أُلغي الموعد السابق. لم يُحدّد وقت الوصول بعد.");
  assert.equal(changeSentence(before, detail({ courier: { name: "Kamal", phone: "0944000002" } }), NOW), "كابتن التوصيل لطلبك الآن: Kamal.");
  assert.equal(changeSentence(before, detail({ revision: 9, updated_at: "2026-12-22T11:00:00Z" }), NOW), null, "a new revision alone says nothing");
});

test("the receipt: returned pieces on their own lines, a gift marked, paid − returned = net", () => {
  const order = detail({ tab: "completed", stage: "delivered", returns: "partial",
    lines: [
      { product_id: "rose", name: "كريم الورد", image: null, qty: 2, returned_qty: 1, unit_price: 115, list_price: 115, line_total: 230, free: false },
      { product_id: "gift", name: "صابون", image: null, qty: 1, returned_qty: 0, unit_price: 0, list_price: 40, line_total: 0, free: true },
    ],
    money: { items_total: 230, discount: 10, area_fee: 7, door_fee: 8, delivery_discount: 0, total: 235, returned: 115, net: 120 } });
  const { paid, returned } = receiptLines(order.lines);
  assert.deepEqual(paid.map((l) => [l.name, l.qty, l.total, l.free]), [["كريم الورد", 2, 230, false], ["صابون", 1, 0, true]]);
  assert.deepEqual(returned.map((l) => [l.name, l.qty, l.total]), [["كريم الورد", 1, -115]]);
  const rows = moneyRows(order);
  assert.deepEqual(rows.map((r) => [r.label, r.amount, !!r.minus]), [
    ["المنتجات", 230, false], ["الخصم", 10, true], ["أجرة المنطقة", 7, false], ["التوصيل إلى باب البيت", 8, false],
    ["المدفوع عند الاستلام", 235, false], ["ثمن القطع المُرجعة", 115, true], ["الصافي بعد الإرجاع", 120, false]]);
  const total = rows.find((r) => r.key === "total")!.amount, back = rows.find((r) => r.key === "returned")!.amount, net = rows.find((r) => r.key === "net")!.amount;
  assert.equal(total - back, net);
  assert.equal(-returned.reduce((s, l) => s + l.total, 0), back, "the returned lines add up to what came back");
  assert.deepEqual(moneyRows(detail()).map((r) => r.key), ["items", "area", "delivery-discount", "total"], "no return, no net line");
  assert.equal(moneyRows(detail({ delivery: { mode: null, kind: "shipping", address: "حلب", door_address: null, shipping_stage: null } }))[1].label, "أجرة الشحن");
});

test("the return policy is one plain line: fees stay, a free piece goes back with the pieces that earned it", () => {
  assert.match(RETURN_POLICY, /لا تُعاد أجرة التوصيل/);
  assert.match(RETURN_POLICY, /المجانية تُرجَع مع القطع التي استحقّتها/);
  assert.ok(RETURN_POLICY.length < 120);
});

test("where it goes, the order's own link, the next page and the empty tabs", () => {
  assert.deepEqual(deliveryWords({ mode: "door", kind: "delivery", address: "المزة", shipping_stage: null,
    door_address: { street: "الجلاء", building: "4", floor: "2", apartment: "", landmark: "قرب الصيدلية" } }),
  { title: "إلى باب البيت", body: "شارع الجلاء، بناء 4، الطابق 2، قرب الصيدلية" });
  assert.deepEqual(deliveryWords({ mode: "street", kind: "delivery", address: "المزة", door_address: null, shipping_stage: null }), { title: "التسليم في الشارع", body: "المزة" });
  assert.equal(orderLink("https://shop.example/", "abc"), "https://shop.example/orders/abc");
  const a = card({ id: "a" }), b = card({ id: "b" }), c = card({ id: "c" });
  assert.deepEqual(appendPage([a, b], [b, c]).map((o) => o.id), ["a", "b", "c"]);
  assert.equal(signedOutError("CUSTOMER_REQUIRED"), true);
  assert.equal(signedOutError("permission denied for function customer_my_orders"), true);
  assert.equal(signedOutError("offline"), false);
  assert.equal(emptyWords("all", "معرض سارة").action, "تسوّق من معرض سارة");
  assert.equal(emptyWords("completed", null).to, "active");
  assert.equal(emptyWords("cancelled", null).to, "all");
  assert.equal(emptyWords("active", null).action, "افتح معرضاً");
});

test("«ماذا بعد؟» follows the stage, names the amount when she pays next, and never promises an hour", () => {
  assert.match(nextWords(detail({ stage: "on_the_way" })), /المبلغ عند الاستلام ٢٣١\sل\.س/);
  assert.match(nextWords(detail({ stage: "postponed", appointment: { kind: "proposed", from: "2026-12-25T13:00:00Z", to: null } })), /الموعد المقترح/);
  assert.match(nextWords(detail({ stage: "ship_failed" })), /معرض سارة/);
  assert.match(nextWords(detail({ stage: "cancelled" })), /لا يُطلب منك أي مبلغ/);
  for (const stage of ["awaiting_captain", "preparing", "missed_call"] as const) assert.doesNotMatch(nextWords(detail({ stage })), /[٠-٩]+:[٠-٩]+/);
});

test("the steps end with the stage she reads now, even when no status change brought it", () => {
  const scheduled = detail();
  assert.deepEqual(timelineSteps(scheduled).map((s) => [s.stage, s.label]), [["placed", "استلمنا طلبك"], ["scheduled", "تمت جدولة طلبك"]]);
  assert.equal(timelineSteps(scheduled)[1].at, null, "no time is invented for a step no event brought");
  const delivered = detail({ stage: "delivered", stage_label: "تم التوصيل", timeline: [
    { stage: "placed", at: "2026-12-16T10:00:00Z", label: "استلمنا طلبك" }, { stage: "delivered", at: "2026-12-16T12:00:00Z", label: "تم التوصيل" }] });
  assert.equal(timelineSteps(delivered).length, 2, "a stage already last is not repeated");
});

// Phase 4.2b: «العنوان مغلق», the captain's note and «أنا متاح الآن».

test("orders | an attempt at a closed address is its own stage, a missed one", () => {
  assert.deepEqual(stageLook("address_closed"), { icon: "door-closed", tone: "attention" });
  assert.match(nextWords(detail({ stage: "address_closed" })), /لم يجد أحداً/);
});

test("orders | «أنا متاح الآن» is offered only after a missed attempt, with a captain, and once per attempt", () => {
  for (const stage of ["missed_call", "phone_off", "address_closed"] as const) assert.equal(availableOffer(detail({ stage })), "ask");
  assert.equal(availableOffer(detail({ stage: "scheduled" })), null);
  assert.equal(availableOffer(detail({ stage: "phone_off", courier: null })), null);
  assert.equal(availableOffer(detail({ stage: "phone_off", tab: "completed" })), null);
  assert.equal(availableOffer(detail({ stage: "phone_off", available: { requested_at: "2026-12-22T12:00:00Z", suits: null } })), "asked");
});

test("orders | once she said she is available, «ماذا بعد» is his call, not another step of hers", () => {
  const asked = { requested_at: "2026-12-22T12:00:00Z", suits: null };
  assert.equal(nextWords(detail({ stage: "address_closed", available: asked })), "يتصل بك الكابتن كما طلبت. إن تغيّر وقتك، اتصل به.");
  assert.match(nextWords(detail({ stage: "address_closed" })), /أخبره متى تكون متاحاً/);
});

test("orders | a request sent says when it suits her, in Damascus time, or that he calls soon", () => {
  assert.match(availableWords({ requested_at: "2026-12-22T12:00:00Z", suits: null }, NOW).body, /أقرب وقت/);
  const w = availableWords({ requested_at: "2026-12-22T12:00:00Z", suits: { from: "2026-12-22T14:00:00Z", to: "2026-12-22T16:00:00Z" } }, NOW);
  const keep = (t: string) => t.replace(/ /g, "\u00a0");
  assert.equal(w.suits, `${damascusDay("2026-12-22T14:00:00Z", NOW)}، من ${keep(damascusTime("2026-12-22T14:00:00Z"))} إلى ${keep(damascusTime("2026-12-22T16:00:00Z"))}`);
  assert.doesNotMatch(w.suits!, /[٠-٩0-9] [صم]/, "an hour never wraps away from its «ص/م»");
});

test("orders | the times she may offer are «الآن» then windows the server accepts", () => {
  // 15:00 in Damascus: today 15–17 and 17–19, then tomorrow 10–12.
  const options = suitsOptions(NOW);
  assert.deepEqual(options.map((o) => [o.from, o.to]), [
    [null, null], ["2026-12-22T15:00:00+03:00", "2026-12-22T17:00:00+03:00"], ["2026-12-22T17:00:00+03:00", "2026-12-22T19:00:00+03:00"],
    ["2026-12-23T10:00:00+03:00", "2026-12-23T12:00:00+03:00"]]);
  // Each window's hours and day apart, for a short title and the line under it.
  assert.deepEqual([options[1].range?.startsWith("من "), !!options[1].day], [true, true]);
  // 21:10: nothing fits today before 22:00, so only tomorrow morning; 06:00 starts at 08:00.
  assert.deepEqual(suitsOptions(new Date("2026-12-22T18:10:00Z")).map((o) => o.key), ["now", "tomorrow"]);
  assert.equal(suitsOptions(new Date("2026-12-22T03:00:00Z"))[1].from, "2026-12-22T08:00:00+03:00");
  for (const o of options.slice(1)) {
    assert.ok(new Date(o.to!).getTime() - new Date(o.from!).getTime() <= 4 * 3600000);
    assert.ok(new Date(o.from!).getTime() <= NOW.getTime() + 2 * 86400000);
  }
});

test("orders | a refusal of «أنا متاح الآن» is told in her words, never as a code", () => {
  assert.equal(availableFailure("SUITS", "اختر وقتاً خلال يومين"), "اختر وقتاً خلال يومين");
  assert.match(availableFailure("not_now"), /تغيّرت حالة طلبك/);
  assert.match(availableFailure("offline"), /لم يصل طلبك/);
  assert.doesNotMatch(availableFailure("XX000"), /XX000/);
});

test("orders | a new note from the captain is announced in one sentence", () => {
  assert.equal(changeSentence(detail(), detail({ public_note: "أصل الساعة الخامسة" }), NOW), "كتب لك الكابتن ملاحظة.");
  assert.equal(changeSentence(detail({ public_note: "أصل الساعة الخامسة" }), detail({ public_note: null }), NOW), null);
});

test("orders | the card's tag is short, its note keeps only what she should know, and its steps end when the order does", () => {
  const card = { stage: "preparing" as const, stage_label: "جاري التحضير. انتظر مكالمة من كابتن التوصيل لتحديد الموعد", tab: "active" as const };
  assert.equal(stageTag(card), "قيد التحضير");
  assert.equal(stageNote(card), "انتظر مكالمة من كابتن التوصيل لتحديد الموعد");
  assert.equal(stageStep(card), 2);
  assert.equal(stageNote({ stage: "on_the_way", stage_label: "طلبك قيد التوصيل" }), null, "the tag already says it");
  assert.equal(stageStep({ ...card, stage: "on_the_way" }), 3);
  assert.equal(stageNote({ stage: "missed_call", stage_label: "حاولنا الاتصال بك" }), "حاولنا الاتصال بك", "a missed attempt keeps its sentence");
  assert.equal(stageStep({ tab: "completed", stage: "delivered" }), null);
  assert.equal(stageTag({ stage: "unheard_of" as never, stage_label: "مرحلة جديدة" }), "مرحلة جديدة", "a stage this build does not know keeps the server's words");
});

test("orders | the card gives one product or thirty the same room: two lines and at most three tiles", () => {
  const names = ["سيروم", "كريم", "زيت"];
  assert.deepEqual(summaryLines({ lines: 1, pieces: 4, names: ["سيروم"] }), ["سيروم", null]);
  assert.deepEqual(summaryLines({ lines: 2, pieces: 2, names }), ["سيروم", "كريم"]);
  assert.deepEqual(summaryLines({ lines: 30, pieces: 84, names }), ["سيروم", "و٢٩ منتجاً آخر"]);
  const pictures = Array.from({ length: 30 }, (_, i) => `p${i}`);
  assert.deepEqual(cardTiles(["a", "b", "c"], 3, 3).map((t) => t.more), [0, 0, 0], "three fit");
  assert.deepEqual(cardTiles(pictures, 30, 3), [{ uri: "p0", more: 0 }, { uri: "p1", more: 0 }, { uri: "p2", more: 28 }]);
  assert.deepEqual(cardTiles(pictures, 30, 2), [{ uri: "p0", more: 0 }, { uri: "p1", more: 29 }], "a narrow phone");
  assert.deepEqual(cardTiles(["a"], 5, 3), [{ uri: "a", more: 0 }, { uri: null, more: 4 }], "products without a picture are counted too");
  assert.deepEqual(cardTiles([], 5, 3), [{ uri: null, more: 0 }], "an older server sends none");
});
