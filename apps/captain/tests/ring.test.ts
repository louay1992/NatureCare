import assert from "node:assert/strict";
import test from "node:test";
import { cardActions, ended, entry, lineTone, onItsWay, ringRows, ringing, saysAgain, spoken, timeLeft, words, type RingReady, type RingState } from "../src/domain/ring.ts";

const minute = 60_000;
const ring = (change: Partial<RingState> = {}): RingState => ({ key: "a@1", order: "a", trial: false, area: "المزة", number: "3055", stage: "rings", ask: null, answer: null,
  left: 5 * minute, span: 5 * minute, plain: { title: "طلب سريع في المزة", text: "بضعف أجرتك المعتادة" }, full: { title: "طلب سريع في المزة", text: "أجرتك 30,000 ل.س، بدل 15,000" }, ...change });
const does = (r: RingState) => cardActions(r).map(a => `${a.main ? "*" : ""}${a.label}`);

test("a waiting offer is accepted with one touch and declined after a question", () => {
  for (const stage of ["rings", "waits", "failed", "offline"] as const) assert.deepEqual(does(ring({ stage })), ["*أقبل الطلب", "أعتذر عنه"], stage);
  assert.deepEqual(does(ring({ ask: "decline" })), ["نعم، أعتذر", "*رجوع"], "the way back is the easy one");
  assert.deepEqual(cardActions(ring({ ask: "decline" })).map(a => a.does), ["decline", "keep"]);
  // He had asked on the page over the lock, then opened the phone.
  assert.deepEqual(does(ring({ ask: "accept" })), ["*نعم، أقبله", "رجوع"]);
});
test("while his answer is on its way there is nothing to press, and what follows it is offered", () => {
  assert.deepEqual(does(ring({ stage: "sends", answer: "accept" })), []);
  assert.deepEqual(does(ring({ stage: "unknown", answer: "accept" })), ["*تحقّق من النتيجة"]);
  assert.deepEqual(does(ring({ stage: "unknown", answer: "accept", checks: true })), [], "it is being asked");
  assert.deepEqual([ring({ stage: "sends", answer: "accept" }), ring({ stage: "sends", answer: "decline" }), ring({ stage: "unknown", checks: true }), ring({ stage: "unknown" }), ring()].map(onItsWay),
    ["يصل قبولك", "يصل اعتذارك", "نتحقق الآن", undefined, undefined]);
  assert.deepEqual(does(ring({ stage: "taken" })), ["*افتح الطلب", "لاحقاً"]);
  assert.deepEqual(does(ring({ stage: "taken", trial: true })), [], "a trial has no order to open");
  for (const stage of ["left", "over", "gone", "held", "refused"] as const) { assert.deepEqual(does(ring({ stage })), [], stage); assert.ok(ended(ring({ stage }))); }
  assert.ok(!ended(ring({ stage: "unknown" })), "an unknown answer has not ended");
});
test("the amounts follow his choice to hide them", () => {
  assert.equal(words(ring(), false).text, "أجرتك 30,000 ل.س، بدل 15,000");
  assert.equal(words(ring(), true).text, "بضعف أجرتك المعتادة");
});
test("the time that is left is counted like the phone's own page counts it", () => {
  assert.deepEqual([300_000, 299_001, 299_000, 61_000, 9_500, 1, 0, -5].map(timeLeft), ["5:00", "5:00", "4:59", "1:01", "0:10", "0:01", "0:00", "0:00"]);
  assert.deepEqual([5 * minute, 1.8 * minute, 1.7 * minute, 0.76 * minute, 0.75 * minute, 0].map(lineTone), ["calm", "calm", "soon", "soon", "late", "late"]);
  assert.equal(spoken(4 * minute + 12_000), "4 دقائق و12 ثانية");
  assert.equal(spoken(2 * minute), "دقيقتان");
  assert.equal(spoken(minute + 1000), "دقيقة وثانية واحدة");
  assert.equal(spoken(11 * minute), "11 دقيقة");
  assert.equal(spoken(0), "أقل من ثانية");
});
test("a phone he uses says so once a day, however long the app stays open", () => {
  const said = Date.UTC(2026, 11, 29, 20), hour = 60 * minute;
  assert.deepEqual([0, 23, 24, 200, -25].map(hours => saysAgain(said, said + hours * hour)), [false, false, true, true, true], "a clock that was set back does not silence it");
  assert.ok(saysAgain(0, said), "never said");
  assert.deepEqual([0, 9, 10, 200, -11].map(minutes => saysAgain(said, said + minutes * minute, false)), [false, false, true, true, true], "the server did not hear it: ten minutes, not a day");
});
test("it rings only in its minute", () => {
  assert.ok(ringing(ring()));
  for (const stage of ["waits", "sends", "taken", "failed"] as const) assert.ok(!ringing(ring({ stage })), stage);
});

