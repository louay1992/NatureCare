import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import {
  DEFAULT_PLACE,
  focusPlace,
  noticePlace,
  openingPlace,
  plusPlaceKey,
  readPlace,
  type PlusPlace,
} from "../src/live/plus/place.ts";

test("NatureCare Plus remembers the last place per account, and another account never reads it", () => {
  // The vault keys values by name; two accounts on one phone keep two places.
  const store = new Map<string, unknown>();
  store.set(plusPlaceKey("account-a"), { tab: "goals", section: "claims" });
  assert.notEqual(plusPlaceKey("account-a"), plusPlaceKey("account-b"));
  assert.deepEqual(readPlace(store.get(plusPlaceKey("account-a"))), { tab: "goals", section: "claims" });
  assert.equal(readPlace(store.get(plusPlaceKey("account-b"))), null, "a new account starts fresh");
  assert.deepEqual(openingPlace(null, readPlace(store.get(plusPlaceKey("account-b")))), DEFAULT_PLACE, "on «مكافآتي» › the store");
  // Logout removes the key: the next sign-in of the same account starts fresh too.
  store.delete(plusPlaceKey("account-a"));
  assert.equal(readPlace(store.get(plusPlaceKey("account-a"))), null);
});

test("a remembered place is read defensively: an unknown tab is nothing, an unknown section is the store", () => {
  assert.equal(readPlace(null), null);
  assert.equal(readPlace("goals"), null);
  assert.equal(readPlace({ tab: "club" }), null);
  assert.deepEqual(readPlace({ tab: "invest" }), { tab: "invest", section: "store" });
  assert.deepEqual(readPlace({ tab: "ads", section: "claims" }), { tab: "rewards", section: "claims" });
  assert.deepEqual(readPlace({ tab: "rewards", section: "garden" }), { tab: "rewards", section: "store" });
  assert.deepEqual(readPlace({ tab: "rewards", section: "level" }), { tab: "rewards", section: "level" });
  assert.deepEqual(readPlace({ tab: "rewards", section: "history" }), { tab: "rewards", section: "history" });
});

test("an explicit destination wins over the remembered place", () => {
  const saved: PlusPlace = { tab: "invest", section: "history" };
  // No destination: where she last was.
  assert.deepEqual(openingPlace(undefined, saved), saved);
  // The tier push (with or without a tier to celebrate) and «رتبتي»: «أهدافي», keeping her section for «مكافآتي» later.
  assert.deepEqual(openingPlace({ tab: "rewards", section: "level", celebrate: 2 }, saved), { tab: "rewards", section: "level" });
  assert.deepEqual(openingPlace({ tab: "goals" }, saved), { tab: "goals", section: "history" });
  assert.deepEqual(openingPlace({ tab: "invest" }, saved), { tab: "invest", section: "history" });
  assert.deepEqual(openingPlace({ tab: "goals" }, null), { tab: "goals", section: "store" });
  // A reward request, a voucher: that section of «مكافآتي».
  assert.deepEqual(openingPlace({ tab: "rewards", section: "claims", claimNo: 41 }, saved), { tab: "rewards", section: "claims" });
  assert.deepEqual(openingPlace({ tab: "rewards", section: "vouchers" }, { tab: "goals", section: "claims" }), { tab: "rewards", section: "vouchers" });
  // A shortcut to «مكافآتي» without a section opens the store, not an unrelated list she left earlier.
  assert.deepEqual(openingPlace({ tab: "rewards" }, { tab: "goals", section: "history" }), { tab: "rewards", section: "store" });
  // A destination arriving while Plus is open moves from where she is.
  assert.deepEqual(focusPlace({ tab: "goals" }, { tab: "rewards", section: "vouchers" }), { tab: "goals", section: "vouchers" });
});

test("in-app points notices open the right place of Plus, from the titles the server writes", () => {
  // A new level opens «مكافآتي» › «مستواي», where the level card and the garden live now.
  assert.deepEqual(noticePlace({ kind: "points", title: "أزهر مستوى جديد" }), { tab: "rewards", section: "level" });
  assert.deepEqual(noticePlace({ kind: "points", title: "تحديث جائزتك #41" }), { tab: "rewards", section: "claims", claimNo: 41 });
  assert.deepEqual(noticePlace({ kind: "points", title: "استبدال النقاط" }), { tab: "rewards", section: "claims" });
  assert.deepEqual(noticePlace({ kind: "points", title: "تحديث طلب الجائزة" }), { tab: "rewards", section: "claims" });
  assert.deepEqual(noticePlace({ kind: "points", title: "مبارك إنجاز التحدي" }), { tab: "rewards", section: "claims" });
  for (const title of ["حصلتِ على قسيمة", "استُخدمت قسيمتك", "أُلغيت قسيمة", "مُدّدت صلاحية قسيمتك"])
    assert.deepEqual(noticePlace({ kind: "points", title }), { tab: "rewards", section: "vouchers" }, title);
  assert.deepEqual(noticePlace({ kind: "points", title: "تعديل على نقاطك" }), { tab: "rewards", section: "history" });
  assert.deepEqual(noticePlace({ kind: "points", title: "استفيدي من نقاطك" }), { tab: "rewards", section: "store" });
  assert.deepEqual(noticePlace({ kind: "points", title: "عادت جائزتك المفضلة" }), { tab: "rewards", section: "store" });
  // Unknown titles open where she last was; other kinds are not Plus at all.
  assert.equal(noticePlace({ kind: "points", title: "نقاط ستنتهي قريباً" }), null);
  assert.equal(noticePlace({ kind: "points", title: "تحديث جائزتك #0" }), null);
  assert.equal(noticePlace({ kind: "order", title: "أزهر مستوى جديد" }), null);
});

