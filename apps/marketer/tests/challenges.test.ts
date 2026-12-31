import assert from "node:assert/strict";
import test from "node:test";
import {
  challengeClock, challengeDraftProblem, challengeGoalLine, challengeGroups, challengePayload, damascusDayOf, damascusHourOf, damascusInstant,
  damascusMoment, ESTIMATE_NOTE, holdParts, initials, membersLine, myPart, outcomeLine, prizeHeldLine, readChallenge, readChallengeCheck,
  readChallengesPage, sponsorLine, stockLine, termsLines, timeLeft, trackLine, unitsCount, type ChallengeDraft,
  challengeMoments, draftOf, fundingNotice, marketerCards, marketersCount, newChallengeDraft, receiptLines, rowShare, sharingLines, sponsorOutcome, withPolicies,
  challengeViewer, countingNow, countsFromLine, INHERITED_NOTE, joinBlockedLine, MOVED_NOTE, phaseLabel, reachedLine, reachedStages,
} from "../src/live/goals/challenge.ts";

const NOW = Date.parse("2026-12-08T09:00:00Z");
const challenge = (extra: Record<string, unknown> = {}) => readChallenge({
  id: "c1", title: "أربعون طلباً في أسبوعين", team: "فريق الياسمين", team_id: "t1", sponsor: "هدى", mine: false, metric: "orders", target: 40, min_qty: 1,
  product: null, prize: 500000, currency: "SYP", join_closes_at: "2026-12-10T15:00:00Z", starts_at: "2026-12-10T15:00:00Z", ends_at: "2026-12-24T15:00:00Z",
  state: "open", phase: "joining", close_reason: null, published_at: "2026-12-08T08:00:00Z", terms: { close_policy: "at_end", value_basis: "company_price", settle_hours: 24 },
  joined: false, can_join: true, can_leave: false, members: [{ name: "ميرا خوري", me: false }, { name: "رنا", me: false }], total: 0, percent: 0, my: null, ...extra });

test("the goal is said in its own unit: fifty orders of a product are not fifty units", () => {
  assert.equal(challengeGoalLine(challenge()), "40 طلباً مسلَّماً");
  assert.equal(challengeGoalLine(challenge({ metric: "sales_value", target: 10000000 })), "مبيعات مسلَّمة بقيمة 10,000,000 ل.س");
  assert.equal(challengeGoalLine(challenge({ metric: "product_orders", target: 50, product: { id: "p", name: "Rose Serum" }, min_qty: 2 })), "50 طلباً فيها «Rose Serum» (قطعتان على الأقل في الطلب)");
  assert.equal(challengeGoalLine(challenge({ metric: "product_units", target: 50, product: { id: "p", name: "Rose Serum" } })), "50 قطعة مسلَّمة من «Rose Serum»");
  assert.deepEqual([1, 2, 3, 11, 100].map((n) => unitsCount(n)), ["قطعة واحدة", "قطعتان", "3 قطع", "11 قطعة", "100 قطعة"]);
});

test("time is Damascus time, and the countdown is coarse: it never ticks by the second", () => {
  assert.equal(damascusMoment("2026-12-10T15:00:00Z"), "الخميس 10 كانون الأول · 6:00 ليلاً");
  assert.equal(damascusMoment("2026-12-31T22:30:00Z"), "الجمعة 1 كانون الثاني · 1:30 صباحاً");
  assert.equal(damascusInstant("2026-12-10", 18), "2026-12-10T15:00:00.000Z");
  assert.deepEqual([damascusDayOf("2026-12-31T22:30:00Z"), damascusHourOf("2026-12-31T22:30:00Z")], ["2027-01-01", 1]);
  assert.equal(timeLeft("2026-12-10T15:00:00Z", NOW), "يومين و6 ساعات");
  assert.equal(timeLeft("2026-12-08T12:20:00Z", NOW), "3 ساعات و20 دقيقة");
  assert.equal(timeLeft("2026-12-08T09:00:30Z", NOW), "دقيقة");
  assert.equal(timeLeft("2026-12-08T09:00:30Z", NOW + 10000), "دقيقة", "ten seconds later it reads the same");
  assert.equal(timeLeft("2026-12-28T09:00:00Z", NOW), "20 يوماً");
  assert.equal(timeLeft("2026-12-08T08:00:00Z", NOW), null);
});

