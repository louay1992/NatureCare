import assert from "node:assert/strict";
import test from "node:test";
import { formatDate, formatMoney, formatPhone, formatQty } from "../src/design/format.ts";
import { localPhone } from "../src/live/model.ts";

test("money uses Latin digits, grouping and the currency suffix", () => {
  assert.equal(formatMoney(1234567), "1,234,567 ل.س");
  assert.equal(formatMoney(1500.5), "1,500.5 ل.س");
  assert.equal(formatMoney(0), "0 ل.س");
  assert.equal(formatMoney(-2500), "-2,500 ل.س");
  assert.equal(formatMoney(Number.NaN), "—");
});
test("quantities and phones", () => {
  assert.equal(formatQty(12000), "12,000");
  assert.equal(formatPhone("0912345678"), "0912 345 678");
  assert.equal(formatPhone("abc"), "abc");
});
test("phone input normalises every common way a Syrian number is typed", () => {
  for (const raw of ["0912345678", "+963912345678", "00963 912 345 678", "912345678", "٠٩١٢٣٤٥٦٧٨", "0912-345-678"])
    assert.equal(localPhone(raw), "0912345678", raw);
});
test("date is a fixed Latin format", () => {
  assert.match(formatDate("2026-11-28T10:05:00Z"), /^2026\/11\/28 · \d\d:\d\d$/);
  assert.equal(formatDate("not a date"), "");
});

import { registerProblems } from "../src/live/model.ts";
test("registration form checks every field before calling the server", () => {
  const ok = { name: "سلمى محمد", phone: "٠٩٣٣ ٠٠٠ ١١١", province: "p1", password: "Secret-pass1", confirm: "Secret-pass1", code: "dam2026" };
  assert.deepEqual(registerProblems(ok), {});
  const bad = registerProblems({ name: " ", phone: "123", province: "", password: "short", confirm: "", code: "x" });
  assert.deepEqual(Object.keys(bad).sort(), ["code", "name", "password", "phone", "province"]);
  assert.ok(registerProblems({ ...ok, confirm: "other-pass" }).confirm);
});
