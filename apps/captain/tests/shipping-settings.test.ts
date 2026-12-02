import { test } from "node:test";
import assert from "node:assert/strict";
import { daysIssue, parseDays, templateForDisplay, templateForStorage, unknownPlaceholders } from "../src/domain/shipping-settings.ts";

test("days: Arabic digits parse, junk is NaN", () => {
  assert.equal(parseDays("٧"), 7);
  assert.equal(parseDays(" 14 "), 14);
  assert.ok(Number.isNaN(parseDays("")));
  assert.ok(Number.isNaN(parseDays("7.5")));
  assert.ok(Number.isNaN(parseDays("abc")));
});

test("days: 1 <= pickup < return <= 120", () => {
  assert.equal(daysIssue(7, 14), null);
  assert.equal(daysIssue(1, 2), null);
  assert.equal(daysIssue(119, 120), null);
  assert.ok(daysIssue(14, 14));
  assert.ok(daysIssue(15, 14));
  assert.ok(daysIssue(0, 5));
  assert.ok(daysIssue(5, 121));
  assert.ok(daysIssue(NaN, 5));
});

test("template: only the four placeholders are known", () => {
  assert.deepEqual(unknownPlaceholders("{name} {company} {waybill} {days}"), []);
  assert.deepEqual(unknownPlaceholders("مرحباً {nmae} و {x} و {x}"), ["{nmae}", "{x}"]);
});

test("the reminder message shows Arabic placeholder names and stores the English ones", () => {
  const stored = "السلام عليكم {name}، بوليصة {waybill} لدى {company} منذ {days} أيام";
  const shown = templateForDisplay(stored);
  assert.equal(shown, "السلام عليكم {اسم الزبون}، بوليصة {البوليصة} لدى {الشركة} منذ {الأيام} أيام");
  assert.equal(templateForStorage(shown), stored);
  // Typed in English still works, and an unknown name is still caught after conversion.
  assert.equal(templateForStorage("مرحباً {name}"), "مرحباً {name}");
  assert.deepEqual(unknownPlaceholders(templateForStorage("مرحباً {الاسم}")), ["{الاسم}"]);
});