test("joining, the run and the confirmation each have their own clock with its absolute time", () => {
  const joining = challengeClock(challenge(), NOW)!;
  assert.deepEqual([joining.label, joining.left, joining.at], ["يُغلق الانضمام خلال", "يومين و6 ساعات", "الخميس 10 كانون الأول · 6:00 ليلاً"]);
  assert.match(joining.spoken, /بتوقيت دمشق/);
  assert.equal(challengeClock(challenge(), Date.parse("2026-12-10T15:00:01Z"))!.label, "أُغلق الانضمام", "the phone's clock passing the time never shows a negative count");
  assert.equal(challengeClock(challenge({ phase: "running" }), NOW)!.label, "ينتهي التحدّي خلال");
  assert.equal(challengeClock(challenge({ phase: "waiting", starts_at: "2026-12-11T15:00:00Z" }), NOW)!.label, "يبدأ الاحتساب خلال");
  assert.equal(challengeClock(challenge({ phase: "settling", state: "reached", settle_due_at: "2026-12-09T09:00:00Z" }), NOW)!.label, "تُعتمد النتائج خلال");
  assert.equal(challengeClock(challenge({ phase: "closing" }), NOW)!.left, null);
  assert.equal(challengeClock(challenge({ phase: "done", state: "settled" }), NOW), null);
});

test("the card: who pays, that the prize is held, the shared track, who joined", () => {
  assert.equal(sponsorLine(challenge()), "برعاية مشرفتكِ هدى");
  assert.equal(sponsorLine(challenge({ mine: true })), "تحدٍّ فتحتِه لفريقكِ");
  assert.equal(prizeHeldLine(challenge()), "الجائزة محجوزة من رصيد المشرفة");
  assert.equal(prizeHeldLine(challenge({ state: "draft" })), null, "a draft holds nothing and says nothing");
  assert.equal(prizeHeldLine(challenge({ state: "failed" })), null);
  assert.equal(trackLine(challenge({ total: 27, percent: 67 })), "27 من 40 طلباً — بقي 13 طلباً");
  assert.equal(trackLine(challenge({ total: 44, percent: 100 })), "44 من 40 طلباً — اكتمل");
  assert.equal(trackLine(challenge({ metric: "sales_value", target: 10000000, total: 2500000 })), "2,500,000 ل.س من 10,000,000 ل.س — بقي 7,500,000 ل.س");
  assert.deepEqual([0, 1, 2, 4, 12].map((n) => membersLine({ members: Array.from({ length: n }, () => ({ name: "x", me: false })) })),
    ["لم تنضم أي مسوّقة بعد", "مسوّقة واحدة انضمت", "مسوّقتان انضمتا", "4 مسوّقات انضممن", "12 مسوّقة انضمت"]);
  assert.deepEqual([initials("ميرا خوري"), initials("رنا"), initials("  ")], ["م‌خ", "ر", "؟"]);
  // A name that starts with a character outside the basic plane is never cut in half.
  assert.deepEqual([initials("🌸 ورد"), initials("𝓛ayla")], ["🌸‌و", "𝓛"]);
});

test("a share is an estimate until the ledger holds it: 8 of 20 is 40% now, and «أُضيفت إلى رصيدكِ» only when paid", () => {
  const running = myPart(challenge({ phase: "running", joined: true, total: 20, my: { contribution: 8, estimated_share: 200000, share: null, share_state: null } }))!;
  assert.deepEqual([running.contribution, running.percent, running.share, running.note, running.paid], ["8 طلبات", "40% من مساهمات الفريق", "نحو 200,000 ل.س", ESTIMATE_NOTE, false]);
  const none = myPart(challenge({ phase: "running", joined: true, total: 20, my: { contribution: 0, estimated_share: 0 } }))!;
  assert.deepEqual([none.contribution, none.share], ["لم تُضيفي مساهمة بعد", null]);
  const paid = myPart(challenge({ state: "settled", phase: "done", total: 40, my: { contribution: 8, estimated_share: null, share: 100000, share_state: "paid" } }))!;
  assert.deepEqual([paid.percent, paid.share, paid.note, paid.paid], ["20% من مساهمات الفريق", "100,000 ل.س", "أُضيفت إلى رصيدكِ", true]);
  const held = myPart(challenge({ state: "settled", phase: "done", total: 40, my: { contribution: 8, share: 100000, share_state: "held" } }))!;
  assert.equal(held.paid, false); assert.match(held.note!, /محفوظة لدى الإدارة/);
  assert.equal(myPart(challenge({ state: "settled", phase: "done", total: 40, my: { contribution: 0, share: 0, share_state: "none" } }))!.share, null);
  assert.equal(myPart(challenge({ state: "failed", phase: "done", total: 30, my: { contribution: 8 } }))!.share, null, "three quarters of the target pay nothing");
  assert.equal(myPart(challenge()), null, "who did not join has no part");
});

