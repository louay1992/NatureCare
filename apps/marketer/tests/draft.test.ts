import assert from "node:assert/strict";
import test from "node:test";
import { changesCount, draftChanges, draftErrorMessage, draftProblem, fieldChanged, sameSet, sameValue, undoChange, type DraftField }
  from "../../../packages/naturecare-ui/src/draft.ts";
import { accountCardFields, appearanceFields, clubFields, clubPayload, clubPrefs, homeCardFields, storefrontFields, type HomeCardsDraft }
  from "../src/live/storefront/draftFields.ts";
import { readStorefrontOptions } from "../src/live/storefront/preferences.ts";
import { readAccountCard } from "../src/live/storefront/accountCard.ts";
import { defaultAppearance } from "../src/design/appearance.ts";

type Sample = { name: string; tags: string[]; size: number };
const fields: DraftField<Sample>[] = [
  { key: "name", label: "الاسم", show: (v) => v.name },
  { key: "tags", label: "الوسوم", compare: "set", show: (v) => v.tags.join("، ") || "لا شيء" },
  { key: "size", label: "الحجم", show: (v) => String(v.size) },
];
const applied: Sample = { name: "أ", tags: ["x", "y"], size: 1 };

test("the count wording is shared by every bar", () => {
  assert.deepEqual([1, 2, 3, 10, 11, 25].map(changesCount), ["تغيير واحد", "تغييران", "3 تغييرات", "10 تغييرات", "11 تغييراً", "25 تغييراً"]);
});

test("values compare deeply; sets compare without order", () => {
  assert.ok(sameValue({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }));
  assert.ok(sameValue({ a: 1, b: undefined }, { a: 1 }), "a missing key and an undefined one are the same choice");
  assert.ok(!sameValue([1, 2], [2, 1]));
  assert.ok(sameSet(["x", "y"], ["y", "x"]));
  assert.ok(!sameSet(["x", "x"], ["x", "y"]), "duplicates count");
  assert.ok(!sameSet(["x"], ["x", "y"]));
});

test("nothing changed counts nothing; each changed field counts once, in field order", () => {
  assert.deepEqual(draftChanges(applied, { ...applied }, fields), []);
  // Turning a tag off and on again reorders it: not a change.
  assert.deepEqual(draftChanges(applied, { ...applied, tags: ["y", "x"] }, fields), []);
  const changes = draftChanges(applied, { name: "ب", tags: ["x"], size: 2 }, fields);
  assert.equal(changes.length, 3);
  assert.deepEqual(changes[0], { key: "name", label: "الاسم", before: "أ", after: "ب" });
  assert.deepEqual(changes.map((c) => c.key), ["name", "tags", "size"]);
});

test("undo takes back one change and keeps the others; discarding is every undo", () => {
  const draft = { name: "ب", tags: ["x"], size: 2 };
  const undone = undoChange(draft, applied, fields, "tags");
  assert.deepEqual(undone, { name: "ب", tags: ["x", "y"], size: 2 });
  assert.deepEqual(draftChanges(applied, undone, fields).map((c) => c.key), ["name", "size"]);
  assert.equal(undoChange(draft, applied, fields, "missing"), draft, "an unknown key leaves the draft");
  const all = ["name", "tags", "size"].reduce((d, key) => undoChange(d, applied, fields, key), draft);
  assert.deepEqual(draftChanges(applied, all, fields), []);
});

test("a save failure shows her words, never a technical message", () => {
  assert.equal(draftErrorMessage(draftProblem("حدّدي الهدف."), "تعذّر الحفظ."), "حدّدي الهدف.");
  assert.equal(draftErrorMessage(new Error("QuotaExceededError"), "تعذّر الحفظ."), "تعذّر الحفظ.");
  assert.equal(draftErrorMessage(undefined, "تعذّر الحفظ."), "تعذّر الحفظ.");
});

test("appearance reads as theme, text size and corners", () => {
  const changes = draftChanges(defaultAppearance, { ...defaultAppearance, theme: "night", textSize: "larger", corners: "crisp" }, appearanceFields);
  assert.deepEqual(changes.map((c) => `${c.label}: ${c.before} ← ${c.after}`),
    ["الألوان: ناتشر كير ← ليلي", "حجم النص: عادي ← أكبر", "الحواف: هادئة ← حادة"]);
});

