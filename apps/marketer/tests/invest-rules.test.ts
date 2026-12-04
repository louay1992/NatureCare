import assert from "node:assert/strict";
import test from "node:test";
import {
  amountProblem, cashProblems, clampCount, cleanReference, countProblem, draftKey, flip, keepsDraft, parseAmount, parseCount, pieceBounds,
  proofPath, proofProblem, PROOF_MAX_BYTES, readDraft, referenceProblem, rangeHint, shareBounds, writeOutcome,
  checkOutcome, draftIsOld, pendingStep, DRAFT_MAX_AGE_MS,
} from "../src/live/invest/rules.ts";

test("an amount is read as a plain figure with at most two decimals, and refused early only as a courtesy", () => {
  assert.equal(parseAmount("50000"), 50000);
  assert.equal(parseAmount("50000.5"), 50000.5);
  assert.equal(parseAmount(""), null);
  assert.equal(parseAmount("12.345"), null);
  assert.equal(parseAmount("abc"), null);
  assert.equal(amountProblem(null, {}, "ل.س", false), "", "nothing is said before she types");
  assert.match(amountProblem(null, {}, "ل.س"), /اكتبي المبلغ/);
  assert.match(amountProblem(0, {}, "ل.س"), /أكبر من صفر/);
  assert.match(amountProblem(5000, { min: 10000 }, "ل.س"), /أقل مبلغ 10,000 ل\.س/);
  assert.match(amountProblem(6000000, { max: 5000000 }, "ل.س"), /أعلى مبلغ 5,000,000 ل\.س/);
  assert.match(amountProblem(130000, { available: 120000, availableName: "الرصيد المالي" }, "ل.س"), /أكبر من المتاح في الرصيد المالي \(120,000 ل\.س\)/);
  assert.equal(amountProblem(120000, { available: 120000 }, "ل.س"), "");
  assert.equal(flip("to_invest"), "to_wallet");
  assert.equal(flip("to_wallet"), "to_invest");
});

test("a failed write keeps its pending draft only when no answer arrived", () => {
  assert.equal(writeOutcome({ connection: true, definitive: false }), "lost");
  assert.equal(keepsDraft("lost"), true, "the same UUID is repeated after a lost reply");
  assert.equal(writeOutcome({ definitive: true, status: 400, message: "الرصيد لا يكفي" }), "refused");
  assert.equal(writeOutcome({ definitive: true, status: 400, code: "NC409" }), "moved");
  assert.equal(writeOutcome({ definitive: true, status: 400, code: "NC403" }), "off");
  for (const outcome of ["refused", "moved", "off"] as const) assert.equal(keepsDraft(outcome), false);
  // 401/403 without a definitive answer is not a refusal of the operation: nothing is known.
  assert.equal(writeOutcome({ definitive: false, status: 401 }), "lost");
});

test("a stored draft is used only when it is a whole one, per account and per operation", () => {
  const id = "0a8f4f0e-3c53-4d6b-9a55-0c1d2e3f4a5b";
  const valid = (v: Record<string, unknown>) => typeof v.amount === "number" && (v.direction === "to_invest" || v.direction === "to_wallet");
  assert.deepEqual(readDraft({ id, at: 1, direction: "to_invest", amount: 50000 }, valid), { id, at: 1, direction: "to_invest", amount: 50000 });
  assert.equal(readDraft({ id: "nope", direction: "to_invest", amount: 1 }, valid), null);
  assert.equal(readDraft({ id, direction: "sideways", amount: 1 }, valid), null);
  assert.equal(readDraft(null, valid), null);
  assert.notEqual(draftKey("a", "transfer"), draftKey("b", "transfer"));
  assert.notEqual(draftKey("a", "transfer"), draftKey("a", "selected"));
});