test("how it ended is said without blame, and the terms are in words before she joins", () => {
  assert.match(outcomeLine(challenge({ state: "failed", close_reason: "not_reached" }))!, /لا جائزة تُصرف، وطلباتكِ وأرباحكِ كما هي/);
  assert.match(outcomeLine(challenge({ state: "failed", close_reason: "no_members" }))!, /دون مشاركات/);
  assert.match(outcomeLine(challenge({ state: "cancelled", close_reason: "خطأ في الشروط" }))!, /أوقفت الإدارة التحدّي: خطأ في الشروط/);
  assert.match(outcomeLine(challenge({ state: "reached" }))!, /تُعتمد النتائج أولاً/);
  assert.equal(outcomeLine(challenge()), null);
  const terms = termsLines(challenge());
  assert.ok(terms.some((l) => /يستمر الاحتساب حتى نهاية المدة/.test(l)));
  assert.ok(terms.some((l) => /بعد 24 ساعة/.test(l)));
  assert.ok(termsLines(challenge({ terms: { close_policy: "at_target", settle_hours: 0 } })).some((l) => /يُغلق الاحتساب عند بلوغ الهدف/.test(l)));
  assert.ok(termsLines(challenge({ metric: "sales_value", terms: { value_basis: "customer_invoice" } })).some((l) => /فاتورة العميل/.test(l)));
  assert.ok(termsLines(challenge({ metric: "sales_value", terms: { value_basis: "marketer_price" } })).some((l) => /بسعر المسوّقة قبل ربحها/.test(l)));
});

test("the supervisor: where the prize is always adds up, stock is a check and never a promise, and a draft says its first problem", () => {
  assert.deepEqual(holdParts(challenge({ mine: true, hold: { held: 1000, paid: 750, released: 0 } })), { still: 250, paid: 750, released: 0, total: 1000 });
  assert.equal(holdParts(challenge()), null);
  assert.equal(stockLine({ state: "not_needed", required: 0, free: 0, warehouses: 0 }), null);
  assert.match(stockLine({ state: "ok", required: 50, free: 80, warehouses: 1 })!.text, /فحص لحظي وليس حجزاً/);
  assert.equal(stockLine({ state: "short", required: 100, free: 60, warehouses: 1 })!.ok, false);
  assert.match(stockLine({ state: "unknown", required: 0, free: 0, warehouses: 0 })!.text, /تعذّر التحقق/);
  const draft: ChallengeDraft = { title: "أربعون طلباً", metric: "orders", target: "40", product_id: "", min_qty: "1", prize: "500,000", team_id: "t1",
    joinDay: "2026-12-10", joinHour: 18, startDay: "2026-12-10", startHour: 18, endDay: "2026-12-24", endHour: 18 };
  const policies = { max_days: 31, max_prize: 1000000 };
  assert.equal(challengeDraftProblem(draft, NOW, policies), null);
  assert.equal(challengeDraftProblem({ ...draft, metric: "product_units" }, NOW, policies), "اختاري منتج التحدّي");
  assert.equal(challengeDraftProblem({ ...draft, prize: "٢٬٠٠٠٬٠٠٠" }, NOW, policies), "أعلى جائزة مسموحة 1,000,000 ل.س");
  assert.equal(challengeDraftProblem({ ...draft, joinDay: "2026-12-07" }, NOW, policies), "موعد إغلاق الانضمام يجب أن يكون في المستقبل");
  assert.equal(challengeDraftProblem({ ...draft, target: "١٬٠٠٠٬٠٠٠٬٠٠١" }, NOW, policies), "هدف التحدّي لا يتجاوز 1,000,000,000");
  assert.equal(challengeDraftProblem({ ...draft, prize: "1,000,000,001" }, NOW, { max_days: 31, max_prize: null }), "أعلى جائزة مسموحة 1,000,000,000 ل.س");
  assert.equal(challengeDraftProblem({ ...draft, target: "1000000000", prize: "1000000000" }, NOW, { max_days: 31, max_prize: null }), null);
  // Joining may stay open after counting starts, until half the duration at most (the midpoint itself is allowed).
  assert.equal(challengeDraftProblem({ ...draft, joinDay: "2026-12-12" }, NOW, policies), null);
  assert.equal(challengeDraftProblem({ ...draft, joinDay: "2026-12-17", joinHour: 18 }, NOW, policies), null);
  assert.equal(challengeDraftProblem({ ...draft, joinDay: "2026-12-17", joinHour: 19 }, NOW, policies), "يُغلق الانضمام عند منتصف مدة التحدّي أو قبله");
  assert.equal(challengeDraftProblem({ ...draft, endDay: "2027-02-24" }, NOW, policies), "مدة التحدّي 31 يوماً على الأكثر");
  assert.equal(challengeDraftProblem({ ...draft, endDay: "2026-12-10", endHour: 18 }, NOW, policies), "نهاية التحدّي بعد بدايته");
  assert.deepEqual(challengePayload(draft), { title: "أربعون طلباً", metric: "orders", target: 40, prize: 500000, team_id: "t1", product_id: null, min_qty: 1,
    join_closes_at: "2026-12-10T15:00:00.000Z", starts_at: "2026-12-10T15:00:00.000Z", ends_at: "2026-12-24T15:00:00.000Z" });
});

