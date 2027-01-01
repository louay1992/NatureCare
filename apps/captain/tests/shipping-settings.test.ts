import { test } from "node:test";
import assert from "node:assert/strict";
import { daysIssue, feesWords, parseDays, placeOf, sampleParcel, templateForDisplay, templateForStorage, unknownPlaceholders, whenWords } from "../src/domain/shipping-settings.ts";
import { defaultPickupReminderTemplate, renderTemplate } from "../src/domain/shipping.ts";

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
  assert.equal(shown, "السلام عليكم {الاسم}، بوليصة {البوليصة} لدى {الشركة} منذ {الأيام} أيام");
  assert.equal(templateForStorage(shown), stored);
  // Typed in English still works, and an unknown name is still caught after conversion.
  assert.equal(templateForStorage("مرحباً {name}"), "مرحباً {name}");
  assert.equal(templateForStorage("مرحباً {اسم الزبون}"), "مرحباً {name}", "the name it had before");
  assert.deepEqual(unknownPlaceholders(templateForStorage("مرحباً {الزبون}")), ["{الزبون}"]);
});

test("days: what is wrong is said in a word he can act on", () => {
  assert.equal(daysIssue(NaN, 5), "اكتب عدد الأيام");
  assert.equal(daysIssue(5, 121), "الأيام من 1 إلى 120");
  assert.equal(daysIssue(14, 14), "موعد الاستلام يجب أن يسبق موعد الاسترداد");
});

const area = (id: string, name: string, province: string | null, more = {}) => ({ area_id: id, name, province, pickup_days: 7, return_days: 14, is_default: true, company: "الأمل للشحن", ...more });

test("an area is called by its governorate, and by its own name too where two share one", () => {
  const homs = area("a", "الزهرة", "حمص"), wadi = area("b", "وادي النصارى", "حمص"), tartus = area("c", "المركز", "طرطوس"), loose = area("d", "القلمون", null);
  assert.equal(placeOf(homs, [homs, tartus]), "حمص");
  assert.equal(placeOf(homs, [homs, wadi, tartus]), "حمص، الزهرة");
  assert.equal(placeOf(loose, [loose, homs]), "القلمون");
});

test("one line says when he is reminded, and with whom", () => {
  assert.equal(whenWords(area("a", "الزهرة", "حمص")), "الاستلام بعد 7 أيام، والاسترداد بعد 14 يوماً. مع الأمل للشحن");
  assert.equal(whenWords(area("a", "الزهرة", "حمص", { pickup_days: 2, return_days: 11, company: null })), "الاستلام بعد يومين، والاسترداد بعد 11 يوماً. لا شركة لها بعد");
});

test("one line for a company: its bands, then where its fees differ", () => {
  const band = [{ from: 0, to: null, fee: 2000 }], x = (name: string, province: string) => ({ area_id: name, name, province, tiers: band, updated_at: null, updated_by_admin: false });
  const co = { company_id: "c", company: "الأمل", tiers: band, updated_at: null, updated_by_admin: false, areas: null, exceptions: [] };
  assert.equal(feesWords(co), "شريحة واحدة، 2,000 لكل طلب");
  assert.equal(feesWords({ ...co, exceptions: [x("الزهرة", "حمص")] }), "شريحة واحدة، 2,000 لكل طلب، واستثناء حمص");
  assert.equal(feesWords({ ...co, exceptions: [x("الزهرة", "حمص"), x("المركز", "طرطوس")] }), "شريحة واحدة، 2,000 لكل طلب، واستثناء حمص وطرطوس");
  assert.equal(feesWords({ ...co, tiers: [], exceptions: [x("1", "أ"), x("2", "ب"), x("3", "ج")] }), "لم تُحدَّد بعد، و3 استثناءات");
  // An exception of one area is not said of its whole province, when the company serves other areas of it.
  const place = (name: string, province: string) => ({ area_id: name, name, province });
  assert.equal(feesWords({ ...co, areas: [place("الزهرة", "حمص"), place("الوعر", "حمص")], exceptions: [x("الزهرة", "حمص")] }), "شريحة واحدة، 2,000 لكل طلب، واستثناء حمص، الزهرة");
});

test("the days are counted properly in the message that reaches the customer", () => {
  const say = (days: number | null) => renderTemplate("عندهم منذ {days} أيام وتنتظرك", { days });
  assert.equal(say(1), "عندهم منذ يوم وتنتظرك");
  assert.equal(say(2), "عندهم منذ يومين وتنتظرك");
  assert.equal(say(8), "عندهم منذ 8 أيام وتنتظرك");
  assert.equal(say(15), "عندهم منذ 15 يوماً وتنتظرك");
  assert.equal(renderTemplate("({days})", { days: 15 }), "(15)", "alone it is the number he asked for");
  assert.equal(renderTemplate("{days} أيامنا", { days: 2 }), "2 أيامنا", "another word is left as he wrote it");
  assert.equal(renderTemplate("منذ {days} يوم.", { days: 5 }), "منذ 5 أيام.");
  assert.match(renderTemplate(defaultPickupReminderTemplate, { name: "سارة", company: "الأمل", waybill: "1", days: 12 }), /منذ 12 يوماً وتنتظر/);
});

test("the preview speaks of a parcel of his that waits at its company, or of an example", () => {
  const now = Date.parse("2026-12-20T10:00:00Z"), o = (id: string, stage: string, at: string | null) => ({ id, order_no: 1, customer_name: "زبونة " + id, fulfillment_type: "shipping", status: "in_delivery", shipping_stage: stage, shipping_company_id: "c1", waybill_no: "W" + id, shipped_at: at, status_at: at }) as never;
  const names = { c1: "الأمل للشحن" };
  assert.deepEqual(sampleParcel([o("1", "in_transit", "2026-12-18T10:00:00Z"), o("2", "arrived", "2026-12-14T10:00:00Z")], names, now), { name: "زبونة 2", company: "الأمل للشحن", waybill: "W2", days: 6 });
  assert.deepEqual(sampleParcel([o("3", "awaiting_confirmation", null)], names, now), { name: "سارة", company: "الأمل للشحن", waybill: "AB12345", days: 8 });
});
