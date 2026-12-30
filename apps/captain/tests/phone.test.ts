import assert from "node:assert/strict";
import test from "node:test";
import { allowed, askable, asksHim, reachSays, reachSteps, type PhoneNotices } from "../src/domain/phone.ts";
import { noteLines, updateLook, type Release, type UpdateNow } from "../src/domain/updates.ts";

const fine: PhoneNotices = { permission: "granted", bound: true, configured: true, preview: false, lastReceivedAt: Date.now() - 50 * 60_000 };
const says = (d: PhoneNotices, online = true) => { const steps = reachSteps(d, online); return { steps, answer: reachSays(steps, d) }; };
const step = (d: PhoneNotices, key: string, online = true) => reachSteps(d, online).find((x) => x.key === key)!;

test("whether his notices arrive: the answer first, then each link of the chain", () => {
  const { steps, answer } = says(fine);
  assert.deepEqual(steps.map((x) => [x.title, x.note, x.ok]), [["إذن الهاتف", "مسموح", true], ["ربط الهاتف بحسابك", "هذا الهاتف وهذا الحساب", true], ["الاتصال بالخادم", "يعمل", true], ["آخر إشعار وصل", "قبل 50 دقيقة", true]]);
  assert.deepEqual([answer.tone, answer.title], ["good", "الإشعارات تصل إلى هذا الهاتف"]);
});

test("the broken link carries the one thing that mends it", () => {
  assert.deepEqual([step({ ...fine, permission: "undetermined" }, "permission").note, step({ ...fine, permission: "undetermined" }, "permission").fix], ["لم يُطلب بعد", { does: "allow", label: "فعّلها" }]);
  assert.equal(step({ ...fine, permission: "denied" }, "permission").note, "مرفوض من إعدادات الهاتف");
  assert.deepEqual(step({ ...fine, bound: false }, "bound").fix, { does: "bind", label: "اربطه" });
  // Nothing to tie before the phone allows it.
  assert.equal(step({ ...fine, permission: "denied", bound: false }, "bound").fix, undefined);
  assert.deepEqual(step(fine, "server", false).fix, { does: "retry", label: "أعد الاتصال" });
  assert.equal(says({ ...fine, permission: "denied" }).answer.title, "لا تصلك الطلبات والتطبيق مغلق");
  assert.equal(says({ ...fine, permission: "denied" }).answer.tone, "bad");
  assert.equal(says(fine, false).answer.title, "لا يصلك شيء حتى يعود الاتصال");
});

test("a phone that has received nothing yet is not broken: he tries one", () => {
  const { answer, steps } = says({ ...fine, lastReceivedAt: 0 });
  assert.equal(steps.at(-1)!.note, "لم يصل شيء بعد");
  assert.deepEqual([answer.tone, answer.title], ["warn", "لم يصل أي إشعار بعد، جرّب واحداً"]);
});

test("where notices cannot come at all, it says so and shows no broken chain", () => {
  const web = says({ ...fine, permission: "غير متاح في المعاينة", bound: false, lastReceivedAt: 0 });
  assert.deepEqual([web.steps, web.answer.tone, web.answer.title], [[], "plain", "الإشعارات تصل إلى هاتف أندرويد"]);
  const preview = says({ ...fine, preview: true, bound: false });
  assert.deepEqual([preview.steps, preview.answer.title], [[], "هذه نسخة معاينة"]);
  // A build without the service of notices: the one link he cannot mend himself.
  const bare = says({ ...fine, configured: false, bound: false });
  assert.deepEqual(bare.steps.find((x) => x.key === "service"), { key: "service", title: "خدمة الإشعارات", note: "غير مضمّنة في هذه النسخة", ok: false });
  assert.equal(bare.steps.find((x) => x.key === "bound")!.fix, undefined);
});

test("what the phone says of a permission, and whether the app may still ask", () => {
  assert.deepEqual(allowed("granted"), { word: "مسموح", icon: "check", tone: "good" });
  assert.deepEqual(allowed("denied"), { word: "مرفوض", icon: "unavailable", tone: "bad" });
  assert.deepEqual(allowed("undetermined"), { word: "لم يُطلب بعد", icon: "clock", tone: "plain" });
  assert.equal(allowed(null), null);
  assert.equal(askable({ permission: "undetermined" }), true);
  assert.equal(askable({ permission: "denied", canAsk: true }), true);
  assert.equal(askable({ permission: "denied", canAsk: false }), false);
});