test("a page from an older or odd server never crashes, and a marketer's page carries no one else's part", () => {
  assert.deepEqual(readChallengesPage({ enabled: false }), { enabled: false, fundingEnabled: false, now: "", role: "none", myTeamId: "", teams: [],
    policies: { close_policy: null, value_basis: null, settle_hours: null, max_days: 31, max_prize: null }, challenges: [] });
  const page = readChallengesPage({ enabled: true, funding_enabled: true, now: "2026-12-08T09:00:00Z", role: "member", challenges: [
    { id: "a", state: "open" }, { id: "b", state: "draft" }, { id: "c", state: "settled" }, { title: "no id" }, { id: "d", state: "odd" }] });
  const groups = challengeGroups(page);
  assert.deepEqual([groups.live.map((c) => c.id), groups.drafts.map((c) => c.id), groups.past.map((c) => c.id)], [["a"], ["b", "d"], ["c"]]);
  assert.deepEqual([page.challenges[0].rows, page.challenges[0].hold, page.challenges[0].my], [null, null, null]);
  const check = readChallengeCheck({ challenge: { id: "a" }, balance: { available: 1200000, prize: 500000, after: 700000, enough: true }, stock: { state: "ok", required: 50, free: 80 },
    sharing: { marketers: 4, if_equal: 125000, if_one: 500000 }, blockers: [{ code: "funding_off", message: "حجز الجوائز غير مفعّل بعد" }, { code: "x" }], can_publish: false });
  assert.deepEqual([check.balance.after, check.sharing.if_equal, check.blockers.length, check.canPublish], [700000, 125000, 1, false]);
  assert.equal(readChallengeCheck(null).stock.state, "unknown", "missing stock data is never a pass");
  assert.deepEqual(readChallengeCheck(null).rules, [], "an older server sends no rules: none are invented");
  // The check carries the terms that will be announced and every rule in words; the draft is shown with those terms.
  const v2 = readChallengeCheck({ challenge: { id: "a", state: "draft" }, terms: { version: 2, close_policy: "at_target", value_basis: "marketer_price", settle_hours: 0 },
    rules: [{ code: "join", text: "الانضمام مجاني وطوعي حتى انقضاء نصف مدة التحدّي." }, { code: "after_payout", text: "المرتجع بعد الصرف لا يسترد جائزة التحدّي." }, { code: "empty" }] });
  assert.deepEqual(v2.challenge.terms, { version: 2, close_policy: "at_target", value_basis: "marketer_price", settle_hours: 0 });
  assert.deepEqual(v2.rules.map((r) => r.code), ["join", "after_payout"]);
});

