// «الإعدادات»: one directory of sections, one search over every setting, and what goes back to its origin by section.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { findSettings, resettable, resetTo, sectionNow, sections, settings } from "../src/domain/settings.ts";
import { prefFields, sectionOf } from "../src/domain/prefChanges.ts";
import { defaults, type Preferences } from "../src/domain/preferences.ts";
import { defaultLenses, serializeLenses } from "../src/domain/lens.ts";

test("every preference that can change is in a section of the directory and is found by a search", () => {
  const listed = new Set(settings.flatMap((s) => s.keys));
  for (const f of prefFields) {
    assert.ok(sections[f.section], f.key + " has a section");
    // His own order by hand is made in the lists, not in the settings: it only comes back to its origin here.
    if (["manualOrders", "areaOrder"].includes(f.key)) continue;
    const key = f.key.startsWith("lens:") ? "lenses" : f.key;
    assert.ok(listed.has(key), key + " is found by the search");
    assert.equal(settings.find((s) => s.keys.includes(key))!.section, f.section, key + " stands in the same section");
  }
});
test("a search gives the control itself, once, and the pages that answer it", () => {
  const find = (q: string, can = {}) => findSettings(q, { shipping: true, messages: true, lock: true, ...can });
  assert.deepEqual(find("خط").blocks.map((b) => b.id), ["font"]);
  assert.deepEqual(find("الاهتزاز").blocks.map((b) => b.id), ["haptics"]);
  assert.deepEqual(find("سحب").blocks.map((b) => b.id), ["swipe", "reorder", "hold"]);
  assert.deepEqual(find("ربح").blocks.map((b) => b.id), ["profit"]);
  assert.deepEqual(find("بصمة").blocks.map((b) => b.id), ["lock"]);
  assert.deepEqual(find("بصمة", { lock: false }).blocks, []);
  assert.deepEqual(find("واتساب", { messages: false }).blocks.map((b) => b.id), ["quick"]);
  assert.ok(find("اشعارات").ways.some((w) => w.id === "diagnostics"));
  assert.ok(find("خروج").ways.some((w) => w.id === "sign-out"));
  assert.ok(find("بوليصة").ways.some((w) => w.id === "shipping"));
  assert.ok(!find("بوليصة", { shipping: false }).ways.length);
  assert.deepEqual(find("كلمة لا وجود لها"), { blocks: [], ways: [] });
  assert.ok(find("ال").blocks.length <= 5);
});
test("each section says in one line how it stands now", () => {
  assert.equal(sectionNow("look", defaults), "الأخضر، نص عادي");
  assert.equal(sectionNow("touch", { ...defaults, motion: "reduced", haptics: false }), "الحركة مخففة، الاهتزاز متوقف");
  assert.equal(sectionNow("cards", { ...defaults, cardDensity: "dense", swipeOrder: false }), "كشف، السحب متوقف");
  assert.equal(sectionNow("orders", defaults), "قيد التوصيل: ترتيب الجولة");
  assert.equal(sectionNow("delivery", { ...defaults, deliveryHold: "swipe" }), "تأكيد التسليم: سحب المقبض");
  assert.equal(sectionNow("sale", defaults), "بسعر الإدارة، بلا ربح");
  assert.equal(sectionNow("sale", { ...defaults, privateProfit: true }), "ربحك تكتبه بيدك");
  assert.equal(sectionNow("sale", { ...defaults, privateProfit: true, saleMargin: "5" }), "ربحك ⁦5%⁩");
  assert.equal(sectionNow("nav", { ...defaults, home: "orders" }), "يبدأ على «الطلبات»");
  assert.equal(sectionNow("money", { ...defaults, hideBalance: true }, { lock: true }), "المبالغ مخفية، البصمة مفعّلة");
  assert.equal(sectionNow("money", defaults), "المبالغ ظاهرة");
});
test("only the sections that left their origin can go back to it, and the others keep what he chose", () => {
  assert.deepEqual(resettable(defaults), []);
  const draft: Preferences = { ...defaults, theme: "night", font: "large", deliveryHold: "tap", manualOrders: "assigned=o1,o2", lenses: serializeLenses({ ...defaultLenses, done: { group: true, sort: "amount" } }) };
  assert.deepEqual(resettable(draft).map((s) => [s.section, s.names.length]), [["orders", 2], ["delivery", 1], ["look", 2]]);
  const back = resetTo(draft, ["look", "orders"]);
  assert.equal(back.theme, defaults.theme);
  assert.equal(back.font, defaults.font);
  assert.equal(back.manualOrders, "");
  assert.equal(back.lenses, defaults.lenses);
  assert.equal(back.deliveryHold, "tap");
});
test("his private profit off takes «أرباحي» out of the bar with it", () => {
  const draft: Preferences = { ...defaults, privateProfit: true, navTabs: "home,orders,profits,account" };
  assert.equal(resetTo(draft, ["sale"]).navTabs, "home,orders,account,stock");
  assert.equal(sectionOf("motion"), "touch");
});

// A choice he makes and that changes nothing is worse than none: each one is read by a screen, not only by the settings that show it.
test("every choice of the settings changes something outside them", () => {
  const root = path.join(import.meta.dirname, "../src"), own = /(?:domain\/(?:preferences|settings|prefChanges)\.ts|ui\/(?:SettingBlocks|SettingDesk|Preferences|NavEditor)\.tsx)$/;
  const rest = fs.readdirSync(root, { recursive: true, encoding: "utf8" }).filter((name) => /\.tsx?$/.test(name) && !own.test(name.split(path.sep).join("/"))).map((name) => fs.readFileSync(path.join(root, name), "utf8")).join("\n");
  assert.deepEqual(Object.keys(defaults).filter((key) => !new RegExp(`(?:prefs|preferences|rule|before|v)\\??\\.${key}\\b`).test(rest)), []);
});