test("every notice title Plus recognises is one the server really writes", () => {
  const dir = new URL("../../../supabase/migrations/", import.meta.url);
  const sql = readdirSync(dir).filter((f) => f.endsWith(".sql")).map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");
  for (const title of ["أزهر مستوى جديد", "استبدال النقاط", "تحديث طلب الجائزة", "مبارك إنجاز التحدي", "حصلتِ على قسيمة", "استُخدمت قسيمتك",
    "أُلغيت قسيمة", "مُدّدت صلاحية قسيمتك", "تعديل على نقاطك", "استفيدي من نقاطك", "عادت جائزتك المفضلة"])
    assert.ok(sql.includes(`'points','${title}'`), `a migration writes «${title}»`);
  assert.ok(sql.includes("'points','تحديث جائزتك #'||"), "the reward request notice carries its number");
});

test("hidden amounts never leak through a reward's name, a goal's prize or a history line", async () => {
  const { maskMoney, rewardLabel } = await import("../src/live/storefront/club.ts");
  assert.equal(rewardLabel("رصيد 25,000 ل.س", "cash", true), "رصيد للمحفظة");
  assert.equal(rewardLabel("رصيد 25,000 ل.س", "cash", false), "رصيد 25,000 ل.س");
  assert.equal(rewardLabel("قسيمة شراء بقيمة 10,000 ل.س", "gift", true), "قسيمة شراء بقيمة •••• ل.س");
  assert.equal(rewardLabel("مجموعة العناية", "product", true), "مجموعة العناية");
  assert.equal(maskMoney("قسيمة 25,000 ل.س تُضاف إلى الرصيد", true), "قسيمة •••• ل.س تُضاف إلى الرصيد");
  assert.equal(maskMoney("جائزة ٢٥٬٠٠٠ ل.س", true), "جائزة •••• ل.س");
  assert.equal(maskMoney("نقاط طلب 103", true), "نقاط طلب 103", "numbers that are not money stay");
});

test("ready vouchers are counted in Arabic, with the dual", async () => {
  const { readyVouchersLine } = await import("../src/live/storefront/vouchers.ts");
  assert.equal(readyVouchersLine(0), "");
  assert.equal(readyVouchersLine(1), "قسيمة جاهزة للاستخدام");
  assert.equal(readyVouchersLine(2), "قسيمتان جاهزتان للاستخدام");
  assert.equal(readyVouchersLine(3), "3 قسائم جاهزة للاستخدام");
  assert.equal(readyVouchersLine(11), "11 قسيمة جاهزة للاستخدام");
  assert.equal(readyVouchersLine(2, ""), "قسيمتان جاهزتان");
});

test("the hidden-amounts mask catches every way an admin writes money, and nothing else", async () => {
  const { maskMoney } = await import("../src/live/storefront/club.ts");
  const masked = (text: string) => maskMoney(text, true);
  for (const [text, want] of [
    ["25,000 ليرة", "•••• ل.س"], ["25,000 ليرات", "•••• ل.س"], ["جائزة 50 ألف ليرة سورية", "جائزة •••• ل.س"], ["25,000 ليرةً", "•••• ل.س"],
    ["ل.س 25,000", "•••• ل.س"], ["SYP 25,000", "•••• ل.س"], ["S.P. 5000", "•••• ل.س"],
    ["25,000 ل. س", "•••• ل.س"], ["25,000 ل س", "•••• ل.س"], ["25000 SYP", "•••• ل.س"],
    ["25 ألف", "•••• ل.س"], ["1.5 مليون ليرة", "•••• ل.س"], ["٢٥٬٠٠٠ ل.س", "•••• ل.س"], ["25 000 ل.س", "•••• ل.س"],
    ["قسيمة 25,000 ل.س تُضاف إلى الرصيد", "قسيمة •••• ل.س تُضاف إلى الرصيد"],
    ["طلب 104 بقيمة 86,000 ل.س", "طلب 104 بقيمة •••• ل.س"],
  ]) assert.equal(masked(text), want, text);
  // Points, order numbers, dates and words that merely contain «لس» stay as they are.
  for (const text of ["130 نقطة", "طلب #42", "تحديث جائزتك #42", "2 كانون الأول 2026", "2026/12/03", "نقاط طلب 103", "مجلس 5 أعضاء", "3 لسنة", "بقيت 3 قطع فقط"])
    assert.equal(masked(text), text, text);
  assert.equal(maskMoney("25,000 ليرة", false), "25,000 ليرة", "shown amounts are untouched");
});