test("display preferences: tasks are a set, the fixed pickup area is named, untouched options are not counted", () => {
  const areas = [{ id: "mezzeh", name: "المزة", province_id: "dam" }] as never;
  const list = storefrontFields(areas);
  const current = readStorefrontOptions();
  assert.deepEqual(draftChanges(current, { ...current, homeTaskKinds: [...current.homeTaskKinds].reverse() }, list), []);
  const draft = { ...current, pausePromotions: true, haptics: false, pickup: { mode: "fixed" as const, area: "mezzeh" },
    homeTaskKinds: current.homeTaskKinds.filter((k) => k !== "points"), accountCard: { ...current.accountCard, expected: true } };
  const changes = draftChanges(current, draft, list);
  assert.deepEqual(changes.map((c) => c.key), ["pausePromotions", "homeTaskKinds", "haptics", "pickup"], "the card editor's options are not in this sheet");
  assert.deepEqual(changes.map((c) => c.after), ["متوقف", "تسعير إضافات الكابتن، متابعة الطلبات، متابعة القبض", "متوقف", "منطقة ثابتة: المزة"]);
  assert.equal(changes[0].before, "مفعّل");
  assert.ok(!/ /.test(draftChanges(current, { ...current, priceDisplay: "piece" }, list)[0].after), "no hard spaces in the review");
});

test("display preferences: the rewards view reads as its option name, after the order cards", () => {
  const list = storefrontFields([]);
  const current = readStorefrontOptions();
  const changes = draftChanges(current, { ...current, rewardsLayout: "list", orderDensity: "detailed" }, list);
  assert.deepEqual(changes.map((c) => [c.label, c.before, c.after]), [["بطاقات الطلبات", "مختصرة", "تفصيلية"], ["طريقة عرض الجوائز", "بطاقات", "قائمة"]]);
});

test("account card: its style and each figure", () => {
  const card = readAccountCard();
  const changes = draftChanges(card, { ...card, style: "minimal", expected: true }, accountCardFields);
  assert.deepEqual(changes.map((c) => [c.label, c.before, c.after]), [["شكل البطاقة", "بطاقة الأرصدة", "مختصرة"], ["ربح الطلبات الجارية", "مخفي", "ظاهر"]]);
});

test("home cards: shown cards are a set, their order is its own change, and the goal reads as typed digits", () => {
  const current: HomeCardsDraft = { cards: ["tracking", "orders"], goal: "5", smart: true };
  assert.deepEqual(draftChanges(current, { cards: ["orders", "tracking"], goal: "٥", smart: true }, homeCardFields).map((c) => c.key), ["order"]);
  const added = draftChanges(current, { cards: ["tracking", "orders", "goal"], goal: "12", smart: true }, homeCardFields);
  assert.deepEqual(added.map((c) => c.key), ["cards", "goal"], "a new card is not also counted as a new order");
  assert.equal(added[1].after, "12 طلباً");
  assert.equal(draftChanges(current, { ...current, goal: "" }, homeCardFields)[0].after, "بلا هدف");
  const reordered = { cards: ["orders", "tracking"] as HomeCardsDraft["cards"], goal: "7", smart: true };
  assert.deepEqual(undoChange(reordered, current, homeCardFields, "order"), { cards: ["tracking", "orders"], goal: "7", smart: true });
  assert.ok(!fieldChanged(homeCardFields[2], current, { ...current, goal: " 05 " }));
  // «الأهم أولاً» is its own change, read as on or off.
  assert.deepEqual(draftChanges(current, { ...current, smart: false }, homeCardFields).map((c) => `${c.label}: ${c.after}`), ["الأهم أولاً: متوقف"]);
});

test("club preferences: server defaults, only the changed fields sent together", () => {
  assert.deepEqual(clubPrefs(undefined), { garden: "compact", expiry_reminders: true, account_target: false, remind_days: 7 });
  assert.deepEqual(clubPrefs({ garden: "hide", remind_days: 5 }), { garden: "hide", expiry_reminders: true, account_target: false, remind_days: 7 });
  const current = clubPrefs(null);
  const draft = { ...current, garden: "hide" as const, expiry_reminders: false, remind_days: 14 };
  assert.deepEqual(draftChanges(current, draft, clubFields).map((c) => `${c.label}: ${c.after}`),
    ["حديقة إنجازك: إخفاء الحديقة", "تنبيه انتهاء النقاط: متوقف", "موعد التنبيه: قبل 14 يوماً"]);
  assert.deepEqual(clubPayload(current, draft), { garden: "hide", expiry_reminders: false, remind_days: 14 });
  assert.deepEqual(clubPayload(current, current), {});
});