test("he is asked by the app itself once on a phone, in a calm moment, and never where the phone cannot ask", () => {
  const calm = { ...fine, permission: "undetermined", canAsk: true, asked: false, busy: false };
  assert.equal(asksHim(calm), true);
  for (const no of [{ asked: true }, { busy: true }, { permission: "granted" }, { permission: "denied", canAsk: false }, { preview: true }, { configured: false }, { permission: "غير متاح في المعاينة" }]) assert.equal(asksHim({ ...calm, ...no }), false, JSON.stringify(no));
});

const release: Release = { packageName: "p", versionName: "4.2.0", versionCode: 9, minSdk: 23, url: "", size: 24.4 * 1048576, sha256: "", notes: "• تسليم طلبين معاً\n- إصلاح رسالة الحفظ\n\n" };
const still: UpdateNow = { supported: true, version: "4.1.8", release: null, checking: false, downloading: false, installing: false, progress: 0, isReady: false, problem: "", failed: "", unread: false };
const look = (part: Partial<UpdateNow>) => updateLook({ ...still, ...part });

test("the page of the update says where it stands, and the one next step", () => {
  assert.deepEqual([look({}).title, look({}).sub, look({}).main], ["أنت على آخر إصدار", "الإصدار 4.1.8", { does: "search", label: "ابحث عن تحديث", kind: "second", icon: "refresh" }]);
  assert.deepEqual([look({ checking: true }).title, look({ checking: true }).main.busy], ["نبحث عن تحديث", true]);
  assert.deepEqual([look({ unread: true }).title, look({ unread: true }).main.label], ["تعذّر البحث عن تحديث", "ابحث من جديد"]);
  const found = look({ release });
  assert.deepEqual([found.title, found.sub, found.main.does, found.main.label], ["الإصدار 4.2.0 متاح", "الحالي 4.1.8", "download", "نزّل التحديث، 24\u00a0م.ب"]);
  const down = look({ release, downloading: true, progress: 52 });
  assert.deepEqual([down.title, down.progress, down.size, down.main.label, down.main.disabled], ["ننزّل الإصدار 4.2.0", 52, "24\u00a0م.ب", "جارٍ التنزيل \u206652%\u2069", true]);
  const ready = look({ release, isReady: true });
  assert.deepEqual([ready.title, ready.sub, ready.main.does, ready.main.label], ["الإصدار 4.2.0 جاهز للتثبيت", "تحقّقنا من سلامة الملف", "install", "ثبّت التحديث"]);
  assert.equal(look({ release, isReady: true, installing: true }).main.busy, true);
});

test("a search that runs again never hides an update that was found", () => {
  assert.equal(look({ release, checking: true }).title, "الإصدار 4.2.0 متاح");
  assert.equal(look({ release, unread: true }).title, "الإصدار 4.2.0 متاح");
});

test("a download that failed says what happened to the file, and begins again", () => {
  const cut = look({ release, problem: "تعذّر تنزيل التحديث" }), bad = look({ release, problem: "فشل التحقق من سلامة ملف التحديث" }), other = look({ release, problem: "Network request failed" });
  assert.deepEqual([cut.title, cut.main.label, cut.main.does], ["توقّف التنزيل", "نزّله من جديد", "download"]);
  assert.deepEqual([bad.title, bad.sub, bad.tone], ["الملف وصل ناقصاً", "حذفناه ولم نثبّت شيئاً. نزّله من جديد.", "bad"]);
  assert.equal(other.title, "توقّف التنزيل");
  // The file is there and the phone did not open it: nothing is said of the download, and the same file is taken again.
  const shut = look({ release, failed: "install", problem: "Activity not found" });
  assert.deepEqual([shut.title, shut.main.label, shut.main.does], ["لم تُفتح نافذة التثبيت", "أعد المحاولة", "download"]);
  assert.equal(look({ release, failed: "install", problem: "ملف التحديث غير صالح. نزّل التحديث مجددًا" }).title, "الملف وصل ناقصاً");
});

test("where the app does not update itself it claims nothing", () => {
  const web = look({ supported: false });
  assert.deepEqual([web.title, web.sub, web.main.does], ["الإصدار 4.1.8", "تصل التحديثات إلى التطبيق على هاتف أندرويد", "none"]);
});

test("the notes of a release are read line by line", () => {
  assert.deepEqual(noteLines(release.notes), ["تسليم طلبين معاً", "إصلاح رسالة الحفظ"]);
  assert.deepEqual(noteLines("سطر واحد فقط."), ["سطر واحد فقط."]);
  assert.deepEqual(noteLines("  "), []);
});