const good: RingReady = { notices: "on", page: true, free: true, volume: 0.9, hush: false, start: false };
const row = (change: Partial<RingReady>, key: string) => ringRows({ ...good, ...change }).find(r => r.key === key);
test("a ready phone says so in three lines", () => {
  assert.deepEqual(ringRows(good).map(r => [r.title, r.detail, r.state, !!r.fix]), [
    ["الإشعارات", "مسموحة", "ok", false],
    ["الظهور فوق شاشة القفل", "صفحة كاملة تضيء الشاشة", "ok", false],
    ["العمل والتطبيق مغلق", "دون قيود من البطارية", "ok", false]]);
  assert.deepEqual(entry(good), { state: "ok", title: "يرن هاتفك دقيقة كاملة", detail: "حتى تقبل أو تعتذر، ولو كان مقفلاً" });
});
test("what keeps the phone from ringing is said first, in words he can act on", () => {
  assert.equal(row({ notices: "off" }, "notices")!.detail, "متوقفة، فلا يصل الرنين");
  assert.equal(row({ notices: "channel" }, "notices")!.detail, "رنين الطلب السريع متوقف من إعدادات الهاتف");
  assert.equal(row({ notices: "unbound" }, "notices")!.detail, "هذا الهاتف غير مربوط بحسابك، فلا يصل الرنين");
  for (const notices of ["off", "channel", "unbound"] as const) assert.deepEqual([entry({ ...good, notices, page: false }).state, entry({ ...good, notices }).title], ["stop", "هاتفك لن يرن"], notices);
  assert.equal(entry({ ...good, notices: "off" }).detail, "الإشعارات متوقفة");
  assert.equal(entry({ ...good, notices: "channel" }).detail, "رنين الطلب السريع متوقف من إعدادات الهاتف");
});
test("what only weakens the ring does not say that it will not ring", () => {
  assert.deepEqual([row({ page: false }, "page")!.detail, row({ page: false }, "page")!.state], ["يظهر بطاقة صغيرة فقط", "warn"]);
  assert.equal(row({ free: false }, "free")!.detail, "قد يؤخر الهاتف وصوله");
  assert.deepEqual(entry({ ...good, free: false }), { state: "warn", title: "يرن هاتفك دقيقة كاملة", detail: "لكن قد يؤخر الهاتف وصوله" });
  assert.equal(entry({ ...good, page: false }).detail, "لكنه يظهر بطاقة صغيرة فقط");
  assert.equal(row({ volume: 0 }, "volume")!.detail, "مكتوم، فلا تسمع الرنين");
  assert.equal(row({ volume: 0.2 }, "volume")!.detail, "منخفض، وقد لا تنتبه للرنين");
  assert.equal(row({ volume: 0.4 }, "volume"), undefined);
  assert.equal(entry({ ...good, volume: 0 }).detail, "لكن صوت المنبّه مكتوم");
  assert.equal(row({ hush: true }, "hush")!.fix, undefined, "total silence is his own choice, and only he ends it");
});
test("a phone that stops closed apps asks him to look, because it does not tell", () => {
  assert.deepEqual([row({ start: true }, "start")!.state, !!row({ start: true }, "start")!.fix], ["look", true]);
  assert.equal(entry({ ...good, start: true }).state, "ok", "nothing is known to be wrong");
});
