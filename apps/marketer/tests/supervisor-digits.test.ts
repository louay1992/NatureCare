// Digits on the supervisor's screens are written as the marketer app writes them: Latin digits in labels, counts and
// money alike («30 يوماً», «47 / 100», «1,024 ل.س»). A screen that showed «٤ بانتظار قراركِ» under «47 / 100», or a
// period chip «٣٠ يوماً» above the figure «6», read two numeral systems at once. Arabic-Indic digits she types are still
// read (the code, the phone, the profit, the amount): only the conversion tables may spell them.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { capacityView } from "../src/live/supervisor/lists.ts";
import { followUpChoices } from "../src/live/supervisor/reminders.ts";
import { escalationNoteProblem } from "../src/live/supervisor/escalation.ts";

const dir = new URL("../src/live/supervisor/", import.meta.url);
const arabicIndic = /[٠-٩]/;
// A line that converts what she types («٠١٢٣…» to 0123…) is not a label.
const conversion = /replace\(|maketrans|charCodeAt|"٠١٢٣٤٥٦٧٨٩"/;

test("no supervisor label, message or chip spells Arabic-Indic digits; only typed input is converted from them", () => {
  const found: string[] = [];
  for (const name of readdirSync(dir).filter((n) => /\.tsx?$/.test(n))) {
    readFileSync(new URL(name, dir), "utf8").split("\n").forEach((line, i) => {
      const code = line.replace(/\/\/.*$/, "").replace(/^\s*(\/\*\*|\*).*$/, "");
      if (arabicIndic.test(code) && !conversion.test(code)) found.push(`${name}:${i + 1}: ${line.trim().slice(0, 80)}`);
    });
  }
  assert.deepEqual(found, []);
});

test("the capacity line, the follow-up choices and the note limits read with Latin digits", () => {
  const view = capacityView({ active_members: 47, pending_members: 4, capacity: 100, capacity_warn: 90 });
  assert.equal(view.label, "47 / 100");
  assert.equal(view.pending, "4 بانتظار قراركِ");
  assert.deepEqual(followUpChoices(Date.UTC(2026, 11, 13, 6)).map((c) => c.label), ["بعد ساعة", "بعد 3 ساعات", "غداً 10 صباحاً"]);
  assert.equal(escalationNoteProblem("اب"), "الملاحظة 3 أحرف على الأقل.");
});
