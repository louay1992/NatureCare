// The supervisor's sign-up rules (owner's brief, section 4): the assignment code, her first team's name and its
// six-digit joining code, Arabic and Latin digits alike.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assignmentCode, joiningCode, latinDigits, supervisorRegisterProblems } from "../src/live/supervisor/register.ts";
import { emptyAuthDrafts, registerFormOf, registerRequestFor, withRegisterField } from "../src/live/authDrafts.ts";

const ok = { name: "هديل سالم", phone: "0933000700", province: "p1", password: "Secret-pass1", confirm: "Secret-pass1", code: "ncmgr٠٠١", teamName: "فريق النخبة", teamCode: "٠٤٨٢٩١" };

test("digits are read alike in Arabic and Latin, and the joining code keeps its zeros", () => {
  assert.equal(latinDigits("٠١٢٣٤٥٦٧٨٩ ۰۹"), "0123456789 09");
  assert.equal(assignmentCode(" ncmgr٠٠١ "), "NCMGR001");
  assert.equal(joiningCode("٠٤٨٢٩١"), "048291");
});

test("a complete supervisor form has no problem; each field says what is wrong", () => {
  assert.deepEqual(supervisorRegisterProblems(ok), {});
  assert.match(supervisorRegisterProblems({ ...ok, code: "1NCMGR01" }).code ?? "", /حرف لاتيني/);
  assert.match(supervisorRegisterProblems({ ...ok, code: "DAM2026" }).code ?? "", /8 خانات/);
  assert.match(supervisorRegisterProblems({ ...ok, teamName: " " }).teamName ?? "", /اسم فريقكِ/);
  assert.match(supervisorRegisterProblems({ ...ok, teamCode: "12345" }).teamCode ?? "", /6 أرقام/);
});

test("the marketer's form keeps its shape; the supervisor's team fields change the request id", () => {
  assert.deepEqual(Object.keys(registerFormOf(emptyAuthDrafts())).sort(), ["code", "confirm", "name", "password", "phone", "province"]);
  const d = withRegisterField(emptyAuthDrafts(), "teamCode", "048291");
  assert.equal(registerFormOf(d).teamCode, "048291");
  const base = { code: "NCMGR001", name: "هديل", phone: "0933000700", province: "p1", password: "x", withGoogle: false };
  let n = 0;
  const first = registerRequestFor(null, { ...base, teamName: "أ", teamCode: "048291" }, () => String(++n));
  assert.equal(registerRequestFor(first, { ...base, teamName: "أ", teamCode: "048291" }, () => String(++n)).id, first.id);
  assert.notEqual(registerRequestFor(first, { ...base, teamName: "أ", teamCode: "048292" }, () => String(++n)).id, first.id);
});

test("the supervisor app offers sign-up and sends her kind and first team", () => {
  const pages = readFileSync(new URL("../src/live/AuthPages.tsx", import.meta.url), "utf8");
  assert.match(pages, /<AuthScreen onRegister=\{\(\)=>\{ if \(!busy\) flip\("register"\); \}\}/);
  assert.match(pages, /kind: "supervisor" as const, team_name: details\.teamName, team_code: details\.teamCode/);
});
