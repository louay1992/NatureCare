// «إيداعات المحفظة» on the captain's side: he takes cash from an investor for her investment wallet. The server
// (captain_invest_deposits, captain_confirm_invest_deposit, captain_decline_invest_deposit: contract section 4) decides
// everything; these rules only read what it sends, check what the captain typed before it is sent, and explain refusals.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  amountText, confirmOutcome, custodyChange, declineCheck, depositReversed, declineOutcome, declineReasons, depositChanges, depositCounts, depositEntry, depositFieldNames,
  depositLook, depositRefusal, depositTabs, depositWaiting, differenceWords, investNoticeKind, locateDeposit, openTotal, parseAmount, receiptOf,
  receiptShareText, receivedCheck, validDepositPage,
  type InvestDepositPage, type InvestDepositRow,
} from "../src/domain/invest-deposits.ts";
import { expectedFailure } from "../src/domain/errors.ts";

const row = (no: number, extra: Partial<InvestDepositRow> = {}): InvestDepositRow => ({
  id: "d" + no, deposit_no: no, reference: "NC-DEP-" + no, status: "pending", status_label: "بانتظار الاستلام", amount: 200000, currency: "ل.س",
  revision: 1, created_at: "2026-12-03T08:00:00Z", name: "ريم العلي", phone: "0933123456", area: "المزة", note: null,
  received: null, difference_reason: null, custody_before: null, custody_after: null, confirmed_at: null, decline_reason: null, ...extra,
});
const page = (rows: InvestDepositRow[], extra: Partial<InvestDepositPage> = {}): InvestDepositPage => ({
  custody: 350000, currency: "ل.س", counts: { open: rows.length, done: 3 }, total: rows.length, offset: 0, rows, ...extra,
});

test("wallet deposits: the page is taken only in the contract's shape, and unknown counts are never zero", () => {
  assert.ok(validDepositPage(page([row(31)])));
  assert.equal(validDepositPage(null), undefined);
  assert.equal(validDepositPage([]), undefined);
  assert.equal(validDepositPage({ rows: [], counts: {} }), undefined, "counts must carry open and done");
  assert.equal(validDepositPage({ custody: "x", currency: "ل.س", counts: { open: 0, done: 0 }, total: 0, offset: 0, rows: [] }), undefined, "custody is a number");
  assert.deepEqual(depositCounts(page([row(31), row(32)])), { open: 2, done: 3 });
  assert.equal(depositCounts(undefined), null);
  assert.equal(depositCounts(null), null);
  assert.deepEqual(depositTabs.map((t) => t.key), ["open", "done"]);
  assert.equal(depositTabs[0].label, "بانتظار الاستلام");
});

test("wallet deposits: the amount still to collect is shown only when every waiting request is on screen", () => {
  assert.equal(openTotal(page([row(31), row(32, { amount: 150000.5 })])), 350000.5);
  assert.equal(openTotal(page([row(31)], { total: 4 })), null, "a partial page never sums as the whole");
  assert.equal(openTotal(page([row(31, { status: "confirmed" })])), null, "only a page of waiting requests");
  assert.equal(openTotal(undefined), null);
  assert.equal(openTotal(page([])), 0);
});

test("wallet deposits: every state the server sends has the captain's label, a meaning and an icon", () => {
  assert.deepEqual(depositLook(row(1)), { label: "بانتظار الاستلام", tone: "info", icon: "hourglass" });
  assert.equal(depositLook(row(1, { status: "confirmed", status_label: "تم الاستلام" })).tone, "success");
  assert.equal(depositLook(row(1, { status: "declined", status_label: "تعذّر الاستلام" })).tone, "warning");
  assert.equal(depositLook(row(1, { status: "cancelled", status_label: "أُلغي الطلب" })).tone, "neutral");
  // The server's own word wins; a state this version does not know is shown with it, never hidden or guessed.
  assert.equal(depositLook(row(1, { status_label: "بانتظارك" })).label, "بانتظارك");
  assert.deepEqual(depositLook(row(1, { status: "reversed", status_label: "صُحّح الإيداع" })), { label: "صُحّح الإيداع", tone: "neutral", icon: "info" });
  assert.equal(depositLook(row(1, { status: "confirmed", status_label: "" })).label, "تم الاستلام");
  assert.equal(depositWaiting(row(1)), true);
  assert.equal(depositWaiting(row(1, { status: "confirmed" })), false);
});