test("pieces and shares stay inside what the server's figures allow", () => {
  const product = { min_pieces: 5, cap_remaining: 10, fundable: 40, can_invest: true };
  assert.deepEqual(pieceBounds(product), { min: 5, max: 10, possible: true });
  assert.deepEqual(pieceBounds({ ...product, fundable: 7 }), { min: 5, max: 7, possible: true });
  assert.equal(pieceBounds({ ...product, fundable: 3 }).possible, false, "less than the minimum can be funded");
  assert.equal(pieceBounds({ ...product, can_invest: false }).possible, false);
  const bounds = pieceBounds(product);
  assert.equal(clampCount(2, bounds), 5);
  assert.equal(clampCount(99, bounds), 10);
  assert.equal(clampCount(7, bounds), 7);
  assert.equal(parseCount("٧"), 7);
  assert.equal(parseCount("۱۲"), 12);
  assert.equal(parseCount(""), null);
  assert.equal(parseCount("8 قطع"), 8);
  assert.match(countProblem(3, bounds, "pieces"), /أقل عدد 5 قطعة/);
  assert.match(countProblem(12, bounds, "pieces"), /أكثر ما يمكن الآن 10 قطعة/);
  assert.equal(countProblem(6, bounds, "pieces"), "");
  assert.match(countProblem(null, bounds, "shares"), /عدد الحصص/);
  assert.deepEqual(shareBounds({ min_shares: 1, max_shares: 20, remaining_shares: 40, status: "open" }), { min: 1, max: 20, possible: true });
  assert.equal(shareBounds({ min_shares: 1, max_shares: 20, remaining_shares: 4, status: "open" }).max, 4);
  assert.equal(shareBounds({ min_shares: 1, max_shares: 20, remaining_shares: 40, status: "active" }).possible, false, "subscription is over");
});

test("the cash deposit form names each missing field, and the Sham Cash reference is cleaned", () => {
  const limits = { min: 10000, max: 5000000 };
  const good = { amount: 200000, area: "area-1", name: "ليلى حسن", phone: "0933 123 456", note: "" };
  assert.deepEqual(cashProblems(good, limits, "ل.س"), {});
  const bad = cashProblems({ amount: 500, area: "", name: "ل", phone: "123", note: "x".repeat(301) }, limits, "ل.س");
  assert.deepEqual(Object.keys(bad).sort(), ["amount", "area", "name", "note", "phone"]);
  assert.equal(cashProblems({ ...good, phone: "+963933123456" }, limits, "ل.س").phone, undefined, "an international form of the same number is accepted");
  assert.equal(cleanReference("  TX  9981   77 "), "TX 9981 77");
  assert.match(referenceProblem("  "), /رقم عملية التحويل/);
  assert.match(referenceProblem("12"), /أقصر/);
  assert.equal(referenceProblem("TX-998177"), "");
});

test("a proof file is an image or a PDF up to 5 MB, stored only under her own folder", () => {
  assert.equal(proofProblem({ mime: "image/jpeg", size: 300000 }), "");
  assert.equal(proofProblem({ mime: "application/pdf", size: 1000 }), "");
  assert.match(proofProblem({ mime: "video/mp4", size: 1000 }), /صورة/);
  assert.match(proofProblem({ mime: "image/heic", size: 1000 }), /صورة/, "the bucket does not accept HEIC");
  assert.match(proofProblem({ mime: "image/png", size: PROOF_MAX_BYTES + 1 }), /5 ميغابايت/);
  assert.match(proofProblem({ mime: "image/png", size: 0 }), /فارغ/);
  assert.equal(proofPath("user-1", "dep-9", "image/png", 1700000000000), "user-1/dep-9/proof-1700000000000.png");
  assert.equal(proofPath("user-1", "dep-9", "IMAGE/JPEG", 5), "user-1/dep-9/proof-5.jpg");
});

test("a deposit range hint: both limits, only a minimum when the server sets no maximum, nothing when neither", () => {
  assert.equal(rangeHint({ min: 5000, max: 5000000 }, "ل.س"), "من 5,000 ل.س إلى 5,000,000 ل.س");
  assert.equal(rangeHint({ min: 5000, max: null }, "ل.س"), "أقل مبلغ 5,000 ل.س");
  assert.equal(rangeHint({ min: 0, max: null }, "ل.س"), "");
  assert.equal(amountProblem(9000000, { min: 5000, max: null }, "ل.س"), "");
});

test("a lost reply is first checked by a read; sending again is only ever her explicit choice", () => {
  // A read by the operation's number exists: only the check is offered until it answers «not there».
  assert.equal(pendingStep(true, false), "check");
  assert.equal(pendingStep(true, true), "ask");
  // No such read exists (a basket): she is asked plainly at once.
  assert.equal(pendingStep(false, false), "ask");
  // The check itself: a definite answer means the server has no such operation; anything else leaves it unknown.
  assert.equal(checkOutcome({ definitive: true, status: 400, message: "غير موجود" }), "absent");
  assert.equal(checkOutcome({ definitive: false, connection: true }), "unknown");
  assert.equal(checkOutcome({ definitive: false, status: 503 }), "unknown");
  // Older than a day: said so; never sent on its own.
  const now = 1_800_000_000_000;
  assert.equal(draftIsOld({ at: now - DRAFT_MAX_AGE_MS - 1 }, now), true);
  assert.equal(draftIsOld({ at: now - 60_000 }, now), false);
  assert.equal(draftIsOld({ at: Number.NaN }, now), true);
});
