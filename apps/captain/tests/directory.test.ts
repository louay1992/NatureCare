import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesEntry } from "../src/domain/directory.ts";

test("Arabic directory search recognises settings and actions by title or detail",()=>{
  assert.equal(matchesEntry("اعاده", "إِعَادَة الضبط"),true);
  assert.equal(matchesEntry("تحديث التنبيهات", "التنبيهات والتحديث", "فحص الاتصال"),true);
  assert.equal(matchesEntry(" الرصيد  ", "الحساب", "حماية الرصيد"),true);
  assert.equal(matchesEntry("واتساب شحن", "رسائل واتساب", undefined),false);
  assert.equal(matchesEntry(" ", "الحركات"),true);
});
