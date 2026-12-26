import assert from "node:assert/strict";
import test from "node:test";
import { noticeCategory, inboxEmpty, maskAmounts, noticeActionLabel, noticeCount, noticeTarget, noticeTime, presentNotice, restoreRow } from "../src/live/storefront/noticePresentation.ts";
import type { Notice } from "../src/live/storefront/activity.ts";

const at = "2026-12-04T18:46:00Z";
const notice = (over: Partial<Notice>): Notice => ({ id: "n", kind: "system", title: "", body: "", created_at: at, read_at: null, ...over });

test("each event reads first, then its record; two pickup events are two headings", () => {
  assert.equal(presentNotice(notice({ kind: "pickup", pickup_id: "p", title: "طلب قبض 11", body: "تم صرف الطلب" })).heading, "صُرف طلب القبض 11");
  assert.equal(presentNotice(notice({ kind: "pickup", pickup_id: "p", title: "طلب قبض 11", body: "أُسند للكابتن" })).heading, "أُسند طلب القبض 11 للكابتن");
  assert.equal(presentNotice(notice({ kind: "order", order_id: "o", title: "طلب 11", body: "تم التسليم" })).heading, "تم التسليم · طلب 11");
  const other = presentNotice(notice({ kind: "order", order_id: "o", title: "طلب 12", body: "منتجات أضافها الكابتن بانتظار تسعيرك." }));
  assert.deepEqual(other, { heading: "طلب 12", detail: "منتجات أضافها الكابتن بانتظار تسعيرك." });
});

test("a partial return is its own event: the pieces, the documented effect, and the delivered rest once", () => {
  const view = presentNotice(notice({ kind: "order", order_id: "o", title: "طلب 20",
    body: "مرتجع جزئي: سيروم الورد × 1، زيت الأرغان × 2. عُكست حصة هذه القطع فقط من ربحك، وبقي الطلب مسلّماً." }));
  assert.equal(view.heading, "مرتجع جزئي للطلب 20");
  assert.equal(view.detail, "سيروم الورد × 1، زيت الأرغان × 2");
  assert.equal(view.effect, "عُكست حصة هذه القطع فقط من ربحك · بقية القطع مسلّمة");
  assert.ok(!view.heading.includes("تم التسليم") && !view.effect?.includes("تم التسليم"));
});

test("the ad offer opens its campaign and offer; older ad notices open «إعلاناتي»; nothing opens without the section", () => {
  const offer = notice({ title: "عرض إعلانكِ جاهز", body: "راجعي الميزانية وهوية الصفحة قبل تأكيد الحجز.", target: "ads_campaign", ads_campaign_id: "c1", ads_quote_id: "q2", ads_quote_version: 2 });
  assert.deepEqual(noticeTarget(offer, { ads: true }), { kind: "ads_campaign", campaign: "c1", quote: "q2", version: 2 });
  assert.equal(noticeActionLabel(noticeTarget(offer, { ads: true }), offer), "مراجعة العرض");
  assert.equal(noticeTarget(offer, { ads: false }), undefined, "an account without «إعلاناتي» keeps the original text");
  const legacy = notice({ title: "عرض إعلانكِ جاهز", body: "راجعي الميزانية" });
  assert.deepEqual(noticeTarget(legacy, { ads: true }), { kind: "ads" });
  assert.equal(noticeActionLabel({ kind: "ads" }, legacy), "فتح إعلاناتي");
  assert.deepEqual(noticeTarget(notice({ title: "صفحتكِ جاهزة للإعلان" }), { ads: true }), { kind: "ads_pages" });
  assert.equal(noticeTarget(notice({ title: "تحديث عام" }), { ads: true }), undefined);
  const change = notice({ title: "تعديل مطلوب لإعلانكِ", target: "ads_campaign", ads_campaign_id: "c1" });
  assert.equal(noticeActionLabel(noticeTarget(change, { ads: true }), change), "فتح الحملة");
  assert.deepEqual(noticeTarget(notice({ kind: "pickup", pickup_id: "p", title: "طلب قبض 1" })), { kind: "pickup", id: "p" });
  assert.deepEqual(noticeTarget(notice({ kind: "points", title: "حصلتِ على قسيمة" })), { kind: "points" });
});

test("Arabic counts, Damascus row times and hidden amounts", () => {
  assert.deepEqual([0, 1, 2, 6, 10, 11, 74, 100, 103].map(noticeCount),
    ["لا إشعارات", "إشعار واحد", "إشعاران", "6 إشعارات", "10 إشعارات", "11 إشعاراً", "74 إشعاراً", "100 إشعار", "103 إشعارات"]);
  assert.equal(noticeTime(at), "21:46");
  assert.equal(maskAmounts("صُرف 30,000 ل.س إلى رصيدك · قيمة 25000", true), "صُرف •••• ل.س إلى رصيدك · قيمة ••••");
  assert.equal(maskAmounts("صُرف 30,000 ل.س", false), "صُرف 30,000 ل.س");
  assert.equal(maskAmounts("سيروم × 2", true), "سيروم × 2", "piece counts are not amounts");
});