test("wallet deposits: the typed amount is read as money (Arabic digits, separators, two decimals at most)", () => {
  assert.equal(parseAmount("200000"), 200000);
  assert.equal(parseAmount(" 200,000 "), 200000);
  assert.equal(parseAmount("٢٠٠٬٠٠٠"), 200000);
  assert.equal(parseAmount("۱۵۰۰۰۰"), 150000);
  assert.equal(parseAmount("150000.50"), 150000.5);
  assert.equal(parseAmount("150000٫5"), 150000.5);
  assert.equal(parseAmount(""), null);
  assert.equal(parseAmount("abc"), null);
  assert.equal(parseAmount("12.345"), null, "more than two decimals is not money");
  assert.equal(parseAmount("1.2.3"), null);
  assert.equal(parseAmount("-5"), null);
  assert.equal(amountText(200000), "200000");
  assert.equal(amountText(150000.5), "150000.5");
});

test("wallet deposits: the received amount defaults to the request; a difference needs a reason and is named clearly", () => {
  const same = receivedCheck(row(31), "200000", "");
  assert.deepEqual([same.ok, same.received, same.difference, same.direction, same.needsReason, same.error], [true, 200000, 0, "same", false, null]);
  const less = receivedCheck(row(31), "150000", "");
  assert.deepEqual([less.ok, less.received, less.difference, less.direction, less.needsReason, less.error], [false, 150000, -50000, "less", true, "reason"]);
  assert.match(less.message, /سبب الفرق/);
  const lessWhy = receivedCheck(row(31), "150000", "  دفعت ما معها الآن  ");
  assert.deepEqual([lessWhy.ok, lessWhy.reason, lessWhy.error], [true, "دفعت ما معها الآن", null]);
  // More than was asked is never recorded on this request (the server refuses it): said before it is sent, with the
  // way out, whatever reason was typed. One cent above counts.
  const more = receivedCheck(row(31), "٢٥٠٠٠٠", "أضافت خمسين ألفاً");
  assert.deepEqual([more.ok, more.received, more.difference, more.direction, more.error, more.reason], [false, 250000, 50000, "more", "more", null]);
  assert.equal(more.message, "المبلغ أكبر من المطلوب في الطلب. استلم المطلوب فقط؛ الزيادة تحتاج طلب إيداع جديداً من صاحبتها.");
  // Cents: 200000.10 − 200000 is exactly 0.1, never 0.09999999999.
  assert.deepEqual([receivedCheck(row(31), "200000.10", "x y z").difference, receivedCheck(row(31), "200000.01", "").error], [0.1, "more"]);
  assert.equal(receivedCheck(row(31, { amount: 0.3 }), "0.1", "سبب واضح").difference, -0.2);
  // A reason typed while the amounts match is not sent: the server takes a reason only for a difference.
  assert.equal(receivedCheck(row(31), "200000", "ملاحظة").reason, null);
  assert.deepEqual([receivedCheck(row(31), "", "").error, receivedCheck(row(31), "", "").ok], ["empty", false]);
  assert.equal(receivedCheck(row(31), "abc", "").error, "invalid");
  assert.equal(receivedCheck(row(31), "10.999", "").error, "invalid");
  const zero = receivedCheck(row(31), "0", "لم تدفع");
  assert.deepEqual([zero.ok, zero.error], [false, "zero"]);
  assert.match(zero.message, /تعذّر الاستلام/, "nothing received is a decline, not a deposit of zero");
  assert.equal(receivedCheck(row(31), "150000", "لا").error, "reason", "a reason is words, not a mark");
  assert.equal(receivedCheck(row(31), "150000", "س".repeat(301)).error, "reason_long");
});

