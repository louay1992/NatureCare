import { test } from "node:test";
import assert from "node:assert/strict";
import { draftChanges, undoChange } from "../../../packages/naturecare-ui/src/draft.ts";
import { prefFields, sectionOf } from "../src/domain/prefChanges.ts";
import { defaults, normalizePreferences } from "../src/domain/preferences.ts";
import { defaultLenses, parseLenses, serializeLenses } from "../src/domain/lens.ts";

test("captain preferences: nothing changed counts nothing", () => {
  assert.deepEqual(draftChanges(defaults, { ...defaults }, prefFields), []);
});

test("captain preferences read in Arabic, one row per change, in section order", () => {
  const draft = { ...defaults, theme: "night" as const, font: "large" as const, cardAddress: false, deliveryHold: "tap" as const, hideBalance: true };
  const changes = draftChanges(defaults, draft, prefFields);
  assert.deepEqual(changes.map((c) => `${c.label}: ${c.before} ← ${c.after}`), [
    "ألوان التطبيق: الأخضر ← الليل",
    "حجم النص: عادي ← كبير",
    "العنوان على البطاقة: نعم ← لا",
    "تأكيد التسليم: 3 ثوانٍ ← لمسة واحدة",
    "إخفاء المبالغ على الشاشة: لا ← نعم",
  ]);
  assert.deepEqual(changes.map((c) => sectionOf(c.key)), ["look", "look", "cards", "delivery", "money"]);
});

test("a swipe confirmation reads as «سحب المقبض» in the review", () => {
  const changes = draftChanges(defaults, { ...defaults, deliveryHold: "swipe" as const }, prefFields);
  assert.deepEqual(changes.map((c) => `${c.label}: ${c.before} ← ${c.after}`), ["تأكيد التسليم: 3 ثوانٍ ← سحب المقبض"]);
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
  assert.deepEqual(changes.map((c) => `${c.label}: ${c.before} ← ${c.after}`), ["زر الصوت يمسح الباركود: نعم ← لا"]);
  assert.equal(sectionOf("scanVolumeKey"), "delivery");
});

test("the packing bubble is gone: its side is no setting any more, and an older saved file still opens", () => {
  assert.equal(normalizePreferences({ basketSide: "right", basketView: "progress" }).basketSide, "right");
  assert.equal(sectionOf("basketSide"), undefined);
  assert.deepEqual(draftChanges(defaults, { ...defaults, basketSide: "right" as const }, prefFields), []);
});

test("the packing by product has two shapes; the third one of older files is the list", () => {
  const older = { ...defaults, basketView: "progress" as const };
  assert.deepEqual(draftChanges(older, { ...older, basketView: "list" as const }, prefFields), []);
  const changes = draftChanges(older, { ...older, basketView: "tiles" as const }, prefFields);
  assert.deepEqual(changes.map((c) => `${c.label}: ${c.before} ← ${c.after}`), ["شكل «حسب الصنف» في التجهيز: قائمة ← بطاقات"]);
  assert.equal(undoChange({ ...older, basketView: "tiles" as const }, older, prefFields, "basketView").basketView, "progress");
  assert.deepEqual(draftChanges(defaults, { ...defaults, basketCount: "units" as const }, prefFields).map((c) => c.label), ["ماذا يعدّ رقم كل كيس"]);
});