test("back to the row she read, or the nearest one after it when it left the filter", () => {
  const rows = [{ id: "a", created_at: "2026-12-05T10:00:00Z" }, { id: "c", created_at: "2026-12-05T08:00:00Z" }, { id: "d", created_at: "2026-12-04T08:00:00Z" }];
  assert.equal(restoreRow(rows, { id: "c", at: "2026-12-05T08:00:00Z" }), 1);
  assert.equal(restoreRow(rows, { id: "b", at: "2026-12-05T09:00:00Z" }), 1, "the opened row left «غير المقروء»");
  assert.equal(restoreRow(rows, { id: "z", at: "2026-12-01T09:00:00Z" }), 2);
  assert.equal(restoreRow(rows, undefined), -1);
  assert.equal(restoreRow([], { id: "a", at: "x" }), -1);
});

test("an empty list says why, with the action that helps", () => {
  assert.deepEqual(inboxEmpty({ failed: false, filter: "unread", total: 74 }), { title: "قرأتِ كل إشعاراتك", body: "تصلكِ الإشعارات الجديدة هنا أولاً.", action: "all" });
  assert.equal(inboxEmpty({ failed: false, filter: "all", kind: "offer", total: 74 }).title, "لا توجد عروض ضمن هذا الفلتر");
  assert.equal(inboxEmpty({ failed: false, filter: "all", kind: "offer", total: 74 }).action, "clear");
  assert.equal(inboxEmpty({ failed: true, filter: "all", total: 0 }).action, "retry");
  assert.equal(inboxEmpty({ failed: false, filter: "all", total: 0 }).action, "refresh");
});

test("join notices lead to the right team and never open an applicant without a team", () => {
  const request = notice({ team_route: "requests", team_id: "A", applicant_id: "member" });
  assert.deepEqual(noticeTarget(request), { kind: "team", page: "requests", team: "A", applicant: "member" });
  assert.equal(noticeActionLabel(noticeTarget(request), request), "مراجعة طلبات الانضمام");
  assert.deepEqual(noticeTarget({ ...request, team_id: null }), { kind: "team", page: "requests", team: undefined, applicant: undefined });
  assert.deepEqual(noticeTarget({ ...request, team_route: "account" }), { kind: "team", page: "account", team: "A", applicant: undefined });
  assert.equal(noticeTarget({ ...request, kind: "order", order_id: "sale" })?.kind, "order");
});

test("the bell groups team items separately and never opens a team order in personal sales", () => {
  const follow = notice({ team_route: "order", team_order_id: "o", team_id: "t" });
  assert.equal(noticeCategory(follow), "team");
  assert.deepEqual(noticeTarget(follow), { kind: "team", page: "order", record: "o", team: "t" });
  assert.equal(noticeTarget({ ...follow, team_id: null }), undefined);
  assert.deepEqual(noticeTarget(notice({ team_route: "decision", team_id: "t" })),
    { kind: "team", page: "decision", record: "n", team: "t" });
  assert.equal(noticeCategory(notice({ kind: "order", team_id: "t", order_id: "p" })), "order");
  assert.equal(noticeCategory(notice({ team_route: "requests" })), "team");
  assert.equal(noticeCategory(notice({ team_route: "account" })), "team");
  assert.equal(noticeCategory(notice({})), "system");
  assert.deepEqual(noticeTarget(notice({ chat_thread: "r" })), { kind: "chat", thread: "r" });
  assert.deepEqual(noticeTarget(notice({ chat_thread: "r", team_route: "chat", chat_member: "m", team_id: "t" })),
    { kind: "chat", thread: "r", member: "m", team: "t" });
});

test("a showcase notice opens «معرض الزبائن», with or without the ads section", () => {
  const unpublished = notice({ title: "منتجات لم تُنشر في معرضكِ", body: "منتجان بلا ربح صالح لا يراه زبائنكِ.", target: "showcase" });
  assert.deepEqual(noticeTarget(unpublished), { kind: "showcase" });
  assert.deepEqual(noticeTarget(unpublished, { ads: true }), { kind: "showcase" });
  const wrote = notice({ title: "رسالة جديدة من زبونة", body: "", target: "customer_chat", customer_room: "00000000-0000-4000-8000-0000000000aa" });
  assert.deepEqual(noticeTarget(wrote), { kind: "customerChat", room: "00000000-0000-4000-8000-0000000000aa" });
  assert.equal(noticeActionLabel(noticeTarget(wrote), wrote), "فتح المحادثة");
  assert.equal(noticeActionLabel(noticeTarget(unpublished), unpublished), "فتح معرض الزبائن");
});