test("wallet deposits: the difference is told in words with its direction", () => {
  assert.equal(differenceWords(-50000, "ل.س"), "أقل من المطلوب بـ 50,000 ل.س");
  assert.equal(differenceWords(50000.5, "ل.س"), "أكثر من المطلوب بـ 50,000.5 ل.س");
  assert.equal(differenceWords(0, "ل.س"), "مطابق للمبلغ المطلوب");
});

test("wallet deposits: custody goes up by what was received, once, and only the server's figures are shown", () => {
  const receipt = { id: "d31", deposit_no: 31, reference: "NC-DEP-31", name: "ريم العلي", requested: 200000, received: 150000, difference: -50000,
    difference_reason: "دفعت ما معها", currency: "ل.س", custody_before: 350000, custody_after: 500000, confirmed_at: "2026-12-03T09:00:00Z" };
  assert.deepEqual(custodyChange(receipt), { before: 350000, after: 500000, delta: 150000, direction: "up", matches: true });
  // The app never corrects the server: an odd pair is shown as sent and only flagged.
  assert.deepEqual(custodyChange({ ...receipt, custody_after: 550000 }), { before: 350000, after: 550000, delta: 200000, direction: "up", matches: false });
  assert.equal(custodyChange({ ...receipt, custody_before: 0.1, custody_after: 0.3, received: 0.2 }).delta, 0.2);
  assert.equal(custodyChange({ ...receipt, custody_before: 100, custody_after: 100, received: 0 }).direction, "none");
});

test("wallet deposits: only a receipt in the contract's shape is a confirmation", () => {
  const ok = confirmOutcome({ id: "d31", deposit_no: 31, reference: "NC-DEP-31", name: "ريم العلي", requested: 200000, received: 200000, difference: 0,
    difference_reason: null, currency: "ل.س", custody_before: 350000, custody_after: 550000, confirmed_at: "2026-12-03T09:00:00Z" });
  assert.equal(ok?.custody_after, 550000);
  assert.equal(confirmOutcome(null), null);
  assert.equal(confirmOutcome({}), null);
  assert.equal(confirmOutcome({ id: "d31", received: 200000 }), null, "no custody figures, no success");
  assert.equal(confirmOutcome({ id: "d31", deposit_no: 31, reference: "NC-DEP-31", name: "x", requested: 1, received: "abc", difference: 0, currency: "ل.س",
    custody_before: 1, custody_after: 2, confirmed_at: "2026-12-03T09:00:00Z" }), null);
});

test("wallet deposits: a confirmed row gives the same receipt again (a lost reply, or the done list)", () => {
  const done = row(31, { status: "confirmed", status_label: "تم الاستلام", received: 150000, difference_reason: "دفعت ما معها", custody_before: 350000,
    custody_after: 500000, confirmed_at: "2026-12-03T09:00:00Z", revision: 2 });
  assert.deepEqual(receiptOf(done), { id: "d31", deposit_no: 31, reference: "NC-DEP-31", name: "ريم العلي", requested: 200000, received: 150000, difference: -50000,
    difference_reason: "دفعت ما معها", currency: "ل.س", custody_before: 350000, custody_after: 500000, confirmed_at: "2026-12-03T09:00:00Z", reversed: false });
  assert.equal(receiptOf(row(31)), null, "a waiting request has no receipt");
  assert.equal(receiptOf(row(31, { status: "confirmed", received: 200000 })), null, "without the server's custody figures there is no receipt");
  assert.equal(receiptOf(undefined), null);
});

test("wallet deposits: only a `declined` answer is a recorded decline", () => {
  assert.equal(declineOutcome(row(31, { status: "declined", decline_reason: "لم ترد" }))?.decline_reason, "لم ترد");
  assert.equal(declineOutcome(row(31)), null);
  assert.equal(declineOutcome(null), null);
  assert.ok(declineReasons.length >= 3 && declineReasons.every((r) => r.length >= 3));
});

