import { test } from "node:test";
import assert from "node:assert/strict";
import { draftChanges, undoChange } from "../../../packages/naturecare-ui/src/draft.ts";
import { prefFields, sectionOf } from "../src/domain/prefChanges.ts";
import { defaults } from "../src/domain/preferences.ts";
import { defaultLenses, parseLenses, serializeLenses } from "../src/domain/lens.ts";

test("captain preferences: nothing changed counts nothing", () => {
  assert.deepEqual(draftChanges(defaults, { ...defaults }, prefFields), []);
});

test("captain preferences read in Arabic, one row per change, in section order", () => {
  const draft = { ...defaults, theme: "night" as const, font: "large" as const, cardAddress: false, deliveryHold: "tap" as const, hideBalance: true };
  const changes = draftChanges(defaults, draft, prefFields);
  assert.deepEqual(changes.map((c) => `${c.label}: ${c.before} ← ${c.after}`), [
    "الثيم: أخضر NatureCare ← ليل عميق",
    "حجم النص: عادي ← كبير",
    "العنوان على البطاقة: ظاهر ← مخفي",
    "تأكيد التسليم: 3 ثوانٍ ← زر تأكيد",
    "إخفاء الرصيد على الشاشة: متوقف ← مفعّل",
  ]);
  assert.deepEqual(changes.map((c) => sectionOf(c.key)), ["look", "look", "cards", "delivery", "money"]);
});

test("a swipe confirmation reads as «اسحب للتأكيد» in the review", () => {
  const changes = draftChanges(defaults, { ...defaults, deliveryHold: "swipe" as const }, prefFields);
  assert.deepEqual(changes.map((c) => `${c.label}: ${c.before} ← ${c.after}`), ["تأكيد التسليم: 3 ثوانٍ ← اسحب للتأكيد"]);
});

test("each order state's lens is its own change, and undoing one keeps the others", () => {
  const lenses = { ...defaultLenses, assigned: { group: !defaultLenses.assigned.group, sort: "amount" as const }, done: { ...defaultLenses.done, group: !defaultLenses.done.group } };
  const draft = { ...defaults, lenses: serializeLenses(lenses) };
  const changes = draftChanges(defaults, draft, prefFields);
  assert.deepEqual(changes.map((c) => c.key), ["lens:assigned", "lens:done"]);
  assert.match(changes[0].after, /^الأعلى تحصيلاً/);
  assert.equal(sectionOf("lens:done"), "orders");
  const undone = undoChange(draft, defaults, prefFields, "lens:assigned");
  assert.deepEqual(parseLenses(undone.lenses).assigned, defaultLenses.assigned);
  assert.deepEqual(draftChanges(defaults, undone, prefFields).map((c) => c.key), ["lens:done"]);
});

test("the bottom bar reads as its tab names; undo takes one field back", () => {
  const draft = { ...defaults, navTabs: "home,orders,withdrawals,account", navPlus: !defaults.navPlus };
  const changes = draftChanges(defaults, draft, prefFields);
  assert.deepEqual(changes.map((c) => c.key), ["navTabs", "navPlus"]);
  assert.equal(changes[0].after, "الجولة، الطلبات، القبض، حسابي");
  assert.deepEqual(draftChanges(defaults, undoChange(draft, defaults, prefFields, "navTabs"), prefFields).map((c) => c.key), ["navPlus"]);
});

test("the volume key as the scan trigger is on by default, and turning it off reads in Arabic under «التسليم»", () => {
  assert.equal(defaults.scanVolumeKey, true);
  const changes = draftChanges(defaults, { ...defaults, scanVolumeKey: false }, prefFields);
  assert.deepEqual(changes.map((c) => `${c.label}: ${c.before} ← ${c.after}`), ["زر الصوت يمسح الباركود: مفعّل ← متوقف"]);
  assert.equal(sectionOf("scanVolumeKey"), "delivery");
});
