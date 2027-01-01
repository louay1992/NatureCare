import { test } from "node:test";
import assert from "node:assert/strict";
import { addRow, bandTitle, draftChanged, draftFromTiers, feeFor, parseAmount, removeRow, rowFrom, sameTiers, tierSummary, tiersFromDraft } from "../src/domain/shipping-fees.ts";

const tiers = [{ from: 0, to: 100000, fee: 1500 }, { from: 100001, to: 250000, fee: 3500 }, { from: 250001, to: null, fee: 5000 }];

test("amounts accept Arabic digits and thousands separators", () => {
  assert.equal(parseAmount("١٠٠٬٠٠٠"), 100000);
  assert.equal(parseAmount("100,000"), 100000);
  assert.equal(parseAmount(" 1500 "), 1500);
  assert.ok(Number.isNaN(parseAmount("")));
  assert.ok(Number.isNaN(parseAmount("abc")));
  assert.ok(Number.isNaN(parseAmount("-5")));
});

test("each band starts right after the previous one ends", () => {
  const rows = draftFromTiers(tiers);
  assert.deepEqual(rows.map((_, i) => rowFrom(rows, i)), [0, 100001, 250001]);
  assert.deepEqual(rows.map((r) => [r.to, r.fee]), [["100,000", "1,500"], ["250,000", "3,500"], ["", "5,000"]]);
});

test("a valid draft becomes the server's band list", () => {
  const { tiers: out, issues } = tiersFromDraft(draftFromTiers(tiers));
  assert.deepEqual(issues, []);
  assert.deepEqual(out, tiers);
  assert.ok(sameTiers(out, tiers));
});

test("the errors sit on the field that caused them", () => {
  const { issues } = tiersFromDraft([{ key: "a", to: "", fee: "1500" }, { key: "b", to: "", fee: "x" }]);
  assert.deepEqual(issues, [
    { row: 0, field: "to", message: "اكتب نهاية هذه الشريحة. الأخيرة وحدها تبقى مفتوحة" },
    { row: 1, field: "fee", message: "اكتب رسوم التحصيل" },
  ]);
  assert.deepEqual(tiersFromDraft([{ key: "a", to: "100", fee: "5" }, { key: "b", to: "50", fee: "6" }]).issues,
    [{ row: 1, field: "to", message: "النهاية يجب أن تزيد على 100" }]);
});

test("adding closes the open band; removing joins its range into the next", () => {
  let rows = draftFromTiers([{ from: 0, to: null, fee: 1500 }]);
  rows = addRow(rows);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].to, "", "the captain types where the first band now ends");
  rows = removeRow(rows, 0);
  assert.equal(rows.length, 1);
  assert.equal(rowFrom(rows, 0), 0, "the remaining band starts from 0 again");
  assert.equal(addRow(draftFromTiers([])).length, 1, "an empty list starts with one band");
});

test("the fee of an amount, and a short summary", () => {
  assert.equal(feeFor(tiers, 0), 1500);
  assert.equal(feeFor(tiers, 100000), 1500);
  assert.equal(feeFor(tiers, 100000.5), 1500);
  assert.equal(feeFor(tiers, 100001), 3500);
  assert.equal(feeFor(tiers, 9_000_000), 5000);
  assert.equal(feeFor([{ from: 0, to: 100, fee: 5 }], 500), null, "no band covers it");
  assert.equal(tierSummary(tiers), "3 شرائح، من 1,500 إلى 5,000");
  assert.equal(tierSummary([{ from: 0, to: null, fee: 2000 }]), "شريحة واحدة، 2,000 لكل طلب");
  assert.equal(tierSummary([{ from: 0, to: 10, fee: 1 }, { from: 11, to: null, fee: 2 }]), "شريحتان، من 1 إلى 2");
  assert.equal(tierSummary([]), "لم تُحدَّد بعد");
});

test("a band is called by what it covers", () => {
  const rows = draftFromTiers(tiers);
  assert.deepEqual(rows.map((_, i) => bandTitle(rows, i)), ["من البداية", "فوق 100,000", "فوق 250,000"]);
  assert.equal(bandTitle(draftFromTiers([{ from: 0, to: null, fee: 5 }]), 0), "كل المبالغ");
  assert.equal(bandTitle(draftFromTiers([{ from: 0, to: 500, fee: 5 }]), 0), "من البداية");
  assert.equal(bandTitle([{ key: "a", to: "", fee: "5" }, { key: "b", to: "", fee: "6" }], 1), "فوق الشريحة السابقة");
});

test("a draft counts as a change only when saving it would change something", () => {
  assert.equal(draftChanged(draftFromTiers(tiers), tiers), false);
  assert.equal(draftChanged([{ key: "a", to: "", fee: "" }], []), false, "an empty band of a company without fees");
  assert.equal(draftChanged([{ key: "a", to: "", fee: "9" }], []), true);
  assert.equal(draftChanged(addRow(draftFromTiers(tiers)), tiers), true);
  assert.equal(draftChanged([{ key: "a", to: "100,000", fee: "1500" }, { key: "b", to: "250000", fee: "3,500" }, { key: "c", to: "", fee: "5000" }], tiers), false, "the same amounts written another way");
  assert.equal(draftChanged([{ key: "a", to: "100,000", fee: "" }, { key: "b", to: "250000", fee: "3,500" }, { key: "c", to: "", fee: "5000" }], tiers), true, "a fee he wiped");
});