test("the three moments are three rows: joining closes, the challenge runs, the results are confirmed", () => {
  const joining = challengeMoments(challenge(), NOW);
  assert.deepEqual(joining.map((m) => [m.key, m.state]), [["join", "current"], ["run", "next"], ["settle", "next"]]);
  assert.deepEqual([joining[0].label, joining[0].value], ["يُغلق الانضمام", "الخميس 10 كانون الأول · 6:00 ليلاً"]);
  assert.deepEqual([joining[1].label, joining[1].value], ["يُحتسب التحدّي", "من الخميس 10 كانون الأول · 6:00 ليلاً\nإلى الخميس 24 كانون الأول · 6:00 ليلاً"]);
  assert.deepEqual([joining[2].label, joining[2].value], ["تُعتمد النتائج", "بعد 24 ساعة من بلوغ الهدف"]);
  const running = challengeMoments(challenge({ phase: "running" }), Date.parse("2026-12-12T09:00:00Z"));
  assert.deepEqual(running.map((m) => m.state), ["done", "current", "next"]);
  const reached = challengeMoments(challenge({ state: "reached", phase: "settling", settle_due_at: "2026-12-16T09:00:00Z" }), Date.parse("2026-12-15T09:00:00Z"));
  assert.deepEqual(reached.map((m) => m.state), ["done", "done", "current"]);
  assert.equal(reached[2].value, "الأربعاء 16 كانون الأول · 12:00 ظهراً");
  const settled = challengeMoments(challenge({ state: "settled", phase: "done", closed_at: "2026-12-16T09:00:00Z" }), Date.parse("2026-12-20T09:00:00Z"));
  assert.deepEqual(settled.map((m) => m.state), ["done", "done", "done"]);
  // A draft is read with the terms it will be announced under: every new challenge closes at the target and pays at the
  // next run, whatever close policy or waiting time the administration once set; only the value basis is theirs.
  const draft = withPolicies(challenge({ state: "draft", phase: "draft", terms: {} }), { close_policy: "at_end", value_basis: "marketer_price", settle_hours: 24, max_days: 31, max_prize: null });
  assert.deepEqual(draft.terms, { version: 2, close_policy: "at_target", value_basis: "marketer_price", settle_hours: 0 });
  assert.deepEqual(challengeMoments(draft, NOW).map((m) => m.state), ["next", "next", "next"]);
  assert.deepEqual([challengeMoments(draft, NOW)[2].label, challengeMoments(draft, NOW)[2].value], ["تُصرف الحصص", "في دورة المعالجة التالية لبلوغ الهدف"]);
  assert.ok(termsLines(draft).some((l) => /يُغلق التحدّي عند بلوغ الهدف أو بانتهاء المدة، أيهما أسبق/.test(l)));
  // A challenge announced on the first terms keeps them: nothing published is changed silently.
  assert.equal(challengeMoments(challenge({ terms: {} }), NOW)[2].value, "عند اعتماد النتيجة");
  assert.deepEqual(challengeMoments(challenge(), NOW).map((m) => m.tag), ["الانضمام مفتوح", "جارٍ الآن", "قيد الاعتماد"]);
});