test("wallet deposits: a stale request names what changed", () => {
  const before = row(31);
  assert.deepEqual(depositChanges(before, { ...before, amount: 250000, phone: "0944000000", revision: 2 }), ["amount", "phone"]);
  assert.deepEqual(depositChanges(before, { ...before, revision: 2 }), []);
  assert.deepEqual(depositChanges(before, { ...before, note: "بعد العصر" }), ["note"]);
  assert.equal(depositFieldNames.amount, "المبلغ المطلوب");
  for (const k of ["amount", "name", "phone", "area", "note"]) assert.ok(depositFieldNames[k], k);
});

test("wallet deposits: refusals are explained in the captain's words with the step that fits", () => {
  // NC409 with the request still waiting: reload, show what changed, let him decide again.
  const stale = depositRefusal({ code: "NC409", message: "تغيّر طلب الإيداع" }, row(31, { revision: 2 }));
  assert.deepEqual([stale.kind, stale.retry], ["stale", "review"]);
  assert.match(stale.detail, /لم يُسجَّل/);
  // NC409 and the request is no longer waiting (the investor or the administration cancelled it, or it left him).
  const cancelled = depositRefusal({ code: "NC409", message: "تغيّر طلب الإيداع" }, row(31, { status: "cancelled", status_label: "أُلغي الطلب" }));
  assert.deepEqual([cancelled.kind, cancelled.retry], ["gone", "refresh"]);
  assert.match(cancelled.title, /أُلغي/);
  assert.match(cancelled.detail, /لا تستلم/);
  const moved = depositRefusal({ code: "NC409", message: "تغيّر طلب الإيداع" }, null);
  assert.deepEqual([moved.kind, moved.retry], ["gone", "refresh"]);
  assert.match(moved.title, /لم يعد/);
  const already = depositRefusal({ code: "NC409", message: "x" }, row(31, { status: "confirmed" }));
  assert.equal(already.kind, "gone");
  // NC403: the section or the cash channel was switched off, or he is not the one to take it.
  const off = depositRefusal({ code: "NC403", message: "إيداع النقد عبر الكابتن متوقف حالياً" });
  assert.deepEqual([off.kind, off.retry, off.detail], ["off", null, "إيداع النقد عبر الكابتن متوقف حالياً"]);
  // A lost reply: sending the same confirmation again is safe (the server returns the same receipt).
  const lost = depositRefusal({ message: "تعذّر الاتصال بالخادم", network: true });
  assert.deepEqual([lost.kind, lost.retry], ["network", "resend"]);
  assert.match(lost.detail, /مرتين/);
  assert.equal(depositRefusal({ message: "x", access: true }).kind, "access");
  // Any other refusal: the server's Arabic message, shown as text.
  const other = depositRefusal({ code: "P0001", message: "سبب الفرق مطلوب" });
  assert.deepEqual([other.kind, other.detail, other.retry], ["other", "سبب الفرق مطلوب", "review"]);
  assert.equal(depositRefusal({ message: "" }).detail, "حاول مرة أخرى بعد قليل.");
  // A decline is explained as a decline.
  assert.match(depositRefusal({ message: "تعذّر الاتصال بالخادم", network: true }, undefined, "decline").detail, /تعذّر الاستلام/);
  assert.match(depositRefusal({ code: "P0001", message: "" }, undefined, "decline").title, /تعذّر تسجيل/);
});

test("wallet deposits: stale and switched-off answers are expected outcomes, not faults to report", () => {
  assert.equal(expectedFailure({ code: "NC409", message: "تغيّر طلب الإيداع" }), true);
  assert.equal(expectedFailure({ code: "NC403", message: "القسم متوقف" }), true);
  assert.equal(expectedFailure({ code: "XX000", message: "boom" }, 400), false);
});

test("wallet deposits: its notifications have their own category", () => {
  assert.equal(investNoticeKind("invest_deposit"), true);
  assert.equal(investNoticeKind("invest_deposit_cancelled"), true);
  assert.equal(investNoticeKind("invest_settlement"), false, "the captain never sees participations or profits");
  assert.equal(investNoticeKind("payment"), false);
});

