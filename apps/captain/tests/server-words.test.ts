import assert from "node:assert/strict";
import { test } from "node:test";
import { inOurWords, readable } from "../src/domain/server-words.ts";

test("what the server says of a fast delivery is said in the app's own words", () => {
  assert.equal(inOurWords("⚡ Express · طلب مستعجل #3051"), "توصيل سريع، الطلب 3051");
  assert.equal(inOurWords("لم يُقبل طلب Express أو انتهت مهلة الانطلاق"), "انتهت مهلة الانطلاق قبل أن يُحفظ. القرار للإدارة.");
  assert.equal(inOurWords("تغيّر عرض Express. راجع السعر والتوفر"), "تغيّر عرض التوصيل السريع. راجع السعر والتوفر");
  assert.equal(inOurWords("وافق الزبون على الترقية إلى Express على حسابه"), "وافق الزبون على الترقية إلى التوصيل السريع على حسابه");
});

test("everything else is left as it was written", () => {
  for (const text of ["تعذّر تنفيذ العملية", "طلب جديد #3051", "", "EXPRESSO 250 غ"]) assert.equal(inOurWords(text), text);
});

test("a sentence of the machine never reaches him", () => {
  assert.equal(readable("هذا الطلب ليس معك"), "هذا الطلب ليس معك");
  assert.equal(readable("الطلب 3051 في PDF"), "الطلب 3051 في PDF");
  for (const text of ["Could not find the function public.captain_ledger(p_from) in the schema cache", "duplicate key value violates unique constraint \"orders_pkey\"", "x", "", "409"]) assert.equal(readable(text), "", text);
});