const V2 = { version: 2, close_policy: "at_target", value_basis: "company_price", settle_hours: 0 };
test("the second terms: joining until half the duration, her balance purchases count from her joining, it closes at the target and pays at once", () => {
  const terms = termsLines(challenge({ terms: V2 }));
  for (const rule of [/يُغلق في الموعد المحدّد أعلاه أو عند بلوغ الهدف/, /مشترياتكِ من رصيدكِ/, /من لحظة انضمامكِ أو من بداية التحدّي، أيهما أحدث/, /بيع المشرفة نفسها لا يُحتسب/,
    /المرتجع قبل الصرف يُنقص القطع والقيمة، ويبقى الطلب في عدد الطلبات ما دام فيه جزء مؤهل/, /يُغلق التحدّي عند بلوغ الهدف أو بانتهاء المدة، أيهما أسبق/,
    /في دورة المعالجة التالية دون مهلة تثبيت/, /المرتجع بعد صرف الحصص لا يُسترد من حصتكِ/, /انتقالكِ إلى فريق آخر لا يلغي مشاركتكِ في هذا التحدّي/])
    assert.ok(terms.some((l) => rule.test(l)), String(rule));
  assert.ok(!terms.some((l) => /يستمر الاحتساب حتى نهاية المدة|تُعتمد النتائج بعد/.test(l)), "no first-terms sentence slips in");
  assert.ok(termsLines(challenge({ terms: V2, metric: "sales_value" })).some((l) => /بسعر الشركة/.test(l)));

  // Joining is still open while counting runs: both moments are current, and the card counts.
  const midway = Date.parse("2026-12-12T09:00:00Z");
  const open = challenge({ terms: V2, join_closes_at: "2026-12-14T15:00:00Z", starts_at: "2026-12-09T15:00:00Z", phase: "joining" });
  assert.deepEqual(challengeMoments(open, midway).map((m) => m.state), ["current", "current", "next"]);
  assert.deepEqual(challengeMoments(open, midway).map((m) => m.tag), ["الانضمام مفتوح", "جارٍ الآن", "قيد الصرف"]);
  assert.equal(challengeMoments(open, midway)[1].detail, "أو حتى بلوغ الهدف، أيهما أسبق");
  assert.equal(phaseLabel(open, midway), "جارٍ والانضمام مفتوح");
  assert.equal(phaseLabel(open, Date.parse("2026-12-08T09:00:00Z")), "الانضمام مفتوح");
  assert.equal(phaseLabel(challenge({ phase: "running" }), midway), "جارٍ الآن");
  // Before she joins: from when her orders count, said for the moment she reads it.
  assert.equal(countsFromLine(open, midway), "التحدّي جارٍ منذ الأربعاء 9 كانون الأول · 6:00 ليلاً، وتُحتسب طلباتكِ الجديدة من لحظة انضمامكِ.");
  assert.equal(countsFromLine(open, NOW), "تُحتسب طلباتكِ الجديدة من الأربعاء 9 كانون الأول · 6:00 ليلاً بتوقيت دمشق، أو من لحظة انضمامكِ إن انضممتِ بعدها.");
  assert.equal(countsFromLine(challenge(), NOW), "تُحتسب طلباتكِ الجديدة من الخميس 10 كانون الأول · 6:00 ليلاً بتوقيت دمشق.");
  assert.deepEqual([countingNow(open, midway), countingNow(open, Date.parse("2026-12-08T09:00:00Z")), countingNow(challenge({ phase: "waiting" }), midway)], [true, false, false]);
  // Who has joined follows the run; who has not yet reads how long joining stays open.
  assert.equal(challengeClock({ ...open, joined: true }, midway)!.label, "ينتهي التحدّي خلال");
  assert.equal(challengeClock(open, midway)!.label, "يُغلق الانضمام خلال");

  // Reaching the target pays at the next run: no waiting time to count down.
  const reached = challenge({ terms: V2, state: "reached", phase: "settling", reached_at: "2026-12-15T09:00:00Z", settle_due_at: "2026-12-15T09:00:00Z" });
  assert.equal(challengeClock(reached, Date.parse("2026-12-15T09:05:00Z"))!.label, "بلغ الفريق الهدف، وتُصرف الحصص في دورة المعالجة التالية");
  assert.equal(reachedLine(reached), "بلغ الفريق الهدف — تُصرف الحصص في دورة المعالجة التالية");
  assert.match(outcomeLine(reached)!, /دورة المعالجة التالية/);
  assert.deepEqual(reachedStages(reached, Date.parse("2026-12-15T09:05:00Z")).map((x) => [x.key, x.state]), [["reached", "done"], ["verify", "current"], ["pay", "next"]]);
  assert.match(reachedStages(reached, NOW)[2].value, /دون مهلة تثبيت/);
  // The first terms keep their confirmation step and its time.
  const first = challenge({ state: "reached", phase: "settling", settle_due_at: "2026-12-16T09:00:00Z" });
  assert.equal(reachedLine(first), "بلغ الفريق الهدف — تُعتمد النتائج الأربعاء 16 كانون الأول · 12:00 ظهراً");
  assert.deepEqual(reachedStages(first, NOW).map((x) => x.key), ["reached", "confirm", "pay"]);
});