test("wallet deposits: «تعذّر الاستلام» needs a written reason, checked before it is sent", () => {
  assert.deepEqual(declineCheck("  "), { ok: false, reason: null, message: "اكتب سبب تعذّر الاستلام." });
  assert.equal(declineCheck("لا").ok, false, "two letters are not a reason");
  assert.deepEqual(declineCheck("  لم تردّ على الاتصال  "), { ok: true, reason: "لم تردّ على الاتصال", message: "" });
  const long = declineCheck("س".repeat(301));
  assert.deepEqual([long.ok, long.message], [false, "السبب طويل؛ اختصره في 300 حرف."]);
});

test("wallet deposits: the entry points appear only once the server has deposits for this captain", () => {
  // Function missing or the section off: nothing changes anywhere in the app.
  assert.deepEqual(depositEntry(undefined), { visible: false, open: 0 });
  assert.deepEqual(depositEntry(null), { visible: false, open: 0 });
  // The section is on but this captain never had a deposit: still nothing new on his screens.
  assert.deepEqual(depositEntry(page([], { counts: { open: 0, done: 0 } })), { visible: false, open: 0 });
  assert.deepEqual(depositEntry(page([row(31)])), { visible: true, open: 1 });
  assert.deepEqual(depositEntry(page([], { counts: { open: 0, done: 2 } })), { visible: true, open: 0 }, "finished deposits keep the way in to their receipts");
});

test("wallet deposits: after a refusal or a lost reply the request is found as the server has it now", () => {
  const open = page([row(31, { revision: 2 })]);
  const done = page([row(30, { status: "confirmed" })], { counts: { open: 1, done: 1 } });
  assert.equal(locateDeposit("d31", open, done)?.revision, 2);
  assert.equal(locateDeposit("d30", open, done)?.status, "confirmed");
  assert.equal(locateDeposit("d99", open, done), null, "read in full and not there: no longer his");
  // A list that could not be re-read, or one with more pages than were read, proves nothing.
  assert.equal(locateDeposit("d99", open, undefined), undefined);
  assert.equal(locateDeposit("d99", null, done), undefined);
  assert.equal(locateDeposit("d99", page([row(31)], { total: 40 }), done), undefined);
});

test("wallet deposits: the shared receipt names what was handed over and never the captain's custody", () => {
  const text = receiptShareText({
    id: "d31", deposit_no: 31, reference: "NC-DEP-31", name: "ريم العلي", requested: 200000, received: 150000, difference: -50000,
    difference_reason: "لم يتوفر كامل المبلغ", currency: "ل.س", custody_before: 350000, custody_after: 500000, confirmed_at: "2026-12-03T09:30:00Z",
  });
  assert.match(text, /NC-DEP-31/);
  assert.match(text, /وصل استلام إيداع/);
  assert.match(text, /ريم العلي/);
  assert.match(text, /المبلغ المطلوب: 200,000/);
  assert.match(text, /المبلغ المستلم: 150,000/);
  assert.match(text, /أقل من المطلوب بـ 50,000/);
  assert.match(text, /لم يتوفر كامل المبلغ/);
  assert.doesNotMatch(text, /350,000|500,000|عهد/);
  const same = receiptShareText({
    id: "d32", deposit_no: 32, reference: "NC-DEP-32", name: "هبة", requested: 100000, received: 100000, difference: 0, difference_reason: null,
    currency: "ل.س", custody_before: 0, custody_after: 100000, confirmed_at: "2026-12-03T09:30:00Z",
  });
  assert.doesNotMatch(same, /الفرق|المطلوب بـ/);
});

