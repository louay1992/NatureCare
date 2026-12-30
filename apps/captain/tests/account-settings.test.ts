import assert from "node:assert/strict";
import test from "node:test";
import { defaultTemplates } from "../src/domain/whatsapp.ts";
import { accountChanges, accountNow, accountOf, accountPatch, accountProblem, clockOf, stepTime, undoAccount } from "../src/domain/accountSettings.ts";

const kept = accountOf({});

test("what the account has not said stands as it came", () => {
  assert.deepEqual(kept, { wa_no_answer: defaultTemplates.no_answer, wa_phone_off: defaultTemplates.phone_off, followup_mode: "balanced", work_start: "09:00", work_end: "21:00", summary_time: "08:30" });
  assert.equal(accountOf({ wa_no_answer: "أهلاً", work_start: "10:30" }).wa_no_answer, "أهلاً");
  assert.equal(accountOf({ work_start: "10:30" }).work_start, "10:30");
});

test("each change is read before and after, under the name it has on the page", () => {
  assert.deepEqual(accountChanges(kept, kept), []);
  const draft = { ...kept, followup_mode: "quiet" as const, work_end: "20:00", wa_phone_off: "نصّي" };
  assert.deepEqual(accountChanges(kept, draft).map((c) => [c.label, c.before, c.after]), [
    ["رسالة «هاتفه مغلق»", "النص الأصلي", "نصّك"], ["كم مرة أذكّرك بالمؤجل", "متوازن", "هادئ"], ["نهاية العمل", "9:00 م", "8:00 م"],
  ]);
  // His own words, written again.
  assert.deepEqual(accountChanges({ ...kept, wa_no_answer: "أ" }, { ...kept, wa_no_answer: "ب" }).map((c) => [c.before, c.after]), [["نصّك السابق", "نصّك الجديد"]]);
  assert.deepEqual(undoAccount(draft, kept, "work_end"), { ...draft, work_end: "21:00" });
});

test("a space at the end of a message is not a change of it", () => {
  assert.deepEqual(accountChanges(kept, { ...kept, wa_no_answer: kept.wa_no_answer + " \n" }), []);
  assert.deepEqual(accountPatch({ ...kept, wa_no_answer: "أهلاً" }, { ...kept, wa_no_answer: " أهلاً " }), {});
});

test("only what changed goes to the server, and the original words go as the default", () => {
  assert.deepEqual(accountPatch(kept, kept), {});
  assert.deepEqual(accountPatch({ ...kept, wa_no_answer: "أ" }, { ...kept, wa_phone_off: "ب", summary_time: "09:00" }), { wa_no_answer_default: true, wa_phone_off: "ب", summary_time: "09:00" });
});

test("a message without words, an unknown name in it, and a day that ends before it begins cannot be kept", () => {
  assert.equal(accountProblem(kept), null);
  assert.equal(accountProblem({ ...kept, wa_no_answer: "  " })?.text, "اكتب نص الرسالة أو أعد النص الأصلي.");
  assert.deepEqual(accountProblem({ ...kept, wa_phone_off: "أهلاً {اسم_المدينة}" }), { key: "wa_phone_off", name: "رسالة «هاتفه مغلق»", text: "«{اسم_المدينة}» غير معروف. احذفه واستخدم الأزرار." });
  assert.deepEqual(accountProblem({ ...kept, work_start: "21:00" }), { key: "work_end", name: "أوقات العمل", text: "نهاية العمل قبل بدايته. غيّر إحداهما." });
});

test("half an hour at a time, within the day", () => {
  assert.equal(stepTime("08:30", 30), "09:00");
  assert.equal(stepTime("00:00", -30), "00:00");
  assert.equal(stepTime("23:30", 30), "23:30");
  assert.equal(clockOf("08:30"), "8:30 ص");
  assert.equal(clockOf("12:00"), "12:00 م");
  assert.equal(clockOf("00:30"), "12:30 ص");
  assert.equal(accountNow(kept), "التذكير متوازن، الرسائل الأصلية");
  assert.equal(accountNow({ ...kept, followup_mode: "intense", wa_no_answer: "أ" }), "التذكير مكثّف، رسائل بنصّك");
});