test("a transfer: the new supervisor reads her predecessor's challenge, and a moved marketer stays in hers", () => {
  const page = (role: "sponsor" | "member", myTeam = "") => readChallengesPage({ enabled: true, role, my_team_id: myTeam || undefined, challenges: [] });
  const inherited = challenge({ terms: V2, mine: false, sponsor: "هدى" });
  assert.equal(challengeViewer(page("sponsor"), inherited), "previous_supervisor");
  assert.equal(sponsorLine(inherited, "previous_supervisor"), "أعلنته المشرفة السابقة للفريق هدى");
  assert.match(INHERITED_NOTE, /للاطلاع/);
  assert.equal(challengeViewer(page("sponsor"), challenge({ mine: true })), "team");
  assert.equal(readChallengesPage({ enabled: true, role: "member", my_team_id: "t2" }).myTeamId, "t2");
  assert.equal(challengeViewer(page("member", "t2"), challenge({ joined: true })), "former_team");
  assert.equal(sponsorLine(challenge({ joined: true }), "former_team"), "برعاية مشرفة فريقكِ السابق هدى");
  assert.match(MOVED_NOTE, /تبقى مشاركتكِ في هذا التحدّي بشروطها بعد النقل/);
  assert.equal(challengeViewer(page("member", "t1"), challenge()), "team");
  assert.equal(challengeViewer(page("member"), challenge()), "team", "an older server without her team: the usual words");
  // One live challenge at a time: a challenge she cannot join says why.
  const mine = challenge({ id: "old", joined: true, phase: "running", team_id: "t1" });
  const next = challenge({ id: "new", team_id: "t2", can_join: false });
  const both = readChallengesPage({ enabled: true, role: "member", my_team_id: "t2", challenges: [mine, next] });
  assert.equal(joinBlockedLine(both, both.challenges[1]), "أنتِ مشاركة في تحدٍّ آخر قائم. بعد إغلاقه يمكنكِ الانضمام إذا بقي التسجيل مفتوحاً.");
  assert.equal(joinBlockedLine(both, both.challenges[0]), null, "she is in it");
  assert.equal(joinBlockedLine(readChallengesPage({ enabled: true, challenges: [{ ...next, phase: "running" }] }), challenge({ phase: "running", can_join: false })), "أُغلق الانضمام لهذا التحدّي");
  assert.equal(joinBlockedLine(readChallengesPage({ enabled: true, challenges: [] }), challenge()), null, "she can join");
});

test("her receipt: contribution, team total, percent, amount and day; «أُضيفت» only for a paid share", () => {
  const paid = receiptLines(challenge({ state: "settled", phase: "done", total: 40, closed_at: "2026-12-16T09:00:00Z", joined: true,
    my: { contribution: 16, share: 200000, share_state: "paid" } }))!;
  assert.deepEqual(paid.rows, [["مساهمتكِ", "16 طلباً"], ["مجموع الفريق", "40 طلباً"], ["نسبتكِ", "40% من مساهمات الفريق"], ["يوم الاعتماد", "الأربعاء 16 كانون الأول · 12:00 ظهراً"]]);
  assert.deepEqual([paid.amount, paid.note, paid.paid], ["200,000 ل.س", "أُضيفت إلى رصيدكِ", true]);
  const held = receiptLines(challenge({ state: "settled", phase: "done", total: 40, joined: true, my: { contribution: 8, share: 100000, share_state: "held" } }))!;
  assert.deepEqual([held.amount, held.paid], ["100,000 ل.س", false]);
  assert.match(held.note!, /محفوظة لدى الإدارة/);
  const none = receiptLines(challenge({ state: "settled", phase: "done", total: 40, joined: true, my: { contribution: 0, share: 0, share_state: "none" } }))!;
  assert.deepEqual([none.amount, none.paid], [null, false]);
  assert.equal(receiptLines(challenge({ state: "settled", phase: "done", total: 40 })), null, "who did not join has no receipt");
});

test("what a marketer's section shows: live ones, the latest result of the week, older ones folded away", () => {
  const page = readChallengesPage({ enabled: true, role: "member", now: "2026-12-20T09:00:00Z", challenges: [
    { id: "live", state: "open", phase: "running" },
    { id: "new", state: "settled", closed_at: "2026-12-18T09:00:00Z" }, { id: "newer", state: "failed", closed_at: "2026-12-19T09:00:00Z" },
    { id: "old", state: "settled", closed_at: "2026-11-01T09:00:00Z" }, { id: "draft", state: "draft" }] });
  const cards = marketerCards(page, Date.parse("2026-12-20T09:00:00Z"));
  assert.deepEqual([cards.live.map((c) => c.id), cards.result?.id, cards.past.map((c) => c.id)], [["live"], "newer", ["new", "old"]]);
  const empty = marketerCards(readChallengesPage({ enabled: true, challenges: [{ id: "draft", state: "draft" }] }), NOW);
  assert.deepEqual([empty.live.length, empty.result, empty.past.length, empty.any], [0, null, 0, false]);
});