test("wallet deposits: a deposit the administration corrected later stays in the list and says so plainly", () => {
  // The row stays `confirmed` with `reversed: true`; the cash left his custody again by its own ledger entry.
  const fixed = row(31, { status: "confirmed", status_label: "تم الاستلام", received: 200000, custody_before: 350000, custody_after: 550000,
    confirmed_at: "2026-12-03T09:30:00Z", reversed: true });
  assert.equal(depositReversed(fixed), true);
  assert.deepEqual(depositLook(fixed), { label: "صحّحته الإدارة", tone: "warning", icon: "undo" });
  // The receipt is still his receipt (what he took and how his custody moved then), marked as corrected.
  const receipt = receiptOf(fixed);
  assert.deepEqual([receipt?.received, receipt?.custody_after, receipt?.reversed], [200000, 550000, true]);
  // Not reversed, an older server without the field, or a state that never took cash: nothing is marked.
  const plain = row(32, { status: "confirmed", status_label: "تم الاستلام", received: 200000, custody_before: 0, custody_after: 200000, confirmed_at: "2026-12-03T09:30:00Z" });
  assert.equal(depositReversed({ ...plain, reversed: false }), false);
  assert.equal(depositReversed(plain), false);
  assert.equal(receiptOf(plain)?.reversed, false);
  assert.equal(depositReversed(row(33, { status: "declined", reversed: true })), false, "only a confirmed deposit can have been corrected");
  assert.equal(depositLook({ ...plain, reversed: false }).label, "تم الاستلام");
  // The shared receipt of a corrected deposit says it was corrected: it is no longer a proof of a standing deposit.
  assert.match(receiptShareText(receipt!), /صحّحت الإدارة هذا الإيداع/);
});

test("wallet deposits: what the server's record says now decides the refusal, whatever error code came with it", () => {
  // The server answers a request it moved to another captain with a plain «طلب الإيداع غير موجود» (no NC409): once
  // both lists were read in full and it is in neither, it is no longer his, and he is not offered to confirm again.
  const moved = depositRefusal({ code: "P0001", message: "طلب الإيداع غير موجود" }, null);
  assert.deepEqual([moved.kind, moved.title, moved.retry], ["gone", "لم يعد هذا الطلب معك", "refresh"]);
  assert.match(moved.detail, /لا تستلم المبلغ/);
  // The same for a request cancelled meanwhile, or one already recorded, answered with any refusal.
  const cancelled = depositRefusal({ code: "P0001", message: "x" }, row(31, { status: "cancelled", status_label: "أُلغي الطلب" }));
  assert.deepEqual([cancelled.kind, cancelled.title], ["gone", "أُلغي طلب الإيداع"]);
  assert.equal(depositRefusal({ message: "x" }, row(31, { status: "declined" }), "decline").kind, "gone");
  // Not re-read (unknown) and another refusal: the server's own words stay, and he may try again.
  const unknown = depositRefusal({ code: "P0001", message: "اكتب سبب اختلاف المبلغ المستلم عن المطلوب" }, undefined);
  assert.deepEqual([unknown.kind, unknown.retry], ["other", "review"]);
  assert.equal(depositRefusal({ code: "P0001", message: "اكتب سبب اختلاف المبلغ المستلم عن المطلوب" }, row(31)).kind, "other");
  // A switched-off section is told as such while the request still waits; a lost reply is never read as «gone».
  assert.equal(depositRefusal({ code: "NC403", message: "قسم الاستثمار غير مفعّل حالياً" }, row(31)).kind, "off");
  assert.equal(depositRefusal({ message: "تعذّر الاتصال بالخادم", network: true }, null).kind, "network");
});

test("«طلب الإيداع غير موجود» means the request is no longer his, even when his long finished list could not place it", () => {
  // More than a page of finished deposits: the re-read cannot say where the request went (undefined), the message does.
  const gone = depositRefusal({ code: "P0001", message: "طلب الإيداع غير موجود" }, undefined);
  assert.deepEqual([gone.kind, gone.title, gone.retry], ["gone", "لم يعد هذا الطلب معك", "refresh"]);
  assert.match(gone.detail, /لا تستلم المبلغ/);
  assert.equal(depositRefusal({ code: "P0001", message: "طلب الإيداع غير موجود" }, undefined, "decline").kind, "gone");
  // A lost reply is still a lost reply, whatever text rides with it.
  assert.equal(depositRefusal({ message: "طلب الإيداع غير موجود", network: true }, undefined).kind, "network");
});
