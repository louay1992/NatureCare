// The supervisor's sentences read as Arabic does, and a figure never leaves its unit at a line end. From run 49079636370:
// the voucher receipt said «صالحة 7 يوماً» and broke «73 | ل.س» over two lines, and the deputy preview repeated the
// server's «تسري من 2026-12-14 10:28 … تبقى على 20.00%» under the app's own «تسري: الاثنين، 14 كانون الأول».
import assert from "node:assert/strict";
import test from "node:test";
import { VOUCHER_DAYS, voucherDaysLabel, voucherReceiptLine } from "../src/live/supervisor/voucher.ts";
import { deputyPreviewNote } from "../src/live/supervisor/ratePreview.ts";

const NBSP = " ";

test("voucher validity agrees with its number: 7 أيام, 14 يوماً, 30 يوماً", () => {
  assert.deepEqual(VOUCHER_DAYS.map(voucherDaysLabel), ["7 أيام", "14 يوماً", "30 يوماً"]);
  assert.equal(voucherDaysLabel(1), "يوم واحد");
  assert.equal(voucherDaysLabel(2), "يومان");
});

test("the voucher receipt reads «صالحة 7 أيام» and keeps each figure with «ل.س»", () => {
  const line = voucherReceiptLine({ amount: 12, valid_days: 7, before: 85, after: 73 });
  assert.match(line, /صالحة 7.أيام/);
  assert.doesNotMatch(line, /7 يوماً/);
  for (const n of ["12", "85", "73"]) assert.ok(line.includes(`${n}${NBSP}ل.س`), `${n} stays with its unit: ${JSON.stringify(line)}`);
  assert.match(voucherReceiptLine({ amount: 12, valid_days: 14, before: 85, after: 73 }), /صالحة 14.يوماً/);
});

test("the deputy preview names who receives the share on a promotion, and adds nothing the lines above already say on a rate change", () => {
  const promote = { member_id: "m1", name: "ريم", team: "فريق النور", rate: 20, effective_at: "2026-12-14T08:28:00Z", per_1000: 200, last_30_days: 60, last_30_days_share: 12, message: "من كل طلب لفريق فريق النور يُنشأ بعد 2026-12-14 10:28: 20% من حصتكِ تذهب إلى ريم" };
  assert.equal(deputyPreviewNote(promote), "20% من حصتكِ في الإشراف تذهب إلى ريم، من كل طلب لفريق النور يُنشأ بعد سريانها.");
  assert.equal(deputyPreviewNote({ ...promote, rate: 30, current_rate: "20.00" }), null, "the rate line, «تسري» and the paragraph above already say it");
  assert.equal(deputyPreviewNote({ ...promote, team: "النور" }), "20% من حصتكِ في الإشراف تذهب إلى ريم، من كل طلب لفريق النور يُنشأ بعد سريانها.");
});