test("the supervisor reads how her challenge ended in her own voice, and each member's share by its state", () => {
  assert.match(sponsorOutcome(challenge({ state: "failed", phase: "done" }))!, /عادت الجائزة كاملة إلى رصيدكِ/);
  assert.match(sponsorOutcome(challenge({ state: "failed", phase: "done", close_reason: "no_members" }))!, /دون مشاركات/);
  assert.match(sponsorOutcome(challenge({ state: "cancelled", phase: "done", close_reason: "sponsor_before_join" }))!, /تراجعتِ عن التحدّي/);
  assert.match(sponsorOutcome(challenge({ state: "settled", phase: "done" }))!, /وُزِّعت الجائزة/);
  assert.equal(sponsorOutcome(challenge()), null);
  const running = challenge({ phase: "running", total: 27 });
  assert.deepEqual(rowShare(running, { member_id: "m1", name: "هبة", contribution: 12, estimated_share: 150000, share: null, share_state: null }),
    { contribution: "12 طلباً", share: "نحو 150,000 ل.س", note: "حصة تقديرية" });
  assert.deepEqual(rowShare(running, { member_id: "m2", name: "رنا", contribution: 0, estimated_share: 0, share: null, share_state: null }),
    { contribution: "لا مساهمة بعد", share: null, note: null });
  const settled = challenge({ state: "settled", phase: "done", total: 40 });
  assert.deepEqual(rowShare(settled, { member_id: "m1", name: "هبة", contribution: 16, estimated_share: null, share: 200000, share_state: "paid" }),
    { contribution: "16 طلباً", share: "200,000 ل.س", note: "صُرفت إلى رصيدها" });
  assert.equal(rowShare(settled, { member_id: "m3", name: "سلمى", contribution: 8, estimated_share: null, share: 100000, share_state: "held" }).note, "محفوظة لدى الإدارة");
  assert.equal(rowShare(settled, { member_id: "m4", name: "دانا", contribution: 0, estimated_share: null, share: 0, share_state: "none" }).share, null);
});

test("the supervisor: a first draft has sensible moments, a saved draft opens as it was saved", () => {
  // Counting starts tomorrow evening and runs a week; joining stays open three days, before half the week.
  const fresh = newChallengeDraft(NOW, "t1");
  assert.deepEqual([fresh.team_id, fresh.metric, fresh.joinDay, fresh.joinHour, fresh.startDay, fresh.startHour, fresh.endDay, fresh.endHour],
    ["t1", "orders", "2026-12-12", 18, "2026-12-09", 18, "2026-12-16", 18]);
  assert.equal(challengeDraftProblem({ ...fresh, title: "تحدّي", target: "40", prize: "500000" }, NOW, { max_days: 31, max_prize: null }), null);
  const saved = draftOf(challenge({ state: "draft", metric: "product_orders", product: { id: "p9", name: "سيروم" }, min_qty: 2, target: 50, prize: 500000 }));
  assert.deepEqual([saved.title, saved.metric, saved.target, saved.product_id, saved.min_qty, saved.prize, saved.team_id, saved.joinDay, saved.joinHour, saved.endDay, saved.endHour],
    ["أربعون طلباً في أسبوعين", "product_orders", "50", "p9", "2", "500000", "t1", "2026-12-10", 18, "2026-12-24", 18]);
  assert.equal(challengePayload(saved).join_closes_at, "2026-12-10T15:00:00.000Z");
});

test("the supervisor: how the prize would be shared, and why announcing is not open yet", () => {
  assert.deepEqual([1, 2, 4, 12].map(marketersCount), ["مسوّقة واحدة", "مسوّقتان", "4 مسوّقات", "12 مسوّقة"]);
  assert.deepEqual(sharingLines({ marketers: 4, if_equal: 125000, if_one: 500000 }), [
    "تُوزَّع الجائزة كاملة بحسب مساهمة كل مسوّقة من مجموع مساهمات المنضمات.",
    "لو تساوت المساهمات (4 مسوّقات): 125,000 ل.س لكل مسوّقة",
    "لو ساهمت واحدة فقط: الجائزة كلها",
  ]);
  assert.equal(sharingLines({ marketers: 0, if_equal: null, if_one: 500000 }).length, 2, "no marketers: no equal split is invented");
  const policies = { close_policy: "at_end" as const, value_basis: null, settle_hours: 24, max_days: 31, max_prize: null };
  const closed = { fundingEnabled: false, policies }, undecided = { fundingEnabled: true, policies: { ...policies, close_policy: null, settle_hours: null } };
  assert.match(fundingNotice(closed)!, /لم تفتح الإدارة حجز جوائز التحدّيات بعد/);
  // Closing and paying are fixed in the terms of every challenge: they no longer wait for an administration policy.
  assert.equal(fundingNotice(undecided), null);
  assert.equal(fundingNotice({ fundingEnabled: true }), null);
});
