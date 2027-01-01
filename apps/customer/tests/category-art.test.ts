import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { artPosition, artSlot, categoryLabel, homeCategories } from "../src/glass/categoryArt.ts";

const names = ["العناية بالفم والأسنان","الوقاية من الشمس","تنظيف البشرة وتقشيرها","سيرومات البشرة",
  "كريمات الوجه ومحيط العين","مجموعات البشرة","الشعر وفروة الرأس","المكياج والأظافر","العناية بالجسم",
  "المكمّلات الغذائية","إدارة الوزن","العناية الخاصة","الصحة والعافية"];
const items = names.map((name,i) => ({ name, id: String(i) }));

test("customer artwork covers all departments, shortcuts and unknown categories exactly once", () => {
  const slots = [...items, { id: "all", name: "" }, { id: "offers", name: "" }, { id: "next", name: "جديد" }].map(artSlot);
  assert.deepEqual(slots, [6,3,7,2,5,8,4,9,10,11,12,13,14,0,1,15]);
  assert.equal(new Set(slots.map(artPosition)).size, 16);
  assert.equal(artPosition(15), "100% 100%");
  const sheet = readFileSync(new URL("../public/v3/categories5.webp", import.meta.url));
  assert.equal(sheet.toString("ascii", 8, 12), "WEBP");
});
test("a seller rename, change of first product or stock never changes the illustration", () => {
  const serum = { id:"6b04658d-71d8-4771-a73e-befe070f56fb", name:"سيرومات البشرة" };
  const renamed = { ...serum, name:"عناية نور", count:2, image:"new-photo" };
  assert.equal(artSlot(renamed), artSlot(serum));
  assert.equal(categoryLabel(renamed.name), renamed.name);
  assert.equal(categoryLabel(serum.name), "السيرومات");
});
test("only the default rail is curated, not the grid or a seller-specific order", () => {
  const before = items.slice();
  assert.deepEqual(homeCategories(items, []).map(c=>artSlot(c)), [2,3,4,5,9,10,7,8,6,11,12,13,14]);
  assert.deepEqual(items, before);
  const manual = [...items].reverse();
  assert.deepEqual(homeCategories(manual, manual.map(c=>c.id)), manual);
  assert.deepEqual(homeCategories(manual, ["12"]), manual);
});
